/**
 * POST /api/research
 * TudásTér AI — Deep Research Engine v3 (Live Scientific Grounding + Cache + Circuit Breaker)
 * Zero-dependency Vercel Serverless Function (Node 20+ ESM + native fetch)
 * Grounding providers: OpenAlex + PubMed (NCBI E-utilities) + Wikipedia + optional Gemini Search
 */

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const TOTAL_BUDGET_MS = 57000;
const EVIDENCE_BUDGET_MS = 3500;
const GROUNDING_COOLDOWN_MS = 15 * 60 * 1000;
const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 40;
const POLITE_USER_AGENT = 'TudasTerAI/1.0 (https://tudastarai-lac.vercel.app)';

// Sliding-window in-memory rate limiter (12 requests per 10 minutes per IP for server-key requests)
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 12;
const ipRequestLog = new Map();

// In-memory response cache & Gemini Search grounding circuit breaker
const reportCache = new Map();
let geminiSearchCooldownUntil = 0;

class UpstreamError extends Error {
  constructor(message, { status = 502, code = 'UPSTREAM_ERROR', retryable = false, authFailure = false, rateLimited = false } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.authFailure = authFailure;
    this.rateLimited = rateLimited;
  }
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip) {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (ipRequestLog.size > 500) {
    for (const [k, timestamps] of ipRequestLog.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) ipRequestLog.delete(k);
      else ipRequestLog.set(k, fresh);
    }
  }

  const existing = (ipRequestLog.get(ip) || []).filter((t) => t > cutoff);
  if (existing.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = existing[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    ipRequestLog.set(ip, existing);
    return { allowed: false, retryAfterSec };
  }

  existing.push(now);
  ipRequestLog.set(ip, existing);
  return { allowed: true, retryAfterSec: 0 };
}

function getCachedReport(cacheKey) {
  const entry = reportCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    reportCache.delete(cacheKey);
    return null;
  }
  return entry;
}

function setCachedReport(cacheKey, payload) {
  if (reportCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = reportCache.keys().next().value;
    if (oldestKey !== undefined) reportCache.delete(oldestKey);
  }
  reportCache.set(cacheKey, {
    ...payload,
    expiresAt: Date.now() + CACHE_TTL_MS
  });
}

/**
 * Safely read and parse JSON body from Vercel pre-parsed req.body or raw request stream.
 */
async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return req.body;
    }
    const str = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    if (Buffer.byteLength(str, 'utf8') > 64 * 1024) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    if (!str.trim()) return {};
    return JSON.parse(str);
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 64 * 1024) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function sanitizeTopic(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clampPercent(val, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function isValidHttpUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed);
}

function extractYouTubeId(url) {
  if (typeof url !== 'string') return null;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})(?:[?&#/]|$)/i
  ];
  for (const re of patterns) {
    const m = url.match(re);
    if (m && m[1] && /^[A-Za-z0-9_-]{11}$/.test(m[1])) {
      return m[1];
    }
  }
  return null;
}

function deriveCleanDomain(uri, title) {
  let host = '';
  try {
    host = new URL(uri).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    host = '';
  }

  if (!host || host.includes('vertexaisearch.cloud.google.com')) {
    const t = String(title || '').trim();
    const domainMatch = t.match(/\b([a-z0-9-]+(?:\.[a-z0-9-]+)+)\b/i);
    if (domainMatch && !domainMatch[1].toLowerCase().includes('vertexaisearch')) {
      return domainMatch[1].toLowerCase();
    }
    if (t && t.length <= 42) return t;
    return 'web-source';
  }

  return host;
}

