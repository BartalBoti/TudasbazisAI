/**
 * Canonical 38-Module Registry, Presets, Style Controls, Bitmask Codec & Engine Partitioner
 * Shared source of truth for TudásTér AI Backend (Node ESM).
 */

export const MODULE_CATEGORIES = [
  { id: 'core_credibility', label: 'Alap, Hitelesség & Hype-szűrő', engine: 'core' },
  { id: 'deep_science', label: 'Mélyelemzés, Tudomány & Tanulás', engine: 'deep' },
  { id: 'action_decision', label: 'Gyakorlati Akció & Döntéstámogatás', engine: 'action' },
  { id: 'media_sources', label: 'Média, Közösség & Források', engine: 'core' }
];

export const MODULES = [
  // Category 1 — Alap, Hitelesség & Hype-szűrő (8 modules -> engine: core)
  { id: 'tldr', category: 'core_credibility', engine: 'core', label: 'Gyors összefoglaló (TL;DR)', icon: '⚡', hint: '3–5 ütős, lényegretörő kulcspont' },
  { id: 'gauges', category: 'core_credibility', engine: 'core', label: 'Hitelességi mérőórák', icon: '🎯', hint: '3 SVG körgyűrű: Tudomány, Szakértők, Hype' },
  { id: 'kpis', category: 'core_credibility', engine: 'core', label: 'Fő KPI mutatókártyák', icon: '📊', hint: '4 gyors áttekintő metrika kártya' },
  { id: 'chart', category: 'core_credibility', engine: 'core', label: 'Hatékonyság vs. Bizonyíték', icon: '📈', hint: 'Interaktív összehasonlító sávdiagram' },
  { id: 'factMyth', category: 'core_credibility', engine: 'core', label: 'Tény vs. Mítosz kártyák', icon: '⚖️', hint: 'Virális tévhitek és cáfolatuk egymás mellett' },
  { id: 'safetyNote', category: 'core_credibility', engine: 'core', label: 'Biztonsági figyelmeztető', icon: '🛡️', hint: 'Kontextuális egészségügyi/kockázati jelzés' },
  { id: 'communityVsLab', category: 'core_credibility', engine: 'core', label: 'Közösség vs. Labor konszenzus', icon: '🔬', hint: 'Reddit/TikTok vélemények vs. tudomány' },
  { id: 'marketingFilter', category: 'core_credibility', engine: 'core', label: 'Marketing & érdekellentét-szűrő', icon: '🕵️', hint: '„Ki profitál ebből?” és vörös zászlók' },

  // Category 2 — Mélyelemzés, Tudomány & Tanulás (10 modules -> engine: deep)
  { id: 'chapters', category: 'deep_science', engine: 'deep', label: 'Részletes mélyelemzés', icon: '📖', hint: 'Strukturált fejezetek és kulcs tanulságok' },
  { id: 'mechanism', category: 'deep_science', engine: 'deep', label: 'Működési mechanizmus', icon: '⚙️', hint: '„A motorháztető alatt” lépésről lépésre' },
  { id: 'glossary', category: 'deep_science', engine: 'deep', label: 'Szakkifejezés-szótár', icon: '📚', hint: 'Fogalomtár közérthető magyarázatokkal' },
  { id: 'faq', category: 'deep_science', engine: 'deep', label: 'Gyakori kérdések (GYIK)', icon: '❓', hint: 'Lényeges kérdések és tömör válaszok' },
  { id: 'historyTimeline', category: 'deep_science', engine: 'deep', label: 'Történelmi & fejlődési idővonal', icon: '🕰️', hint: 'Korszakok és áttörések kronológiája' },
  { id: 'futureTrends', category: 'deep_science', engine: 'deep', label: 'Jövőbeli trendek & kutatások', icon: '🚀', hint: 'Kísérleti és küszöbön álló irányok' },
  { id: 'statsBox', category: 'deep_science', engine: 'deep', label: 'Statisztikák & Kulcsadatok', icon: '🔢', hint: 'Számszerűsített arányok és kutatási adatok' },
  { id: 'eli5Analogy', category: 'deep_science', engine: 'deep', label: 'Hétköznapi analógia (ELI5)', icon: '💡', hint: 'Egyszerű hasonlat az összetett témához' },
  { id: 'miniQuiz', category: 'deep_science', engine: 'deep', label: 'Interaktív Mini Kvíz', icon: '🧠', hint: '3–5 kérdéses azonnali tudáspróba' },
  { id: 'flashcards', category: 'deep_science', engine: 'deep', label: 'Tanulókártyák (Flashcards)', icon: '🃏', hint: 'Megfordítható interaktív kártyák' },

  // Category 3 — Gyakorlati Akció & Döntéstámogatás (12 modules -> engine: action)
  { id: 'roadmap', category: 'action_decision', engine: 'action', label: 'Lépésről lépésre útiterv', icon: '🗺️', hint: 'Időrendi megvalósítási ütemterv' },
  { id: 'checklist', category: 'action_decision', engine: 'action', label: 'Kipipálható akciólista', icon: '✅', hint: 'Menthető napi/heti teendőlista' },
  { id: 'pareto8020', category: 'action_decision', engine: 'action', label: '80/20 Pareto-gyorsítósáv', icon: '🏎️', hint: 'A 20% lépés, ami az eredmény 80%-át adja' },
  { id: 'prosCons', category: 'action_decision', engine: 'action', label: 'Előnyök vs. Hátrányok', icon: '➕', hint: 'Kiegyensúlyozott Pro / Kontra mérleg' },
  { id: 'mistakes', category: 'action_decision', engine: 'action', label: 'Gyakori hibák & Red Flag-ek', icon: '🚫', hint: '„Mit NE csinálj” és biztonságosabb alternatíva' },
  { id: 'costTimeline', category: 'action_decision', engine: 'action', label: 'Költség, Idő & 30/90/365 nap', icon: '💰', hint: 'Reális árszintek és elvárható eredmények' },
  { id: 'comparisonMatrix', category: 'action_decision', engine: 'action', label: 'Összehasonlító mátrix', icon: '📋', hint: 'Módszerek összevetése táblázatban' },
  { id: 'skillLevels', category: 'action_decision', engine: 'action', label: 'Kezdő / Haladó / Profi szintek', icon: '🪜', hint: 'Szintre szabott protokoll és elkerülendők' },
  { id: 'whoIsItFor', category: 'action_decision', engine: 'action', label: 'Kinek való / Kinek NEM?', icon: '👥', hint: 'Célcsoportok és ellenjavallatok' },
  { id: 'gearIngredients', category: 'action_decision', engine: 'action', label: 'Eszköz- és összetevő-kalauz', icon: '🧪', hint: 'Mit keress a címkén és mit kerülj el' },
  { id: 'caseStudies', category: 'action_decision', engine: 'action', label: 'Valós esettanulmányok', icon: '📁', hint: 'Életszerű forgatókönyvek és kimenetek' },
  { id: 'expertQuestions', category: 'action_decision', engine: 'action', label: 'Kérdések szakemberhez', icon: '🩺', hint: 'Konzultációra vihető célzott kérdéslista' },

  // Category 4 — Média, Közösség & Források (8 modules -> engine: core)
  { id: 'tiktokVideos', category: 'media_sources', engine: 'core', label: 'TikTok videóajánlók', icon: '🎵', hint: 'Célzott rövid videós keresések' },
  { id: 'youtubeVideos', category: 'media_sources', engine: 'core', label: 'YouTube videóajánlók', icon: '▶️', hint: 'Mélyelemző YouTube előadások' },
  { id: 'podcasts', category: 'media_sources', engine: 'core', label: 'Podcast & hosszú interjúk', icon: '🎙️', hint: 'Szakértői beszélgetések Spotify/YouTube-on' },
  { id: 'redditThreads', category: 'media_sources', engine: 'core', label: 'Reddit & Fórum szálak', icon: '💬', hint: 'Közösségi tapasztalatok és viták' },
  { id: 'books', category: 'media_sources', engine: 'core', label: 'Könyv- és olvasmányajánló', icon: '📕', hint: 'Meghatározó szakkönyvek és monográfiák' },
  { id: 'scientificSources', category: 'media_sources', engine: 'core', label: 'Élő tudományos források', icon: '🧬', hint: 'PubMed & OpenAlex lektorált cikkek' },
  { id: 'encyclopedicSources', category: 'media_sources', engine: 'core', label: 'Enciklopédikus & hivatalos', icon: '🌐', hint: 'Wikipedia és szakmai irányelvek' },
  { id: 'followUpTopics', category: 'media_sources', engine: 'core', label: 'További kutatási irányok', icon: '🔍', hint: '1 kattintásos altéma javaslatok' }
];

