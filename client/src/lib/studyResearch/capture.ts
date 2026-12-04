import { recordingContext, recordResearch, type ResearchContext } from './journal';

function elementPath(element: Element) {
  const parts: string[] = [];
  for (let node: Element | null = element; node && parts.length < 5; node = node.parentElement) {
    if (node.id) { parts.unshift(`#${node.id}`); break; }
    const siblings = node.parentElement ? [...node.parentElement.children].filter(item => item.tagName === node!.tagName) : [];
    parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${siblings.indexOf(node) + 1})`);
  }
  return parts.join(' > ');
}

/** Do not inspect input values, chat transcripts, or container text. */
export function describeTarget(element: Element) {
  const target = element.closest('[data-research-id], [data-system-layer], button, a, input, select, textarea, summary, [role="button"], [role="tab"]') ?? element;
  const control = target.matches('button, a, summary, [role="button"], [role="tab"]');
  return {
    tag: target.tagName.toLowerCase(), id: target.id || null,
    researchId: target.getAttribute('data-research-id'), layer: target.getAttribute('data-system-layer'),
    region: target.closest('[data-tour]')?.getAttribute('data-tour') ?? null,
    label: (target.getAttribute('aria-label') ?? target.getAttribute('title') ?? (control ? target.textContent : '') ?? '').trim().slice(0, 160),
    path: elementPath(target),
  };
}

export function attachClickRecording(doc: Document, getContext: () => ResearchContext | null) {
  const click = (event: MouseEvent) => {
    const context = getContext();
    const target = event.composedPath().find(item => item instanceof (doc.defaultView!.Element)) as Element | undefined;
    if (!context || !target) return;
    const view = doc.defaultView!;
    recordResearch(context, 'click', {
      target: describeTarget(target),
      input: event.detail === 0 ? 'keyboard-or-assistive' : 'pointer',
      position: event.detail === 0 ? null : {
        x: event.clientX, y: event.clientY, pageX: event.pageX, pageY: event.pageY,
        normalizedX: event.clientX / view.innerWidth, normalizedY: event.clientY / view.innerHeight,
      },
      viewport: { width: view.innerWidth, height: view.innerHeight, scrollX: view.scrollX, scrollY: view.scrollY },
    });
  };
  // Capture-phase listeners also see map handlers that stop propagation.
  doc.addEventListener('click', click, true);
  return () => doc.removeEventListener('click', click, true);
}

export function beginAIRecord(request: unknown) {
  const context = recordingContext('workspace');
  if (!context) return { delta: (_text: string) => {}, finish: (_status: string, _error?: string) => {} };
  const id = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  let response = '';
  let lastWrite = 0;
  const write = (status: string, error?: string) => {
    recordResearch(context, 'ai-exchange', { request, response, status, startedAt, ...(error ? { error } : {}) }, id);
    lastWrite = Date.now();
  };
  write('streaming');
  return {
    delta(text: string) { response += text; if (Date.now() - lastWrite > 500) write('streaming'); },
    finish(status: string, error?: string) { write(status, error); },
  };
}
