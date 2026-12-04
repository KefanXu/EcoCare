import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  useEffectivePatient,
  useEntityDisruptionStrengths,
  useFlowBreakStrengths,
  useHighlightedIds,
  useLegendFocusIds,
  useOverlayTagMap,
  useRepairState,
  useEcoStore,
  type OverlayTag,
} from '../../store/useEcoStore';
import {
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  FLOW_COLOR,
  LAYER_RING_FILL,
  type EntityCategory,
  type Layer,
} from '../../types/ecology';

/** Sector labels drawn on the ring map. Easy mode uses everyday words. */
const EASY_SECTOR_LABEL: Record<EntityCategory, string> = {
  stakeholder: 'People',
  component: 'Things & tools',
  practice: 'Daily routines',
  information: 'Information',
};
import { iconFor } from '../../lib/entityIcons';
import {
  type PositionedEntity,
  bezierMidpoint,
  bezierPath,
  computeLayout,
  computeRowLayout,
  ringTextPath,
} from './layout';
import { LayerExplorer } from './LayerExplorer';
import { LAYER_EASY_NAMES } from './layerDetails';
import { useI18n } from '../../i18n';

const NODE_BEZEL_R = 22;
const PATIENT_BEZEL_R = 36;
const DISRUPTED_COLOR = '#fb7185';
const OVERLAY_COLOR = '#10b981';

/** One-shot change animation on a node or connection. */
interface NodePulse {
  kind: 'fix' | 'add' | 'undo' | 'highlight' | 'ping';
  delayMs: number;
  /** Changes with every new change so the animation restarts. */
  key: number;
}

const PULSE_COLOR: Record<NodePulse['kind'], string> = {
  fix: '#10b981',
  add: '#10b981',
  undo: '#f43f5e',
  highlight: '#f59e0b',
  ping: '#0ea5e9',
};
const HIGHLIGHT_COLOR = '#f59e0b';
const NODE_NUDGE_MAX_PX = 48;
const NODE_DRAG_CLICK_THRESHOLD_PX = 5;

type NodeOffset = { dx: number; dy: number };

function clientToLayout(
  svg: SVGSVGElement,
  layer: SVGGElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = layer.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const local = pt.matrixTransform(ctm.inverse());
  return { x: local.x, y: local.y };
}

function clampNodeNudge(dx: number, dy: number): NodeOffset {
  const dist = Math.hypot(dx, dy);
  if (dist <= NODE_NUDGE_MAX_PX) return { dx, dy };
  const k = NODE_NUDGE_MAX_PX / dist;
  return { dx: dx * k, dy: dy * k };
}

function categoryStrokeColor(cat: EntityCategory): string {
  return CATEGORY_COLOR[cat];
}

function ringFill(name: string): string {
  return LAYER_RING_FILL[name as keyof typeof LAYER_RING_FILL] ?? '#ffffff';
}

function ringDisplayLabel(name: Layer, label: string, easy: boolean, tr: (s: string) => string): string {
  if (easy) return tr(LAYER_EASY_NAMES[name] ?? label);
  return tr(label);
}

function parseHex(hex: string): [number, number, number] {
  const m = hex.replace('#', '');
  const full =
    m.length === 3
      ? m
          .split('')
          .map((c) => c + c)
          .join('')
      : m;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [r, g, b];
}

function toHex2(n: number): string {
  return Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, '0');
}

/** Linearly interpolate between two hex colors by t in [0,1]. */
function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const k = Math.min(1, Math.max(0, t));
  const r = ar + (br - ar) * k;
  const g = ag + (bg - ag) * k;
  const bch = ab + (bb - ab) * k;
  return `#${toHex2(r)}${toHex2(g)}${toHex2(bch)}`;
}

