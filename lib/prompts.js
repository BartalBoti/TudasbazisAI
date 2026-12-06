/**
 * Dynamic Schema-Driven Prompt Builder & Strict Crash-Proof Normalizer
 * Supports Single-Engine ("full") and Focused Multi-Engine ("core" | "deep" | "action") execution
 * across all 38 TudásTér AI modules. Pure Node 20+ ESM.
 */

import { MODULE_MAP } from './modules.js';
import { isValidHttpUrl, sanitizeTopic } from './grounding.js';

function clampPercent(val, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function buildGuaranteedVideoSearchUrl(platform, searchQuery) {
  const q = encodeURIComponent(searchQuery || '');
  return platform === 'tiktok'
    ? `https://www.tiktok.com/search?q=${q}`
    : `https://www.youtube.com/results?search_query=${q}`;
}

function getStyleDirectives(style) {
  const toneMap = {
    accessible: 'TONE: Warm, crystal-clear, everyday-accessible prose without unnecessary academic jargon; explain complex ideas intuitively.',
    balanced: 'TONE: Balanced, objective editorial science communication combining clarity with analytical precision.',
    academic: 'TONE: Rigorous, scholarly, mechanism-focused academic tone referencing physiological/technical pathways and study design quality.',
    skeptical: 'TONE: Sharp, skeptical, myth-busting investigative tone that actively scrutinizes weak evidence, cherry-picking, and commercial hype.'
  };

  const strictMap = {
    strict: 'EVIDENCE STRICTNESS: Strict peer-reviewed evidence ONLY. Flag any anecdotal, preliminary, or social-media-driven claim explicitly as unproven or weak.',
    balanced: 'EVIDENCE STRICTNESS: Emphasize high-quality peer-reviewed consensus while contextualizing emerging findings and real-world user experience.',
    exploratory: 'EVIDENCE STRICTNESS: Cover established science alongside emerging biohacking, experimental protocols, and social trends — clearly labeling evidence maturity.'
  };

  const regionMap = {
    hu_eu: 'REGION & CONTEXT: Hungarian / European Union context. Express realistic prices/budgets in HUF (Ft) or EUR, reference EU/EFSA/EMA/Hungarian availability and regulations where applicable.',
    global: 'REGION & CONTEXT: Global / International context. Express prices in USD and reference global guidelines (FDA/WHO/international standards).'
  };

  return [
    toneMap[style?.tone] || toneMap.balanced,
    strictMap[style?.strictness] || strictMap.balanced,
    regionMap[style?.region] || regionMap.hu_eu
  ].join('\n');
}

function buildSchemaSnippetForModule(modId, ctx) {
  const { depth, hasTikTok, hasYouTube, hasSci, hasEncyc, isPro } = ctx;
  switch (modId) {
    case 'tldr':
      return `"tldr": ["Crisp takeaway 1", "Crisp takeaway 2", "Crisp takeaway 3", "Takeaway 4"]`;
    case 'gauges':
      return `"credibility": { "scientificBase": 0-100, "expertConsensus": 0-100, "socialMediaHype": 0-100, "note": "2-sentence balanced verdict separating science from hype" }`;
    case 'kpis':
      return `"keyMetrics": [{ "label": "Short metric label", "value": "1-3 words", "subtext": "1-2 sentence explanation", "accent": "indigo | cyan | emerald | amber | rose", "icon": "clock | dna | sparkles | shield | chart | flame" }] (EXACTLY 4 items)`;
    case 'chart':
      return `"impactFactors": [{ "name": "Method/factor", "effectiveness": 0-100, "evidence": 0-100, "riskLevel": "Biztonságos | Mérsékelt | Veszélyes", "detail": "1-2 sentence rationale" }] (${isPro ? '6-7' : '5'} items)`;
    case 'factMyth':
      return `"factVsMyth": [{ "myth": "Viral or popular misconception", "fact": "What evidence shows", "badge": "Tévhit | Féligazság | Túlzó trend | Veszélyes tévhit" }] (${isPro ? '5' : '4'} items)`;
    case 'safetyNote':
      return `"safetyNote": "Calm, evidence-based caution ONLY if health/medical/cosmetic/nutrition/supplement/finance/legal risk applies; otherwise strictly null"`;
    case 'communityVsLab':
      return `"communityVsLab": { "communityView": "2 sentences on what TikTok/Reddit believes", "labConsensus": "2 sentences on what peer-reviewed studies show", "alignmentScore": 0-100, "keyDivergences": [{ "claim": "Specific claim", "communitySays": "Viral narrative", "scienceSays": "Clinical/lab reality" }] }`;
    case 'marketingFilter':
      return `"marketingFilter": { "hypeRiskLevel": "Alacsony | Közepes | Magas | Extrém", "whoProfits": ["Industry/actor 1", "Actor 2", "Actor 3"], "redFlagTactics": [{ "tactic": "Misleading marketing tactic", "realityCheck": "Objective counter-check" }], "smartBuyerRule": "1-2 sentence practical consumer rule" }`;
    case 'chapters':
      return `"deepDiveChapters": [{ "number": "01", "title": "Heading", "subtitle": "Short deck", "paragraphs": ["Rich paragraph 1", "Rich paragraph 2"], "highlights": ["Takeaway 1", "Takeaway 2"], "callout": { "type": "science | tip | warning", "title": "Kulcs tanulság", "text": "Key insight" } }] (${isPro ? '5-6' : '4'} chapters)`;
    case 'mechanism':
      return `"mechanism": { "summary": "2-sentence overview of how it works under the hood", "steps": [{ "stepNumber": 1, "title": "Step name", "detail": "Clear mechanistic explanation", "level": "Sejtszintű / Alap / Rendszerszintű" }] } (4-5 steps)`;
    case 'glossary':
      return `"glossary": [{ "term": "Technical term", "simpleDefinition": "Plain-language definition", "contextNote": "Why it matters here" }] (5-7 terms)`;
    case 'faq':
      return `"faq": [{ "question": "Practical question", "answer": "Direct, evidence-backed 2-3 sentence answer" }] (5-6 Q&As)`;
    case 'historyTimeline':
      return `"historyTimeline": [{ "period": "Era or year", "title": "Milestone", "description": "What changed", "significance": "Impact today" }] (4-5 milestones)`;
    case 'futureTrends':
      return `"futureTrends": [{ "trend": "Emerging direction", "horizon": "1–2 év | 3–5 év | 5+ év", "maturity": "Kísérleti | Klinikai | Küszöbön", "summary": "2-sentence outlook" }] (3-4 trends)`;
    case 'statsBox':
      return `"statsBox": [{ "value": "Crisp number/%", "label": "Short metric title", "context": "What this stat measures", "sourceHint": "Study/institution context" }] (4-6 stats)`;
    case 'eli5Analogy':
      return `"eli5Analogy": { "title": "Vivid analogy title", "analogy": "2-3 sentence intuitive everyday story/metaphor", "mappingPoints": [{ "concept": "Technical concept", "everydayEquivalent": "Everyday parallel" }] }`;
    case 'miniQuiz':
      return `"miniQuiz": [{ "question": "Thoughtful test question", "options": ["Option A", "Option B", "Option C", "Option D"], "correctIndex": 0-3, "explanation": "Why this answer is right" }] (3-4 questions, 4 options each)`;
    case 'flashcards':
      return `"flashcards": [{ "front": "Core question or term", "back": "Concise accurate answer/explanation", "tag": "Alapfogalom | Mechanizmus | Gyakorlat" }] (5-6 cards)`;
    case 'roadmap':
      return `"roadmap": [{ "stepNumber": 1, "phase": "1–2. hét • Alapok", "title": "Phase title", "description": "Phase focus", "actions": ["Action 1", "Action 2"] }] (${isPro ? '4' : '3'} phases)`;
    case 'checklist':
      return `"checklist": [{ "id": "chk_1", "task": "Concrete verifiable action", "category": "Alap | Rutin | Ellenőrzés", "priority": "Magas | Közepes | Opcionális" }] (6-8 items)`;
    case 'pareto8020':
      return `"pareto8020": { "highImpact20": [{ "action": "High-leverage move", "whyItMatters": "Why it drives 80% of results", "impactLabel": "Magas hatás" }], "lowImpact80": [{ "distraction": "Overhyped low-value effort", "whySkip": "Why it wastes time/money" }] }`;
    case 'prosCons':
      return `"prosCons": { "pros": [{ "title": "Key benefit", "detail": "1-2 sentence nuance" }], "cons": [{ "title": "Key drawback/risk", "detail": "1-2 sentence nuance" }] } (3-4 each)`;
    case 'mistakes':
      return `"mistakes": [{ "mistake": "Common error or red flag", "consequence": "What goes wrong", "betterAlternative": "Safe, effective alternative" }] (4 items)`;
    case 'costTimeline':
      return `"costTimeline": { "budgetTiers": [{ "tier": "Költségmentes / Alap | Közepes | Prémium", "range": "Realistic regional cost range", "includes": "What is included" }], "milestones": [{ "timeframe": "30 nap", "realisticOutcome": "..." }, { "timeframe": "90 nap", "realisticOutcome": "..." }, { "timeframe": "365 nap", "realisticOutcome": "..." }], "naturalCeiling": "1-2 sentences on realistic limits without extreme intervention" }`;
    case 'comparisonMatrix':
      return `"comparisonMatrix": { "columns": ["Módszer", "Hatás", "Bizonyíték", "Költség", "Kockázat", "Időigény"], "rows": [{ "method": "Option name", "effect": "Magas|Közepes|Alacsony", "evidence": "Erős|Mérsékelt|Gyenge", "cost": "Alacsony|Közepes|Magas", "risk": "Alacsony|Közepes|Magas", "time": "Rövid|Közepes|Hosszú", "verdict": "Short 3-5 word summary" }] } (4-5 rows)`;
    case 'skillLevels':
      return `"skillLevels": { "beginner": { "goal": "...", "steps": ["Step 1", "Step 2"], "avoid": "..." }, "intermediate": { "goal": "...", "steps": ["Step 1", "Step 2"], "avoid": "..." }, "advanced": { "goal": "...", "steps": ["Step 1", "Step 2"], "avoid": "..." } }`;
    case 'whoIsItFor':
      return `"whoIsItFor": { "idealFor": ["Profile 1", "Profile 2", "Profile 3"], "notFor": ["Contraindication 1", "Profile 2"], "consultFirst": ["When to see a professional 1", "Case 2"] }`;
    case 'gearIngredients':
      return `"gearIngredients": { "lookFor": [{ "name": "Key ingredient/tool/spec", "role": "What it does", "qualitySignal": "How to spot real quality" }], "avoid": [{ "name": "Risky or useless filler/tool", "reason": "Why avoid" }] }`;
    case 'caseStudies':
      return `"caseStudies": [{ "persona": "Realistic user profile", "startingPoint": "Initial challenge", "strategy": "Evidence-based approach taken", "realisticOutcome": "Outcome after consistent timeline", "takeaway": "Key lesson" }] (2-3 cases)`;
    case 'expertQuestions':
      return `"expertQuestions": { "specialistType": "Relevant specialist (e.g., Bőrgyógyász / Orvos / Szakértő)", "questions": [{ "question": "Smart consultation question", "whyAsk": "What the answer reveals" }] } (4-5 questions)`;
    case 'tiktokVideos':
    case 'youtubeVideos': {
      // Handled once outside switch so tiktokVideos + youtubeVideos combine cleanly into "videos"
      if (modId === 'youtubeVideos' && hasTikTok) return null;
      const platRule =
        hasTikTok && hasYouTube
          ? `${isPro ? '6-8' : '6'} balanced videos (${isPro ? '3-4' : '3'} "tiktok", ${isPro ? '3-4' : '3'} "youtube")`
          : hasTikTok
            ? `4-6 videos ALL with "platform": "tiktok" ONLY (NO youtube items!)`
            : `4-6 videos ALL with "platform": "youtube" ONLY (NO tiktok items!)`;
      return `"videos": [{ "platform": "${hasTikTok && !hasYouTube ? 'tiktok' : !hasTikTok && hasYouTube ? 'youtube' : 'tiktok | youtube'}", "title": "Specific video topic title", "creatorOrAngle": "Creator type & format", "description": "2 sentences explaining what you learn", "searchQuery": "Exact angle-specific search query (NEVER invent URLs or IDs)", "tags": ["tag1", "tag2", "tag3"] }] (${platRule})`;
    }
    case 'podcasts':
      return `"podcasts": [{ "title": "Podcast episode/show search theme", "hostOrAngle": "Host or expert perspective", "topicFocus": "What key questions are discussed", "searchQuery": "High-precision podcast search query" }] (3-4 items)`;
    case 'redditThreads':
      return `"redditThreads": [{ "subreddit": "r/RelevantSubreddit", "discussionAngle": "Common debate or user experience thread", "communityTakeaway": "Balanced synthesis of user reports", "searchQuery": "Exact Reddit search query" }] (3-4 items)`;
    case 'books':
      return `"books": [{ "title": "Real authoritative book/monograph title", "author": "Author name", "yearOrEra": "Publication year/era", "whyRead": "1-2 sentences on its value", "searchQuery": "Book title and author" }] (3-4 items)`;
    case 'scientificSources':
    case 'encyclopedicSources': {
      if (modId === 'encyclopedicSources' && hasSci) return null;
      const hint =
        hasSci && hasEncyc
          ? '5-6 genuine scientific papers, PubMed/Scholar reviews, and encyclopedic/guideline references'
          : hasSci
            ? '4-6 peer-reviewed scientific papers and PubMed/Google Scholar references'
            : '4-5 authoritative encyclopedic, Wikipedia, and official guideline portals';
      return `"sources": [{ "title": "Paper or guideline title", "publication": "Journal or organization", "category": "Tudományos / PubMed | Google Scholar | Orvosi / Szakmai portál", "whyCredible": "1 sentence on credibility", "summary": "1-2 sentences on findings", "urlType": "pubmed | scholar | wikipedia | web", "searchQuery": "Exact query to locate source" }] (${hint})`;
    }
    case 'followUpTopics':
      return `"followUpTopics": ["Specific subtopic query 1", "Subtopic 2", "Subtopic 3", "Subtopic 4"]`;
    default:
      return null;
  }
}

/**
 * Build a focused, token-efficient prompt containing ONLY the modules assigned to this engine call.
 */
export function buildEnginePrompt({
  topic,
  language = 'hu',
  depth = 'detailed',
  engine = 'full',
  selectedModules = [],
  style = {},
  liveEvidenceSources = []
}) {
  const isPro = depth === 'pro' || depth === 'deep';
  const targetModules =
    engine === 'full'
      ? selectedModules
      : selectedModules.filter((id) => MODULE_MAP.get(id)?.engine === engine);

  const modSet = new Set(targetModules);
  const ctx = {
    depth,
    isPro,
    hasTikTok: modSet.has('tiktokVideos'),
    hasYouTube: modSet.has('youtubeVideos'),
    hasSci: modSet.has('scientificSources'),
    hasEncyc: modSet.has('encyclopedicSources')
  };

  let langRule =
    'LANGUAGE: Write ALL human-readable text in natural, publication-grade HUNGARIAN (Magyar), keeping well-known international technical/trend terms in parentheses where helpful.';
  if (language === 'en') {
    langRule = 'LANGUAGE: Write ALL human-readable text in clear, authoritative, publication-grade ENGLISH.';
  } else if (language === 'auto') {
    langRule = 'LANGUAGE: Detect the primary language of the topic and write ALL human-readable text in that exact language.';
  }

  const evidenceBlock =
    liveEvidenceSources.length > 0
      ? `\n<LIVE_EVIDENCE>\nIncorporate and align with these real retrieved studies/articles where relevant (never invent study results):\n` +
        liveEvidenceSources
          .slice(0, 6)
          .map(
            (s, i) =>
              `[${i + 1}] (${s.provider}${s.year ? `, ${s.year}` : ''}${s.citations ? `, ${s.citations} citations` : ''}) "${s.title}" — ${s.publisher} | ${s.summary}`
          )
          .join('\n') +
        '\n</LIVE_EVIDENCE>\n'
      : '';

  const schemaLines = [];
  if (engine === 'full' || engine === 'core') {
    schemaLines.push(
      `"topicTitle": "Editorial headline"`,
      `"category": "Short domain label"`,
      `"readingTimeMinutes": ${isPro ? 12 : 7}`,
      `"verdictBadge": "Short overall verdict (e.g., Vegyes tudományos háttér / Nagy hype)"`,
      `"executiveSummary": ["Rich overview paragraph 1", "Rich overview paragraph 2"]`
    );
  }

  for (const modId of targetModules) {
    const line = buildSchemaSnippetForModule(modId, ctx);
    if (line) schemaLines.push(line);
  }

  const engineRoleNote =
    engine === 'core'
      ? 'ENGINE ROLE: Core Credibility, Hype Filtering, Media & Verified Sources.'
      : engine === 'deep'
        ? 'ENGINE ROLE: Deep Scientific Analysis, Mechanisms, Education, Quiz & Flashcards.'
        : engine === 'action'
          ? 'ENGINE ROLE: Practical Execution, Roadmaps, Checklists, Cost/Risk Analysis & Decision Matrices.'
          : 'ENGINE ROLE: Complete Modular Research Synthesis.';

  return `You are TudásTér AI (${engineRoleNote}).
Analyze this topic thoroughly: "${topic}"
${evidenceBlock}
DIRECTIVES:
1. ${langRule}
2. ${getStyleDirectives(style)}
3. DEPTH MODE: ${isPro ? 'DEEP PRO (mechanistic precision, concrete nuances, zero generic filler).' : 'DETAILED (concise, high-signal, practical depth).'}
4. Generate ONLY the JSON keys listed in REQUIRED JSON SHAPE below. Do NOT add unrequested sections.
5. Never fabricate watch URLs or 11-char YouTube IDs; supply exact searchQuery strings for videos, podcasts, redditThreads, and books.
6. Use **bold** sparingly inside narrative paragraphs for key concepts.
7. Return ONLY a single valid JSON object. No markdown fences or extra text.

REQUIRED JSON SHAPE:
{
  ${schemaLines.join(',\n  ')}
}`;
}

function buildFallbackVideosForPlatforms(safeTopic, impactFactors, isEn, allowTikTok, allowYouTube) {
  const topFactor = impactFactors?.[0]?.name || safeTopic;
  const pool = [];
  if (allowTikTok) {
    pool.push(
      {
        platform: 'tiktok',
        title: isEn ? `${safeTopic}: Expert Fact Check` : `${safeTopic} — Szakértői tényellenőrzés`,
        creatorOrAngle: isEn ? 'Expert critique • 60 sec' : 'Szakértői kritika • 60 mp',
        description: isEn
          ? `Short specialist breakdowns separating evidence from viral claims about ${safeTopic}.`
          : `Rövid szakértői videók a tudományos tények és a virális állítások szétválasztásáról.`,
        searchQuery: `${safeTopic} expert fact check science`,
        tags: ['fact-check', 'expert', 'tiktok']
      },
      {
        platform: 'tiktok',
        title: isEn ? `${topFactor}: What Actually Works?` : `${topFactor} — Mi működik valójában?`,
        creatorOrAngle: isEn ? 'Practical clip • 45 sec' : 'Gyakorlati bemutató • 45 mp',
        description: isEn
          ? `Quick visual summary comparing effective methods vs. overrated online hacks.`
          : `Gyors vizuális összehasonlítás a működő módszerekről és túlzó trendekről.`,
        searchQuery: `${safeTopic} myth vs reality practical guide`,
        tags: ['gyakorlat', 'mítoszok', 'tiktok']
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
        platform: 'tiktok',
        title: isEn ? `${safeTopic}: Daily Routine & Safety` : `${safeTopic} — Biztonságos rutin tippek`,
        creatorOrAngle: isEn ? 'Safety tips • 60 sec' : 'Biztonsági tanácsok • 60 mp',
        description: isEn
          ? `Concise checklist of safe habits and red flags to avoid.`
          : `Rövid összefoglaló a biztonságos gyakorlatokról és elkerülendő hibákról.`,
        searchQuery: `${safeTopic} safety tips dermatologist`,
        tags: ['biztonság', 'rutin', 'tiktok']
      }
    );
  }
  if (allowYouTube) {
    pool.push(
      {
        platform: 'youtube',
        title: isEn ? `${safeTopic}: Complete Science Breakdown` : `${safeTopic} — Teljes tudományos elemzés`,
        creatorOrAngle: isEn ? 'Research deep dive • 12 min' : 'Tudományos mélyelemzés • 12 perc',
        description: isEn
          ? `Long-form evidence review covering mechanisms, clinical data, and outcomes.`
          : `Átfogó, kutatási adatokkal alátámasztott videós elemzés a működési mechanizmusról.`,
        searchQuery: `${safeTopic} science explained clinical evidence`,
        tags: ['science', 'research', 'youtube']
      },
      {
        platform: 'youtube',
        title: isEn ? `${safeTopic}: Step-by-Step Protocol & Risks` : `${safeTopic} — Lépésről lépésre protokoll és kockázatok`,
        creatorOrAngle: isEn ? 'Practical protocol • 10–15 min' : 'Gyakorlati útmutató • 10–15 perc',
        description: isEn
          ? `Detailed walkthrough of safe implementation steps, timelines, and pitfalls.`
          : `Részletes gyakorlati útmutató a biztonságos alkalmazásról és kerülendő hibákról.`,
        searchQuery: `${safeTopic} complete guide risks safety protocol`,
        tags: ['protokoll', 'biztonság', 'youtube']
      },
      {
        platform: 'youtube',
        title: isEn ? `Systematic Review & Studies: ${safeTopic}` : `Klinikai kutatások és tanulmányok: ${safeTopic}`,
        creatorOrAngle: isEn ? 'Literature review • 15 min' : 'Szakirodalmi áttekintés • 15 perc',
        description: isEn
          ? `Objective breakdown of peer-reviewed trials and open research questions.`
          : `Lektorált tanulmányok és szakirodalmi eredmények objektív feldolgozása.`,
        searchQuery: `${safeTopic} systematic review meta analysis explained`,
        tags: ['tanulmányok', 'bizonyíték', 'youtube']
      },
      {
        platform: 'youtube',
        title: isEn ? `${safeTopic}: Real Expectations & Results` : `${safeTopic} — Reális elvárások és eredmények`,
        creatorOrAngle: isEn ? 'Evidence review • 10 min' : 'Szakmai értékelés • 10 perc',
        description: isEn
          ? `Realistic timeline and cost-effectiveness comparison across methods.`
          : `Reális időtávok és költség-hatékonyság összehasonlítása.`,
        searchQuery: `${safeTopic} realistic results timeline science`,
        tags: ['eredmények', 'elemzés', 'youtube']
      }
    );
  }
  return pool;
}

/**
 * Normalize ONLY the modules requested for the given engine call, ensuring 0 crashes and 0 unrequested module leakage.
 */
export function normalizeEngineOutput(rawData, { topic, language, depth, engine, selectedModules, grounding }) {
  const d = rawData && typeof rawData === 'object' ? rawData : {};
  const safeTopic = sanitizeTopic(d.originalQuery || topic || d.topicTitle) || topic;
  const isEn = language === 'en';
  const groundedSources = Array.isArray(grounding?.groundedSources) ? grounding.groundedSources : [];
  const groundedVideos = Array.isArray(grounding?.groundedVideos) ? grounding.groundedVideos : [];

  const targetModules =
    engine === 'full'
      ? selectedModules
      : selectedModules.filter((id) => MODULE_MAP.get(id)?.engine === engine);
  const modSet = new Set(targetModules);
  const out = {};

  if (engine === 'full' || engine === 'core') {
    out.topicTitle = String(d.topicTitle || safeTopic);
    out.originalQuery = safeTopic;
    out.category = String(d.category || (isEn ? 'Deep Research' : 'Mélyelemzés'));
    out.readingTimeMinutes = Math.max(3, Math.min(35, Number(d.readingTimeMinutes) || (depth === 'pro' ? 12 : 7)));
    out.verdictBadge = String(d.verdictBadge || (isEn ? 'Evidence-Analyzed' : 'Tudományosan elemzett'));
    out.executiveSummary = Array.isArray(d.executiveSummary) && d.executiveSummary.length > 0
      ? d.executiveSummary.filter(Boolean).map(String)
      : d.executiveSummary
        ? [String(d.executiveSummary)]
        : [isEn ? `Comprehensive synthesis for "${safeTopic}".` : `Átfogó szakmai elemzés a(z) „${safeTopic}” témáról.`];
    out.isSample = false;
    out.createdAt = Date.now();
  }

  if (modSet.has('tldr')) {
    const arr = Array.isArray(d.tldr) ? d.tldr.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 5) : [];
    out.tldr = arr.length > 0
      ? arr
      : (out.executiveSummary || [safeTopic]).slice(0, 3).map((p) => p.replace(/\*\*/g, '').slice(0, 200));
  }

  if (modSet.has('gauges')) {
    const cred = d.credibility && typeof d.credibility === 'object' ? d.credibility : {};
    out.credibility = {
      scientificBase: clampPercent(cred.scientificBase, 72),
      expertConsensus: clampPercent(cred.expertConsensus, 70),
      socialMediaHype: clampPercent(cred.socialMediaHype, 55),
      note: String(
        cred.note ||
          (isEn
            ? 'Separates peer-reviewed scientific evidence from viral social media claims.'
            : 'Az értékelés elválasztja a szakirodalmi bizonyítékokat a közösségi média túlzásaitól.')
      )
    };
  }

  if (modSet.has('kpis')) {
    const defaults = [
      { label: isEn ? 'Topic' : 'Elemzett téma', value: safeTopic.slice(0, 18), subtext: isEn ? 'AI synthesis' : 'Célzott kutatás', accent: 'indigo', icon: 'sparkles' },
      { label: isEn ? 'Science Score' : 'Tudományos alap', value: (out.credibility?.scientificBase ?? 72) + '%', subtext: isEn ? 'Evidence level' : 'Szakirodalmi támogatás', accent: 'emerald', icon: 'shield' },
      { label: isEn ? 'Hype Index' : 'Hype arány', value: (out.credibility?.socialMediaHype ?? 55) + '%', subtext: isEn ? 'Social hype' : 'Virális túlzó állítások', accent: 'amber', icon: 'flame' },
      { label: isEn ? 'Read Time' : 'Olvasási idő', value: (out.readingTimeMinutes || 7) + (isEn ? ' min' : ' perc'), subtext: isEn ? 'Structured report' : 'Strukturált riport', accent: 'cyan', icon: 'clock' }
    ];
    const rawM = Array.isArray(d.keyMetrics) && d.keyMetrics.length > 0 ? d.keyMetrics : defaults;
    out.keyMetrics = rawM.slice(0, 4).map((m, idx) => ({
      label: String(m?.label || defaults[idx % 4].label),
      value: String(m?.value || '—'),
      subtext: String(m?.subtext || ''),
      accent: ['indigo', 'cyan', 'emerald', 'amber', 'rose'].includes(m?.accent) ? m.accent : defaults[idx % 4].accent,
      icon: ['clock', 'dna', 'sparkles', 'shield', 'chart', 'flame'].includes(m?.icon) ? m.icon : defaults[idx % 4].icon
    }));
    while (out.keyMetrics.length < 4) out.keyMetrics.push(defaults[out.keyMetrics.length]);
  }

  if (modSet.has('chart')) {
    const rawF = Array.isArray(d.impactFactors) && d.impactFactors.length > 0
      ? d.impactFactors
      : [{ name: isEn ? 'Evidence-based core' : 'Bizonyítékalapú alapok', effectiveness: 82, evidence: 88, riskLevel: isEn ? 'Safe' : 'Biztonságos', detail: '' }];
    out.impactFactors = rawF.map((f) => ({
      name: String(f?.name || (isEn ? 'Factor' : 'Tényező')),
      effectiveness: clampPercent(f?.effectiveness, 60),
      evidence: clampPercent(f?.evidence, 60),
      riskLevel: String(f?.riskLevel || (isEn ? 'Moderate' : 'Mérsékelt')),
      detail: String(f?.detail || '')
    }));
  }

  if (modSet.has('factMyth')) {
    const rawMyths = Array.isArray(d.factVsMyth) && d.factVsMyth.length > 0
      ? d.factVsMyth
      : [{ myth: isEn ? 'Instant zero-effort results exist.' : 'Léteznek azonnali, kockázatmentes csodamegoldások.', fact: isEn ? 'Consistent evidence-based approaches drive sustainable results.' : 'A tartós eredmények mögött szinte mindig bizonyítékalapú folyamat áll.', badge: 'Tévhit' }];
    out.factVsMyth = rawMyths.map((m) => ({
      myth: String(m?.myth || ''),
      fact: String(m?.fact || ''),
      badge: String(m?.badge || (isEn ? 'Myth' : 'Tévhit'))
    }));
  }

  if (modSet.has('safetyNote')) {
    let sn = null;
    if (typeof d.safetyNote === 'string') {
      const t = d.safetyNote.trim();
      if (t && !/^(null|none|n\/a|nem releváns|nincs)$/i.test(t)) sn = t;
    }
    out.safetyNote = sn;
  }

  if (modSet.has('communityVsLab')) {
    const cvl = d.communityVsLab && typeof d.communityVsLab === 'object' ? d.communityVsLab : {};
    out.communityVsLab = {
      communityView: String(cvl.communityView || (isEn ? 'Social discussions focus heavily on rapid visible outcomes.' : 'A közösségi médiás beszámolók gyakran gyors, látványos eredményeket hangsúlyoznak.')),
      labConsensus: String(cvl.labConsensus || (isEn ? 'Clinical studies emphasize controlled mechanisms, safety, and gradual outcomes.' : 'A tudományos konszenzus a kontrollált vizsgálatokra és a biztonságos mechanizmusokra támaszkodik.')),
      alignmentScore: clampPercent(cvl.alignmentScore, 55),
      keyDivergences: Array.isArray(cvl.keyDivergences)
        ? cvl.keyDivergences.slice(0, 5).map((kd) => ({
            claim: String(kd?.claim || ''),
            communitySays: String(kd?.communitySays || ''),
            scienceSays: String(kd?.scienceSays || '')
          })).filter((k) => k.claim)
        : []
    };
  }

  if (modSet.has('marketingFilter')) {
    const mf = d.marketingFilter && typeof d.marketingFilter === 'object' ? d.marketingFilter : {};
    out.marketingFilter = {
      hypeRiskLevel: String(mf.hypeRiskLevel || 'Közepes'),
      whoProfits: Array.isArray(mf.whoProfits) ? mf.whoProfits.filter(Boolean).map(String).slice(0, 5) : [],
      redFlagTactics: Array.isArray(mf.redFlagTactics)
        ? mf.redFlagTactics.slice(0, 5).map((r) => ({
            tactic: String(r?.tactic || ''),
            realityCheck: String(r?.realityCheck || '')
          })).filter((r) => r.tactic)
        : [],
      smartBuyerRule: String(mf.smartBuyerRule || (isEn ? 'Verify independent peer-reviewed trials before buying premium products.' : 'Mindig ellenőrizd a független klinikai adatokat, mielőtt prémium ígéretekre költesz.'))
    };
  }

  if (modSet.has('chapters')) {
    const rawCh = Array.isArray(d.deepDiveChapters) && d.deepDiveChapters.length > 0
      ? d.deepDiveChapters
      : [{ number: '01', title: isEn ? 'Topic Overview' : 'Részletes áttekintés', subtitle: '', paragraphs: [safeTopic], highlights: [], callout: { type: 'science', title: 'Kulcs tanulság', text: '' } }];
    out.deepDiveChapters = rawCh.map((ch, idx) => ({
      number: String(ch?.number || String(idx + 1).padStart(2, '0')),
      title: String(ch?.title || `${idx + 1}. Fejezet`),
      subtitle: String(ch?.subtitle || ''),
      paragraphs: Array.isArray(ch?.paragraphs) ? ch.paragraphs.filter(Boolean).map(String) : [String(ch?.paragraphs || '')],
      highlights: Array.isArray(ch?.highlights) ? ch.highlights.filter(Boolean).map(String) : [],
      callout: {
        type: ['science', 'tip', 'warning'].includes(ch?.callout?.type) ? ch.callout.type : 'science',
        title: String(ch?.callout?.title || 'Kulcs tanulság'),
        text: String(ch?.callout?.text || '')
      }
    }));
  }

  if (modSet.has('mechanism')) {
    const mech = d.mechanism && typeof d.mechanism === 'object' ? d.mechanism : {};
    out.mechanism = {
      summary: String(mech.summary || ''),
      steps: Array.isArray(mech.steps)
        ? mech.steps.map((s, idx) => ({
            stepNumber: Number(s?.stepNumber) || idx + 1,
            title: String(s?.title || `${idx + 1}. lépés`),
            detail: String(s?.detail || ''),
            level: String(s?.level || 'Mechanizmus')
          }))
        : []
    };
  }

  if (modSet.has('glossary')) {
    out.glossary = Array.isArray(d.glossary)
      ? d.glossary.map((g) => ({
          term: String(g?.term || ''),
          simpleDefinition: String(g?.simpleDefinition || ''),
          contextNote: String(g?.contextNote || '')
        })).filter((g) => g.term)
      : [];
  }

  if (modSet.has('faq')) {
    out.faq = Array.isArray(d.faq)
      ? d.faq.map((f) => ({
          question: String(f?.question || ''),
          answer: String(f?.answer || '')
        })).filter((f) => f.question && f.answer)
      : [];
  }

  if (modSet.has('historyTimeline')) {
    out.historyTimeline = Array.isArray(d.historyTimeline)
      ? d.historyTimeline.map((h) => ({
          period: String(h?.period || ''),
          title: String(h?.title || ''),
          description: String(h?.description || ''),
          significance: String(h?.significance || '')
        })).filter((h) => h.title)
      : [];
  }

  if (modSet.has('futureTrends')) {
    out.futureTrends = Array.isArray(d.futureTrends)
      ? d.futureTrends.map((t) => ({
          trend: String(t?.trend || ''),
          horizon: String(t?.horizon || '3–5 év'),
          maturity: ['Kísérleti', 'Klinikai', 'Küszöbön'].includes(t?.maturity) ? t.maturity : String(t?.maturity || 'Kísérleti'),
          summary: String(t?.summary || '')
        })).filter((t) => t.trend)
      : [];
  }

  if (modSet.has('statsBox')) {
    out.statsBox = Array.isArray(d.statsBox)
      ? d.statsBox.map((s) => ({
          value: String(s?.value || '—'),
          label: String(s?.label || ''),
          context: String(s?.context || ''),
          sourceHint: String(s?.sourceHint || '')
        })).filter((s) => s.label)
      : [];
  }

  if (modSet.has('eli5Analogy')) {
    const eli = d.eli5Analogy && typeof d.eli5Analogy === 'object' ? d.eli5Analogy : {};
    out.eli5Analogy = {
      title: String(eli.title || (isEn ? 'Everyday Analogy' : 'Hétköznapi hasonlat')),
      analogy: String(eli.analogy || ''),
      mappingPoints: Array.isArray(eli.mappingPoints)
        ? eli.mappingPoints.map((mp) => ({
            concept: String(mp?.concept || ''),
            everydayEquivalent: String(mp?.everydayEquivalent || '')
          })).filter((mp) => mp.concept)
        : []
    };
  }

  if (modSet.has('miniQuiz')) {
    out.miniQuiz = Array.isArray(d.miniQuiz)
      ? d.miniQuiz.slice(0, 5).map((q) => {
          const opts = Array.isArray(q?.options) ? q.options.slice(0, 4).map(String) : [];
          while (opts.length < 4) opts.push('—');
          const ci = Number(q?.correctIndex);
          return {
            question: String(q?.question || ''),
            options: opts,
            correctIndex: Number.isInteger(ci) && ci >= 0 && ci < 4 ? ci : 0,
            explanation: String(q?.explanation || '')
          };
        }).filter((q) => q.question)
      : [];
  }

  if (modSet.has('flashcards')) {
    out.flashcards = Array.isArray(d.flashcards)
      ? d.flashcards.slice(0, 8).map((fc) => ({
          front: String(fc?.front || ''),
          back: String(fc?.back || ''),
          tag: String(fc?.tag || 'Kulcsfogalom')
        })).filter((fc) => fc.front && fc.back)
      : [];
  }

  if (modSet.has('roadmap')) {
    const rawR = Array.isArray(d.roadmap) && d.roadmap.length > 0
      ? d.roadmap
      : [{ stepNumber: 1, phase: '1. szakasz', title: isEn ? 'Foundations' : 'Alapok', description: '', actions: [] }];
    out.roadmap = rawR.map((r, idx) => ({
      stepNumber: Number(r?.stepNumber) || idx + 1,
      phase: String(r?.phase || `${idx + 1}. szakasz`),
      title: String(r?.title || `Lépés ${idx + 1}`),
      description: String(r?.description || ''),
      actions: Array.isArray(r?.actions) ? r.actions.filter(Boolean).map(String) : []
    }));
  }

  if (modSet.has('checklist')) {
    out.checklist = Array.isArray(d.checklist)
      ? d.checklist.slice(0, 10).map((c, idx) => ({
          id: String(c?.id || `chk_${idx + 1}`),
          task: String(c?.task || ''),
          category: String(c?.category || 'Rutin'),
          priority: ['Magas', 'Közepes', 'Opcionális'].includes(c?.priority) ? c.priority : 'Közepes'
        })).filter((c) => c.task)
      : [];
  }

  if (modSet.has('pareto8020')) {
    const p = d.pareto8020 && typeof d.pareto8020 === 'object' ? d.pareto8020 : {};
    out.pareto8020 = {
      highImpact20: Array.isArray(p.highImpact20)
        ? p.highImpact20.map((i) => ({
            action: String(i?.action || ''),
            whyItMatters: String(i?.whyItMatters || ''),
            impactLabel: String(i?.impactLabel || '80% hatás')
          })).filter((i) => i.action)
        : [],
      lowImpact80: Array.isArray(p.lowImpact80)
        ? p.lowImpact80.map((i) => ({
            distraction: String(i?.distraction || ''),
            whySkip: String(i?.whySkip || '')
          })).filter((i) => i.distraction)
        : []
    };
  }

  if (modSet.has('prosCons')) {
    const pc = d.prosCons && typeof d.prosCons === 'object' ? d.prosCons : {};
    out.prosCons = {
      pros: Array.isArray(pc.pros)
        ? pc.pros.map((x) => ({ title: String(x?.title || ''), detail: String(x?.detail || '') })).filter((x) => x.title)
        : [],
      cons: Array.isArray(pc.cons)
        ? pc.cons.map((x) => ({ title: String(x?.title || ''), detail: String(x?.detail || '') })).filter((x) => x.title)
        : []
    };
  }

  if (modSet.has('mistakes')) {
    out.mistakes = Array.isArray(d.mistakes)
      ? d.mistakes.map((m) => ({
          mistake: String(m?.mistake || ''),
          consequence: String(m?.consequence || ''),
          betterAlternative: String(m?.betterAlternative || '')
        })).filter((m) => m.mistake)
      : [];
  }

  if (modSet.has('costTimeline')) {
    const ct = d.costTimeline && typeof d.costTimeline === 'object' ? d.costTimeline : {};
    out.costTimeline = {
      budgetTiers: Array.isArray(ct.budgetTiers)
        ? ct.budgetTiers.map((b) => ({
            tier: String(b?.tier || ''),
            range: String(b?.range || ''),
            includes: String(b?.includes || '')
          })).filter((b) => b.tier)
        : [],
      milestones: Array.isArray(ct.milestones)
        ? ct.milestones.map((m) => ({
            timeframe: String(m?.timeframe || ''),
            realisticOutcome: String(m?.realisticOutcome || '')
          })).filter((m) => m.timeframe)
        : [],
      naturalCeiling: String(ct.naturalCeiling || '')
    };
  }

  if (modSet.has('comparisonMatrix')) {
    const cm = d.comparisonMatrix && typeof d.comparisonMatrix === 'object' ? d.comparisonMatrix : {};
    out.comparisonMatrix = {
      columns: Array.isArray(cm.columns) && cm.columns.length >= 4
        ? cm.columns.slice(0, 6).map(String)
        : ['Módszer', 'Hatás', 'Bizonyíték', 'Költség', 'Kockázat', 'Időigény'],
      rows: Array.isArray(cm.rows)
        ? cm.rows.map((r) => ({
            method: String(r?.method || ''),
            effect: String(r?.effect || '—'),
            evidence: String(r?.evidence || '—'),
            cost: String(r?.cost || '—'),
            risk: String(r?.risk || '—'),
            time: String(r?.time || '—'),
            verdict: String(r?.verdict || '')
          })).filter((r) => r.method)
        : []
    };
  }

  if (modSet.has('skillLevels')) {
    const sl = d.skillLevels && typeof d.skillLevels === 'object' ? d.skillLevels : {};
    const normLv = (lv) => ({
      goal: String(lv?.goal || ''),
      steps: Array.isArray(lv?.steps) ? lv.steps.filter(Boolean).map(String) : [],
      avoid: String(lv?.avoid || '')
    });
    out.skillLevels = {
      beginner: normLv(sl.beginner),
      intermediate: normLv(sl.intermediate),
      advanced: normLv(sl.advanced)
    };
  }

  if (modSet.has('whoIsItFor')) {
    const w = d.whoIsItFor && typeof d.whoIsItFor === 'object' ? d.whoIsItFor : {};
    out.whoIsItFor = {
      idealFor: Array.isArray(w.idealFor) ? w.idealFor.filter(Boolean).map(String) : [],
      notFor: Array.isArray(w.notFor) ? w.notFor.filter(Boolean).map(String) : [],
      consultFirst: Array.isArray(w.consultFirst) ? w.consultFirst.filter(Boolean).map(String) : []
    };
  }

  if (modSet.has('gearIngredients')) {
    const gi = d.gearIngredients && typeof d.gearIngredients === 'object' ? d.gearIngredients : {};
    out.gearIngredients = {
      lookFor: Array.isArray(gi.lookFor)
        ? gi.lookFor.map((l) => ({
            name: String(l?.name || ''),
            role: String(l?.role || ''),
            qualitySignal: String(l?.qualitySignal || '')
          })).filter((l) => l.name)
        : [],
      avoid: Array.isArray(gi.avoid)
        ? gi.avoid.map((a) => ({
            name: String(a?.name || ''),
            reason: String(a?.reason || '')
          })).filter((a) => a.name)
        : []
    };
  }

  if (modSet.has('caseStudies')) {
    out.caseStudies = Array.isArray(d.caseStudies)
      ? d.caseStudies.map((cs) => ({
          persona: String(cs?.persona || ''),
          startingPoint: String(cs?.startingPoint || ''),
          strategy: String(cs?.strategy || ''),
          realisticOutcome: String(cs?.realisticOutcome || ''),
          takeaway: String(cs?.takeaway || '')
        })).filter((cs) => cs.persona)
      : [];
  }

  if (modSet.has('expertQuestions')) {
    const eq = d.expertQuestions && typeof d.expertQuestions === 'object' ? d.expertQuestions : {};
    out.expertQuestions = {
      specialistType: String(eq.specialistType || (isEn ? 'Relevant Specialist' : 'Szakorvos / Szakértő')),
      questions: Array.isArray(eq.questions)
        ? eq.questions.map((q) => ({
            question: String(q?.question || ''),
            whyAsk: String(q?.whyAsk || '')
          })).filter((q) => q.question)
        : []
    };
  }

  // Videos: STRICTLY filter & synthesize only requested platforms
  const allowTikTok = modSet.has('tiktokVideos');
  const allowYouTube = modSet.has('youtubeVideos');
  if (allowTikTok || allowYouTube) {
    const rawV = Array.isArray(d.videos) ? d.videos : [];
    const fallbackPool = buildFallbackVideosForPlatforms(safeTopic, out.impactFactors, isEn, allowTikTok, allowYouTube);
    const videos = [];
    const seenVideoKeys = new Set();

    const pushVideoUnique = (vid) => {
      if (vid.platform === 'tiktok' && !allowTikTok) return;
      if (vid.platform === 'youtube' && !allowYouTube) return;
      const key = vid.youtubeId
        ? `yt:${vid.youtubeId}`
        : vid.verified
          ? `url:${vid.url.toLowerCase()}`
          : `s:${vid.platform}:${vid.title.toLowerCase().trim()}`;
      if (seenVideoKeys.has(key)) return;
      seenVideoKeys.add(key);
      videos.push(vid);
    };

    const mapAiVid = (v) => {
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

    for (const gv of groundedVideos) pushVideoUnique(gv);
    for (const av of rawV) pushVideoUnique(mapAiVid(av));
    const minTarget = allowTikTok && allowYouTube ? 6 : 4;
    for (const fv of fallbackPool) {
      if (videos.length >= minTarget) break;
      pushVideoUnique(mapAiVid(fv));
    }
    out.videos = videos;
  }

  if (modSet.has('podcasts')) {
    out.podcasts = Array.isArray(d.podcasts)
      ? d.podcasts.slice(0, 4).map((p) => {
          const sq = String(p?.searchQuery || `${p?.title || safeTopic} ${p?.hostOrAngle || ''}`).trim();
          return {
            title: String(p?.title || safeTopic),
            hostOrAngle: String(p?.hostOrAngle || 'Podcast / Interjú'),
            topicFocus: String(p?.topicFocus || ''),
            spotifySearchUrl: `https://open.spotify.com/search/${encodeURIComponent(sq)}/episodes`,
            youtubeSearchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(sq + ' podcast')}`
          };
        }).filter((p) => p.title)
      : [];
  }

  if (modSet.has('redditThreads')) {
    out.redditThreads = Array.isArray(d.redditThreads)
      ? d.redditThreads.slice(0, 4).map((r) => {
          const sq = String(r?.searchQuery || `${r?.subreddit || ''} ${safeTopic}`).trim();
          return {
            subreddit: String(r?.subreddit || 'r/science'),
            discussionAngle: String(r?.discussionAngle || ''),
            communityTakeaway: String(r?.communityTakeaway || ''),
            searchUrl: `https://www.reddit.com/search/?q=${encodeURIComponent(sq)}`
          };
        }).filter((r) => r.discussionAngle || r.communityTakeaway)
      : [];
  }

  if (modSet.has('books')) {
    out.books = Array.isArray(d.books)
      ? d.books.slice(0, 4).map((b) => {
          const sq = String(b?.searchQuery || `${b?.title || ''} ${b?.author || ''}`).trim() || safeTopic;
          return {
            title: String(b?.title || ''),
            author: String(b?.author || ''),
            yearOrEra: String(b?.yearOrEra || ''),
            whyRead: String(b?.whyRead || ''),
            searchUrl: `https://www.google.com/search?tbm=bks&q=${encodeURIComponent(sq)}`
          };
        }).filter((b) => b.title)
      : [];
  }

  // Sources: respect scientificSources & encyclopedicSources toggles
  const allowSci = modSet.has('scientificSources');
  const allowEncyc = modSet.has('encyclopedicSources');
  if (allowSci || allowEncyc) {
    const mergedSources = [];
    const seenKeys = new Set();

    const pushSource = (src) => {
      const titleKey = (src.title || '').toLowerCase().replace(/[^a-z0-9áéíóöőúüű]+/gi, ' ').trim();
      const urlKey = src.url ? src.url.toLowerCase().trim() : '';
      if (!titleKey && !urlKey) return;
      if ((urlKey && seenKeys.has('u:' + urlKey)) || (titleKey && seenKeys.has('t:' + titleKey))) return;
      if (urlKey) seenKeys.add('u:' + urlKey);
      if (titleKey) seenKeys.add('t:' + titleKey);
      mergedSources.push(src);
    };

    for (const gs of groundedSources) {
      const isEncycItem = gs.provider === 'Wikipedia' || gs.urlType === 'wikipedia';
      if (isEncycItem && !allowEncyc) continue;
      if (!isEncycItem && !allowSci && allowEncyc) continue;
      pushSource(gs);
    }

    const aiSources = Array.isArray(d.sources) ? d.sources : [];
    for (const s of aiSources) {
      if (mergedSources.length >= 10) break;
      const urlType = String(s?.urlType || 'web').toLowerCase();
      const isEncyc = urlType === 'wikipedia' || urlType === 'web';
      const isSci = urlType === 'pubmed' || urlType === 'scholar';
      if (isSci && !allowSci) continue;
      if (isEncyc && !allowEncyc && allowSci && urlType === 'wikipedia') continue;
      const domain =
        urlType === 'pubmed'
          ? 'pubmed.ncbi.nlm.nih.gov'
          : urlType === 'scholar'
            ? 'scholar.google.com'
            : urlType === 'wikipedia'
              ? 'en.wikipedia.org'
              : String(s?.publication || 'web');
      pushSource({
        title: String(s?.title || (isEn ? 'Reference Source' : 'Szakmai forrás')),
        publication: String(s?.publication || (isEn ? 'Research Database' : 'Kutatási adatbázis')),
        publisher: String(s?.publication || ''),
        domain,
        year: null,
        citations: null,
        provider: undefined,
        category: String(s?.category || 'Szakmai forrás'),
        whyCredible: String(s?.whyCredible || 'Ellenőrizhető szakmai forrás.'),
        summary: String(s?.summary || ''),
        urlType,
        url: isValidHttpUrl(s?.url) ? String(s.url).trim() : undefined,
        verified: false,
        searchQuery: String(s?.searchQuery || s?.title || safeTopic)
      });
    }

    if (allowSci && mergedSources.length < 4) {
      pushSource({
        title: `${safeTopic} — PubMed`,
        publication: 'PubMed / NIH',
        publisher: 'PubMed / NIH',
        domain: 'pubmed.ncbi.nlm.nih.gov',
        year: null,
        citations: null,
        category: 'Tudományos / PubMed',
        whyCredible: 'Nemzetközi orvosi és élettudományi kutatási adatbázis.',
        summary: 'Közvetlen hozzáférés a témához kapcsolódó lektorált publikációkhoz.',
        urlType: 'pubmed',
        verified: false,
        searchQuery: safeTopic
      });
      pushSource({
        title: `${safeTopic} — Google Scholar`,
        publication: 'Google Scholar',
        publisher: 'Google Scholar',
        domain: 'scholar.google.com',
        year: null,
        citations: null,
        category: 'Google Scholar',
        whyCredible: 'Tudományos folyóiratok és egyetemi publikációk gyűjtőhelye.',
        summary: 'Széles körű akadémiai cikkek és idézettségi adatok.',
        urlType: 'scholar',
        verified: false,
        searchQuery: safeTopic
      });
    }
    out.sources = mergedSources;
  }

  if (modSet.has('followUpTopics')) {
    const arr = Array.isArray(d.followUpTopics)
      ? d.followUpTopics.map((t) => sanitizeTopic(String(t || ''))).filter(Boolean).slice(0, 5)
      : [];
    out.followUpTopics = arr.length > 0
      ? arr
      : isEn
        ? [`${safeTopic} clinical trials`, `${safeTopic} safety`, `${safeTopic} mechanisms`, `${safeTopic} myths`]
        : [`${safeTopic} klinikai vizsgálatok`, `${safeTopic} biztonságosság`, `${safeTopic} mechanizmus`, `${safeTopic} tények`];
  }

  return out;
}
