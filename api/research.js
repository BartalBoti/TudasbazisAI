/**
 * POST /api/research
 * TudásTér AI — Modular Single-Engine & Progressive Multi-Engine Research Endpoint
 * Pure Node 20+ ESM, zero external npm dependencies.
 */

import { MODULE_MAP, sanitizeSelectedModules, sanitizeStyle } from '../lib/modules.js';
import { gatherLiveEvidence, sanitizePrefetchedEvidence, sanitizeTopic } from '../lib/grounding.js';
import { executeGeminiChain, extractGeminiGroundingData, UpstreamError } from '../lib/gemini.js';
import { buildEnginePrompt, normalizeEngineOutput } from '../lib/prompts.js';

const TOTAL_BUDGET_MS = 56000;
const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 60;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const MAX_RESEARCH_SESSIONS = 15;
const MAX_ENGINE_CALLS = 45;

const ipRateLog = new Map();
const reportCache = new Map();

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Multi-engine aware rate limiter: counts full/core calls as primary sessions (max 15/10m)
 * while allowing companion deep/action calls up to a generous ceiling (max 45/10m).
 */
function checkRateLimit(ip, engine) {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (ipRateLog.size > 500) {
    for (const [k, entries] of ipRateLog.entries()) {
      const fresh = entries.filter((e) => e.ts > cutoff);
      if (fresh.length === 0) ipRateLog.delete(k);
      else ipRateLog.set(k, fresh);
    }
  }

  const entries = (ipRateLog.get(ip) || []).filter((e) => e.ts > cutoff);
  const isPrimarySession = engine === 'full' || engine === 'core';
  const sessionCount = entries.filter((e) => e.primary).length;

  if (entries.length >= MAX_ENGINE_CALLS || (isPrimarySession && sessionCount >= MAX_RESEARCH_SESSIONS)) {
    const oldest = entries[0]?.ts || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    ipRateLog.set(ip, entries);
    return { allowed: false, retryAfterSec };
  }

  entries.push({ ts: now, primary: isPrimarySession });
  ipRateLog.set(ip, entries);
  return { allowed: true, retryAfterSec: 0 };
}

async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    const str = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    if (Buffer.byteLength(str, 'utf8') > 128 * 1024) throw new Error('PAYLOAD_TOO_LARGE');
    return str.trim() ? JSON.parse(str) : {};
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 128 * 1024) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function getCached(cacheKey) {
  const entry = reportCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    reportCache.delete(cacheKey);
    return null;
  }
  return entry;
}