export function EcoLandscape({ viewMode }: { viewMode: 'ring' | 'row' }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gRef = useRef<SVGGElement | null>(null);
  const [expandedLayer, setExpandedLayer] = useState<Layer | null>(null);
  const closeLayer = useCallback(() => setExpandedLayer(null), []);

  const patient = useEffectivePatient();
  const selection = useEcoStore((s) => s.selection);
  const hoveredEntityId = useEcoStore((s) => s.hoveredEntityId);
  const hoveredFlowId = useEcoStore((s) => s.hoveredFlowId);
  const entitySearchQuery = useEcoStore((s) => s.entitySearchQuery);
  const showInformationFlows = useEcoStore((s) => s.showInformationFlows);
  const toggleSelection = useEcoStore((s) => s.toggleSelection);
  const setHoveredEntity = useEcoStore((s) => s.setHoveredEntity);
  const setHoveredFlow = useEcoStore((s) => s.setHoveredFlow);
  const connectMode = useEcoStore((s) => s.connectMode);
  const pickConnectNode = useEcoStore((s) => s.pickConnectNode);
  const impactPickMode = useEcoStore((s) => s.impactPickMode);
  const userImpactEntityIds = useEcoStore((s) => s.userImpactEntityIds);
  const toggleUserImpactEntity = useEcoStore((s) => s.toggleUserImpactEntity);
  const recentlyAddedEntityIds = useEcoStore((s) => s.recentlyAddedEntityIds);
  const uiMode = useEcoStore((s) => s.uiMode);
  const easy = uiMode === 'easy';
  const activeScenarioId = useEcoStore((s) => s.activeScenarioId);
  const { tr } = useI18n();

  const labelById = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of patient.entities) m.set(e.id, tr(easy ? e.easyLabel ?? e.label : e.label));
    return m;
  }, [patient.entities, easy, tr]);
  const entityStrengths = useEntityDisruptionStrengths();
  const flowStrengths = useFlowBreakStrengths();
  const overlayTags = useOverlayTagMap();
  const highlightIds = useHighlightedIds();
  const legendFocus = useLegendFocusIds();
  const repair = useRepairState();

  const [nodeOffsets, setNodeOffsets] = useState<Record<string, NodeOffset>>({});
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const dragRef = useRef<{
    id: string;
    pointerX: number;
    pointerY: number;
    offsetDx: number;
    offsetDy: number;
    moved: boolean;
  } | null>(null);
  const springAnimRef = useRef<number | null>(null);

  const ringLayout = useMemo(() => computeLayout(patient), [patient]);
  const rowLayout = useMemo(() => computeRowLayout(patient), [patient]);

  // ── View transition ──────────────────────────────────────────────
  const [transitionProgress, setTransitionProgress] = useState(0);
  const transitionRef = useRef(0);
  const animatingRef = useRef(false);

  useEffect(() => {
    const target = viewMode === 'row' ? 1 : 0;
    const start = transitionRef.current;
    if (Math.abs(target - start) < 0.001) return;

    animatingRef.current = true;
    const duration = 500; // ms
    const startTime = performance.now();

    const animate = (now: number) => {
      if (!animatingRef.current) return;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // smoothstep easing: 3t² - 2t³
      const eased = t * t * (3 - 2 * t);
      const current = start + (target - start) * eased;
      transitionRef.current = current;
      setTransitionProgress(current);
      if (t < 1) {
        requestAnimationFrame(animate);
      } else {
        transitionRef.current = target;
        setTransitionProgress(target);
      }
    };

    requestAnimationFrame(animate);
    return () => {
      animatingRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);

  // Interpolated positions — smoothly move entities between layouts
  const positions = useMemo(() => {
    const p = transitionProgress;
    if (p === 0) return ringLayout.positions;
    if (p === 1) return rowLayout.positions;

    const interpolated = new Map<string, PositionedEntity>();
    for (const [id, ringPos] of ringLayout.positions) {
      const rowPos = rowLayout.positions.get(id);
      if (!rowPos) {
        interpolated.set(id, ringPos);
        continue;
      }
      interpolated.set(id, {
        ...ringPos,
        x: ringPos.x + (rowPos.x - ringPos.x) * p,
        y: ringPos.y + (rowPos.y - ringPos.y) * p,
        angleDeg: ringPos.angleDeg + (rowPos.angleDeg - ringPos.angleDeg) * p,
        radius: ringPos.radius + (rowPos.radius - ringPos.radius) * p,
      });
    }
    return interpolated;
  }, [ringLayout, rowLayout, transitionProgress]);

  const transitionActive = transitionProgress > 0.01 && transitionProgress < 0.99;
  const useRowLabel = transitionProgress >= 0.5;

  const setNodeOffset = useCallback((id: string, dx: number, dy: number) => {
    setNodeOffsets((prev) => {
      if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: { dx, dy } };
    });
  }, []);

  const springNodeBack = useCallback(
    (id: string, start: NodeOffset) => {
      if (springAnimRef.current !== null) {
        cancelAnimationFrame(springAnimRef.current);
      }
      let dx = start.dx;
      let dy = start.dy;
      let vx = 0;
      let vy = 0;
      const step = () => {
        vx += -dx * 0.26;
        vy += -dy * 0.26;
        vx *= 0.74;
        vy *= 0.74;
        dx += vx;
        dy += vy;
        if (
          Math.hypot(dx, dy) < 0.35 &&
          Math.hypot(vx, vy) < 0.12
        ) {
          setNodeOffset(id, 0, 0);
          springAnimRef.current = null;
          return;
        }
        setNodeOffset(id, dx, dy);
        springAnimRef.current = requestAnimationFrame(step);
      };
      springAnimRef.current = requestAnimationFrame(step);
    },
    [setNodeOffset],
  );

  useEffect(() => {
    return () => {
      if (springAnimRef.current !== null) {
        cancelAnimationFrame(springAnimRef.current);
      }
    };
  }, []);

  const positionedAt = useCallback(
    (id: string, x: number, y: number) => {
      const o = nodeOffsets[id];
      return { x: x + (o?.dx ?? 0), y: y + (o?.dy ?? 0) };
    },
    [nodeOffsets],
  );

  const handleNodePointerDown = useCallback(
    (id: string, e: React.PointerEvent<SVGGElement>) => {
      if (connectMode.active || impactPickMode || transitionActive) return;
      if (e.button !== 0) return;
      if (!svgRef.current || !gRef.current) return;

      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);

      if (springAnimRef.current !== null) {
        cancelAnimationFrame(springAnimRef.current);
        springAnimRef.current = null;
      }

      const local = clientToLayout(svgRef.current, gRef.current, e.clientX, e.clientY);
      const existing = nodeOffsets[id];
      dragRef.current = {
        id,
        pointerX: local.x,
        pointerY: local.y,
        offsetDx: existing?.dx ?? 0,
        offsetDy: existing?.dy ?? 0,
        moved: false,
      };
      setDraggingNodeId(id);
    },
    [connectMode.active, impactPickMode, nodeOffsets],
  );

  const handleNodePointerMove = useCallback(
    (e: React.PointerEvent<SVGGElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.id === undefined) return;
      if (!svgRef.current || !gRef.current) return;

      const local = clientToLayout(svgRef.current, gRef.current, e.clientX, e.clientY);
      const rawDx = local.x - drag.pointerX;
      const rawDy = local.y - drag.pointerY;
      if (
        !drag.moved &&
        Math.hypot(rawDx, rawDy) >= NODE_DRAG_CLICK_THRESHOLD_PX
      ) {
        drag.moved = true;
      }
      const { dx, dy } = clampNodeNudge(drag.offsetDx + rawDx, drag.offsetDy + rawDy);
      setNodeOffset(drag.id, dx, dy);
    },
    [setNodeOffset],
  );

  const finishNodePointer = useCallback(
    (id: string, onActivate: () => void, e: React.PointerEvent<SVGGElement>) => {
      // In connect / impact-pick mode there is no drag bookkeeping (pointer down
      // returns early), so a click resolves straight to the mode handler.
      if (connectMode.active || impactPickMode) {
        e.stopPropagation();
        onActivate();
        return;
      }

      const drag = dragRef.current;
      if (!drag || drag.id !== id) return;

      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      const offset = nodeOffsets[id] ?? { dx: 0, dy: 0 };
      const wasDrag = drag.moved;
      dragRef.current = null;
      setDraggingNodeId(null);

      if (wasDrag) {
        springNodeBack(id, offset);
      } else {
        onActivate();
      }
    },
    [connectMode.active, impactPickMode, nodeOffsets, springNodeBack],
  );

  useEffect(() => {
    if (!svgRef.current || !gRef.current) return;
    const svg = d3.select<SVGSVGElement, unknown>(svgRef.current);
    const g = d3.select<SVGGElement, unknown>(gRef.current);
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.5, 3.0])
      // Lock the ecology to the viewport center — scale only, no pan.
      .constrain((transform) => d3.zoomIdentity.scale(transform.k))
      .filter((event) => {
        if (event.type === 'wheel') return true;
        if (event.type === 'touchstart' || event.type === 'touchmove') {
          return (event as TouchEvent).touches.length >= 2;
        }
        return false;
      })
      .on('zoom', (event) => {
        g.attr('transform', event.transform.toString());
      });
    svg.call(zoom);
    const initial = d3.zoomIdentity.translate(0, 0).scale(1.0);
    svg.call(zoom.transform, initial);
    return () => {
      svg.on('.zoom', null);
    };
  }, []);

  const selectedSet = useMemo(() => {
    return {
      entities: new Set(selection.filter((s) => s.kind === 'entity').map((s) => s.id)),
      flows: new Set(selection.filter((s) => s.kind === 'flow').map((s) => s.id)),
    };
  }, [selection]);

  const { width, height, rings, wedges } = ringLayout;

  const search = entitySearchQuery.trim().toLowerCase();
  const searchMatchIds = useMemo(() => {
    if (!search) return new Set<string>();
    const ids = new Set<string>();
    for (const p of positions.values()) {
      const shown = labelById.get(p.id) ?? p.label;
      if (p.label.toLowerCase().includes(search) || shown.toLowerCase().includes(search)) ids.add(p.id);
    }
    return ids;
  }, [positions, search, labelById]);
  const searchActive = search.length > 0;

  const adjacentEntityIds = useMemo(() => {
    const set = new Set<string>();
    if (hoveredEntityId) {
      patient.flows.forEach((f) => {
        if (f.source === hoveredEntityId) set.add(f.target);
        if (f.target === hoveredEntityId) set.add(f.source);
      });
    }
    return set;
  }, [hoveredEntityId, patient.flows]);

  /** Focused entity for Easy progressive disclosure (hover or selection). */
  const focusEntityId =
    hoveredEntityId ?? selection.find((s) => s.kind === 'entity')?.id ?? null;
  const scenarioActive = !!activeScenarioId;
  const easySpotlight = easy && scenarioActive && !focusEntityId && !searchActive;

  function handleEntityClick(entityId: string) {
    if (connectMode.active) {
      pickConnectNode(entityId);
      return;
    }
    if (impactPickMode) {
      toggleUserImpactEntity(entityId);
      return;
    }
    toggleSelection({ id: entityId, kind: 'entity' });
  }

  const pickModeActive = connectMode.active || impactPickMode;
  const userImpactSet = useMemo(() => new Set(userImpactEntityIds), [userImpactEntityIds]);

  // --- Change animation: what an idea (or a lit-up AI reference) just changed ---
  const ideaChange = useEcoStore((s) => s.ideaChange);
  const clearIdeaChange = useEcoStore((s) => s.clearIdeaChange);
  const activeHighlightId = useEcoStore((s) => s.activeHighlightId);
  const mapPing = useEcoStore((s) => s.mapPing);
  const [highlightPulseKey, setHighlightPulseKey] = useState(0);
  const [dimUnchanged, setDimUnchanged] = useState(false);

  useEffect(() => {
    if (!ideaChange) return;
    setDimUnchanged(true);
    const dim = window.setTimeout(() => setDimUnchanged(false), 1600);
    const done = window.setTimeout(() => clearIdeaChange(), 2600);
    return () => {
      window.clearTimeout(dim);
      window.clearTimeout(done);
    };
  }, [ideaChange, clearIdeaChange]);

  const clearMapPing = useEcoStore((s) => s.pingOnMap);
  useEffect(() => {
    if (!mapPing) return;
    const t = window.setTimeout(() => clearMapPing([]), 1600);
    return () => window.clearTimeout(t);
  }, [mapPing, clearMapPing]);

  useEffect(() => {
    if (!activeHighlightId) return;
    setHighlightPulseKey(Date.now());
    const t = window.setTimeout(() => setHighlightPulseKey(0), 1600);
    return () => window.clearTimeout(t);
  }, [activeHighlightId]);

  /** id -> what kind of change to animate and when (staggered so the eye can follow). */
  const pulses = useMemo(() => {
    const map = new Map<string, NodePulse>();
    const STAGGER_MS = 80;
    let i = 0;
    const add = (id: string, kind: NodePulse['kind'], key: number) => {
      if (!map.has(id)) map.set(id, { kind, delayMs: i++ * STAGGER_MS, key });
    };
    if (ideaChange) {
      for (const id of ideaChange.fixedIds) {
        if (repair.entityIds.has(id) || repair.flowIds.has(id)) add(id, 'fix', ideaChange.key);
      }
      for (const id of ideaChange.addedIds) add(id, 'add', ideaChange.key);
      for (const id of ideaChange.undoneIds) add(id, 'undo', ideaChange.key);
    }
    if (highlightPulseKey) {
      highlightIds.entityIds.forEach((id) => add(id, 'highlight', highlightPulseKey));
      highlightIds.flowIds.forEach((id) => add(id, 'highlight', highlightPulseKey));
    }
    // A chip tapped in an AI answer: ping that item (no stagger, it's a single target).
    if (mapPing) {
      for (const id of mapPing.ids) map.set(id, { kind: 'ping', delayMs: 0, key: mapPing.key });
    }
    return map;
  }, [ideaChange, highlightPulseKey, highlightIds, repair, mapPing]);
  const dimForPulse = dimUnchanged && !!ideaChange;

  // Remember where nodes were drawn so items an idea takes out can fade away in place.
  const lastPositionsRef = useRef(new Map<string, { x: number; y: number; r: number }>());
  const removedGhosts = useMemo(() => {
    if (!ideaChange) return [];
    return ideaChange.removedIds
      .map((id) => ({ id, pos: lastPositionsRef.current.get(id) }))
      .filter((g): g is { id: string; pos: { x: number; y: number; r: number } } => !!g.pos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideaChange]);
  useEffect(() => {
    const next = new Map<string, { x: number; y: number; r: number }>();
    positions.forEach((p, id) => next.set(id, { x: p.x, y: p.y, r: easy ? NODE_BEZEL_R * 1.25 : NODE_BEZEL_R }));
    lastPositionsRef.current = next;
  });

  function layerInteraction(layer: Layer, active: boolean) {
    const open = (event: React.SyntheticEvent<SVGGElement>) => {
      if (!active || pickModeActive) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.focus({ preventScroll: true });
      setHoveredEntity(null);
      setHoveredFlow(null);
      setExpandedLayer(layer);
    };
    return {
      role: 'button',
      tabIndex: active && !pickModeActive ? 0 : -1,
      'aria-label': tr('Expand {layer} layer', { layer: tr(easy ? LAYER_EASY_NAMES[layer] : layer) }),
      'aria-haspopup': 'dialog' as const,
      'aria-disabled': pickModeActive,
      'data-system-layer': layer,
      className: 'system-layer-target',
      onClick: open,
      onKeyDown: (event: React.KeyboardEvent<SVGGElement>) => {
        if (event.key === 'Enter' || event.key === ' ') open(event);
      },
    };
  }

  return (
    <>
    <svg
      data-tour="map"
      ref={svgRef}
      viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
      className="eco-map w-full h-full"
      preserveAspectRatio="xMidYMid meet"
      style={{ cursor: pickModeActive ? 'crosshair' : 'default' }}
    >
      <defs>
        {(['data', 'guidance', 'feedback', 'communication'] as const).map((k) => (
          <marker
            key={k}
            id={`arrow-${k}`}
            viewBox="0 -5 10 10"
            refX="10"
            refY="0"
            markerWidth="5"
            markerHeight="5"
            orient="auto"
          >
            <path d="M0,-5L10,0L0,5" fill={FLOW_COLOR[k]} />
          </marker>
        ))}
        <marker
          id="arrow-broken"
          viewBox="0 -5 10 10"
          refX="10"
          refY="0"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M0,-5L10,0L0,5" fill="#fb7185" />
        </marker>
        <marker
          id="arrow-overlay"
          viewBox="0 -5 10 10"
          refX="10"
          refY="0"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M0,-5L10,0L0,5" fill={OVERLAY_COLOR} />
        </marker>
        <marker
          id="arrow-highlight"
          viewBox="0 -5 10 10"
          refX="10"
          refY="0"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M0,-5L10,0L0,5" fill={HIGHLIGHT_COLOR} />
        </marker>

        <filter id="microsystem-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="6" />
          <feOffset dx="0" dy="2" result="offsetblur" />
          <feComponentTransfer>
            <feFuncA type="linear" slope="0.18" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        <filter id="select-glow">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {rings.map((r) => (
          <path
            key={`rp-${r.name}`}
            id={`ringPath-${r.name}`}
            d={ringTextPath(r.outerRadius - 14)}
            fill="none"
          />
        ))}
      </defs>

      <g ref={gRef}>
        {/* Ring view backgrounds — fade out during transition */}
        <g opacity={1 - transitionProgress} pointerEvents={viewMode === 'ring' ? 'auto' : 'none'} aria-hidden={viewMode !== 'ring'}>
        {/* Render rings outer-to-inner so the inner microsystem sits on top */}
        {[...rings].reverse().map((ring) => {
          const isMicro = ring.isMicrosystem;
          return (
            <g key={ring.name} filter={isMicro ? 'url(#microsystem-shadow)' : undefined} {...layerInteraction(ring.name, viewMode === 'ring')}>
              <title>{tr('Expand {layer}', { layer: ringDisplayLabel(ring.name, ring.label, easy, tr) })}</title>
              {/* Outer disc */}
              <circle
                cx={0}
                cy={0}
                r={ring.outerRadius}
                fill={ringFill(ring.name)}
                fillOpacity={isMicro ? 0.85 : 0.55}
                stroke="rgba(100,116,139,0.14)"
                strokeWidth={1}
              />
              {/* Donut hole (white inner disc) */}
              {ring.innerRadius > 0 && (
                <circle
                  cx={0}
                  cy={0}
                  r={ring.innerRadius}
                  fill="#ffffff"
                  stroke="rgba(100,116,139,0.14)"
                  strokeWidth={1}
                />
              )}
              {/* Layer label following the outer arc */}
              <text
                fontSize={easy ? 13 : 11}
                letterSpacing={easy ? 2 : 3}
                fill="rgba(71,85,105,0.7)"
                fontWeight={600}
                style={{ pointerEvents: 'none' }}
              >
                <textPath
                  href={`#ringPath-${ring.name}`}
                  startOffset="50%"
                  textAnchor="middle"
                >
                  {ringDisplayLabel(ring.name, ring.label, easy, tr)}
                </textPath>
              </text>
            </g>
          );
        })}

        <g {...layerInteraction('individual', viewMode === 'ring')}>
          <title>{tr('Expand individual layer')}</title>
          <circle r={rings[0].innerRadius} fill="transparent" />
        </g>

        {/* Microsystem category wedge dividers + labels */}
        {(() => {
          const ring = rings[0];
          return (
            <g pointerEvents="none">
              {wedges.map((w) => {
                const startRad = (w.startDeg * Math.PI) / 180;
                const x1 = Math.cos(startRad) * ring.innerRadius;
                const y1 = Math.sin(startRad) * ring.innerRadius;
                const x2 = Math.cos(startRad) * ring.outerRadius;
                const y2 = Math.sin(startRad) * ring.outerRadius;
                const midDeg = (w.startDeg + w.endDeg) / 2;
                const midRad = (midDeg * Math.PI) / 180;
                const labelR = ring.outerRadius - 16;
                const lx = Math.cos(midRad) * labelR;
                const ly = Math.sin(midRad) * labelR;
                return (
                  <g key={`wedge-${w.category}`}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="rgba(100,116,139,0.25)"
                      strokeWidth={1}
                      strokeDasharray="3 4"
                    />
                    <text
                      x={lx}
                      y={ly}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={10}
                      letterSpacing={1.5}
                      fill={CATEGORY_COLOR[w.category]}
                      fontWeight={600}
                      style={{
                        textTransform: 'uppercase',
                        pointerEvents: 'none',
                        opacity: 0.85,
                      }}
                    >
                      {tr(easy ? EASY_SECTOR_LABEL[w.category] : `${CATEGORY_LABEL[w.category]}s`)}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })()}

        {/* End ring view backgrounds */}
        </g>

        {/* Row view backgrounds — fade in during transition */}
        {transitionProgress > 0 && (
          <g opacity={transitionProgress} pointerEvents={viewMode === 'row' ? 'auto' : 'none'} aria-hidden={viewMode !== 'row'}>
            {rowLayout.bands.map((band) => (
              <g key={`row-${band.name}`} {...layerInteraction(band.name, viewMode === 'row')}>
                <title>{tr('Expand {layer}', { layer: ringDisplayLabel(band.name, band.label, easy, tr) })}</title>
                <rect
                  x={-580}
                  y={band.y - band.height / 2}
                  width={1160}
                  height={band.height}
                  rx={8}
                  fill={ringFill(band.name)}
                  fillOpacity={0.55}
                  stroke="rgba(100,116,139,0.14)"
                  strokeWidth={1}
                />
                <text
                  x={-570}
                  y={band.y}
                  textAnchor="start"
                  dominantBaseline="middle"
                  fontSize={easy ? 13 : 10}
                  letterSpacing={easy ? 1.5 : 2}
                  fill="rgba(71,85,105,0.6)"
                  fontWeight={600}
                  style={{ pointerEvents: 'none' }}
                >
                  {ringDisplayLabel(band.name, band.label, easy, tr)}
                </text>
              </g>
            ))}
          </g>
        )}

        {/* Flows */}
        {showInformationFlows &&
          patient.flows.map((flow) => {
            const sPos = positions.get(flow.source);
            const tPos = positions.get(flow.target);
            if (!sPos || !tPos) return null;
            const s = positionedAt(flow.source, sPos.x, sPos.y);
            const t = positionedAt(flow.target, tPos.x, tPos.y);
            const breakStrength = flowStrengths.get(flow.id) ?? 0;
            const isSelected = selectedSet.flows.has(flow.id);
            const isFlowHovered = hoveredFlowId === flow.id;
            const isAdjacent =
              !!hoveredEntityId &&
              (flow.source === hoveredEntityId || flow.target === hoveredEntityId);
            const isHighlighted = highlightIds.active && highlightIds.flowIds.has(flow.id);
            const dimByHighlight = highlightIds.active && !isHighlighted;
            const isLegendMatch = legendFocus.active && legendFocus.flowIds.has(flow.id);
            const dimByLegend = legendFocus.active && !isLegendMatch;
            const tag = overlayTags.get(flow.id);
            const isOverlayFlow = tag === 'preview' || tag === 'applied';
            const isRepairedFlow = repair.flowIds.has(flow.id);

            // Easy progressive flows: hide the spaghetti unless focused / broken / repaired / overlay.
            if (easy) {
              const incidentToFocus =
                !!focusEntityId &&
                (flow.source === focusEntityId || flow.target === focusEntityId);
              const keep =
                isFlowHovered ||
                isSelected ||
                isHighlighted ||
                isLegendMatch ||
                isOverlayFlow ||
                isRepairedFlow ||
                breakStrength > 0.15 ||
                incidentToFocus;
              if (!keep) return null;
            }

            const flowPulse = pulses.get(flow.id);
            const dimByPulse = dimForPulse && !flowPulse;
            const baseOpacity = dimByPulse
              ? 0.12
              : isFlowHovered
              ? 1
              : hoveredEntityId
                ? isAdjacent
                  ? 1
                  : 0.18
                : isHighlighted || isLegendMatch
                  ? 1
                  : dimByHighlight || dimByLegend
                    ? 0.12
                    : isSelected
                      ? 1
                      : 0.65;
            const baseColor = isHighlighted
              ? HIGHLIGHT_COLOR
              : isOverlayFlow || isRepairedFlow
                ? OVERLAY_COLOR
                : FLOW_COLOR[flow.kind];
            const stroke = mixHex(baseColor, DISRUPTED_COLOR, breakStrength);
            const easyBump = easy ? 0.6 : 0;
            const widthPx =
              (isHighlighted || isLegendMatch
                ? 3
                : isOverlayFlow || isRepairedFlow
                  ? isFlowHovered
                    ? 3.2
                    : 2.6
                  : isFlowHovered
                    ? 2.6
                    : isSelected
                      ? 2.5
                      : isAdjacent
                        ? 2
                        : 1.2) + easyBump;
            const path = bezierPath(s.x, s.y, t.x, t.y);
            const useBrokenArrow = breakStrength >= 0.5;
            const showBrokenLayer = breakStrength > 0.02;
            const showIntactLayer = breakStrength < 0.98;
            const strokeDasharray = tag === 'preview' ? '6 4' : undefined;
            const midX = (s.x + t.x) / 2;
            const midY = (s.y + t.y) / 2;
            return (
              <g key={flow.id} data-research-id={`flow:${flow.id}`} aria-label={flow.label} style={{ cursor: 'pointer' }}>
                <path
                  d={path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  onMouseEnter={() => setHoveredFlow(flow.id)}
                  onMouseLeave={() => setHoveredFlow(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (connectMode.active || impactPickMode) return;
                    toggleSelection({ id: flow.id, kind: 'flow' });
                  }}
                />
                {/* Ghost of the break this strategy repaired, so the fix reads as a before/after. */}
                {isRepairedFlow && (
                  <path
                    d={path}
                    fill="none"
                    stroke={DISRUPTED_COLOR}
                    strokeWidth={widthPx + 5}
                    strokeDasharray="6 6"
                    opacity={baseOpacity * 0.28}
                    pointerEvents="none"
                  />
                )}
                {showIntactLayer && (
                  <path
                    d={path}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={widthPx}
                    strokeDasharray={strokeDasharray}
                    opacity={baseOpacity * (1 - breakStrength)}
                    className={
                      isRepairedFlow ? 'flow-active' : isSelected ? 'flow-active' : undefined
                    }
                    markerEnd={
                      useBrokenArrow
                        ? `url(#arrow-broken)`
                        : isHighlighted
                          ? `url(#arrow-highlight)`
                          : isOverlayFlow || isRepairedFlow
                            ? `url(#arrow-overlay)`
                            : `url(#arrow-${flow.kind})`
                    }
                    pointerEvents="none"
                  />
                )}
                {showBrokenLayer && (
                  <path
                    d={path}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={widthPx}
                    strokeDasharray={strokeDasharray}
                    opacity={baseOpacity * breakStrength}
                    className="flow-broken flow-broken-pulse"
                    markerEnd={
                      useBrokenArrow
                        ? `url(#arrow-broken)`
                        : isHighlighted
                          ? `url(#arrow-highlight)`
                          : isOverlayFlow
                            ? `url(#arrow-overlay)`
                            : `url(#arrow-${flow.kind})`
                    }
                    pointerEvents="none"
                  />
                )}
                {flowPulse && (
                  <path
                    key={`pulse-${flowPulse.key}`}
                    d={path}
                    fill="none"
                    pathLength={1}
                    stroke={PULSE_COLOR[flowPulse.kind]}
                    strokeWidth={widthPx + 2.5}
                    strokeLinecap="round"
                    className="flow-draw-in"
                    style={{ animationDelay: `${flowPulse.delayMs}ms` }}
                    pointerEvents="none"
                  />
                )}
                {easy && breakStrength >= 0.5 && (
                  <g
                    transform={`translate(${midX}, ${midY})`}
                    opacity={baseOpacity}
                    pointerEvents="none"
                    aria-hidden
                  >
                    <circle r={7} fill="#fff1f2" stroke="#e11d48" strokeWidth={1.5} />
                    <path
                      d="M -3.2 -3.2 L 3.2 3.2 M 3.2 -3.2 L -3.2 3.2"
                      stroke="#e11d48"
                      strokeWidth={1.75}
                      strokeLinecap="round"
                    />
                  </g>
                )}
              </g>
            );
          })}

        {/* Entities */}
        {Array.from(positions.values())
          .filter((p) => p.id !== 'patient')
          .map((p) => (
            <EntityNode
              key={p.id}
              p={p}
              offset={nodeOffsets[p.id]}
              isDragging={draggingNodeId === p.id}
              isSelected={selectedSet.entities.has(p.id)}
              disruption={entityStrengths.get(p.id) ?? 0}
              isHovered={hoveredEntityId === p.id}
              isAdjacent={adjacentEntityIds.has(p.id)}
              isConnectSource={connectMode.active && connectMode.sourceId === p.id}
              isConnectTarget={connectMode.active && connectMode.sourceId !== p.id}
              isConnectMode={connectMode.active}
              isImpactPickMode={impactPickMode}
              isUserImpactMarked={userImpactSet.has(p.id)}
              isEntering={recentlyAddedEntityIds.includes(p.id)}
              pulse={pulses.get(p.id)}
              dimNonAdjacent={!!hoveredEntityId}
              searchActive={searchActive}
              isSearchMatch={searchMatchIds.has(p.id)}
              overlayTag={overlayTags.get(p.id)}
              isRepaired={repair.entityIds.has(p.id)}
              highlightActive={highlightIds.active}
              isHighlighted={highlightIds.entityIds.has(p.id)}
              legendActive={legendFocus.active}
              isLegendMatch={legendFocus.entityIds.has(p.id)}
              labelBelow={useRowLabel}
              easy={easy}
              displayLabel={labelById.get(p.id)}
              spotlightDim={
                (dimForPulse && !pulses.has(p.id)) ||
                (easySpotlight &&
                  (entityStrengths.get(p.id) ?? 0) < 0.15 &&
                  !repair.entityIds.has(p.id))
              }
              onActivate={() => handleEntityClick(p.id)}
              onHover={(id) => setHoveredEntity(id)}
              onPointerDown={(e) => handleNodePointerDown(p.id, e)}
              onPointerMove={handleNodePointerMove}
              onPointerUp={(e) => finishNodePointer(p.id, () => handleEntityClick(p.id), e)}
              onPointerCancel={(e) => finishNodePointer(p.id, () => handleEntityClick(p.id), e)}
            />
          ))}

        {/* Items an idea just took out fade away where they were. */}
        {removedGhosts.map((g) => (
          <g
            key={`ghost-${ideaChange?.key}-${g.id}`}
            transform={`translate(${g.pos.x}, ${g.pos.y})`}
            pointerEvents="none"
            aria-hidden
          >
            <circle
              r={g.pos.r}
              fill="#fff1f2"
              stroke={DISRUPTED_COLOR}
              strokeWidth={2}
              strokeDasharray="4 3"
              className="ghost-fade"
            />
          </g>
        ))}

        {/* Patient at center */}
        {(() => {
          const patientPos = positions.get('patient');
          if (!patientPos) return null;
          return (
            <g transform={`translate(${patientPos.x}, ${patientPos.y})`}>
              <PatientCenter
                label={tr(easy ? patient.name : patientPos.label)}
            offset={nodeOffsets.patient}
            isDragging={draggingNodeId === 'patient'}
            isSelected={selectedSet.entities.has('patient')}
            isConnectMode={connectMode.active}
            isConnectSource={connectMode.active && connectMode.sourceId === 'patient'}
            isConnectTarget={
              connectMode.active && connectMode.sourceId !== 'patient'
            }
            isImpactPickMode={impactPickMode}
            isUserImpactMarked={userImpactSet.has('patient')}
            searchActive={searchActive}
            isSearchMatch={searchMatchIds.has('patient')}
            highlightActive={highlightIds.active}
            isHighlighted={highlightIds.entityIds.has('patient')}
            legendActive={legendFocus.active}
            isLegendMatch={legendFocus.entityIds.has('patient')}
            isRepaired={repair.entityIds.has('patient')}
            pulse={pulses.get('patient')}
            easy={easy}
            spotlightDim={
              easySpotlight &&
              (entityStrengths.get('patient') ?? 0) < 0.15 &&
              !repair.entityIds.has('patient')
            }
            onActivate={() => handleEntityClick('patient')}
            onHover={(v) => setHoveredEntity(v ? 'patient' : null)}
            onPointerDown={(e) => handleNodePointerDown('patient', e)}
            onPointerMove={handleNodePointerMove}
            onPointerUp={(e) =>
              finishNodePointer('patient', () => handleEntityClick('patient'), e)
            }
            onPointerCancel={(e) =>
              finishNodePointer('patient', () => handleEntityClick('patient'), e)
            }
          />
        </g>
        );
      })()}

        {/* Hovered flow tooltip — drawn last so it sits above flows AND nodes. */}
        {showInformationFlows &&
          hoveredFlowId &&
          (() => {
            const flow = patient.flows.find((f) => f.id === hoveredFlowId);
            if (!flow) return null;
            const sPos = positions.get(flow.source);
            const tPos = positions.get(flow.target);
            if (!sPos || !tPos) return null;
            const s = positionedAt(flow.source, sPos.x, sPos.y);
            const t = positionedAt(flow.target, tPos.x, tPos.y);
            const { x, y } = bezierMidpoint(s.x, s.y, t.x, t.y);
            const label = tr(flow.content || flow.label);
            // Width grows ~7px per char (~12px for Chinese); clamp to a sane max.
            const cjk = (label.match(/[\u4e00-\u9fff]/g) ?? []).length;
            const w = Math.min(Math.max((label.length - cjk) * 7 + cjk * 12 + 16, 80), 220);
            const h = 26;
            return (
              <g style={{ pointerEvents: 'none' }}>
                <rect
                  x={x - w / 2}
                  y={y - h - 8}
                  rx={6}
                  ry={6}
                  width={w}
                  height={h}
                  fill="#1f2937"
                  opacity={0.92}
                />
                <text
                  x={x}
                  y={y - h - 8 + h / 2 + 4}
                  textAnchor="middle"
                  fontSize={12}
                  fill="#f8fafc"
                  fontWeight={500}
                >
                  {label}
                </text>
              </g>
            );
          })()}
      </g>
    </svg>
    {expandedLayer && <LayerExplorer layer={expandedLayer} anchorRef={svgRef} onClose={closeLayer} />}
    </>
  );
}

interface EntityNodeProps {
  p: PositionedEntity;
  offset?: NodeOffset;
  isDragging: boolean;
  isSelected: boolean;
  disruption: number;
  isHovered: boolean;
  isAdjacent: boolean;
  isConnectSource: boolean;
  isConnectMode: boolean;
  isConnectTarget: boolean;
  isImpactPickMode?: boolean;
  isUserImpactMarked?: boolean;
  isEntering: boolean;
  /** One-shot change animation (idea applied / lit-up reference). */
  pulse?: NodePulse;
  dimNonAdjacent: boolean;
  searchActive: boolean;
  isSearchMatch: boolean;
  overlayTag?: OverlayTag;
  /** LCE damaged this node and an active strategy puts it back in service. */
  isRepaired?: boolean;
  highlightActive: boolean;
  isHighlighted: boolean;
  legendActive: boolean;
  isLegendMatch: boolean;
  labelBelow?: boolean;
  easy?: boolean;
  /** Plain-language name override used in Easy mode. */
  displayLabel?: string;
  /** Easy scenario spotlight: dim healthy nodes so hurt ones pop. */
  spotlightDim?: boolean;
  onActivate: () => void;
  onHover: (id: string | null) => void;
  onPointerDown: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerMove: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerUp: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerCancel: (e: React.PointerEvent<SVGGElement>) => void;
}

function EntityNode({
  p,
  offset,
  isDragging,
  isSelected,
  disruption,
  isHovered,
  isAdjacent,
  isConnectSource,
  isConnectMode,
  isConnectTarget,
  isImpactPickMode = false,
  isUserImpactMarked = false,
  isEntering,
  pulse,
  dimNonAdjacent,
  searchActive,
  isSearchMatch,
  overlayTag,
  isRepaired = false,
  highlightActive,
  isHighlighted,
  legendActive,
  isLegendMatch,
  labelBelow,
  easy = false,
  displayLabel,
  spotlightDim = false,
  onActivate,
  onHover,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: EntityNodeProps) {
  const Icon = iconFor(p.id, p.category);
  const R = easy ? NODE_BEZEL_R * 1.25 : NODE_BEZEL_R;
  const shownLabel = displayLabel ?? p.label;
  const labelWords = shownLabel.split(' ');
  const splitAt = Math.ceil(labelWords.length / 2);
  const labelLines = shownLabel.length > 16 && labelWords.length > 1
    ? [labelWords.slice(0, splitAt).join(' '), labelWords.slice(splitAt).join(' ')]
    : [shownLabel];
  const baseStroke = categoryStrokeColor(p.category);
  const isOverlayNode = overlayTag === 'preview' || overlayTag === 'applied';
  const nodeBaseStroke = isOverlayNode || isRepaired ? OVERLAY_COLOR : baseStroke;
  const bezelStroke = mixHex(nodeBaseStroke, DISRUPTED_COLOR, disruption);
  const hoverOpacity = dimNonAdjacent && !isHovered && !isAdjacent ? 0.35 : 1;
  const searchOpacity = searchActive ? (isSearchMatch ? 1 : 0.18) : 1;
  const highlightOpacity = highlightActive ? (isHighlighted ? 1 : 0.18) : 1;
  const legendOpacity = legendActive ? (isLegendMatch ? 1 : 0.18) : 1;
  const spotlightOpacity = spotlightDim ? 0.3 : 1;
  const opacity = Math.max(0.45, Math.min(
    hoverOpacity,
    searchOpacity,
    highlightOpacity,
    legendOpacity,
    spotlightOpacity,
  ));
  const showDisruptionGlow = disruption > 0.02;

  // Label placement: above when on top half, below when on bottom half.
  // In row mode (labelBelow), always place label below the node.
  let normAngle = ((p.angleDeg % 360) + 360) % 360;
  // angleDeg uses 0deg = right, +90 = bottom (svg). Top half = 180..360.
  const isBottomHalf = labelBelow || (normAngle > 0 && normAngle < 180);
  const labelDy = isBottomHalf ? R + 16 : -(R + 6);
  const labelBaseline = isBottomHalf ? 'hanging' : 'auto';
  const nearVerticalAxis = !labelBelow && Math.abs(Math.cos(p.angleDeg * Math.PI / 180)) < 0.3 && Math.abs(p.x) > 1;
  const labelX = nearVerticalAxis ? (p.x < 0 ? -8 : 8) : 0;
  const nudgeX = offset?.dx ?? 0;
  const nudgeY = offset?.dy ?? 0;
  const nodeCursor =
    isConnectMode || isImpactPickMode ? 'crosshair' : isDragging ? 'grabbing' : 'grab';

  return (
    <g
      transform={`translate(${p.x + nudgeX}, ${p.y + nudgeY})`}
      style={{
        cursor: nodeCursor,
        touchAction: isConnectMode || isImpactPickMode ? undefined : 'none',
      }}
      opacity={opacity}
      role="button"
      tabIndex={0}
      aria-label={shownLabel}
      data-research-id={`entity:${p.id}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onActivate();
        }
      }}
      onMouseEnter={() => onHover(p.id)}
      onMouseLeave={() => onHover(null)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      {isConnectTarget && (
        <circle
          r={R + 7}
          fill="none"
          stroke="#f59e0b"
          strokeWidth={2}
          strokeDasharray="4 3"
          className="target-pulse"
          opacity={0.9}
        />
      )}
      {isUserImpactMarked && (
        <circle
          r={R + 9}
          fill="none"
          stroke={DISRUPTED_COLOR}
          strokeWidth={2}
          strokeDasharray="3 2"
          opacity={0.95}
        />
      )}
      <g
        className={
        isEntering || pulse?.kind === 'add'
          ? 'entity-enter'
          : pulse?.kind === 'ping'
            ? 'node-ping'
            : undefined
      }
        style={pulse?.kind === 'add' ? { animationDelay: `${pulse.delayMs}ms` } : undefined}
      >
      {showDisruptionGlow && (
        <circle
          r={R + 7}
          fill="none"
          stroke={DISRUPTED_COLOR}
          strokeWidth={2}
          filter="url(#select-glow)"
          opacity={0.9 * disruption}
        />
      )}
      {isRepaired && (
        <>
          {/* Dashed rose "scar": where the LCE hit before the strategy repaired it. */}
          <circle
            r={R + 12}
            fill="none"
            stroke={DISRUPTED_COLOR}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            opacity={0.5}
          />
          <circle
            r={R + 7}
            fill="none"
            stroke={OVERLAY_COLOR}
            strokeWidth={2.5}
            filter="url(#select-glow)"
            className="heal-pulse"
          />
        </>
      )}
      {overlayTag === 'applied' && !showDisruptionGlow && !isRepaired && (
        <circle
          r={R + 7}
          fill="none"
          stroke={OVERLAY_COLOR}
          strokeWidth={2}
          filter="url(#select-glow)"
          opacity={0.9}
        />
      )}
      {highlightActive && isHighlighted && (
        <circle
          r={R + 10}
          fill="none"
          stroke={HIGHLIGHT_COLOR}
          strokeWidth={2.5}
          filter="url(#select-glow)"
          opacity={0.95}
        />
      )}
      {(isSelected || isConnectSource || (searchActive && isSearchMatch)) && (
        <circle
          r={R + 7}
          fill="none"
          stroke={
            isConnectSource
              ? '#f59e0b'
              : searchActive && isSearchMatch
                ? '#2563eb'
                : '#0ea5e9'
          }
          strokeWidth={2}
          filter="url(#select-glow)"
          opacity={0.9}
        />
      )}

      <circle
        r={R}
        fill={isOverlayNode || isRepaired ? '#ecfdf5' : 'white'}
        stroke={bezelStroke}
        strokeWidth={2}
        strokeDasharray={overlayTag === 'preview' ? '4 3' : undefined}
      />

      {/* Lucide icon via foreignObject */}
      <foreignObject
        x={-R + 6}
        y={-R + 6}
        width={(R - 6) * 2}
        height={(R - 6) * 2}
        style={{ pointerEvents: 'none' }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: bezelStroke,
          }}
        >
          {createElement(Icon, { size: easy ? 26 : 20, strokeWidth: 1.75 })}
        </div>
      </foreignObject>

      {isRepaired &&
        (pulse?.kind === 'fix' ? (
          <g
            key={`badge-${pulse.key}`}
            className="badge-pop"
            style={{ animationDelay: `${pulse.delayMs + 250}ms` }}
          >
            <RepairBadge r={R} />
          </g>
        ) : (
          <RepairBadge r={R} />
        ))}
      {easy && disruption > 0.35 && !isRepaired && <AlertBadge r={R} />}
      {isEntering && (
        <circle
          r={R + 4}
          fill="none"
          stroke="#f59e0b"
          strokeWidth={2}
          className="entity-ripple"
        />
      )}
      {pulse && <PulseRings pulse={pulse} r={R} />}
      </g>

      <text
        y={labelDy - (!isBottomHalf && labelLines.length > 1 ? 14 : 0)}
        textAnchor={nearVerticalAxis ? (p.x < 0 ? 'end' : 'start') : 'middle'}
        dominantBaseline={labelBaseline}
        fontSize={easy ? 13 : 11}
        fill={isOverlayNode || isRepaired ? '#065f46' : 'rgba(30,41,59,0.92)'}
        style={{ pointerEvents: 'none', fontWeight: easy ? 600 : 500, paintOrder: 'stroke', stroke: 'white', strokeWidth: 3, strokeLinejoin: 'round' }}
      >
        {labelLines.map((line, index) => <tspan key={index} x={labelX} dy={index === 0 ? 0 : 14}>{line}</tspan>)}
      </text>
      {isOverlayNode ? (
        <OverlayPill
          tag={overlayTag!}
          dy={isBottomHalf ? labelDy + 14 * labelLines.length : labelDy - 14 * labelLines.length}
          baseline={labelBaseline}
        />
      ) : isRepaired ? (
        <RepairPill
          dy={isBottomHalf ? labelDy + 14 * labelLines.length : labelDy - 14 * labelLines.length}
          baseline={labelBaseline}
        />
      ) : null}
    </g>
  );
}

/** One-shot ripple(s) around a node; a "ping" gets two so it is easy to spot. */
function PulseRings({ pulse, r }: { pulse: NodePulse; r: number }) {
  const rings = pulse.kind === 'ping' ? [0, 380] : [0];
  return (
    <>
      {rings.map((extra) => (
        <circle
          key={`pulse-${pulse.key}-${extra}`}
          r={r + 4}
          fill="none"
          stroke={PULSE_COLOR[pulse.kind]}
          strokeWidth={3}
          className="pulse-ripple"
          style={{ animationDelay: `${pulse.delayMs + extra}ms` }}
        />
      ))}
    </>
  );
}

/** Emerald check stamped on a node the active strategy brought back online. */
function RepairBadge({ r }: { r: number }) {
  const d = r * 0.76;
  return (
    <g transform={`translate(${d}, ${-d})`} style={{ pointerEvents: 'none' }}>
      <circle r={8} fill={OVERLAY_COLOR} stroke="#ffffff" strokeWidth={1.5} />
      <path
        d="M -3.4 0.2 L -1.1 2.5 L 3.5 -2.3"
        fill="none"
        stroke="#ffffff"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

/** Easy-mode "!" badge: marks hurt items with a symbol, not color alone. */
function AlertBadge({ r }: { r: number }) {
  const d = r * 0.76;
  return (
    <g transform={`translate(${-d}, ${-d})`} style={{ pointerEvents: 'none' }}>
      <circle r={8} fill="#e11d48" stroke="#ffffff" strokeWidth={1.5} />
      <text
        y={0.5}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={11}
        fontWeight={800}
        fill="#ffffff"
      >
        !
      </text>
    </g>
  );
}

function RepairPill({ dy, baseline }: { dy: number; baseline: 'hanging' | 'auto' }) {
  const label = 'repaired';
  const w = Math.max(label.length * 6 + 12, 44);
  const h = 14;
  return (
    <g style={{ pointerEvents: 'none' }} transform={`translate(0, ${dy})`}>
      <rect
        x={-w / 2}
        y={baseline === 'hanging' ? 0 : -h}
        rx={7}
        ry={7}
        width={w}
        height={h}
        fill="#ecfdf5"
        stroke={OVERLAY_COLOR}
        strokeWidth={1}
      />
      <text
        x={0}
        y={baseline === 'hanging' ? h / 2 + 3 : -h / 2 + 3}
        textAnchor="middle"
        fontSize={9}
        fontWeight={600}
        letterSpacing={0.5}
        fill="#047857"
        style={{ textTransform: 'uppercase' }}
      >
        {label}
      </text>
    </g>
  );
}

function OverlayPill({
  tag,
  dy,
  baseline,
}: {
  tag: OverlayTag;
  dy: number;
  baseline: 'hanging' | 'auto';
}) {
  const label = tag === 'preview' ? 'preview' : 'what-if';
  const fill = tag === 'preview' ? '#ecfdf5' : '#10b981';
  const stroke = tag === 'preview' ? '#10b981' : '#059669';
  const textColor = tag === 'preview' ? '#047857' : '#ffffff';
  const charWidth = 6;
  const padX = 6;
  const w = Math.max(label.length * charWidth + padX * 2, 36);
  const h = 14;
  return (
    <g style={{ pointerEvents: 'none' }} transform={`translate(0, ${dy})`}>
      <rect
        x={-w / 2}
        y={baseline === 'hanging' ? 0 : -h}
        rx={7}
        ry={7}
        width={w}
        height={h}
        fill={fill}
        stroke={stroke}
        strokeWidth={1}
        strokeDasharray={tag === 'preview' ? '3 2' : undefined}
      />
      <text
        x={0}
        y={baseline === 'hanging' ? h / 2 + 3 : -h / 2 + 3}
        textAnchor="middle"
        fontSize={9}
        fontWeight={600}
        letterSpacing={0.5}
        fill={textColor}
        style={{ textTransform: 'uppercase' }}
      >
        {label}
      </text>
    </g>
  );
}

interface PatientCenterProps {
  label: string;
  offset?: NodeOffset;
  isDragging: boolean;
  isSelected: boolean;
  isConnectMode: boolean;
  isConnectSource: boolean;
  isConnectTarget: boolean;
  isImpactPickMode?: boolean;
  isUserImpactMarked?: boolean;
  searchActive: boolean;
  isSearchMatch: boolean;
  highlightActive: boolean;
  isHighlighted: boolean;
  legendActive: boolean;
  isLegendMatch: boolean;
  isRepaired?: boolean;
  pulse?: NodePulse;
  easy?: boolean;
  spotlightDim?: boolean;
  onActivate: () => void;
  onHover: (v: boolean) => void;
  onPointerDown: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerMove: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerUp: (e: React.PointerEvent<SVGGElement>) => void;
  onPointerCancel: (e: React.PointerEvent<SVGGElement>) => void;
}

function PatientCenter({
  label,
  offset,
  isDragging,
  isSelected,
  isConnectMode,
  isConnectSource,
  isConnectTarget,
  isImpactPickMode = false,
  isUserImpactMarked = false,
  searchActive,
  isSearchMatch,
  highlightActive,
  isHighlighted,
  legendActive,
  isLegendMatch,
  isRepaired = false,
  pulse,
  easy = false,
  spotlightDim = false,
  onActivate,
  onHover,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: PatientCenterProps) {
  const R = easy ? PATIENT_BEZEL_R * 1.25 : PATIENT_BEZEL_R;
  const searchOpacity = searchActive ? (isSearchMatch ? 1 : 0.18) : 1;
  const highlightOpacity = highlightActive ? (isHighlighted ? 1 : 0.18) : 1;
  const legendOpacity = legendActive ? (isLegendMatch ? 1 : 0.18) : 1;
  const spotlightOpacity = spotlightDim ? 0.3 : 1;
  const opacity = Math.max(0.45, Math.min(searchOpacity, highlightOpacity, legendOpacity, spotlightOpacity));
  const nudgeX = offset?.dx ?? 0;
  const nudgeY = offset?.dy ?? 0;
  const nodeCursor =
    isConnectMode || isImpactPickMode ? 'crosshair' : isDragging ? 'grabbing' : 'grab';
  return (
    <g
      transform={`translate(${nudgeX}, ${nudgeY})`}
      style={{
        cursor: nodeCursor,
        touchAction: isConnectMode || isImpactPickMode ? undefined : 'none',
      }}
      opacity={opacity}
      role="button"
      tabIndex={0}
      aria-label={label}
      data-research-id="entity:patient"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onActivate();
        }
      }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      {isConnectTarget && (
        <circle
          r={R + 8}
          fill="none"
          stroke="#f59e0b"
          strokeWidth={2}
          strokeDasharray="4 3"
          className="target-pulse"
          opacity={0.9}
        />
      )}
      {isUserImpactMarked && (
        <circle
          r={R + 10}
          fill="none"
          stroke={DISRUPTED_COLOR}
          strokeWidth={2}
          strokeDasharray="3 2"
          opacity={0.95}
        />
      )}
      {isRepaired && (
        <>
          <circle
            r={R + 14}
            fill="none"
            stroke={DISRUPTED_COLOR}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            opacity={0.5}
          />
          <circle
            r={R + 8}
            fill="none"
            stroke={OVERLAY_COLOR}
            strokeWidth={2.5}
            filter="url(#select-glow)"
            className="heal-pulse"
          />
        </>
      )}
      {highlightActive && isHighlighted && (
        <circle
          r={R + 11}
          fill="none"
          stroke={HIGHLIGHT_COLOR}
          strokeWidth={2.5}
          opacity={0.95}
          filter="url(#select-glow)"
        />
      )}
      {(isSelected || isConnectSource || (searchActive && isSearchMatch)) && (
        <circle
          r={R + 8}
          fill="none"
          stroke={
            isConnectSource
              ? '#f59e0b'
              : searchActive && isSearchMatch
                ? '#2563eb'
                : '#0ea5e9'
          }
          strokeWidth={2}
          opacity={0.9}
          filter="url(#select-glow)"
        />
      )}
      <circle
        r={R}
        fill="#fff1f2"
        stroke="#fb7185"
        strokeWidth={2.5}
      />
      <foreignObject
        x={-R + 8}
        y={-R + 8}
        width={(R - 8) * 2}
        height={(R - 8) * 2}
        style={{ pointerEvents: 'none' }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#be123c',
          }}
        >
          {createElement(iconFor('patient', 'stakeholder'), {
            size: easy ? 36 : 28,
            strokeWidth: 1.75,
          })}
        </div>
      </foreignObject>
      {isRepaired &&
        (pulse?.kind === 'fix' ? (
          <g
            key={`badge-${pulse.key}`}
            className="badge-pop"
            style={{ animationDelay: `${pulse.delayMs + 250}ms` }}
          >
            <RepairBadge r={R} />
          </g>
        ) : (
          <RepairBadge r={R} />
        ))}
      {pulse && <PulseRings pulse={pulse} r={R} />}
      <text
        y={R + 18}
        textAnchor="middle"
        fontSize={easy ? 15 : 12}
        fontWeight={700}
        fill="#9f1239"
        style={{ pointerEvents: 'none' }}
      >
        {label}
      </text>
    </g>
  );
}
