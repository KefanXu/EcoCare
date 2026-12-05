import type { EcologyProposal } from '../types/proposals';
import { beginAIRecord } from './studyResearch/capture';
import { studyAIAllowed } from './personalStudyRuntime';

export interface ChatStreamHandlers {
  onDelta: (chunk: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
}

export interface ChatRequestPayload {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: unknown;
}

export async function fetchProposals(
  payload: ChatRequestPayload,
  signal?: AbortSignal,
): Promise<EcologyProposal[]> {
  if (!studyAIAllowed()) return [];
  try {
    const res = await fetch('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { proposals?: EcologyProposal[] };
    return Array.isArray(data?.proposals) ? data.proposals : [];
  } catch {
    return [];
  }
}

export async function streamChat(
  payload: ChatRequestPayload,
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  if (!studyAIAllowed()) { handlers.onError('AI is off for this study because permission was not given. You can explore the map and write your own decision.'); return; }
  const recording = beginAIRecord(payload);
  let status = 'interrupted';
  let error: string | undefined;
  try {
    await streamChatResponse(payload, {
      onDelta: chunk => { recording.delta(chunk); handlers.onDelta(chunk); },
      onDone: () => { status = 'complete'; handlers.onDone(); },
      onError: message => { status = 'error'; error = message; handlers.onError(message); },
    }, signal);
  } finally { recording.finish(signal?.aborted ? 'cancelled' : status, error); }
}

async function streamChatResponse(
  payload: ChatRequestPayload,
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    // User/nav cancel — not a failure to surface.
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return;
    }
    handlers.onError(err instanceof Error ? err.message : 'Network error');
    return;
  }

  if (!response.ok || !response.body) {
    let detail = `HTTP ${response.status}`;
    try {
      const json = await response.json();
      if (json?.error) detail = json.error;
    } catch {
      // ignore
    }
    handlers.onError(detail);
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let idx;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const event = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 2);
        if (!event.startsWith('data:')) continue;
        const data = event.slice(5).trim();
        if (data === '[DONE]') {
          handlers.onDone();
          return;
        }
        try {
          const parsed = JSON.parse(data);
          if (parsed.error) {
            handlers.onError(parsed.error);
            return;
          }
          if (typeof parsed.delta === 'string') {
            handlers.onDelta(parsed.delta);
          }
        } catch {
          // skip malformed event
        }
      }
    }
    handlers.onDone();
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return;
    }
    handlers.onError(err instanceof Error ? err.message : 'Stream error');
  }
}