function stripHtmlTags(str) {
  return String(str || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJsonWithTimeout(url, timeoutMs, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(400, timeoutMs));
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': POLITE_USER_AGENT,
        ...headers
      },
      signal: controller.signal
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Drop internet slang modifiers so academic APIs (OpenAlex/PubMed) find real peer-reviewed literature.
 */
function buildCleanedAcademicQuery(topic) {
  const slangStopWords = new Set([
    'ascending',
    'ascend',
    'looksmax',
    'looksmaxxing',
    'softmaxxing',
    'hardmaxxing',
    'squintmaxxing',
    'hack',
    'hacks',
    'tiktok',
    'viral',
    'trend',
    'trends',
    'tips',
    'glow',
    'glowup',
    'guide',
    'tenyek',
    'tények',
    'mitoszok',
    'mítoszok'
  ]);

  const tokens = sanitizeTopic(topic)
    .split(/\s+/)
    .filter((w) => w.length > 1 && !slangStopWords.has(w.toLowerCase().replace(/[^a-záéíóöőúüű0-9-]/gi, '')));

  if (tokens.length === 0) return '';
  const base = tokens.join(' ');
  if (/^eye area$/i.test(base)) {
    return 'periorbital eye area aesthetics';
  }
  return base;
}

/**
 * 1) OpenAlex Academic Works API (free, no key)
 */
async function fetchOpenAlexSources(query, timeoutMs, isEn) {
  const url =
    `https://api.openalex.org/works?search=${encodeURIComponent(query)}` +
    '&per-page=4&sort=relevance_score:desc&select=id,doi,title,publication_year,cited_by_count,primary_location,open_access';
  const data = await fetchJsonWithTimeout(url, timeoutMs);
  const works = Array.isArray(data?.results) ? data.results : [];

  const results = [];
  for (const w of works) {
    const title = typeof w?.title === 'string' ? w.title.trim() : '';
    if (!title) continue;

    let workUrl = w?.open_access?.oa_url || w?.primary_location?.landing_page_url || w?.doi || '';
    if (workUrl && !/^https?:\/\//i.test(workUrl)) {
      workUrl = workUrl.startsWith('10.') ? `https://doi.org/${workUrl}` : '';
    }
    if (!isValidHttpUrl(workUrl) && isValidHttpUrl(w?.id)) {
      workUrl = w.id;
    }
    if (!isValidHttpUrl(workUrl)) continue;

    const year = Number.isFinite(Number(w?.publication_year)) ? Number(w.publication_year) : null;
    const citations = Number.isFinite(Number(w?.cited_by_count)) ? Number(w.cited_by_count) : null;
    const publisher = String(w?.primary_location?.source?.display_name || 'OpenAlex').trim();
    const domain = deriveCleanDomain(workUrl, publisher);

    results.push({
      title,
      publication: publisher,
      publisher,
      domain,
      year,
      citations,
      provider: 'OpenAlex',
      category: 'Akadémiai / OpenAlex',
      whyCredible: isEn
        ? `Indexed peer-reviewed academic work${year ? ` (${year})` : ''}${citations ? ` with ${citations} citations` : ''}.`
        : `Valós, OpenAlex-ben indexelt tudományos publikáció${year ? ` (${year})` : ''}${citations ? `, ${citations} hivatkozással` : ''}.`,
      summary: isEn
        ? `Published in ${publisher}${year ? ` (${year})` : ''}. Direct academic reference retrieved live.`
        : `Megjelenés: ${publisher}${year ? ` (${year})` : ''}. Élő adatbázis-lekérdezéssel azonosított szakirodalmi forrás.`,
      urlType: 'web',
      url: workUrl.trim(),
      verified: true,
      searchQuery: title
    });
  }
  return results;
}

/**
 * 2) PubMed / NCBI E-utilities API (free, no key)
 */
async function fetchPubMedSources(query, timeoutMs, isEn) {
  const started = Date.now();
  const searchUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}` +
    '&retmax=3&sort=relevance&retmode=json';
  const searchData = await fetchJsonWithTimeout(searchUrl, Math.min(1300, timeoutMs));
  const ids = Array.isArray(searchData?.esearchresult?.idlist) ? searchData.esearchresult.idlist.slice(0, 3) : [];
  if (ids.length === 0) return [];

  const remaining = timeoutMs - (Date.now() - started);
  if (remaining < 400) return [];

  const summaryUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${encodeURIComponent(ids.join(','))}&retmode=json`;
  const summaryData = await fetchJsonWithTimeout(summaryUrl, remaining);
  const resultMap = summaryData?.result;
  if (!resultMap || typeof resultMap !== 'object') return [];

  const results = [];
  for (const pmid of ids) {
    const item = resultMap[pmid];
    if (!item || typeof item !== 'object') continue;
    const rawTitle = typeof item.title === 'string' ? stripHtmlTags(item.title).replace(/\.$/, '').trim() : '';
    if (!rawTitle) continue;

    const yearMatch = String(item.pubdate || item.epubdate || '').match(/\b(19|20)\d{2}\b/);
    const year = yearMatch ? Number(yearMatch[0]) : null;
    const publisher = String(item.fulljournalname || item.source || 'PubMed / NIH').trim();
    const url = `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(pmid)}/`;

    results.push({
      title: rawTitle,
      publication: publisher,
      publisher,
      domain: 'pubmed.ncbi.nlm.nih.gov',
      year,
      citations: null,
      provider: 'PubMed',
      category: 'Tudományos / PubMed',
      whyCredible: isEn
        ? `Peer-reviewed biomedical record indexed in PubMed/NIH (PMID: ${pmid}${year ? `, ${year}` : ''}).`
        : `Lektorált orvos- és élettudományi publikáció a PubMed/NIH adatbázisban (PMID: ${pmid}${year ? `, ${year}` : ''}).`,
      summary: isEn
        ? `Journal: ${publisher}${year ? ` (${year})` : ''}. Direct PubMed abstract and citation link.`
        : `Folyóirat: ${publisher}${year ? ` (${year})` : ''}. Közvetlen PubMed-rekord az élő kutatási lekérdezésből.`,
      urlType: 'pubmed',
      url,
      verified: true,
      searchQuery: rawTitle
    });
  }
  return results;
}

/**
 * 3) Wikipedia MediaWiki Search API (free, no key)
 */
async function fetchWikipediaSources(query, langCode, limit, timeoutMs, isEn) {
  const url =
    `https://${langCode}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
    `&srlimit=${limit}&utf8=1&format=json`;
  const data = await fetchJsonWithTimeout(url, timeoutMs);
  const items = Array.isArray(data?.query?.search) ? data.query.search : [];

  const results = [];
  for (const item of items) {
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    if (!title) continue;
    const snippet = stripHtmlTags(item?.snippet || '');
    const pageUrl = `https://${langCode}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
    const publisher = `Wikipedia (${langCode.toUpperCase()})`;

    results.push({
      title,
      publication: publisher,
      publisher,
      domain: `${langCode}.wikipedia.org`,
      year: null,
      citations: null,
      provider: 'Wikipedia',
      category: 'Enciklopédia / Wikipedia',
      whyCredible: isEn
        ? 'Live encyclopedic overview retrieved from Wikipedia with cited references.'
        : 'Élő enciklopédikus összefoglaló és fogalmi háttér a Wikipédiáról.',
      summary: snippet
        ? `${snippet.slice(0, 210)}${snippet.length > 210 ? '...' : ''}`
        : isEn
          ? `Encyclopedic reference article on ${title}.`
          : `Enciklopédikus összefoglaló szócikk: ${title}.`,
      urlType: 'wikipedia',
      url: pageUrl,
      verified: true,
      searchQuery: title
    });
  }
  return results;
}

/**
 * Run parallel keyless Live Evidence Grounding (OpenAlex + PubMed + Wikipedia) within <= 3.5s budget.
 */
