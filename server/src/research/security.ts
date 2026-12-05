import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { requireThat } from './validation.js';
import type { Reader, ResearchStore } from './store.js';

export const HOUR = 3600000;
export const DAY = 24 * HOUR;
export type Scope = 'researcher' | 'intake' | 'study';
export interface SecurityConfig { origin: string; secret: string; passwordHash: string; secure: boolean }
export interface Session { scope: Scope; expiresAt: number; revoked: boolean; credentialVersion?: string; resourceId?: string; entryId?: string; epoch?: number }
export interface Grant { scope: 'intake' | 'study'; resourceId: string; entryId: string; epoch: number; expiresAt: number; usedAt?: number }
export const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
export const opaque = (): string => randomBytes(32).toString('base64url');
export function readSecurityConfig(env: NodeJS.ProcessEnv = process.env): SecurityConfig | null {
  try {
    const origin = new URL(env.ECOCARE_PUBLIC_ORIGIN ?? '');
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
    requireThat(origin.origin === env.ECOCARE_PUBLIC_ORIGIN && !origin.username && !origin.password && (origin.protocol === 'https:' || (local && env.NODE_ENV !== 'production' && origin.protocol === 'http:')));
    const secret = env.ECOCARE_RESEARCH_SESSION_SECRET ?? '';
    requireThat(/^[A-Za-z0-9_-]{43,128}$/.test(secret) && new Set(secret).size >= 16);
    const passwordHash = env.ECOCARE_RESEARCHER_PASSWORD_HASH ?? '';
    requireThat(/^scrypt\$32768\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(passwordHash));
    return { origin: origin.origin, secret, passwordHash, secure: origin.protocol === 'https:' };
  } catch { return null; }
}
export async function verifyPasscode(passcode: string, encoded: string): Promise<boolean> {
  const [, , , , salt, expected] = encoded.split('$');
  const actual = await new Promise<Uint8Array>((resolve, reject) => scrypt(passcode, Uint8Array.from(Buffer.from(salt, 'hex')), 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, result) => error ? reject(error) : resolve(Uint8Array.from(result))));
  return timingSafeEqual(actual, Uint8Array.from(Buffer.from(expected, 'hex')));
}
export function cookieName(scope: Scope, config: SecurityConfig): string { return `${config.secure ? '__Host-' : ''}ecocare-${scope}`; }
function signature(value: string, config: SecurityConfig): string { return createHmac('sha256', config.secret).update(value).digest('base64url'); }
export function sessionCookie(scope: Scope, token: string, expiresAt: number, now: number, config: SecurityConfig): string {
  const value = `${token}.${signature(`${scope}:${token}`, config)}`;
  return `${cookieName(scope, config)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.max(0, Math.floor((expiresAt - now) / 1000))}${config.secure ? '; Secure' : ''}`;
}
export function clearCookie(scope: Scope, config: SecurityConfig): string {
  return `${cookieName(scope, config)}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${config.secure ? '; Secure' : ''}`;
}
export function cookieToken(header: string | undefined, scope: Scope, config: SecurityConfig): string | null {
  const matches = (header ?? '').split(';').map(v => v.trim()).filter(v => v.startsWith(`${cookieName(scope, config)}=`));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(matches[0].indexOf('=') + 1);
  if (!/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/.test(value)) return null;
  const [token, signed] = value.split('.');
  return timingSafeEqual(new TextEncoder().encode(signed), new TextEncoder().encode(signature(`${scope}:${token}`, config))) ? token : null;
}
export async function readSession(reader: Reader, header: string | undefined, scope: Scope, config: SecurityConfig, now: number): Promise<{ key: string; session: Session } | null> {
  const token = cookieToken(header, scope, config); if (!token) return null;
  const key = hash(token); const session = await reader.get<Session>('sessions', key);
  if (!session || session.scope !== scope || session.revoked || session.expiresAt <= now || (scope === 'researcher' && session.credentialVersion !== hash(config.passwordHash))) return null;
  return { key, session };
}

/** Reserve attempts before scrypt, transactionally across instances; IP headers are never trusted. */
export async function reserveLogin(store: ResearchStore, now: number): Promise<boolean> {
  return store.transaction(async tx => {
    const prior = await tx.get<{ start: number; count: number }>('throttles', 'researcher-login');
    const state = prior && now - prior.start < 15 * 60000 ? prior : { start: now, count: 0 };
    if (state.count >= 20) return false;
    tx.set('throttles', 'researcher-login', { ...state, count: state.count + 1 }); return true;
  });
}
