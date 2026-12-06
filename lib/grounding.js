/**
 * Live Scientific & Web Grounding Adapter (OpenAlex + PubMed + Wikipedia + Slang Cleanup)
 * Pure Node 20+ ESM, zero external dependencies.
 */

const EVIDENCE_BUDGET_MS = 3500;
const POLITE_USER_AGENT = 'TudasTerAI/2.5 (https://tudastarai-lac.vercel.app)';

export function sanitizeTopic(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isValidHttpUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed);
}

export function extractYouTubeId(url) {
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

export function deriveCleanDomain(uri, title) {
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

export function stripHtmlTags(str) {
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

export function buildCleanedAcademicQuery(topic) {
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
 * Gather live OpenAlex + PubMed + Wikipedia citations in parallel (<= 3.5s budget).
 */
export async function gatherLiveEvidence(topic, language = 'hu', options = {}) {
  const started = Date.now();
  const deadline = started + EVIDENCE_BUDGET_MS;
  const isEn = language === 'en';
  const pass1Timeout = 2000;

  const includeScientific = options.includeScientific !== false;
  const includeEncyclopedic = options.includeEncyclopedic !== false;

  const cleanedQuery = buildCleanedAcademicQuery(topic);
  const academicQuery =
    cleanedQuery && cleanedQuery.toLowerCase() !== topic.toLowerCase() ? cleanedQuery : topic;

  const tasks = [
    includeScientific ? fetchOpenAlexSources(academicQuery, pass1Timeout, isEn) : Promise.resolve([]),
    includeScientific ? fetchPubMedSources(academicQuery, pass1Timeout, isEn) : Promise.resolve([]),
    includeEncyclopedic ? fetchWikipediaSources(topic, 'en', 2, pass1Timeout, isEn) : Promise.resolve([]),
    includeEncyclopedic && language === 'hu'
      ? fetchWikipediaSources(topic, 'hu', 1, pass1Timeout, isEn)
      : Promise.resolve([])
  ];

  const settled = await Promise.allSettled(tasks);
  let openAlex = settled[0]?.status === 'fulfilled' ? settled[0].value : [];
  let pubMed = settled[1]?.status === 'fulfilled' ? settled[1].value : [];
  const wikiEn = settled[2]?.status === 'fulfilled' ? settled[2].value : [];
  const wikiHu = settled[3]?.status === 'fulfilled' ? settled[3].value : [];

  const wordCount = topic.split(/\s+/).filter(Boolean).length;
  const remaining = deadline - Date.now();
  if (includeScientific && openAlex.length === 0 && pubMed.length === 0 && wordCount >= 2 && remaining > 750) {
    const fallbackQuery = academicQuery !== topic ? topic : cleanedQuery;
    if (fallbackQuery && fallbackQuery.toLowerCase() !== academicQuery.toLowerCase()) {
      const pass2Timeout = Math.min(1400, remaining - 50);
      const retrySettled = await Promise.allSettled([
        fetchOpenAlexSources(fallbackQuery, pass2Timeout, isEn),
        fetchPubMedSources(fallbackQuery, pass2Timeout, isEn),
        includeEncyclopedic && wikiEn.length === 0
          ? fetchWikipediaSources(fallbackQuery, 'en', 2, pass2Timeout, isEn)
          : Promise.resolve([])
      ]);
      if (retrySettled[0]?.status === 'fulfilled') openAlex = retrySettled[0].value;
      if (retrySettled[1]?.status === 'fulfilled') pubMed = retrySettled[1].value;
      if (retrySettled[2]?.status === 'fulfilled' && retrySettled[2].value.length > 0) {
        wikiEn.push(...retrySettled[2].value);
      }
    }
  }

  const combined = [];
  const maxSci = Math.max(pubMed.length, openAlex.length);
  for (let i = 0; i < maxSci; i++) {
    if (pubMed[i]) combined.push(pubMed[i]);
    if (openAlex[i]) combined.push(openAlex[i]);
  }
  combined.push(...wikiHu, ...wikiEn);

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

export function sanitizePrefetchedEvidence(rawEvidence) {
  if (!Array.isArray(rawEvidence)) return [];
  const clean = [];
  for (const item of rawEvidence) {
    if (!item || typeof item !== 'object' || !item.title || !isValidHttpUrl(item.url)) continue;
    clean.push({
      title: String(item.title).trim(),
      publication: String(item.publication || item.publisher || 'Web Source').trim(),
      publisher: String(item.publisher || item.publication || 'Web Source').trim(),
      domain: String(item.domain || deriveCleanDomain(item.url, item.title)).trim(),
      year: Number.isFinite(Number(item.year)) ? Number(item.year) : null,
      citations: Number.isFinite(Number(item.citations)) ? Number(item.citations) : null,
      provider: String(item.provider || 'Web').trim(),
      category: String(item.category || 'Ellenőrzött élő forrás').trim(),
      whyCredible: String(item.whyCredible || 'Ellenőrzött élő forrás.').trim(),
      summary: String(item.summary || '').trim(),
      urlType: String(item.urlType || 'web').trim(),
      url: String(item.url).trim(),
      verified: true,
      searchQuery: String(item.searchQuery || item.title).trim()
    });
    if (clean.length >= 10) break;
  }
  return clean;
}
