/**
 * Gemini REST Client, JSON Repair, Grounding Metadata Extractor & Circuit Breaker
 * Pure Node 20+ ESM, zero external dependencies.
 */

import { deriveCleanDomain, extractYouTubeId, isValidHttpUrl } from './grounding.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const GROUNDING_COOLDOWN_MS = 15 * 60 * 1000;

let geminiSearchCooldownUntil = 0;

export class UpstreamError extends Error {
  constructor(
    message,
    { status = 502, code = 'UPSTREAM_ERROR', retryable = false, authFailure = false, rateLimited = false } = {}
  ) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.authFailure = authFailure;
    this.rateLimited = rateLimited;
  }
}

export function safeParseJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Empty AI text response.');
  }
  let cleaned = rawText.trim();

  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Response does not contain a valid JSON object.');
  }
  cleaned = cleaned.slice(firstBrace, lastBrace + 1);

  try {
    return JSON.parse(cleaned);
  } catch {
    const repaired = cleaned
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    return JSON.parse(repaired);
  }
}

export function extractGeminiGroundingData(geminiResponse, language) {
  const gm = geminiResponse?.candidates?.[0]?.groundingMetadata;
  const chunks = Array.isArray(gm?.groundingChunks) ? gm.groundingChunks : [];
  const rawQueries = Array.isArray(gm?.webSearchQueries) ? gm.webSearchQueries : [];
  const webSearchQueries = rawQueries
    .filter((q) => typeof q === 'string' && q.trim())
    .map((q) => q.trim())
    .slice(0, 5);

  const isEn = language === 'en';
  const seenUris = new Set();
  const seenTitles = new Set();
  const groundedSources = [];
  const groundedVideos = [];
  const seenVideoUrls = new Set();

  for (const chunk of chunks) {
    const web = chunk?.web;
    if (!web || !isValidHttpUrl(web.uri)) continue;

    const uri = web.uri.trim();
    const rawTitle = typeof web.title === 'string' && web.title.trim() ? web.title.trim() : '';
    const domain = deriveCleanDomain(uri, rawTitle);
    const title = rawTitle || domain || 'Web Source';
    const combined = (uri + ' ' + rawTitle).toLowerCase();

    const ytId = extractYouTubeId(uri);
    const isRealTikTok = /tiktok\.com\/@[^/]+\/video\/\d+/i.test(uri);

    if (ytId && !seenVideoUrls.has('yt:' + ytId)) {
      seenVideoUrls.add('yt:' + ytId);
      groundedVideos.push({
        platform: 'youtube',
        title,
        creatorOrAngle: isEn ? 'Verified YouTube Video' : 'Ellenőrzött YouTube-videó',
        creatorStyle: isEn ? 'Verified YouTube Video' : 'Ellenőrzött YouTube-videó',
        description: isEn
          ? 'Verified YouTube video discovered directly via live web search grounding.'
          : 'Valós idejű webes kereséssel talált, közvetlenül lejátszható YouTube-videó.',
        searchQuery: title,
        url: `https://www.youtube.com/watch?v=${ytId}`,
        verified: true,
        youtubeId: ytId,
        tags: ['youtube', isEn ? 'verified' : 'ellenőrzött']
      });
    } else if (isRealTikTok && !seenVideoUrls.has('tt:' + uri.toLowerCase())) {
      seenVideoUrls.add('tt:' + uri.toLowerCase());
      groundedVideos.push({
        platform: 'tiktok',
        title,
        creatorOrAngle: isEn ? 'Verified TikTok Clip' : 'Ellenőrzött TikTok-videó',
        creatorStyle: isEn ? 'Verified TikTok Clip' : 'Ellenőrzött TikTok-videó',
        description: isEn
          ? 'Verified TikTok clip discovered directly via live web search grounding.'
          : 'Valós idejű webes kereséssel azonosított TikTok-videó.',
        searchQuery: title,
        url: uri,
        verified: true,
        tags: ['tiktok', isEn ? 'verified' : 'ellenőrzött']
      });
    }

    const normUri = uri.toLowerCase();
    const normTitle = title.toLowerCase();
    if (seenUris.has(normUri) || (rawTitle && seenTitles.has(normTitle))) continue;
    seenUris.add(normUri);
    if (rawTitle) seenTitles.add(normTitle);

    let urlType = 'web';
    let category = isEn ? 'Grounded Web Source' : 'Ellenőrzött élő forrás';
    if (combined.includes('pubmed') || combined.includes('ncbi.nlm.nih.gov')) {
      urlType = 'pubmed';
      category = 'Tudományos / PubMed';
    } else if (combined.includes('scholar.google')) {
      urlType = 'scholar';
      category = 'Google Scholar';
    } else if (combined.includes('wikipedia.org')) {
      urlType = 'wikipedia';
      category = 'Wikipedia';
    } else if (combined.includes('reddit.com')) {
      urlType = 'reddit';
      category = 'Közösségi / Reddit';
    }

    groundedSources.push({
      title,
      publication: domain,
      publisher: domain,
      domain,
      year: null,
      citations: null,
      provider: 'Web',
      category,
      whyCredible: isEn
        ? 'Live web citation verified via Google Search grounding during synthesis.'
        : 'Valós idejű Google-kereséssel azonosított élő webes hivatkozás.',
      summary: isEn
        ? `Direct web reference (${domain}) supporting the evidence synthesis.`
        : `Közvetlen élő webes forrás (${domain}) a kutatási elemzés alátámasztásához.`,
      urlType,
      url: uri,
      verified: true,
      searchQuery: rawTitle || domain
    });

    if (groundedSources.length >= 6) break;
  }

  return { groundedSources, groundedVideos, webSearchQueries };
}

