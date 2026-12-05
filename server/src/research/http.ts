import { prepareWithAI, type PrepareMap } from './ai.js';
import { readSecurityConfig, type SecurityConfig } from './security.js';
import { ACTION_KEYS, ResearchService } from './service.js';
import { productionStore, type ResearchStore } from './store.js';
import { boundedJson, object, ResearchError, requireThat, string } from './validation.js';

export interface ResearchRequest { method?: string; body?: unknown; headers: Record<string, string | string[] | undefined> }
export interface ResearchResponse { setHeader(name: string, value: string | string[]): unknown; status(code: number): ResearchResponse; json(body: unknown): unknown }
export interface ResearchDependencies { store: ResearchStore; config: SecurityConfig | null; prepare?: PrepareMap; now?: () => number }
function header(req: ResearchRequest, name: string): string | undefined {
  const value = req.headers[name]; return typeof value === 'string' ? value : undefined;
}
function privacyHeaders(res: ResearchResponse) {
  res.setHeader('Cache-Control', 'no-store, private'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Content-Type-Options', 'nosniff');
}

/** Injection is explicit; production has no in-memory or environment-selected fallback. */
export function createResearchHandler(dependencies?: ResearchDependencies) {
  let store: ResearchStore | undefined = dependencies?.store;
  return async (req: ResearchRequest, res: ResearchResponse): Promise<void> => {
    privacyHeaders(res);
    let action = '';
    try {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); throw new ResearchError(405, 'Method not allowed'); }
      requireThat(/^application\/json(?:\s*;.*)?$/i.test(header(req, 'content-type') ?? ''), 415, 'Use application/json');
      requireThat(!header(req, 'content-encoding') || header(req, 'content-encoding') === 'identity', 415, 'Compressed requests are not supported');
      const input = req.body;
      if (typeof input === 'string') requireThat(Buffer.byteLength(input) <= 192000, 413, 'Request is too large');
      let parsed: unknown;
      try { parsed = typeof input === 'string' ? JSON.parse(input) : input; } catch { throw new ResearchError(400, 'Invalid JSON'); }
      boundedJson(parsed); const body = object(parsed); action = string(body.action, 32, 1);
      requireThat(Object.hasOwn(ACTION_KEYS, action), 400, 'Unknown action'); object(body, ['action', ...ACTION_KEYS[action]]);
      const config = dependencies ? dependencies.config : readSecurityConfig();
      if (!config) {
        if (action === 'session') { res.status(200).json({ authenticated: false, configured: false }); return; }
        throw new ResearchError(503, 'Research service is not configured');
      }
      requireThat(header(req, 'origin') === config.origin && header(req, 'sec-fetch-site') !== 'cross-site', 403, 'Request origin is not allowed');
      store ??= await productionStore();
      const service = new ResearchService(store, config, dependencies?.prepare ?? prepareWithAI, dependencies?.now ?? Date.now, header(req, 'cookie'));
      const result = await service.execute(action, body);
      if (service.cookies.length) res.setHeader('Set-Cookie', service.cookies);
      res.status(200).json(result);
    } catch (error) {
      // Do not log request bodies, bearer tokens, provider errors, or Admin credentials.
      if (action === 'session' && !(error instanceof ResearchError)) {
        res.status(200).json({ authenticated: false, configured: false }); return;
      }
      const status = error instanceof ResearchError ? error.status : 503;
      if (status === 429) res.setHeader('Retry-After', '900');
      res.status(status).json({ error: error instanceof ResearchError ? error.message : 'Research service is unavailable. Try again later.' });
    }
  };
}

export const handleResearch = createResearchHandler();

/** Express parser failures must not fall through to its HTML/error logging middleware. */
export function researchBodyError(error: unknown, _req: unknown, res: ResearchResponse, _next: unknown): void {
  privacyHeaders(res);
  const status = (error as { status?: number })?.status === 413 ? 413 : 400;
  res.status(status).json({ error: status === 413 ? 'Request is too large' : 'Invalid request body' });
}