async function gatherLiveEvidence(topic, language) {
  const started = Date.now();
  const deadline = started + EVIDENCE_BUDGET_MS;
  const isEn = language === 'en';
  const pass1Timeout = 2000;

  const cleanedQuery = buildCleanedAcademicQuery(topic);
  const academicQuery =
    cleanedQuery && cleanedQuery.toLowerCase() !== topic.toLowerCase()
      ? cleanedQuery
      : topic;

  const tasks = [
    fetchOpenAlexSources(academicQuery, pass1Timeout, isEn),
    fetchPubMedSources(academicQuery, pass1Timeout, isEn),
    fetchWikipediaSources(topic, 'en', 2, pass1Timeout, isEn)
  ];
  if (language === 'hu') {
    tasks.push(fetchWikipediaSources(topic, 'hu', 1, pass1Timeout, isEn));
  }

  const settled = await Promise.allSettled(tasks);
  let openAlex = settled[0]?.status === 'fulfilled' ? settled[0].value : [];
  let pubMed = settled[1]?.status === 'fulfilled' ? settled[1].value : [];
  const wikiEn = settled[2]?.status === 'fulfilled' ? settled[2].value : [];
  const wikiHu = settled[3]?.status === 'fulfilled' ? settled[3].value : [];

  // Fallback query if Pass 1 academic queries returned 0 hits
  const wordCount = topic.split(/\s+/).filter(Boolean).length;
  const remaining = deadline - Date.now();
  if (openAlex.length === 0 && pubMed.length === 0 && wordCount >= 2 && remaining > 750) {
    const fallbackQuery = academicQuery !== topic ? topic : cleanedQuery;
    if (fallbackQuery && fallbackQuery.toLowerCase() !== academicQuery.toLowerCase()) {
      const pass2Timeout = Math.min(1400, remaining - 50);
      const retrySettled = await Promise.allSettled([
        fetchOpenAlexSources(fallbackQuery, pass2Timeout, isEn),
        fetchPubMedSources(fallbackQuery, pass2Timeout, isEn),
        wikiEn.length === 0 ? fetchWikipediaSources(fallbackQuery, 'en', 2, pass2Timeout, isEn) : Promise.resolve([])
      ]);
      if (retrySettled[0]?.status === 'fulfilled') openAlex = retrySettled[0].value;
      if (retrySettled[1]?.status === 'fulfilled') pubMed = retrySettled[1].value;
      if (retrySettled[2]?.status === 'fulfilled' && retrySettled[2].value.length > 0) {
        wikiEn.push(...retrySettled[2].value);
      }
    }
  }

  // Interleave PubMed & OpenAlex first, then Wikipedia
  const combined = [];
  const maxSci = Math.max(pubMed.length, openAlex.length);
  for (let i = 0; i < maxSci; i++) {
    if (pubMed[i]) combined.push(pubMed[i]);
    if (openAlex[i]) combined.push(openAlex[i]);
  }
  combined.push(...wikiHu, ...wikiEn);

  // Deduplicate by URL and normalized title
  const deduped = [];
  const seen = new Set();
  for (const src of combined) {
    const uKey = 'u:' + src.url.toLowerCase();
    const tKey = 't:' + src.title.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seen.has(uKey) || seen.has(tKey)) continue;
    seen.add(uKey);
    seen.add(tKey);
    deduped.push(src);
    if (deduped.length >= 8) break;
  }

  const providers = [...new Set(deduped.map((s) => s.provider).filter(Boolean))];
  return {
    sources: deduped,
    providers,
    durationMs: Date.now() - started
  };
}

/**
 * Strip markdown fences, extract outermost JSON object, repair common syntax quirks, and parse.
 */