function setCached(cacheKey, payload) {
  if (reportCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = reportCache.keys().next().value;
    if (oldestKey !== undefined) reportCache.delete(oldestKey);
  }
  reportCache.set(cacheKey, {
    ...payload,
    expiresAt: Date.now() + CACHE_TTL_MS
  });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      error: 'Csak POST kérés engedélyezett ezen a végponton.'
    });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const tooLarge = err?.message === 'PAYLOAD_TOO_LARGE';
    return res.status(tooLarge ? 413 : 400).json({
      ok: false,
      code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
      error: tooLarge ? 'A kérés mérete túl nagy.' : 'Érvénytelen JSON kérésformátum.'
    });
  }

  const cleanTopic = sanitizeTopic(body?.topic);
  if (cleanTopic.length < 2 || cleanTopic.length > 300) {
    return res.status(400).json({
      ok: false,
      code: 'INVALID_TOPIC',
      error: 'A kutatandó téma hossza 2 és 300 karakter között kell legyen.'
    });
  }

  const rawLang = typeof body?.language === 'string' ? body.language.trim().toLowerCase() : 'hu';
  const language = ['hu', 'en', 'auto'].includes(rawLang) ? rawLang : 'hu';

  const rawDepth = typeof body?.depth === 'string' ? body.depth.trim().toLowerCase() : 'detailed';
  const depth = rawDepth === 'pro' || rawDepth === 'deep' ? 'pro' : 'detailed';

  const rawEngine = typeof body?.engine === 'string' ? body.engine.trim().toLowerCase() : 'full';
  const engine = ['full', 'core', 'deep', 'action'].includes(rawEngine) ? rawEngine : 'full';

  const selectedModules = sanitizeSelectedModules(body?.modules);
  const style = sanitizeStyle(body?.style);
  const forceRefresh = Boolean(body?.forceRefresh);

  // Filter modules belonging to this engine call
  const engineModules =
    engine === 'full'
      ? selectedModules
      : selectedModules.filter((id) => MODULE_MAP.get(id)?.engine === engine);

  if (engineModules.length === 0) {
    return res.status(400).json({
      ok: false,
      code: 'EMPTY_ENGINE_MODULES',
      error: `Nincs kijelölt modul a(z) „${engine}” motorhoz.`
    });
  }

  const serverKey = typeof process.env.GEMINI_API_KEY === 'string' ? process.env.GEMINI_API_KEY.trim() : '';
  const clientKey = typeof body?.clientApiKey === 'string' ? body.clientApiKey.trim() : '';
  const usingCustomKey = clientKey.length > 10;
  const activeKey = usingCustomKey ? clientKey : serverKey.length > 10 ? serverKey : '';

  if (!activeKey) {
    return res.status(503).json({
      ok: false,
      code: 'MISSING_SERVER_KEY',
      error: 'A szerveroldali Gemini API kulcs még nincs beállítva a Vercel környezeti változók között.'
    });
  }

  const startedAt = Date.now();
  const sortedModulesKey = engineModules.slice().sort().join(',');
  const cacheKey = `${cleanTopic.toLowerCase()}|${language}|${depth}|${engine}|${sortedModulesKey}|${style.tone}|${style.strictness}|${style.region}`;

  if (!usingCustomKey && !forceRefresh) {
    const cached = getCached(cacheKey);
    if (cached) {
      return res.status(200).json({
        ok: true,
        report: cached.report,
        meta: {
          ...cached.meta,
          cached: true,
          durationMs: Date.now() - startedAt
        }
      });
    }
  }

  if (!usingCustomKey) {
    const rate = checkRateLimit(getClientIp(req), engine);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: `Túl sok kérés érkezett erről a címről. Kérjük, várj kb. ${Math.ceil(rate.retryAfterSec / 60)} percet, vagy használj saját Gemini API kulcsot a Beállításokban.`
      });
    }
  }

  const deadlineMs = startedAt + TOTAL_BUDGET_MS;

  // Use shared prefetchedEvidence from /api/evidence if passed, else gather live evidence directly
  const prefetched = sanitizePrefetchedEvidence(body?.prefetchedEvidence);
  let liveEvidenceSources = prefetched;
  let liveProviders = [...new Set(prefetched.map((s) => s.provider).filter(Boolean))];

  if (liveEvidenceSources.length === 0 && (engine === 'full' || engine === 'core' || body?.prefetchedEvidence === undefined)) {
    const modSet = new Set(selectedModules);
    const includeScientific = modSet.has('scientificSources') || !modSet.has('encyclopedicSources');
    const includeEncyclopedic = modSet.has('encyclopedicSources') || !modSet.has('scientificSources');
    const gathered = await gatherLiveEvidence(cleanTopic, language, {
      includeScientific,
      includeEncyclopedic
    });
    liveEvidenceSources = gathered.sources;
    liveProviders = gathered.providers;
  }

  const prompt = buildEnginePrompt({
    topic: cleanTopic,
    language,
    depth,
    engine,
    selectedModules,
    style,
    liveEvidenceSources
  });

  try {
    const outcome = await executeGeminiChain({
      apiKey: activeKey,
      prompt,
      depth,
      engine,
      hasEnoughLiveEvidence: liveEvidenceSources.length >= 3,
      deadlineMs
    });

    const geminiGrounding = outcome.grounded
      ? extractGeminiGroundingData(outcome.rawResponse, language)
      : { groundedSources: [], groundedVideos: [], webSearchQueries: [] };

    const combinedGroundedSources = [...liveEvidenceSources, ...geminiGrounding.groundedSources];
    const groundingProviders = [...liveProviders];
    if (geminiGrounding.groundedSources.length > 0 && !groundingProviders.includes('Web')) {
      groundingProviders.push('Web');
    }

    const normalizedReport = normalizeEngineOutput(outcome.parsedJson, {
      topic: cleanTopic,
      language,
      depth,
      engine,
      selectedModules,
      grounding: {
        groundedSources: combinedGroundedSources,
        groundedVideos: geminiGrounding.groundedVideos
      }
    });

    const verifiedSourceCount = Array.isArray(normalizedReport.sources)
      ? normalizedReport.sources.filter((s) => s.verified).length
      : liveEvidenceSources.length;

    const meta = {
      engine,
      activeModules: engineModules,
      style,
      modelUsed: outcome.modelUsed,
      grounded: verifiedSourceCount > 0 || geminiGrounding.webSearchQueries.length > 0,
      groundedSourceCount: verifiedSourceCount,
      groundingProviders,
      webSearchQueries: geminiGrounding.webSearchQueries,
      cached: false,
      depth,
      durationMs: Date.now() - startedAt,
      generatedAt: new Date().toISOString()
    };

    if (!usingCustomKey) {
      setCached(cacheKey, { report: normalizedReport, meta });
    }

    return res.status(200).json({
      ok: true,
      report: normalizedReport,
      meta
    });
  } catch (err) {
    if (err instanceof UpstreamError && err.authFailure) {
      return res.status(err.status).json({
        ok: false,
        code: err.code,
        error: err.message
      });
    }

    const finalStatus = err?.status === 429 ? 429 : err?.status === 504 ? 504 : 502;
    const finalCode = err?.code || 'ALL_TIERS_FAILED';
    const finalMsg =
      finalStatus === 429
        ? 'Az AI szolgáltató jelenleg túlterhelt (túl sok kérés). Kérjük, próbáld meg újra fél perc múlva.'
        : finalStatus === 504
          ? 'A kutatás időtúllépés miatt megszakadt. Próbáld meg újra, vagy válassz kevesebb modult.'
          : 'Az AI szerver jelenleg nem tudta összeállítani az elemzést. Kérjük, próbáld meg újra.';

    return res.status(finalStatus).json({
      ok: false,
      code: finalCode,
      error: finalMsg
    });
  }
}
