/**
 * GET /api/health
 * Reports service readiness and whether a server-side GEMINI_API_KEY is configured.
 * Never exposes or logs any secret values.
 */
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
    hasServerKey: Boolean(serverKey && serverKey.length > 10),
    defaultModel: 'gemini-3.5-flash-lite',
    timestamp: new Date().toISOString()
  });
}
