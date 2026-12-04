import { useLayoutEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { guidePointerTarget } from './studyGuidance';

type Target = NonNullable<ReturnType<typeof guidePointerTarget>>;
const selectors: Record<Target, string[]> = {
  editing: ['.study-map-editing'],
  assistant: ['.chat-composer-input', '#study-assistant-heading', '.study-map-ai-link'],
  decisions: ['#study-option-own', '#study-chat-options-heading', '.study-decisions-trigger'],
};

function sketchArrow(x: number, y: number, tx: number, ty: number) {
  const dx = tx - x, dy = ty - y, distance = Math.hypot(dx, dy);
  if (distance < 12) return null;
  // One shallow arc. Its control point stays halfway along the direction of
  // travel, so even the short pointer to the edit menu never doubles back.
  const nx = -dy / distance, ny = dx / distance;
  const bow = Math.min(58, distance * 0.16) * (dx < 0 ? -1 : 1);
  const cx = x + dx / 2 + nx * bow, cy = y + dy / 2 + ny * bow;
  const path = `M ${x} ${y} Q ${cx} ${cy} ${tx} ${ty}`;
  const ink = `M ${x} ${y} Q ${cx + nx * 3.6} ${cy + ny * 3.6} ${tx} ${ty}`;
  const angle = Math.atan2(ty - cy, tx - cx) * 180 / Math.PI;
  return { path, ink, head: `translate(${tx} ${ty}) rotate(${angle}) scale(${Math.min(1, distance / 42)})` };
}

/** The guide and map may live on opposite sides of the same-origin study iframe. */
export function StudyGuidePointer({ target, origin }: { target: Target; origin: RefObject<HTMLButtonElement> }) {
  const [line, setLine] = useState<ReturnType<typeof sketchArrow>>(null);
  const host = origin.current?.ownerDocument ?? window.frameElement?.ownerDocument ?? document;
  useLayoutEffect(() => {
    const from = origin.current;
    const guide = from?.closest('.study-guide-shell');
    if (!from || !guide) return;
    const shell = host.defaultView!;
    const iframe = host === document ? null : window.frameElement;
    let raf = 0;
    function measure() {
      raf = 0;
      const g = guide!.getBoundingClientRect();
      const b = from!.getBoundingClientRect();
      const f = iframe?.getBoundingClientRect();
      const ox = f?.left ?? 0, oy = f?.top ?? 0;
      // Probe the near edge, not just the bounding box: a scrolled-out card can
      // still lie inside the iframe behind the pinned composer.
      let next = null;
      if (g.height && b.width && (!iframe || f?.height)) {
        for (const el of selectors[target].flatMap(selector => [...document.querySelectorAll<HTMLElement>(selector)])) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const below = g.top >= r.top + oy;
          const side = target !== 'editing';
          const x = Math.round(b.left + b.width / 2);
          const y = Math.round(below ? g.top : g.bottom);
          const right = side && x > ox + r.left + r.width / 2;
          const tx = Math.round(right ? r.right : side ? r.left : r.left + r.width / 2);
          const ty = Math.round(side ? r.top + Math.min(20, r.height / 2) : below ? r.bottom : r.top);
          const hit = document.elementFromPoint(tx + (right ? -3 : side ? 3 : 0), ty + (side ? 0 : below ? -3 : 3));
          if (!hit || !el.contains(hit)) continue;
          const destX = tx + ox, destY = ty + oy;
          if (destX < 0 || destX > shell.innerWidth || destY < 0 || destY > shell.innerHeight) continue;
          next = sketchArrow(x, y, destX + (side ? right ? 3 : -3 : 0), destY + (side ? 0 : below ? 3 : -3));
          break;
        }
      }
      setLine(last => last?.path === next?.path ? last : next);
    }
    function schedule() { if (!raf) raf = requestAnimationFrame(measure); }
    const observer = new ResizeObserver(schedule);
    [from, guide, iframe, ...document.querySelectorAll('.study-map-area, .study-tool-layout, .study-persistent-assistant, .study-chat-options, .chat-composer')].forEach(el => { if (el) observer.observe(el); });
    const views = new Set([window, shell]);
    views.forEach(view => { view.addEventListener('resize', schedule); view.addEventListener('scroll', schedule, true); });
    measure();
    return () => {
      cancelAnimationFrame(raf); observer.disconnect();
      views.forEach(view => { view.removeEventListener('resize', schedule); view.removeEventListener('scroll', schedule, true); });
    };
  }, [host, origin, target]);
  return line && createPortal(<svg className="study-guide-pointer" aria-hidden="true" focusable="false">
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={line.path} stroke="white" strokeWidth="7" opacity=".94" />
      <path d={line.ink} stroke="#167365" strokeWidth="1.25" opacity=".62" />
      <path d={line.path} stroke="#106b59" strokeWidth="3" />
      <g transform={line.head}>
        <path d="M-14 -7 Q-8 -2 -0.5 0 Q-6 1 -12 8" stroke="white" strokeWidth="7" />
        <path d="M-14 -7 Q-8 -2 -0.5 0 Q-6 1 -12 8" stroke="#106b59" strokeWidth="3.4" />
      </g>
    </g>
  </svg>, host.body);
}
