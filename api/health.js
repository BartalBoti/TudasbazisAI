/**
 * GET /api/health
 * Reports service readiness, multi-engine capability, 38-module registry count, and server key status.
 * Never exposes or logs any secret values.
 */
import { ALL_MODULE_IDS } from '../lib/modules.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      error: 'Only GET requests are supported on /api/health.'
    });
  }

  const serverKey = typeof process.env.GEMINI_API_KEY === 'string'
    ? process.env.GEMINI_API_KEY.trim()
    : '';

  return res.status(200).json({
    ok: true,
    service: 'TudasTer AI API',
    version: '2.5-multi-engine',
    moduleCount: ALL_MODULE_IDS.length,
    supportsMultiEngine: true,
    hasServerKey: Boolean(serverKey && serverKey.length > 10),
    defaultModel: 'gemini-3.5-flash-lite',
    timestamp: new Date().toISOString()
  });
}
