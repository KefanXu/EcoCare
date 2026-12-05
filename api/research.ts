import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleResearch } from '../server/src/research/http.js';

export const config = { maxDuration: 60 };

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  await handleResearch(req, res);
}
