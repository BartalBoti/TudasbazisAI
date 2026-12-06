(function () {
  'use strict';

  const MODULE_CATEGORIES = [
    { id: 'core_credibility', label: 'Alap, Hitelesség & Hype-szűrő', engine: 'core' },
    { id: 'deep_science', label: 'Mélyelemzés, Tudomány & Tanulás', engine: 'deep' },
    { id: 'action_decision', label: 'Gyakorlati Akció & Döntéstámogatás', engine: 'action' },
    { id: 'media_sources', label: 'Média, Közösség & Források', engine: 'core' }
  ];

  const MODULES = [
    // Category 1 — Alap, Hitelesség & Hype-szűrő (8 modules -> core)
    { id: 'tldr', category: 'core_credibility', engine: 'core', label: 'Gyors összefoglaló (TL;DR)', icon: '⚡', hint: '3–5 ütős, lényegretörő kulcspont' },
    { id: 'gauges', category: 'core_credibility', engine: 'core', label: 'Hitelességi mérőórák', icon: '🎯', hint: '3 SVG körgyűrű: Tudomány, Szakértők, Hype' },
    { id: 'kpis', category: 'core_credibility', engine: 'core', label: 'Fő KPI mutatókártyák', icon: '📊', hint: '4 gyors áttekintő metrika kártya' },
    { id: 'chart', category: 'core_credibility', engine: 'core', label: 'Hatékonyság vs. Bizonyíték', icon: '📈', hint: 'Interaktív összehasonlító sávdiagram' },
    { id: 'factMyth', category: 'core_credibility', engine: 'core', label: 'Tény vs. Mítosz kártyák', icon: '⚖️', hint: 'Virális tévhitek és cáfolatuk egymás mellett' },
    { id: 'safetyNote', category: 'core_credibility', engine: 'core', label: 'Biztonsági figyelmeztető', icon: '🛡️', hint: 'Kontextuális egészségügyi/kockázati jelzés' },
    { id: 'communityVsLab', category: 'core_credibility', engine: 'core', label: 'Közösség vs. Labor konszenzus', icon: '🔬', hint: 'Reddit/TikTok vélemények vs. tudomány' },
    { id: 'marketingFilter', category: 'core_credibility', engine: 'core', label: 'Marketing & érdekellentét-szűrő', icon: '🕵️', hint: '„Ki profitál ebből?” és vörös zászlók' },

    // Category 2 — Mélyelemzés, Tudomány & Tanulás (10 modules -> deep)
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

    // Category 3 — Gyakorlati Akció & Döntéstámogatás (12 modules -> action)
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

    // Category 4 — Média, Közösség & Források (8 modules -> core)
    { id: 'tiktokVideos', category: 'media_sources', engine: 'core', label: 'TikTok videóajánlók', icon: '🎵', hint: 'Célzott rövid videós keresések' },
    { id: 'youtubeVideos', category: 'media_sources', engine: 'core', label: 'YouTube videóajánlók', icon: '▶️', hint: 'Mélyelemző YouTube előadások' },
    { id: 'podcasts', category: 'media_sources', engine: 'core', label: 'Podcast & hosszú interjúk', icon: '🎙️', hint: 'Szakértői beszélgetések Spotify/YouTube-on' },
    { id: 'redditThreads', category: 'media_sources', engine: 'core', label: 'Reddit & Fórum szálak', icon: '💬', hint: 'Közösségi tapasztalatok és viták' },
    { id: 'books', category: 'media_sources', engine: 'core', label: 'Könyv- és olvasmányajánló', icon: '📕', hint: 'Meghatározó szakkönyvek és monográfiák' },
    { id: 'scientificSources', category: 'media_sources', engine: 'core', label: 'Élő tudományos források', icon: '🧬', hint: 'PubMed & OpenAlex lektorált cikkek' },
    { id: 'encyclopedicSources', category: 'media_sources', engine: 'core', label: 'Enciklopédikus & hivatalos', icon: '🌐', hint: 'Wikipedia és szakmai irányelvek' },
    { id: 'followUpTopics', category: 'media_sources', engine: 'core', label: 'További kutatási irányok', icon: '🔍', hint: '1 kattintásos altéma javaslatok' }
  ];

  const MODULE_MAP = {};
  MODULES.forEach((m, idx) => {
    MODULE_MAP[m.id] = { id: m.id, category: m.category, engine: m.engine, label: m.label, icon: m.icon, hint: m.hint, index: idx };
  });

  const PRESETS = {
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

  const STYLE_CONTROLS = {
    tone: [
      { id: 'accessible', label: 'Közérthető' },
      { id: 'balanced', label: 'Kiegyensúlyozott' },
      { id: 'academic', label: 'Szakértői / Akadémiai' },
      { id: 'skeptical', label: 'Szkeptikus / Hype-romboló' }
    ],
    strictness: [
      { id: 'strict', label: 'Csak erős tudomány' },
      { id: 'balanced', label: 'Kiegyensúlyozott' },
      { id: 'exploratory', label: 'Trendek & kísérleti is' }
    ],
    region: [
      { id: 'hu_eu', label: 'Magyar / EU' },
      { id: 'global', label: 'Nemzetközi' }
    ]
  };

  const DEFAULT_STYLE = { tone: 'balanced', strictness: 'balanced', region: 'hu_eu' };

  function sanitizeModules(input) {
    if (!Array.isArray(input) || input.length === 0) return PRESETS.default.modules.slice();
    const seen = new Set();
    const out = [];
    input.forEach((id) => {
      if (typeof id === 'string' && MODULE_MAP[id] && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    });
    return out.length > 0 ? out : PRESETS.default.modules.slice();
  }

  function sanitizeStyle(input) {
    const s = input && typeof input === 'object' ? input : {};
    const validTone = STYLE_CONTROLS.tone.some((o) => o.id === s.tone) ? s.tone : DEFAULT_STYLE.tone;
    const validStrict = STYLE_CONTROLS.strictness.some((o) => o.id === s.strictness) ? s.strictness : DEFAULT_STYLE.strictness;
    const validRegion = STYLE_CONTROLS.region.some((o) => o.id === s.region) ? s.region : DEFAULT_STYLE.region;
    return { tone: validTone, strictness: validStrict, region: validRegion };
  }

  function partitionModulesForEngines(selectedModules, depth) {
    const sanitized = sanitizeModules(selectedModules);
    if (depth !== 'pro' && depth !== 'deep' && sanitized.length <= 12) {
      return { mode: 'single', engines: { full: sanitized } };
    }
    const engines = {};
    sanitized.forEach((id) => {
      const def = MODULE_MAP[id];
      if (!def) return;
      if (!engines[def.engine]) engines[def.engine] = [];
      engines[def.engine].push(id);
    });
    return { mode: 'multi', engines };
  }

  function encodeModulesMask(selectedModules) {
    const sanitized = sanitizeModules(selectedModules);
    let mask = 0n;
    sanitized.forEach((id) => {
      const def = MODULE_MAP[id];
      if (def) mask |= (1n << BigInt(def.index));
    });
    return mask.toString(36);
  }

  function decodeModulesMask(maskStr) {
    if (typeof maskStr !== 'string' || !/^[0-9a-z]+$/i.test(maskStr.trim())) return null;
    try {
      let val = 0n;
      const digits = '0123456789abcdefghijklmnopqrstuvwxyz';
      const clean = maskStr.trim().toLowerCase();
      for (let i = 0; i < clean.length; i++) {
        const d = digits.indexOf(clean[i]);
        if (d === -1) return null;
        val = val * 36n + BigInt(d);
      }
      const res = [];
      for (let i = 0; i < MODULES.length; i++) {
        if ((val & (1n << BigInt(i))) !== 0n) res.push(MODULES[i].id);
      }
      return res.length > 0 ? res : null;
    } catch (_e) {
      return null;
    }
  }

  function detectMatchingPreset(selectedModules) {
    const set = new Set(sanitizeModules(selectedModules));
    const keys = Object.keys(PRESETS);
    for (let i = 0; i < keys.length; i++) {
      const p = PRESETS[keys[i]];
      if (p.modules.length === set.size && p.modules.every((id) => set.has(id))) {
        return p.id;
      }
    }
    return 'custom';
  }

  window.TUDASTER_MODULES = {
    MODULE_CATEGORIES,
    MODULES,
    MODULE_MAP,
    ALL_MODULE_IDS: MODULES.map((m) => m.id),
    PRESETS,
    STYLE_CONTROLS,
    DEFAULT_STYLE,
    sanitizeModules,
    sanitizeStyle,
    partitionModulesForEngines,
    encodeModulesMask,
    decodeModulesMask,
    detectMatchingPreset
  };
})();
