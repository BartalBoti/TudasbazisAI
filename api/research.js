/**
 * POST /api/research
 * Zero-dependency Vercel Serverless Function executing a 3-tier resilient Gemini
 * deep-research pipeline with Google Search grounding, JSON repair, and strict normalization.
 */

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const ATTEMPT_TIMEOUT_MS = 23000;
const TOTAL_BUDGET_MS = 55000;

class UpstreamError extends Error {
  constructor(message, { status = 502, code = 'UPSTREAM_ERROR', retryable = false, authFailure = false } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.authFailure = authFailure;
  }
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
 * Build the research prompt tailored to language and depth ("detailed" | "pro").
 */
function buildResearchPrompt(topic, language, depth) {
  let langRule =
    'Write ALL human-readable text in natural, eloquent, publication-grade HUNGARIAN (Magyar), even if the topic is in English or another language (keep well-known international scientific/technical terms in parentheses where helpful).';
  if (language === 'en') {
    langRule = 'Write ALL human-readable text in clear, authoritative, publication-grade ENGLISH.';
  } else if (language === 'auto') {
    langRule = 'Detect the primary language of the topic and write ALL human-readable text in that exact language.';
  }

  const depthRule =
    depth === 'pro'
      ? 'DEEP PRO MODE: Provide exhaustive, high-signal, mechanistic scientific depth: 5 deepDiveChapters (each with 3 dense paragraphs explaining underlying mechanisms/studies + 2-3 highlights), 6 impactFactors, 4 chronological roadmap phases, 4-5 factVsMyth cards, 8 videos (4 tiktok, 4 youtube), and 8 diverse authoritative sources.'
      : 'DETAILED MODE: Provide thorough, genuinely insightful depth (no shallow fluff): 4 deepDiveChapters (each with 2-3 rich paragraphs + 2 highlights), 5-6 impactFactors, 3 roadmap phases, 4 factVsMyth cards, 6 videos (3 tiktok, 3 youtube), and 6 diverse authoritative sources.';

  return `You are TudásTér AI, an elite science communicator, editorial researcher, and infographic designer.
Analyze the following topic with exceptional depth, credibility, and nuance: "${topic}"

STRICT RULES:
1. ${langRule}
2. ${depthRule}
3. Be objective, evidence-based, and honest: clearly separate peer-reviewed scientific/clinical consensus from viral TikTok/social-media hype or unsafe trends.
4. Use **bold** sparingly inside executiveSummary and chapter paragraphs to emphasize key concepts.
5. VIDEOS: Never invent fake watch URLs or video IDs! Provide a realistic, high-precision "searchQuery" (prefer clear English search terms for global topics, or Hungarian for local topics) so the app opens accurate TikTok/YouTube search results.
6. SOURCES: Reference genuine scientific journals, PubMed topics, Google Scholar reviews, reputable medical/professional portals, or major communities. Set "urlType" to one of: "pubmed", "scholar", "wikipedia", "reddit", or "web", with an accurate "searchQuery".
7. Return ONLY a single valid JSON object. No markdown fences, no commentary before or after the JSON.

REQUIRED JSON SHAPE:
{
  "topicTitle": "Editorial headline",
  "category": "Short domain label",
  "readingTimeMinutes": 8,
  "verdictBadge": "Short overall verdict (e.g., Vegyes tudományos háttér / Nagy hype)",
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
      "creatorStyle": "Creator type & format (e.g., Szakorvos • 60 mp)",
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
  ]
}`;
}

/**
 * Extract grounded web citations from Gemini groundingMetadata.groundingChunks.
 */
function extractGroundedSources(geminiResponse, language) {
  const chunks = geminiResponse?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const isEn = language === 'en';
  const seenUris = new Set();
  const seenTitles = new Set();
  const results = [];

  for (const chunk of chunks) {
    const web = chunk?.web;
    if (!web || !isValidHttpUrl(web.uri)) continue;

    const uri = web.uri.trim();
    const rawTitle = typeof web.title === 'string' && web.title.trim() ? web.title.trim() : '';
    let host = '';
    try {
      host = new URL(uri).hostname.replace(/^www\./, '');
    } catch {
      host = '';
    }

    const title = rawTitle || host || 'Web Source';
    const normUri = uri.toLowerCase();
    const normTitle = title.toLowerCase();

    if (seenUris.has(normUri) || (rawTitle && seenTitles.has(normTitle))) continue;
    seenUris.add(normUri);
    if (rawTitle) seenTitles.add(normTitle);

    const combined = (uri + ' ' + title).toLowerCase();
    let urlType = 'web';
    let category = isEn ? 'Grounded Web Source' : 'Valós webes forrás';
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

    results.push({
      title,
      publication: host || title,
      category,
      whyCredible: isEn
        ? 'Live web citation retrieved via Google Search grounding during report synthesis.'
        : 'Valós idejű Google-kereséssel azonosított élő webes hivatkozás.',
      summary: isEn
        ? `Direct web reference from ${host || 'verified web source'} supporting the synthesis.`
        : `Közvetlen webes hivatkozás (${host || 'ellenőrzött forrás'}) a téma alátámasztásához.`,
      urlType,
      url: uri,
      searchQuery: rawTitle || host
    });

    if (results.length >= 6) break;
  }

  return results;
}

/**
 * Normalize and repair any Gemini report JSON so every field expected by index.html is guaranteed present.
 */
function normalizeReport(rawData, topic, language, groundedSources = []) {
  const d = rawData && typeof rawData === 'object' ? rawData : {};
  const safeTopic = String(topic || d.originalQuery || d.topicTitle || 'Kutatott téma').trim();
  const isEn = language === 'en';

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

  const rawVideos =
    Array.isArray(d.videos) && d.videos.length > 0
      ? d.videos
      : [
          {
            platform: 'tiktok',
            title: `${safeTopic} — ${isEn ? 'quick expert breakdown' : 'gyors szakértői összefoglaló'}`,
            creatorStyle: isEn ? 'Expert clips • 60 sec' : 'Szakértői videók • 60 mp',
            description: isEn
              ? 'Short visual explanations and practical takeaways on this topic.'
              : 'Rövid, vizuális magyarázatok és gyakorlati tippek a témában.',
            searchQuery: `${safeTopic} expert tips explained`,
            tags: [isEn ? 'quick-tip' : 'gyors tipp', isEn ? 'visual' : 'vizuális']
          },
          {
            platform: 'youtube',
            title: `${safeTopic} — ${isEn ? 'scientific deep dive' : 'részletes tudományos elemzés'}`,
            creatorStyle: isEn ? 'Deep dive • 10–15 min' : 'Mélyelemzés • 10–15 perc',
            description: isEn
              ? 'Comprehensive evidence-backed video lectures on the topic.'
              : 'Átfogó, forrásokkal alátámasztott videós előadások a témáról.',
            searchQuery: `${safeTopic} science explained full guide`,
            tags: [isEn ? 'deep-dive' : 'mélyelemzés', isEn ? 'science' : 'tudomány']
          }
        ];

  const videos = rawVideos.map((v) => ({
    platform: String(v?.platform || '').toLowerCase() === 'tiktok' ? 'tiktok' : 'youtube',
    title: String(v?.title || safeTopic),
    creatorStyle: String(v?.creatorStyle || (isEn ? 'Recommended video' : 'Ajánlott tartalom')),
    description: String(v?.description || ''),
    searchQuery: String(v?.searchQuery || v?.title || safeTopic),
    tags: Array.isArray(v?.tags) ? v.tags.slice(0, 4).map(String) : []
  }));

  const aiSources = Array.isArray(d.sources)
    ? d.sources.map((s) => ({
        title: String(s?.title || (isEn ? 'Reference Source' : 'Szakmai forrás')),
        publication: String(s?.publication || (isEn ? 'Research Database' : 'Kutatási adatbázis')),
        category: String(s?.category || (isEn ? 'Reference Source' : 'Szakmai forrás')),
        whyCredible: String(
          s?.whyCredible ||
            (isEn ? 'Verifiable, authoritative reference source.' : 'Megbízható, ellenőrizhető szakmai forrás.')
        ),
        summary: String(s?.summary || ''),
        urlType: String(s?.urlType || 'web'),
        url: isValidHttpUrl(s?.url) ? String(s.url).trim() : undefined,
        searchQuery: String(s?.searchQuery || s?.title || safeTopic)
      }))
    : [];

  // Merge and deduplicate live grounded sources + AI-referenced sources
  const mergedSources = [];
  const seenSourceKeys = new Set();

  const pushSourceIfUnique = (src) => {
    const titleKey = (src.title || '').toLowerCase().replace(/\s+/g, ' ').trim();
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
  for (const as of aiSources) pushSourceIfUnique(as);

  if (mergedSources.length === 0) {
    mergedSources.push(
      {
        title: `${safeTopic} — PubMed`,
        publication: 'PubMed / NIH',
        category: 'Tudományos / PubMed',
        whyCredible: isEn
          ? 'International biomedical and life-sciences peer-reviewed index.'
          : 'Nemzetközi orvosi és élettudományi kutatási adatbázis.',
        summary: isEn
          ? 'Direct access to peer-reviewed scientific publications related to this topic.'
          : 'Közvetlen hozzáférés a témához kapcsolódó lektorált tudományos publikációkhoz.',
        urlType: 'pubmed',
        searchQuery: safeTopic
      },
      {
        title: `${safeTopic} — Google Scholar`,
        publication: 'Google Scholar',
        category: 'Google Scholar',
        whyCredible: isEn
          ? 'Academic journals, systematic reviews, and citation metrics.'
          : 'Tudományos folyóiratok és egyetemi publikációk gyűjtőhelye.',
        summary: isEn
          ? 'Broad index of academic papers, meta-analyses, and university studies.'
          : 'Széles körű akadémiai cikkek, összefoglaló tanulmányok és idézettségi adatok.',
        urlType: 'scholar',
        searchQuery: safeTopic
      }
    );
  }

  return {
    topicTitle: String(d.topicTitle || safeTopic),
    originalQuery: safeTopic,
    category: String(d.category || (isEn ? 'Deep Research' : 'Mélyelemzés')),
    readingTimeMinutes: Math.max(3, Math.min(25, Number(d.readingTimeMinutes) || 7)),
    verdictBadge: String(d.verdictBadge || (isEn ? 'Evidence-Analyzed' : 'Tudományosan elemzett')),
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
 * Execute a single Gemini API call with AbortController timeout and single transient retry.
 */
async function callGeminiAttempt({ apiKey, model, prompt, useGoogleSearch, jsonMode, deadlineMs }) {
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

    const timeoutMs = Math.min(ATTEMPT_TIMEOUT_MS, remainingMs - 500);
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
          upstreamStatus === 'INVALID_ARGUMENT' && /api key/i.test(upstreamMsg);

        if (isAuth) {
          throw new UpstreamError(
            'A megadott Gemini API kulcs érvénytelen vagy nincs jogosultsága a kéréshez.',
            { status: 401, code: 'INVALID_API_KEY', authFailure: true }
          );
        }

        const isRateLimit = resp.status === 429;
        const isTransient = isRateLimit || resp.status === 500 || resp.status === 502 || resp.status === 503;

        if (isTransient && tryIdx === 0 && deadlineMs - Date.now() > 6000) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }

        throw new UpstreamError(
          isRateLimit
            ? 'A Gemini API átmenetileg túlterhelt (429 kvóta/rate limit).'
            : `AI szolgáltatói hiba (${resp.status}).`,
          {
            status: isRateLimit ? 429 : 502,
            code: isRateLimit ? 'RATE_LIMITED' : 'UPSTREAM_HTTP_ERROR',
            retryable: true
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

  const rawTopic = typeof body?.topic === 'string' ? body.topic.trim() : '';
  if (rawTopic.length < 2 || rawTopic.length > 300) {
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

  const serverKey = typeof process.env.GEMINI_API_KEY === 'string' ? process.env.GEMINI_API_KEY.trim() : '';
  const clientKey = typeof body?.clientApiKey === 'string' ? body.clientApiKey.trim() : '';
  const activeKey = clientKey.length > 10 ? clientKey : serverKey.length > 10 ? serverKey : '';

  if (!activeKey) {
    return res.status(503).json({
      ok: false,
      code: 'MISSING_SERVER_KEY',
      error: 'A szerveroldali Gemini API kulcs még nincs beállítva a Vercel környezeti változók között.'
    });
  }

  const startedAt = Date.now();
  const deadlineMs = startedAt + TOTAL_BUDGET_MS;
  const prompt = buildResearchPrompt(rawTopic, language, depth);

  // 3-tier resilient execution chain
  const tiers = [
    { model: 'gemini-2.5-flash', useGoogleSearch: true, jsonMode: false },
    { model: 'gemini-2.5-flash', useGoogleSearch: false, jsonMode: true },
    { model: 'gemini-2.5-flash-lite', useGoogleSearch: false, jsonMode: true }
  ];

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
        deadlineMs
      });

      const groundedSources = outcome.grounded
        ? extractGroundedSources(outcome.rawResponse, language)
        : [];
      const normalizedReport = normalizeReport(outcome.parsedJson, rawTopic, language, groundedSources);

      return res.status(200).json({
        ok: true,
        report: normalizedReport,
        meta: {
          modelUsed: outcome.modelUsed,
          grounded: outcome.grounded && groundedSources.length > 0,
          groundedSourceCount: groundedSources.length,
          depth,
          durationMs: Date.now() - startedAt,
          generatedAt: new Date().toISOString()
        }
      });
    } catch (err) {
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