export const MODULE_MAP = new Map(MODULES.map((m, idx) => [m.id, { ...m, index: idx }]));
export const ALL_MODULE_IDS = MODULES.map((m) => m.id);

export const PRESETS = {
  default: {
    id: 'default',
    label: 'Alap Infografika',
    modules: [
      'tldr', 'gauges', 'kpis', 'chart', 'factMyth', 'safetyNote',
      'chapters', 'roadmap', 'tiktokVideos', 'youtubeVideos',
      'scientificSources', 'encyclopedicSources', 'followUpTopics'
    ]
  },
  flash: {
    id: 'flash',
    label: 'Villám Áttekintés',
    modules: ['tldr', 'gauges', 'prosCons', 'pareto8020', 'tiktokVideos', 'youtubeVideos']
  },
  hypeTest: {
    id: 'hypeTest',
    label: 'TikTok Hype-Teszt',
    modules: [
      'tldr', 'gauges', 'factMyth', 'communityVsLab', 'marketingFilter',
      'safetyNote', 'tiktokVideos', 'youtubeVideos', 'redditThreads', 'scientificSources'
    ]
  },
  actionPlan: {
    id: 'actionPlan',
    label: 'Gyakorlati Akcióterv',
    modules: [
      'tldr', 'roadmap', 'checklist', 'pareto8020', 'costTimeline',
      'mistakes', 'comparisonMatrix', 'skillLevels', 'whoIsItFor',
      'gearIngredients', 'tiktokVideos', 'youtubeVideos'
    ]
  },
  scienceDeep: {
    id: 'scienceDeep',
    label: 'Tudományos Mélyfúrás',
    modules: [
      'tldr', 'gauges', 'chart', 'chapters', 'mechanism', 'statsBox',
      'historyTimeline', 'glossary', 'scientificSources', 'encyclopedicSources', 'books'
    ]
  },
  studyMode: {
    id: 'studyMode',
    label: 'Tanulási & Vizsgamód',
    modules: [
      'tldr', 'chapters', 'eli5Analogy', 'glossary', 'historyTimeline',
      'miniQuiz', 'flashcards', 'faq', 'followUpTopics'
    ]
  }
};