export async function callGeminiAttempt({
  apiKey,
  model,
  prompt,
  useGoogleSearch,
  jsonMode,
  tierTimeoutMs,
  deadlineMs,
  maxOutputTokens = 6144
}) {
  const url = `${GEMINI_BASE_URL}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig = {
    temperature: jsonMode ? 0.35 : 0.3,
    maxOutputTokens
  };
  if (jsonMode && !useGoogleSearch) {
    generationConfig.responseMimeType = 'application/json';
  }

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig
  };
  if (useGoogleSearch) {
    payload.tools = [{ google_search: {} }];
  }

  const maxAttempts = 2;
  let lastError = null;

  for (let tryIdx = 0; tryIdx < maxAttempts; tryIdx++) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs < 3500) {
      throw new UpstreamError('Időtúllépés: a kutatás túllépte a szerver időkeretét.', {
        status: 504,
        code: 'UPSTREAM_TIMEOUT',
        retryable: false
      });
    }

    const timeoutMs = Math.min(tierTimeoutMs, remainingMs - 500);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!resp.ok) {
        let upstreamMsg = `HTTP ${resp.status}`;
        let upstreamStatus = '';
        try {
          const errJson = await resp.json();
          if (errJson?.error?.message) upstreamMsg = errJson.error.message;
          if (errJson?.error?.status) upstreamStatus = errJson.error.status;
        } catch {
          // Ignore non-JSON error body
        }

        const isAuth =
          resp.status === 401 ||
          resp.status === 403 ||
          (upstreamStatus === 'INVALID_ARGUMENT' && /api key/i.test(upstreamMsg));

        if (isAuth) {
          throw new UpstreamError(
            'A megadott Gemini API kulcs érvénytelen vagy nincs jogosultsága a kéréshez.',
            { status: 401, code: 'INVALID_API_KEY', authFailure: true }
          );
        }

        const isRateLimit = resp.status === 429;
        const isTransient = resp.status === 500 || resp.status === 502 || resp.status === 503;

        if (isTransient && tryIdx === 0 && deadlineMs - Date.now() > 18000) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }

        throw new UpstreamError(
          isRateLimit
            ? 'A Gemini API átmenetileg túlterhelt (429 kvóta/rate limit).'
            : `AI szolgáltatói hiba (${resp.status}): ${upstreamMsg.slice(0, 140)}`,
          {
            status: isRateLimit ? 429 : 502,
            code: isRateLimit ? 'RATE_LIMITED' : 'UPSTREAM_HTTP_ERROR',
            retryable: true,
            rateLimited: isRateLimit
          }
        );
      }

      const data = await resp.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const rawText = parts.map((p) => p?.text || '').join('').trim();
      if (!rawText) {
        throw new UpstreamError('Az AI üres választ küldött.', {
          status: 502,
          code: 'EMPTY_RESPONSE',
          retryable: true
        });
      }

      const parsedJson = safeParseJson(rawText);
      return {
        parsedJson,
        rawResponse: data,
        modelUsed: model,
        grounded: Boolean(useGoogleSearch)
      };
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof UpstreamError) {
        if (err.authFailure) throw err;
        lastError = err;
        continue;
      }

      const isAbort = err?.name === 'AbortError';
      lastError = new UpstreamError(
        isAbort ? 'Az AI válaszidő túllépte a korlátot.' : 'Hálózati vagy JSON-feldolgozási hiba történt.',
        {
          status: isAbort ? 504 : 502,
          code: isAbort ? 'UPSTREAM_TIMEOUT' : 'PARSE_OR_NETWORK_ERROR',
          retryable: true
        }
      );
      if (isAbort) break;
    }
  }

  throw lastError || new UpstreamError('Ismeretlen hiba történt az AI hívás során.');
}

/**
 * Execute 3-tier resilient Gemini fallback chain with grounding circuit breaker.
 */
export async function executeGeminiChain({
  apiKey,
  prompt,
  depth = 'detailed',
  engine = 'full',
  hasEnoughLiveEvidence = false,
  deadlineMs
}) {
  const skipGeminiSearch =
    Date.now() < geminiSearchCooldownUntil ||
    hasEnoughLiveEvidence ||
    depth === 'pro' ||
    engine === 'deep' ||
    engine === 'action';

  const maxOutputTokens = engine === 'full' ? (depth === 'pro' ? 8192 : 6144) : 5120;
  const primaryTimeout = engine === 'full' && depth === 'pro' ? 40000 : 32000;

  const tiers = [];
  if (!skipGeminiSearch) {
    tiers.push({ model: 'gemini-3.5-flash-lite', useGoogleSearch: true, jsonMode: false, timeoutMs: 16000 });
  }
  tiers.push(
    { model: 'gemini-3.5-flash-lite', useGoogleSearch: false, jsonMode: true, timeoutMs: primaryTimeout },
    { model: 'gemini-3-flash-preview', useGoogleSearch: false, jsonMode: true, timeoutMs: 24000 }
  );

  let lastErr = null;
  for (const tier of tiers) {
    if (deadlineMs - Date.now() < 4000) break;
    try {
      return await callGeminiAttempt({
        apiKey,
        model: tier.model,
        prompt,
        useGoogleSearch: tier.useGoogleSearch,
        jsonMode: tier.jsonMode,
        tierTimeoutMs: tier.timeoutMs,
        deadlineMs,
        maxOutputTokens
      });
    } catch (err) {
      const safeErrMsg = String(err?.message || 'Unknown error').replace(/key=[^&\s]+/gi, 'key=***');
      console.error(`[TudasTer][engine:${engine}][tier:${tier.model}]`, err?.code || 'ERR', safeErrMsg);

      if (tier.useGoogleSearch && (err?.rateLimited || err?.code === 'RATE_LIMITED')) {
        geminiSearchCooldownUntil = Date.now() + GROUNDING_COOLDOWN_MS;
      }

      if (err instanceof UpstreamError && err.authFailure) {
        throw err;
      }
      lastErr = err;
    }
  }

  throw lastErr || new UpstreamError('Az AI szerver jelenleg nem tudta összeállítani az elemzést.');
}
