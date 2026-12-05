export class ResearchApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const exchanges = new Map<string, Promise<unknown>>();
export function researchApi<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  // StrictMode may mount twice. A one-time invitation must be exchanged only once.
  const key = (action === 'openIntake' || action === 'openStudy') && typeof payload.token === 'string' ? `${action}:${payload.token}` : null;
  if (key && exchanges.has(key)) return exchanges.get(key)! as Promise<T>;
  const request = sendResearchRequest<T>(action, payload);
  if (key) {
    exchanges.set(key, request);
    void request.finally(() => exchanges.delete(key)).catch(() => {});
  }
  return request;
}
async function sendResearchRequest<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/research', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, action }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new ResearchApiError(data?.error ?? 'The research service is unavailable. Please try again or contact the researcher.', response.status);
  return data as T;
}