function safeParseJson(rawText) {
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

/**
 * Build Deep Research prompt enriched with live retrieved academic/web evidence.
 */
function buildResearchPrompt(topic, language, depth, liveEvidenceSources = []) {
  let langRule =
    'Write ALL human-readable text in natural, eloquent, publication-grade HUNGARIAN (Magyar), even if the topic is in English or another language (keep well-known international scientific/technical terms in parentheses where helpful).';
  if (language === 'en') {
    langRule = 'Write ALL human-readable text in clear, authoritative, publication-grade ENGLISH.';
  } else if (language === 'auto') {
    langRule = 'Detect the primary language of the topic and write ALL human-readable text in that exact language.';
  }

  const depthRule =
    depth === 'pro'
      ? 'DEEP PRO MODE: Deliver an exhaustive, expert-grade synthesis with rich biological/technical mechanisms: 6 deepDiveChapters (each with 2-3 dense, high-signal paragraphs + 2-3 highlights), 6-7 impactFactors, 4 chronological roadmap phases, 5 factVsMyth cards, 8 videos (4 tiktok, 4 youtube), 6 authoritative sources, 4-5 crisp tldr bullets, and 4-5 followUpTopics. Keep prose dense and insight-rich without repetitive padding.'
      : 'DETAILED MODE: Deliver thorough, high-signal analysis (zero generic fluff): 4-5 deepDiveChapters (each with 2-3 rich paragraphs + 2 highlights), 5-6 impactFactors, 3 roadmap phases, 4-5 factVsMyth cards, 6 videos (3 tiktok, 3 youtube), 5-6 authoritative sources, 3-5 crisp tldr bullets, and 4-5 followUpTopics.';

  const evidenceBlock =
    liveEvidenceSources.length > 0
      ? `\n<LIVE_EVIDENCE>\nIncorporate and reference these real retrieved studies/articles where relevant (do NOT fabricate study claims beyond what is established):\n` +
        liveEvidenceSources
          .slice(0, 6)
          .map(
            (s, i) =>
              `[${i + 1}] (${s.provider}${s.year ? `, ${s.year}` : ''}${s.citations ? `, ${s.citations} citations` : ''}) "${s.title}" — ${s.publisher} | ${s.summary}`
          )
          .join('\n') +
        '\n</LIVE_EVIDENCE>\n'
      : '';

  return `You are TudásTér AI (Deep Research Engine v3), an elite science communicator, evidence-synthesis researcher, and infographic designer.
Analyze the following topic with exceptional rigor, clarity, and objectivity: "${topic}"
${evidenceBlock}
RESEARCH & GROUNDING MANDATE:
1. ${langRule}
2. ${depthRule}
3. Ground your analysis in peer-reviewed evidence and clearly separate clinical/scientific consensus from TikTok/YouTube/Reddit social-media hype or unsafe trends.
4. "tldr": Provide 3-5 punchy, high-signal executive takeaways summarizing the bottom line immediately.
5. "safetyNote": Populate ONLY if the topic involves health, medical, cosmetic/body modification, nutrition, supplements, finance, or legal risks — give a calm, objective, evidence-based caution. Set strictly to null for neutral topics (history, coding, physics, etc.).
6. "followUpTopics": Provide 4-5 specific, high-value follow-up research queries in the output language.
7. Use **bold** sparingly inside executiveSummary and chapter paragraphs to emphasize key concepts.
8. VIDEOS: Never fabricate fake watch URLs or fake YouTube IDs! Provide exact, angle-specific "searchQuery" strings (e.g., dermatologist critique, clinical breakdown, step-by-step protocol, myth busting) balanced across TikTok and YouTube.
9. SOURCES: Reference genuine scientific journals, PubMed topics, Google Scholar reviews, or reputable portals with "urlType": "pubmed" | "scholar" | "wikipedia" | "reddit" | "web" and an accurate "searchQuery".
10. Return ONLY a single valid JSON object. No markdown fences, no commentary before or after the JSON.

REQUIRED JSON SHAPE:
{
  "topicTitle": "Editorial headline",
  "category": "Short domain label",
  "readingTimeMinutes": 8,
  "verdictBadge": "Short overall verdict (e.g., Vegyes tudományos háttér / Nagy hype)",
  "tldr": ["Takeaway 1", "Takeaway 2", "Takeaway 3"],
  "safetyNote": "Calm evidence-based caution if risk applies, otherwise null",
  "credibility": {
    "scientificBase": 0-100,
    "expertConsensus": 0-100,
    "socialMediaHype": 0-100,
    "note": "2-sentence balanced verdict separating science from hype"
  },
  "executiveSummary": ["Rich paragraph 1", "Rich paragraph 2"],
  "keyMetrics": [
    {
      "label": "Short metric label",
      "value": "Crisp stat (1-3 words)",
      "subtext": "1-2 sentence explanation",
      "accent": "indigo | cyan | emerald | amber | rose",
      "icon": "clock | dna | sparkles | shield | chart | flame"
    }
  ],
  "impactFactors": [
    {
      "name": "Method or factor name",
      "effectiveness": 0-100,
      "evidence": 0-100,
      "riskLevel": "Biztonságos | Mérsékelt | Veszélyes",
      "detail": "1-2 sentence explanation of effectiveness, evidence, and safety"
    }
  ],
  "deepDiveChapters": [
    {
      "number": "01",
      "title": "Chapter heading",
      "subtitle": "Short deck",
      "paragraphs": ["Detailed paragraph 1", "Detailed paragraph 2"],
      "highlights": ["Concrete takeaway bullet 1", "Concrete takeaway bullet 2"],
      "callout": {
        "type": "science | tip | warning",
        "title": "Kulcs tanulság",
        "text": "Punchy actionable or safety insight"
      }
    }
  ],
  "roadmap": [
    {
      "stepNumber": 1,
      "phase": "1–2. hét • Alapok",
      "title": "Phase title",
      "description": "What to focus on in this phase",
      "actions": ["Actionable step 1", "Actionable step 2"]
    }
  ],
  "factVsMyth": [
    {
      "myth": "Popular misconception or viral internet claim",
      "fact": "What evidence actually shows",
      "badge": "Tévhit | Féligazság | Túlzó trend | Veszélyes tévhit"
    }
  ],
  "videos": [
    {
      "platform": "tiktok | youtube",
      "title": "Specific compelling video topic title",
      "creatorOrAngle": "Creator type & format (e.g., Szakorvos • 60 mp)",
      "description": "2 sentences explaining what the user will learn from watching",
      "searchQuery": "Exact high-precision search query for TikTok or YouTube",
      "tags": ["tag1", "tag2", "tag3"]
    }
  ],
  "sources": [
    {
      "title": "Credible paper, guideline, or reference title",
      "publication": "Journal or authoritative organization",
      "category": "Tudományos / PubMed | Google Scholar | Orvosi / Szakmai portál | Közösségi / Reddit",
      "whyCredible": "1 sentence explaining why this source is trustworthy",
      "summary": "1-2 sentences summarizing its findings",
      "urlType": "pubmed | scholar | wikipedia | reddit | web",
      "searchQuery": "Exact search query to locate the source"
    }
  ],
  "followUpTopics": [
    "Specific follow-up research query 1",
    "Specific follow-up research query 2",
    "Specific follow-up research query 3",
    "Specific follow-up research query 4"
  ]
}`;
}

/**
 * Extract grounded sources, verified YouTube/TikTok videos, and webSearchQueries from Gemini groundingMetadata.
 */
function extractGeminiGroundingData(geminiResponse, language) {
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

function buildGuaranteedVideoSearchUrl(platform, searchQuery) {
  const q = encodeURIComponent(searchQuery || '');
  if (platform === 'tiktok') {
    return `https://www.tiktok.com/search?q=${q}`;
  }
  return `https://www.youtube.com/results?search_query=${q}`;
}

/**
 * Deterministic fallback video cards so every report has 6+ rich TikTok & YouTube cards.
 */
function buildFallbackVideos(safeTopic, impactFactors, isEn) {
  const topFactor = impactFactors?.[0]?.name || safeTopic;
  return [
    {
      platform: 'tiktok',
      title: isEn ? `${safeTopic}: Expert Fact Check` : `${safeTopic} — Szakértői tényellenőrzés`,
      creatorOrAngle: isEn ? 'Expert critique • 60 sec' : 'Szakértői kritika • 60 mp',
      description: isEn
        ? `Short specialist breakdowns separating real evidence from viral claims about ${safeTopic}.`
        : `Rövid szakértői videók, amelyek elválasztják a tudományos tényeket a virális állításoktól.`,
      searchQuery: `${safeTopic} expert fact check science`,
      tags: ['fact-check', 'expert', 'tiktok']
    },
    {
      platform: 'youtube',
      title: isEn ? `${safeTopic}: Complete Science Breakdown` : `${safeTopic} — Teljes tudományos elemzés`,
      creatorOrAngle: isEn ? 'Research deep dive • 12 min' : 'Tudományos mélyelemzés • 12 perc',
      description: isEn
        ? `Long-form evidence review covering mechanisms, clinical data, and practical outcomes.`
        : `Átfogó, kutatási adatokkal alátámasztott videós elemzés a működési mechanizmusról.`,
      searchQuery: `${safeTopic} science explained clinical evidence`,
      tags: ['science', 'research', 'youtube']
    },
    {
      platform: 'tiktok',
      title: isEn ? `${topFactor}: What Actually Works?` : `${topFactor} — Mi működik valójában?`,
      creatorOrAngle: isEn ? 'Practical breakdown • 45 sec' : 'Gyakorlati bemutató • 45 mp',
      description: isEn
        ? `Quick visual summary comparing effective methods vs. overrated online hacks.`
        : `Gyors vizuális összehasonlítás a működő módszerekről és a túlzó trendekről.`,
      searchQuery: `${safeTopic} myth vs reality practical guide`,
      tags: ['gyakorlat', 'mítoszok', 'tiktok']
    },
    {
      platform: 'youtube',
      title: isEn ? `${safeTopic}: Step-by-Step Protocol & Risks` : `${safeTopic} — Lépésről lépésre protokoll és kockázatok`,
      creatorOrAngle: isEn ? 'Practical protocol • 10–15 min' : 'Gyakorlati útmutató • 10–15 perc',
      description: isEn
        ? `Detailed walkthrough of safe implementation steps, timelines, and common pitfalls.`
        : `Részletes gyakorlati útmutató a biztonságos alkalmazásról és a kerülendő hibákról.`,
      searchQuery: `${safeTopic} complete guide risks safety protocol`,
      tags: ['protokoll', 'biztonság', 'youtube']
    },
    {
      platform: 'tiktok',
      title: isEn ? `Common Myths About ${safeTopic}` : `Leggyakoribb tévhitek: ${safeTopic}`,
      creatorOrAngle: isEn ? 'Myth busting • 60 sec' : 'Tévhit-oszlatás • 60 mp',
      description: isEn
        ? `Rapid debunking of misleading viral claims circulating on social media.`
        : `A közösségi médiában terjedő félrevezető állítások gyors cáfolata.`,
      searchQuery: `${safeTopic} myths debunked`,
      tags: ['tévhit', 'elemzés', 'tiktok']
    },
    {
      platform: 'youtube',
      title: isEn ? `Systematic Review & Meta-Analysis: ${safeTopic}` : `Klinikai kutatások és tanulmányok: ${safeTopic}`,
      creatorOrAngle: isEn ? 'Literature review • 15 min' : 'Szakirodalmi áttekintés • 15 perc',
      description: isEn
        ? `Objective breakdown of peer-reviewed trials and what future studies still need to confirm.`
        : `Lektorált tanulmányok és szakirodalmi eredmények objektív feldolgozása.`,
      searchQuery: `${safeTopic} systematic review meta analysis explained`,
      tags: ['tanulmányok', 'bizonyíték', 'youtube']
    }
  ];
}

/**
 * Normalize and repair any Gemini report JSON so every field expected by index.html is guaranteed present.
 */
function normalizeReport(rawData, topic, language, grounding = {}, depth = 'detailed') {
  const d = rawData && typeof rawData === 'object' ? rawData : {};
  const safeTopic = sanitizeTopic(d.originalQuery || topic || d.topicTitle) || topic;
  const isEn = language === 'en';
  const groundedSources = Array.isArray(grounding.groundedSources) ? grounding.groundedSources : [];
  const groundedVideos = Array.isArray(grounding.groundedVideos) ? grounding.groundedVideos : [];

  const cred = d.credibility && typeof d.credibility === 'object' ? d.credibility : {};
  const execArr = Array.isArray(d.executiveSummary)
    ? d.executiveSummary.filter(Boolean).map(String)
    : d.executiveSummary
      ? [String(d.executiveSummary)]
      : [
          isEn
            ? `Comprehensive synthesis generated for "${safeTopic}".`
            : `Az összefoglaló sikeresen elkészült a(z) „${safeTopic}” témáról.`
        ];

  let tldr = Array.isArray(d.tldr)
    ? d.tldr.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 5)
    : [];
  if (tldr.length === 0) {
    tldr = execArr.slice(0, 3).map((p) => p.replace(/\*\*/g, '').slice(0, 220));
  }

  let safetyNote = null;
  if (typeof d.safetyNote === 'string') {
    const trimmedSafety = d.safetyNote.trim();
    if (trimmedSafety && !/^(null|none|n\/a|nem releváns|nincs)$/i.test(trimmedSafety)) {
      safetyNote = trimmedSafety;
    }
  }

  let followUpTopics = Array.isArray(d.followUpTopics)
    ? d.followUpTopics.map((t) => sanitizeTopic(String(t || ''))).filter(Boolean).slice(0, 5)
    : [];
  if (followUpTopics.length === 0) {
    followUpTopics = isEn
      ? [
          `${safeTopic} clinical trials`,
          `${safeTopic} long-term safety`,
          `${safeTopic} mechanism of action`,
          `${safeTopic} evidence vs myths`
        ]
      : [
          `${safeTopic} klinikai vizsgálatok`,
          `${safeTopic} hosszú távú biztonságosság`,
          `${safeTopic} működési mechanizmus`,
          `${safeTopic} tények és tévhitek`
        ];
  }

  const defaultMetrics = [
    {
      label: isEn ? 'Analyzed Topic' : 'Elemzett téma',
      value: safeTopic.slice(0, 18),
      subtext: isEn
        ? 'Full AI deep-dive synthesis and cross-source comparison.'
        : 'Teljes körű AI mélyelemzés és összehasonlítás.',
      accent: 'indigo',
      icon: 'sparkles'
    },
    {
      label: isEn ? 'Scientific Backing' : 'Tudományos alap',
      value: clampPercent(cred.scientificBase, 70) + '%',
      subtext: isEn
        ? 'Estimated strength of peer-reviewed literature support.'
        : 'A szakirodalmi alátámasztottság becsült szintje.',
      accent: 'emerald',
      icon: 'shield'
    },
    {
      label: isEn ? 'Social Hype Index' : 'Hype index',
      value: clampPercent(cred.socialMediaHype, 55) + '%',
      subtext: isEn
        ? 'Share of viral exaggeration and social media claims.'
        : 'Közösségi médiás túlzások és virális trendek aránya.',
      accent: 'amber',
      icon: 'flame'
    },
    {
      label: isEn ? 'Reading Time' : 'Olvasási idő',
      value: (Number(d.readingTimeMinutes) || 7) + (isEn ? ' min' : ' perc'),
      subtext: isEn
        ? 'Structured synthesis, infographics, and verified sources.'
        : 'Strukturált összefoglaló, infografika és forráslista.',
      accent: 'cyan',
      icon: 'clock'
    }
  ];

  const rawMetrics = Array.isArray(d.keyMetrics) && d.keyMetrics.length > 0 ? d.keyMetrics : defaultMetrics;
  const keyMetrics = rawMetrics.slice(0, 4).map((m, idx) => ({
    label: String(m?.label || defaultMetrics[idx % 4].label),
    value: String(m?.value || '—'),
    subtext: String(m?.subtext || ''),
    accent: ['indigo', 'cyan', 'emerald', 'amber', 'rose'].includes(m?.accent)
      ? m.accent
      : defaultMetrics[idx % 4].accent,
    icon: ['clock', 'dna', 'sparkles', 'shield', 'chart', 'flame'].includes(m?.icon)
      ? m.icon
      : defaultMetrics[idx % 4].icon
  }));
  while (keyMetrics.length < 4) {
    keyMetrics.push(defaultMetrics[keyMetrics.length]);
  }

  const rawFactors =
    Array.isArray(d.impactFactors) && d.impactFactors.length > 0
      ? d.impactFactors
      : [
          {
            name: isEn ? 'Evidence-based core approaches' : 'Bizonyítékalapú alapmódszerek',
            effectiveness: 82,
            evidence: 88,
            riskLevel: isEn ? 'Safe' : 'Biztonságos',
            detail: isEn
              ? 'The best-supported practical approaches in current literature.'
              : 'A téma tudományosan leginkább alátámasztott gyakorlati elemei.'
          }
        ];

  const impactFactors = rawFactors.map((f) => ({
    name: String(f?.name || (isEn ? 'Factor' : 'Tényező')),
    effectiveness: clampPercent(f?.effectiveness, 60),
    evidence: clampPercent(f?.evidence, 60),
    riskLevel: String(f?.riskLevel || (isEn ? 'Moderate' : 'Mérsékelt')),
    detail: String(f?.detail || '')
  }));

  const rawChapters =
    Array.isArray(d.deepDiveChapters) && d.deepDiveChapters.length > 0
      ? d.deepDiveChapters
      : [
          {
            number: '01',
            title: isEn ? 'Detailed Topic Overview' : 'A téma részletes áttekintése',
            subtitle: isEn ? 'Core concepts and context' : 'Alapfogalmak és összefüggések',
            paragraphs: execArr,
            highlights: [],
            callout: {
              type: 'science',
              title: isEn ? 'Key Takeaway' : 'Kulcs tanulság',
              text: isEn
                ? 'Always separate peer-reviewed evidence from viral trends.'
                : 'Mindig érdemes különválasztani a bizonyított tényeket a népszerű trendektől.'
            }
          }
        ];

  const deepDiveChapters = rawChapters.map((ch, idx) => ({
    number: String(ch?.number || String(idx + 1).padStart(2, '0')),
    title: String(ch?.title || `${idx + 1}. ${isEn ? 'Chapter' : 'Fejezet'}`),
    subtitle: String(ch?.subtitle || ''),
    paragraphs: Array.isArray(ch?.paragraphs)
      ? ch.paragraphs.filter(Boolean).map(String)
      : [String(ch?.paragraphs || '')],
    highlights: Array.isArray(ch?.highlights) ? ch.highlights.filter(Boolean).map(String) : [],
    callout: {
      type: ['science', 'tip', 'warning'].includes(ch?.callout?.type) ? ch.callout.type : 'science',
      title: String(ch?.callout?.title || (isEn ? 'Key Takeaway' : 'Kulcs tanulság')),
      text: String(ch?.callout?.text || '')
    }
  }));

  const rawRoadmap =
    Array.isArray(d.roadmap) && d.roadmap.length > 0
      ? d.roadmap
      : [
          {
            stepNumber: 1,
            phase: isEn ? 'Phase 1 • Foundations' : '1. szakasz • Alapok',
            title: isEn ? 'Orientation and evidence check' : 'Tájékozódás és alapok lefektetése',
            description: isEn
              ? 'Start with the safest, highest-evidence steps.'
              : 'Kezdj a legbiztonságosabb, legjobban bizonyított lépésekkel.',
            actions: [
              isEn ? 'Verify claims against primary scientific sources.' : 'Ellenőrizd a megbízható szakmai forrásokat.',
              isEn ? 'Avoid extreme or unproven shortcuts.' : 'Kerüld a szélsőséges, nem bizonyított módszereket.'
            ]
          }
        ];

  const roadmap = rawRoadmap.map((r, idx) => ({
    stepNumber: Number(r?.stepNumber) || idx + 1,
    phase: String(r?.phase || `${idx + 1}. ${isEn ? 'Phase' : 'szakasz'}`),
    title: String(r?.title || `${isEn ? 'Step' : 'Lépés'} ${idx + 1}`),
    description: String(r?.description || ''),
    actions: Array.isArray(r?.actions) ? r.actions.filter(Boolean).map(String) : []
  }));

  const rawMyths =
    Array.isArray(d.factVsMyth) && d.factVsMyth.length > 0
      ? d.factVsMyth
      : [
          {
            myth: isEn
              ? 'Viral online shortcuts work instantaneously without risks.'
              : 'Az internetes gyors megoldások azonnal, kockázat nélkül működnek.',
            fact: isEn
              ? 'Sustainable outcomes almost always rely on consistent, evidence-based fundamentals.'
              : 'A valódi, fenntartható eredmények mögött szinte mindig következetes, bizonyítékalapú folyamat áll.',
            badge: isEn ? 'Myth' : 'Tévhit'
          }
        ];

  const factVsMyth = rawMyths.map((m) => ({
    myth: String(m?.myth || ''),
    fact: String(m?.fact || ''),
    badge: String(m?.badge || (isEn ? 'Myth' : 'Tévhit'))
  }));

  // Videos: guarantee minimum floor (6 for detailed, 6-8 for pro) using deterministic fallbacks if needed
  const targetMinVideos = depth === 'pro' ? 6 : 6;
  const aiVideoInputs = Array.isArray(d.videos) ? d.videos : [];
  const fallbackPool = buildFallbackVideos(safeTopic, impactFactors, isEn);

  const mapAiVideo = (v) => {
    const platform = String(v?.platform || '').toLowerCase() === 'tiktok' ? 'tiktok' : 'youtube';
    const searchQuery = String(v?.searchQuery || v?.title || safeTopic).trim();
    const angle = String(v?.creatorOrAngle || v?.creatorStyle || (isEn ? 'Recommended video' : 'Ajánlott tartalom'));
    return {
      platform,
      title: String(v?.title || safeTopic),
      creatorOrAngle: angle,
      creatorStyle: angle,
      description: String(v?.description || ''),
      searchQuery,
      url: buildGuaranteedVideoSearchUrl(platform, searchQuery),
      verified: false,
      tags: Array.isArray(v?.tags) ? v.tags.slice(0, 4).map(String) : []
    };
  };

  const videos = [];
  const seenVideoKeys = new Set();

  const pushVideoUnique = (vid) => {
    const key = vid.youtubeId
      ? `yt:${vid.youtubeId}`
      : vid.verified
        ? `url:${vid.url.toLowerCase()}`
        : `s:${vid.platform}:${vid.title.toLowerCase().trim()}`;
    if (seenVideoKeys.has(key)) return;
    seenVideoKeys.add(key);
    videos.push(vid);
  };

  for (const gv of groundedVideos) pushVideoUnique(gv);
  for (const av of aiVideoInputs) pushVideoUnique(mapAiVideo(av));
  for (const fv of fallbackPool) {
    if (videos.length >= targetMinVideos) break;
    pushVideoUnique(mapAiVideo(fv));
  }

  // Sources: prioritize verified live grounded sources first, then AI sources + guaranteed research hubs
  const aiSources = Array.isArray(d.sources)
    ? d.sources.map((s) => {
        const urlType = String(s?.urlType || 'web').toLowerCase();
        const domain =
          urlType === 'pubmed'
            ? 'pubmed.ncbi.nlm.nih.gov'
            : urlType === 'scholar'
              ? 'scholar.google.com'
              : urlType === 'wikipedia'
                ? 'en.wikipedia.org'
                : urlType === 'reddit'
                  ? 'reddit.com'
                  : String(s?.publication || 'scholar / web');
        return {
          title: String(s?.title || (isEn ? 'Reference Source' : 'Szakmai forrás')),
          publication: String(s?.publication || (isEn ? 'Research Database' : 'Kutatási adatbázis')),
          publisher: String(s?.publication || (isEn ? 'Research Database' : 'Kutatási adatbázis')),
          domain,
          year: null,
          citations: null,
          provider: undefined,
          category: String(s?.category || (isEn ? 'Research Hub' : 'Kutatási forrás')),
          whyCredible: String(
            s?.whyCredible ||
              (isEn ? 'Verifiable, authoritative reference source.' : 'Megbízható, ellenőrizhető szakmai forrás.')
          ),
          summary: String(s?.summary || ''),
          urlType,
          verified: false,
          searchQuery: String(s?.searchQuery || s?.title || safeTopic)
        };
      })
    : [];

  const mergedSources = [];
  const seenSourceKeys = new Set();

  const pushSourceIfUnique = (src) => {
    const titleKey = (src.title || '').toLowerCase().replace(/[^a-z0-9áéíóöőúüű]+/gi, ' ').trim();
    const urlKey = src.url ? src.url.toLowerCase().trim() : '';
    if (!titleKey && !urlKey) return;
    if ((urlKey && seenSourceKeys.has('u:' + urlKey)) || (titleKey && seenSourceKeys.has('t:' + titleKey))) {
      return;
    }
    if (urlKey) seenSourceKeys.add('u:' + urlKey);
    if (titleKey) seenSourceKeys.add('t:' + titleKey);
    mergedSources.push(src);
  };

  for (const gs of groundedSources) pushSourceIfUnique(gs);
  for (const as of aiSources) {
    if (mergedSources.length >= 10) break;
    pushSourceIfUnique(as);
  }

  // Ensure at least 5 sources with guaranteed PubMed & Google Scholar research hubs
  const hubFallbacks = [
    {
      title: `${safeTopic} — PubMed`,
      publication: 'PubMed / NIH',
      publisher: 'PubMed / NIH',
      domain: 'pubmed.ncbi.nlm.nih.gov',
      year: null,
      citations: null,
      category: 'Tudományos / PubMed',
      whyCredible: isEn
        ? 'International biomedical and life-sciences peer-reviewed index.'
        : 'Nemzetközi orvosi és élettudományi kutatási adatbázis.',
      summary: isEn
        ? 'Direct access to peer-reviewed scientific publications related to this topic.'
        : 'Közvetlen hozzáférés a témához kapcsolódó lektorált tudományos publikációkhoz.',
      urlType: 'pubmed',
      verified: false,
      searchQuery: safeTopic
    },
    {
      title: `${safeTopic} — Google Scholar`,
      publication: 'Google Scholar',
      publisher: 'Google Scholar',
      domain: 'scholar.google.com',
      year: null,
      citations: null,
      category: 'Google Scholar',
      whyCredible: isEn
        ? 'Academic journals, systematic reviews, and citation metrics.'
        : 'Tudományos folyóiratok és egyetemi publikációk gyűjtőhelye.',
      summary: isEn
        ? 'Broad index of academic papers, meta-analyses, and university studies.'
        : 'Széles körű akadémiai cikkek, összefoglaló tanulmányok és idézettségi adatok.',
      urlType: 'scholar',
      verified: false,
      searchQuery: safeTopic
    }
  ];
  for (const hf of hubFallbacks) {
    if (mergedSources.length >= 5) break;
    pushSourceIfUnique(hf);
  }

  return {
    topicTitle: String(d.topicTitle || safeTopic),
    originalQuery: safeTopic,
    category: String(d.category || (isEn ? 'Deep Research' : 'Mélyelemzés')),
    readingTimeMinutes: Math.max(3, Math.min(25, Number(d.readingTimeMinutes) || 7)),
    verdictBadge: String(d.verdictBadge || (isEn ? 'Evidence-Analyzed' : 'Tudományosan elemzett')),
    tldr,
    safetyNote,
    followUpTopics,
    isSample: false,
    createdAt: Date.now(),
    credibility: {
      scientificBase: clampPercent(cred.scientificBase, 72),
      expertConsensus: clampPercent(cred.expertConsensus, 70),
      socialMediaHype: clampPercent(cred.socialMediaHype, 55),
      note: String(
        cred.note ||
          (isEn
            ? 'This analysis separates peer-reviewed evidence from online exaggeration.'
            : 'Az elemzés elválasztja a tudományosan bizonyított tényeket az internetes túlzásoktól.')
      )
    },
    executiveSummary: execArr,
    keyMetrics,
    impactFactors,
    deepDiveChapters,
    roadmap,
    factVsMyth,
    videos,
    sources: mergedSources
  };
}

/**
 * Execute a single Gemini API tier with per-tier AbortController timeout and optional transient retry.
 */
async function callGeminiAttempt({ apiKey, model, prompt, useGoogleSearch, jsonMode, tierTimeoutMs, deadlineMs }) {
  const url = `${GEMINI_BASE_URL}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig = {
    temperature: jsonMode ? 0.35 : 0.3,
    maxOutputTokens: 8192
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
    }
  }

  throw lastError || new UpstreamError('Ismeretlen hiba történt az AI hívás során.');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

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
  const forceRefresh = Boolean(body?.forceRefresh);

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

  // Fast cache check (shared server-key requests only, unless forceRefresh)
  const startedAt = Date.now();
  const cacheKey = `${cleanTopic.toLowerCase()}|${language}|${depth}`;
  if (!usingCustomKey && !forceRefresh) {
    const cached = getCachedReport(cacheKey);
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

  // Sliding-window rate limit for shared server key
  if (!usingCustomKey) {
    const clientIp = getClientIp(req);
    const rate = checkRateLimit(clientIp);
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

  // Step 1: Parallel free keyless live evidence grounding (OpenAlex + PubMed + Wikipedia) <= 3.5s
  const liveEvidence = await gatherLiveEvidence(cleanTopic, language);

  // Step 2: Build RAG-Lite prompt & select Gemini execution tiers (respecting grounding circuit breaker & live evidence coverage)
  const prompt = buildResearchPrompt(cleanTopic, language, depth, liveEvidence.sources);
  const skipGeminiSearch =
    Date.now() < geminiSearchCooldownUntil ||
    liveEvidence.sources.length >= 3 ||
    depth === 'pro';
  const jsonTierTimeout = depth === 'pro' ? 42000 : 30000;

  const tiers = [];
  if (!skipGeminiSearch) {
    tiers.push({ model: 'gemini-3.5-flash-lite', useGoogleSearch: true, jsonMode: false, timeoutMs: 16000 });
  }
  tiers.push(
    { model: 'gemini-3.5-flash-lite', useGoogleSearch: false, jsonMode: true, timeoutMs: jsonTierTimeout },
    { model: 'gemini-3-flash-preview', useGoogleSearch: false, jsonMode: true, timeoutMs: 20000 }
  );

  let lastErr = null;
  for (const tier of tiers) {
    if (deadlineMs - Date.now() < 4000) break;
    try {
      const outcome = await callGeminiAttempt({
        apiKey: activeKey,
        model: tier.model,
        prompt,
        useGoogleSearch: tier.useGoogleSearch,
        jsonMode: tier.jsonMode,
        tierTimeoutMs: tier.timeoutMs,
        deadlineMs
      });

      const geminiGrounding = outcome.grounded
        ? extractGeminiGroundingData(outcome.rawResponse, language)
        : { groundedSources: [], groundedVideos: [], webSearchQueries: [] };

      // Combine live OpenAlex/PubMed/Wikipedia sources + any Gemini grounded sources
      const combinedGroundedSources = [...liveEvidence.sources, ...geminiGrounding.groundedSources];
      const groundingProviders = [...liveEvidence.providers];
      if (geminiGrounding.groundedSources.length > 0 && !groundingProviders.includes('Web')) {
        groundingProviders.push('Web');
      }

      const normalizedReport = normalizeReport(
        outcome.parsedJson,
        cleanTopic,
        language,
        {
          groundedSources: combinedGroundedSources,
          groundedVideos: geminiGrounding.groundedVideos
        },
        depth
      );

      const verifiedSourceCount = normalizedReport.sources.filter((s) => s.verified).length;
      const meta = {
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
        setCachedReport(cacheKey, { report: normalizedReport, meta });
      }

      return res.status(200).json({
        ok: true,
        report: normalizedReport,
        meta
      });
    } catch (err) {
      const safeErrMsg = String(err?.message || 'Unknown error').replace(/key=[^&\s]+/gi, 'key=***');
      console.error(`[TudasTer][tier:${tier.model}]`, err?.code || 'ERR', safeErrMsg);

      // Activate 15-min circuit breaker if Gemini google_search hits 429/quota
      if (tier.useGoogleSearch && (err?.rateLimited || err?.code === 'RATE_LIMITED')) {
        geminiSearchCooldownUntil = Date.now() + GROUNDING_COOLDOWN_MS;
      }

      if (err instanceof UpstreamError && err.authFailure) {
        return res.status(err.status).json({
          ok: false,
          code: err.code,
          error: err.message
        });
      }
      lastErr = err;
    }
  }

  const finalStatus = lastErr?.status === 429 ? 429 : lastErr?.status === 504 ? 504 : 502;
  const finalCode = lastErr?.code || 'ALL_TIERS_FAILED';
  const finalMsg =
    finalStatus === 429
      ? 'Az AI szolgáltató jelenleg túlterhelt (túl sok kérés). Kérjük, próbáld meg újra fél perc múlva.'
      : finalStatus === 504
        ? 'A kutatás időtúllépés miatt megszakadt. Próbáld meg újra, vagy válassz Részletes módot.'
        : 'Az AI szerver jelenleg nem tudta összeállítani az elemzést. Kérjük, próbáld meg újra.';

  return res.status(finalStatus).json({
    ok: false,
    code: finalCode,
    error: finalMsg
  });
}