export const STYLE_OPTIONS = {
  tone: ['accessible', 'balanced', 'academic', 'skeptical'],
  strictness: ['strict', 'balanced', 'exploratory'],
  region: ['hu_eu', 'global']
};

export const DEFAULT_STYLE = {
  tone: 'balanced',
  strictness: 'balanced',
  region: 'hu_eu'
};

/**
 * Sanitize and deduplicate requested module IDs; fall back to default preset if empty/invalid.
 */
export function sanitizeSelectedModules(inputModules) {
  if (!Array.isArray(inputModules) || inputModules.length === 0) {
    return PRESETS.default.modules.slice();
  }
  const seen = new Set();
  const valid = [];
  for (const id of inputModules) {
    if (typeof id === 'string' && MODULE_MAP.has(id) && !seen.has(id)) {
      seen.add(id);
      valid.push(id);
    }
  }
  return valid.length > 0 ? valid : PRESETS.default.modules.slice();
}

export function sanitizeStyle(inputStyle) {
  const s = inputStyle && typeof inputStyle === 'object' ? inputStyle : {};
  return {
    tone: STYLE_OPTIONS.tone.includes(s.tone) ? s.tone : DEFAULT_STYLE.tone,
    strictness: STYLE_OPTIONS.strictness.includes(s.strictness) ? s.strictness : DEFAULT_STYLE.strictness,
    region: STYLE_OPTIONS.region.includes(s.region) ? s.region : DEFAULT_STYLE.region
  };
}

/**
 * Partition selected modules into Single-Engine or Parallel Multi-Engine plan.
 */
export function partitionModulesForEngines(selectedModules, depth = 'detailed') {
  const sanitized = sanitizeSelectedModules(selectedModules);
  if (depth !== 'pro' && sanitized.length <= 12) {
    return { mode: 'single', engines: { full: sanitized } };
  }

  const engines = {};
  for (const modId of sanitized) {
    const def = MODULE_MAP.get(modId);
    if (!def) continue;
    if (!engines[def.engine]) engines[def.engine] = [];
    engines[def.engine].push(modId);
  }
  return { mode: 'multi', engines };
}

export function encodeModulesMask(selectedModules) {
  const sanitized = sanitizeSelectedModules(selectedModules);
  let mask = 0n;
  for (const id of sanitized) {
    const def = MODULE_MAP.get(id);
    if (def) mask |= 1n << BigInt(def.index);
  }
  return mask.toString(36);
}

export function decodeModulesMask(maskStr) {
  if (typeof maskStr !== 'string' || !/^[0-9a-z]+$/i.test(maskStr.trim())) {
    return null;
  }
  try {
    let val = 0n;
    const digits = '0123456789abcdefghijklmnopqrstuvwxyz';
    const clean = maskStr.trim().toLowerCase();
    for (const ch of clean) {
      const idx = digits.indexOf(ch);
      if (idx === -1) return null;
      val = val * 36n + BigInt(idx);
    }
    const result = [];
    for (let i = 0; i < MODULES.length; i++) {
      if ((val & (1n << BigInt(i))) !== 0n) {
        result.push(MODULES[i].id);
      }
    }
    return result.length > 0 ? result : null;
  } catch {
    return null;
  }
}
