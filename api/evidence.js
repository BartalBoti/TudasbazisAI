/**
 * POST /api/evidence
 * Fast shared Live Evidence endpoint (OpenAlex + PubMed + Wikipedia) for Multi-Engine Pro research.
 * Zero external npm dependencies.
 */

import { gatherLiveEvidence, sanitizeTopic } from '../lib/grounding.js';
import { sanitizeSelectedModules } from '../lib/modules.js';

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 50;
const evidenceCache = new Map();

async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    const str = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    if (!str.trim()) return {};
    return JSON.parse(str);
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buf.length;
    if (bytes > 32 * 1024) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      error: 'Csak POST kérés engedélyezett.'
    });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return res.status(400).json({ ok: false, code: 'INVALID_JSON', error: 'Érvénytelen JSON kérés.' });
  }

  const cleanTopic = sanitizeTopic(body?.topic);
  if (cleanTopic.length < 2 || cleanTopic.length > 300) {
    return res.status(400).json({
      ok: false,
      code: 'INVALID_TOPIC',
      error: 'A téma hossza 2 és 300 karakter között kell legyen.'
    });
  }

  const rawLang = typeof body?.language === 'string' ? body.language.trim().toLowerCase() : 'hu';
  const language = ['hu', 'en', 'auto'].includes(rawLang) ? rawLang : 'hu';

  const hasModulesParam = Array.isArray(body?.modules) && body.modules.length > 0;
  const mods = hasModulesParam ? new Set(sanitizeSelectedModules(body.modules)) : null;
  // Always allow scientific/encyclopedic retrieval unless explicitly excluded while other source mode chosen
  const includeScientific = !mods || mods.has('scientificSources') || !mods.has('encyclopedicSources');
  const includeEncyclopedic = !mods || mods.has('encyclopedicSources') || !mods.has('scientificSources');

  const startedAt = Date.now();
  const cacheKey = `${cleanTopic.toLowerCase()}|${language}|${includeScientific}|${includeEncyclopedic}`;
  const forceRefresh = Boolean(body?.forceRefresh);

  if (!forceRefresh) {
    const cached = evidenceCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      return res.status(200).json({
        ok: true,
        evidence: cached.evidence,
        providers: cached.providers,
        durationMs: Date.now() - startedAt,
        cached: true
      });
    }
    if (cached) evidenceCache.delete(cacheKey);
  }

  const result = await gatherLiveEvidence(cleanTopic, language, {
    includeScientific,
    includeEncyclopedic
  });

  if (evidenceCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = evidenceCache.keys().next().value;
    if (oldestKey !== undefined) evidenceCache.delete(oldestKey);
  }
  evidenceCache.set(cacheKey, {
    evidence: result.sources,
    providers: result.providers,
    expiresAt: Date.now() + CACHE_TTL_MS
  });

  return res.status(200).json({
    ok: true,
    evidence: result.sources,
    providers: result.providers,
    durationMs: Date.now() - startedAt,
    cached: false
  });
}
