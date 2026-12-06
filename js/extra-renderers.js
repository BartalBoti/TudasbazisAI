(function () {
  'use strict';

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtBold(val) {
    return esc(val).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }

  function safeSetStore(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (_e) {}
  }

  function safeGetStore(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function sectionCard(id, kickerColor, kickerText, title, sub, bodyHtml) {
    return `
      <section id="${esc(id)}" class="section-scroll glass-card mod-section-card">
        <div class="section-kicker" style="color:${kickerColor};">
          <span class="kicker-line"></span>
          <span>${esc(kickerText)}</span>
        </div>
        <h3 class="section-title">${esc(title)}</h3>
        ${sub ? `<p class="section-sub">${esc(sub)}</p>` : ''}
        ${bodyHtml}
      </section>
    `;
  }

  function renderCommunityVsLab(d) {
    if (!d) return '';
    const score = Math.max(0, Math.min(100, Math.round(Number(d.alignmentScore) || 50)));
    const divs = Array.isArray(d.keyDivergences) ? d.keyDivergences : [];
    const divHtml = divs.length
      ? `<div style="display:grid; gap:10px; margin-top:14px;">${divs.map(x => `
          <div class="sub-panel">
            <div style="font-weight:700; color:#fff; margin-bottom:6px;">${esc(x.claim)}</div>
            <div class="split-2" style="margin-top:0; gap:10px;">
              <div style="font-size:0.82rem; color:#fcd34d;"><strong>Közösség mondja:</strong> ${esc(x.communitySays)}</div>
              <div style="font-size:0.82rem; color:#6ee7b7;"><strong>Labor / Tudomány:</strong> ${esc(x.scienceSays)}</div>
            </div>
          </div>`).join('')}</div>`
      : '';

    return sectionCard(
      'mod-communityVsLab',
      '#22d3ee',
      'Közösségi Média vs. Tudomány',
      'Közösségi (Reddit/TikTok) vs. Labor Konszenzus',
      'Mennyire esik egybe az online közbeszéd a kontrollált kutatási adatokkal?',
      `
        <div class="split-2">
          <div class="sub-panel sub-panel-amber">
            <div style="font-weight:700; color:#fcd34d; margin-bottom:6px;">🌐 Közösségi narratíva</div>
            <p style="font-size:0.88rem; color:#e2e8f0; line-height:1.55;">${fmtBold(d.communityView)}</p>
          </div>
          <div class="sub-panel sub-panel-emerald">
            <div style="font-weight:700; color:#6ee7b7; margin-bottom:6px;">🔬 Laboratóriumi konszenzus</div>
            <p style="font-size:0.88rem; color:#e2e8f0; line-height:1.55;">${fmtBold(d.labConsensus)}</p>
          </div>
        </div>
        <div class="align-meter-wrap">
          <div style="display:flex; justify-content:space-between; font-size:0.82rem; font-weight:700;">
            <span style="color:#cbd5e1;">Egyezési index (Közösség vs. Tudomány)</span>
            <span style="color:#22d3ee;">${score}%</span>
          </div>
          <div class="align-meter-track"><div class="align-meter-fill" style="width:${score}%"></div></div>
        </div>
        ${divHtml}
      `
    );
  }

  function renderMarketingFilter(d) {
    if (!d) return '';
    const actors = Array.isArray(d.whoProfits) ? d.whoProfits : [];
    const flags = Array.isArray(d.redFlagTactics) ? d.redFlagTactics : [];
    return sectionCard(
      'mod-marketingFilter',
      '#fb7185',
      'Érdekellentét-Elemzés',
      'Marketing- & Érdekellentét-Szűrő („Ki profitál ebből?”)',
      'Hype-kockázat: ' + (d.hypeRiskLevel || 'Közepes'),
      `
        ${actors.length ? `<div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:14px;">
          ${actors.map(a => `<span class="badge badge-amber">💰 ${esc(a)}</span>`).join('')}
        </div>` : ''}
        ${flags.length ? `<div style="display:grid; gap:10px; margin-top:14px;">
          ${flags.map(f => `
            <div class="sub-panel sub-panel-rose">
              <div style="font-weight:700; color:#fda4af; margin-bottom:4px;">🚩 ${esc(f.tactic)}</div>
              <div style="font-size:0.85rem; color:#e2e8f0;"><strong>Valóságcheck:</strong> ${esc(f.realityCheck)}</div>
            </div>`).join('')}
        </div>` : ''}
        ${d.smartBuyerRule ? `<div class="sub-panel sub-panel-emerald" style="margin-top:14px;">
          <strong style="color:#6ee7b7;">Okos fogyasztói szabály:</strong> <span style="color:#e2e8f0;">${fmtBold(d.smartBuyerRule)}</span>
        </div>` : ''}
      `
    );
  }

  function renderMechanism(d) {
    if (!d || (!d.summary && (!d.steps || !d.steps.length))) return '';
    const steps = Array.isArray(d.steps) ? d.steps : [];
    return sectionCard(
      'mod-mechanism',
      '#818cf8',
      'A Motorháztető Alatt',
      'Működési Mechanizmus',
      d.summary || 'Folyamatok és biológiai/technikai lépések láncolata.',
      `<div class="flow-steps">${steps.map((s, idx) => `
        <div class="flow-step">
          <div class="flow-num">${esc(s.stepNumber || idx + 1)}</div>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:4px;">
              <strong style="color:#fff; font-size:0.95rem;">${esc(s.title)}</strong>
              ${s.level ? `<span class="badge badge-indigo" style="font-size:0.68rem;">${esc(s.level)}</span>` : ''}
            </div>
            <p style="font-size:0.86rem; color:#cbd5e1; line-height:1.55;">${fmtBold(s.detail)}</p>
          </div>
        </div>`).join('')}</div>`
    );
  }

  function renderGlossary(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-glossary',
      '#22d3ee',
      'Fogalomtár',
      'Szakkifejezés-Szótár',
      'A legfontosabb fogalmak közérthető definíciói.',
      `<div class="split-2">${items.map(g => `
        <div class="sub-panel">
          <div style="font-weight:800; color:#67e8f9; font-size:0.94rem; margin-bottom:4px;">${esc(g.term)}</div>
          <p style="font-size:0.85rem; color:#e2e8f0; line-height:1.5;">${esc(g.simpleDefinition)}</p>
          ${g.contextNote ? `<div style="font-size:0.76rem; color:#94a3b8; margin-top:6px;">💡 ${esc(g.contextNote)}</div>` : ''}
        </div>`).join('')}</div>`
    );
  }

  function renderFaq(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-faq',
      '#a5b4fc',
      'GYIK',
      'Gyakori Kérdések & Válaszok',
      'Kattints bármelyik kérdésre a bizonyítékalapú válaszhoz.',
      `<div class="faq-list">${items.map((f, idx) => `
        <details class="faq-item" ${idx === 0 ? 'open' : ''}>
          <summary><span>${esc(f.question)}</span><span style="color:#94a3b8;">▾</span></summary>
          <div class="faq-answer">${fmtBold(f.answer)}</div>
        </details>`).join('')}</div>`
    );
  }

  function renderHistoryTimeline(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-historyTimeline',
      '#fbbf24',
      'Kronológia',
      'Történelmi & Fejlődési Idővonal',
      'Hogyan jutott el a terület a kezdetektől a mai tudásig?',
      `<div class="flow-steps">${items.map(h => `
        <div class="flow-step">
          <span class="badge badge-amber" style="height:fit-content; flex-shrink:0;">${esc(h.period)}</span>
          <div style="flex:1; min-width:0;">
            <strong style="color:#fff; display:block; margin-bottom:4px;">${esc(h.title)}</strong>
            <p style="font-size:0.85rem; color:#cbd5e1; line-height:1.5;">${esc(h.description)}</p>
            ${h.significance ? `<div style="font-size:0.78rem; color:#fcd34d; margin-top:5px;">Jelentőség: ${esc(h.significance)}</div>` : ''}
          </div>
        </div>`).join('')}</div>`
    );
  }

  function renderFutureTrends(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-futureTrends',
      '#34d399',
      'Kitekintés',
      'Jövőbeli Trendek & Kutatási Irányok',
      'Milyen áttörések és klinikai fejlesztések várhatók?',
      `<div class="split-2">${items.map(t => `
        <div class="sub-panel sub-panel-indigo">
          <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
            <span class="badge badge-cyan">${esc(t.horizon)}</span>
            <span class="badge badge-emerald">${esc(t.maturity)}</span>
          </div>
          <div style="font-weight:700; color:#fff; margin-bottom:4px;">${esc(t.trend)}</div>
          <p style="font-size:0.85rem; color:#cbd5e1; line-height:1.5;">${esc(t.summary)}</p>
        </div>`).join('')}</div>`
    );
  }

  function renderStatsBox(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-statsBox',
      '#22d3ee',
      'Kvantitatív Adatok',
      'Statisztikák & Kulcsadatok',
      'Számszerűsített kutatási arányok és nagyságrendek.',
      `<div class="stats-tiles">${items.map(s => `
        <div class="stat-tile">
          <div class="stat-tile-val">${esc(s.value)}</div>
          <div class="stat-tile-label">${esc(s.label)}</div>
          <p class="stat-tile-ctx">${esc(s.context)}</p>
          ${s.sourceHint ? `<div style="font-size:0.7rem; color:#67e8f9; margin-top:6px;">${esc(s.sourceHint)}</div>` : ''}
        </div>`).join('')}</div>`
    );
  }

  function renderEli5(d) {
    if (!d || !d.analogy) return '';
    const maps = Array.isArray(d.mappingPoints) ? d.mappingPoints : [];
    return sectionCard(
      'mod-eli5Analogy',
      '#fbbf24',
      'Közérthető Magyarázat',
      'Hétköznapi Analógia: ' + (d.title || 'Egyszerűen'),
      'Bonyolult mechanizmus hétköznapi hasonlaton keresztül.',
      `
        <div class="sub-panel sub-panel-indigo" style="margin-top:12px;">
          <p style="font-size:0.94rem; color:#f8fafc; line-height:1.65;">${fmtBold(d.analogy)}</p>
        </div>
        ${maps.length ? `<div class="split-2" style="margin-top:12px;">${maps.map(m => `
          <div class="sub-panel">
            <div style="font-size:0.78rem; color:#94a3b8;">Szakmai fogalom: <strong style="color:#67e8f9;">${esc(m.concept)}</strong></div>
            <div style="font-size:0.86rem; color:#f1f5f9; margin-top:4px;">≈ ${esc(m.everydayEquivalent)}</div>
          </div>`).join('')}</div>` : ''}
      `
    );
  }

  function renderMiniQuiz(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-miniQuiz',
      '#a5b4fc',
      'Tudáspróba',
      'Interaktív Mini Kvíz',
      'Teszteld, mennyire sajátítottad el a téma lényegét!',
      `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:10px;">
          <span class="badge badge-indigo" id="quizScoreBadge">0 / ${items.length} megválaszolva</span>
        </div>
        <div class="quiz-stack" id="quizStack">
          ${items.map((q, qIdx) => `
            <div class="quiz-q-card" data-qidx="${qIdx}" data-correct="${q.correctIndex}">
              <div style="font-weight:700; color:#fff; font-size:0.94rem;">${qIdx + 1}. ${esc(q.question)}</div>
              <div class="quiz-options">
                ${(q.options || []).map((opt, oIdx) => `
                  <button type="button" class="quiz-opt-btn" data-oidx="${oIdx}">${esc(opt)}</button>
                `).join('')}
              </div>
              <div class="quiz-explain hidden">${esc(q.explanation)}</div>
            </div>
          `).join('')}
        </div>
      `
    );
  }

  function bindMiniQuiz(container, items) {
    const stack = container.querySelector('#quizStack');
    const scoreBadge = container.querySelector('#quizScoreBadge');
    if (!stack || !scoreBadge) return;
    const results = {};

    stack.querySelectorAll('.quiz-q-card').forEach((card) => {
      const qIdx = Number(card.dataset.qidx);
      const correctIdx = Number(card.dataset.correct);
      const explain = card.querySelector('.quiz-explain');
      const btns = card.querySelectorAll('.quiz-opt-btn');

      btns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (results[qIdx] !== undefined) return;
          const chosen = Number(btn.dataset.oidx);
          results[qIdx] = chosen === correctIdx;

          btns.forEach((b) => {
            b.disabled = true;
            const o = Number(b.dataset.oidx);
            if (o === correctIdx) b.classList.add('correct');
            else if (o === chosen) b.classList.add('wrong');
          });
          if (explain) explain.classList.remove('hidden');

          const answered = Object.keys(results).length;
          const correctCount = Object.values(results).filter(Boolean).length;
          scoreBadge.textContent = `${correctCount} / ${items.length} helyes (${answered} megválaszolva)`;
        });
      });
    });
  }

  function renderFlashcards(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-flashcards',
      '#22d3ee',
      'Aktív Ismétlés',
      'Tanulókártyák (Kattints a megfordításhoz)',
      'Gyors önellenőrzés a kulcsfogalmak rögzítéséhez.',
      `
        <div style="margin-top:10px;" class="no-print">
          <button type="button" id="flipAllCardsBtn" class="btn-ghost btn-sm">🔄 Mind megfordítása</button>
        </div>
        <div class="flashcards-grid" id="flashcardsGrid">
          ${items.map((fc, idx) => `
            <button type="button" class="flashcard-btn" data-fc="${idx}">
              <span class="badge badge-indigo" style="align-self:flex-start; font-size:0.68rem;">${esc(fc.tag || 'Kártya')}</span>
              <div class="flashcard-front">${esc(fc.front)}</div>
              <div class="flashcard-back">${esc(fc.back)}</div>
              <span style="font-size:0.7rem; color:#94a3b8;">Kattints a megfordításhoz ↻</span>
            </button>
          `).join('')}
        </div>
      `
    );
  }

  function bindFlashcards(container) {
    const grid = container.querySelector('#flashcardsGrid');
    const flipAll = container.querySelector('#flipAllCardsBtn');
    if (!grid) return;
    grid.querySelectorAll('.flashcard-btn').forEach((btn) => {
      btn.addEventListener('click', () => btn.classList.toggle('flipped'));
    });
    if (flipAll) {
      let allFlipped = false;
      flipAll.addEventListener('click', () => {
        allFlipped = !allFlipped;
        grid.querySelectorAll('.flashcard-btn').forEach((btn) => btn.classList.toggle('flipped', allFlipped));
      });
    }
  }

  function renderChecklist(items, topicKey) {
    if (!Array.isArray(items) || !items.length) return '';
    const storeKey = 'tudaster_chk_' + (topicKey || 'default').toLowerCase().slice(0, 48);
    const saved = safeGetStore(storeKey, {});
    const doneCount = items.filter((it) => Boolean(saved[it.id])).length;
    const pct = Math.round((doneCount / items.length) * 100);

    return sectionCard(
      'mod-checklist',
      '#34d399',
      'Interaktív Akciólista',
      'Kipipálható Akciólista',
      'A jelöléseid automatikusan mentődnek ehhez a témához.',
      `
        <div class="checklist-progress-row">
          <span class="badge badge-emerald" id="chkProgressBadge">${doneCount} / ${items.length} kész (${pct}%)</span>
          <div class="bar-track" style="max-width:260px;"><div id="chkProgressBar" class="bar-fill bar-ev" style="width:${pct}%"></div></div>
        </div>
        <div class="checklist-list" id="checklistList" data-storekey="${esc(storeKey)}">
          ${items.map((c) => {
            const isChecked = Boolean(saved[c.id]);
            return `
              <label class="checklist-item ${isChecked ? 'checked' : ''}">
                <input type="checkbox" data-chkid="${esc(c.id)}" ${isChecked ? 'checked' : ''} style="margin-top:4px; accent-color:#10b981; width:16px; height:16px;" />
                <div style="flex:1; min-width:0;">
                  <div class="checklist-task" style="font-size:0.88rem; color:#f1f5f9; font-weight:600;">${esc(c.task)}</div>
                  <div style="display:flex; gap:6px; margin-top:4px;">
                    <span class="query-tag">${esc(c.category)}</span>
                    <span class="query-tag" style="color:#6ee7b7;">${esc(c.priority)}</span>
                  </div>
                </div>
              </label>
            `;
          }).join('')}
        </div>
      `
    );
  }

  function bindChecklist(container, items) {
    const list = container.querySelector('#checklistList');
    const badge = container.querySelector('#chkProgressBadge');
    const bar = container.querySelector('#chkProgressBar');
    if (!list) return;
    const storeKey = list.dataset.storekey;

    list.querySelectorAll('input[type="checkbox"]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const stateMap = safeGetStore(storeKey, {});
        stateMap[inp.dataset.chkid] = inp.checked;
        safeSetStore(storeKey, stateMap);
        inp.closest('.checklist-item')?.classList.toggle('checked', inp.checked);

        const done = items.filter((it) => Boolean(stateMap[it.id])).length;
        const pct = Math.round((done / items.length) * 100);
        if (badge) badge.textContent = `${done} / ${items.length} kész (${pct}%)`;
        if (bar) bar.style.width = pct + '%';
      });
    });
  }

  function renderPareto(d) {
    if (!d) return '';
    const hi = Array.isArray(d.highImpact20) ? d.highImpact20 : [];
    const lo = Array.isArray(d.lowImpact80) ? d.lowImpact80 : [];
    return sectionCard(
      'mod-pareto8020',
      '#34d399',
      'Fókusz & Hatékonyság',
      '80/20 Pareto-Gyorsítósáv',
      'Melyik 20% lépés adja a valódi eredmény 80%-át, és mi a felesleges zaj?',
      `<div class="split-2">
        <div class="sub-panel sub-panel-emerald">
          <div style="font-weight:800; color:#6ee7b7; margin-bottom:10px;">🚀 A 20% nagy hatású lépések</div>
          <div style="display:grid; gap:10px;">${hi.map(i => `
            <div style="border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:8px;">
              <strong style="color:#fff; font-size:0.88rem;">${esc(i.action)}</strong>
              <p style="font-size:0.81rem; color:#cbd5e1; margin-top:3px;">${esc(i.whyItMatters)}</p>
            </div>`).join('')}</div>
        </div>
        <div class="sub-panel">
          <div style="font-weight:800; color:#94a3b8; margin-bottom:10px;">💨 A 80% alacsony megtérülésű zaj</div>
          <div style="display:grid; gap:10px;">${lo.map(i => `
            <div style="border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:8px;">
              <strong style="color:#e2e8f0; font-size:0.88rem;">${esc(i.distraction)}</strong>
              <p style="font-size:0.81rem; color:#94a3b8; margin-top:3px;">${esc(i.whySkip)}</p>
            </div>`).join('')}</div>
        </div>
      </div>`
    );
  }

  function renderProsCons(d) {
    if (!d) return '';
    const pros = Array.isArray(d.pros) ? d.pros : [];
    const cons = Array.isArray(d.cons) ? d.cons : [];
    return sectionCard(
      'mod-prosCons',
      '#22d3ee',
      'Döntési Mérleg',
      'Előnyök vs. Hátrányok',
      'Objektív mérlegelés a gyakorlati előnyökről és korlátokról.',
      `<div class="split-2">
        <div class="sub-panel sub-panel-emerald">
          <div style="font-weight:800; color:#6ee7b7; margin-bottom:10px;">✓ Előnyök (Pro)</div>
          <div style="display:grid; gap:10px;">${pros.map(p => `
            <div><strong style="color:#fff; font-size:0.88rem;">${esc(p.title)}</strong>
            <p style="font-size:0.82rem; color:#cbd5e1; margin-top:2px;">${esc(p.detail)}</p></div>`).join('')}</div>
        </div>
        <div class="sub-panel sub-panel-rose">
          <div style="font-weight:800; color:#fda4af; margin-bottom:10px;">✕ Hátrányok &amp; Kockázatok (Kontra)</div>
          <div style="display:grid; gap:10px;">${cons.map(c => `
            <div><strong style="color:#fff; font-size:0.88rem;">${esc(c.title)}</strong>
            <p style="font-size:0.82rem; color:#cbd5e1; margin-top:2px;">${esc(c.detail)}</p></div>`).join('')}</div>
        </div>
      </div>`
    );
  }

  function renderMistakes(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-mistakes',
      '#fb7185',
      'Hibaelkerülés',
      'Gyakori Hibák & Red Flag-ek („Mit NE csinálj”)',
      'Tipikus buktatók és a biztonságosabb, bizonyított alternatíva.',
      `<div class="split-2">${items.map(m => `
        <div class="sub-panel sub-panel-rose">
          <div style="font-weight:700; color:#fda4af; margin-bottom:4px;">🚫 ${esc(m.mistake)}</div>
          <p style="font-size:0.82rem; color:#cbd5e1; margin-bottom:8px;"><strong>Következmény:</strong> ${esc(m.consequence)}</p>
          <div style="font-size:0.82rem; color:#6ee7b7; background:rgba(16,185,129,0.1); padding:7px 10px; border-radius:8px;">
            <strong>✓ Helyette:</strong> ${esc(m.betterAlternative)}
          </div>
        </div>`).join('')}</div>`
    );
  }

  function renderCostTimeline(d) {
    if (!d) return '';
    const tiers = Array.isArray(d.budgetTiers) ? d.budgetTiers : [];
    const miles = Array.isArray(d.milestones) ? d.milestones : [];
    return sectionCard(
      'mod-costTimeline',
      '#fbbf24',
      'Költség & Időhorizont',
      'Költség, Idő & Realitás Idővonal (30 / 90 / 365 nap)',
      'Mekkora ráfordítással milyen reális eredmény várható?',
      `
        ${tiers.length ? `<div class="split-3">${tiers.map(t => `
          <div class="sub-panel">
            <div style="font-size:0.75rem; font-weight:700; color:#fcd34d;">${esc(t.tier)}</div>
            <div style="font-size:1.15rem; font-weight:800; color:#fff; margin:4px 0;">${esc(t.range)}</div>
            <p style="font-size:0.81rem; color:#cbd5e1;">${esc(t.includes)}</p>
          </div>`).join('')}</div>` : ''}
        ${miles.length ? `<div class="split-3">${miles.map(m => `
          <div class="sub-panel sub-panel-indigo">
            <span class="badge badge-cyan" style="margin-bottom:6px;">${esc(m.timeframe)}</span>
            <p style="font-size:0.84rem; color:#e2e8f0; line-height:1.5;">${esc(m.realisticOutcome)}</p>
          </div>`).join('')}</div>` : ''}
        ${d.naturalCeiling ? `<div class="sub-panel sub-panel-amber" style="margin-top:14px;">
          <strong style="color:#fcd34d;">Természetes plafon / realitás:</strong> <span style="color:#e2e8f0; font-size:0.86rem;">${esc(d.naturalCeiling)}</span>
        </div>` : ''}
      `
    );
  }

  function renderComparisonMatrix(d) {
    if (!d || !Array.isArray(d.rows) || !d.rows.length) return '';
    const cols = Array.isArray(d.columns) && d.columns.length >= 4
      ? d.columns
      : ['Módszer', 'Hatás', 'Bizonyíték', 'Költség', 'Kockázat', 'Időigény'];
    return sectionCard(
      'mod-comparisonMatrix',
      '#818cf8',
      'Összehasonlító Táblázat',
      'Összehasonlító Mátrix',
      'Módszerek és megoldások gyors összevetése 6 szempont alapján.',
      `<div class="matrix-scroll"><table class="matrix-table">
        <thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}<th>Összegzés</th></tr></thead>
        <tbody>
          ${d.rows.map(r => `<tr>
            <td style="font-weight:700; color:#fff;">${esc(r.method)}</td>
            <td>${esc(r.effect)}</td>
            <td>${esc(r.evidence)}</td>
            <td>${esc(r.cost)}</td>
            <td>${esc(r.risk)}</td>
            <td>${esc(r.time)}</td>
            <td style="color:#67e8f9; font-weight:600;">${esc(r.verdict)}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>`
    );
  }

  function renderSkillLevels(d) {
    if (!d) return '';
    const levels = [
      { key: 'beginner', label: 'Kezdő' },
      { key: 'intermediate', label: 'Haladó' },
      { key: 'advanced', label: 'Profi' }
    ];
    return sectionCard(
      'mod-skillLevels',
      '#22d3ee',
      'Szintre Szabott Protokoll',
      'Kezdő vs. Haladó vs. Profi Protokoll',
      'Válaszd ki a jelenlegi szintednek megfelelő megközelítést.',
      `
        <div class="skill-tabs-bar no-print" id="skillTabsBar">
          ${levels.map((l, idx) => `<button type="button" class="seg-btn skill-tab-btn ${idx === 0 ? 'active-cyan' : ''}" data-lv="${l.key}">${l.label}</button>`).join('')}
        </div>
        <div id="skillPanelsWrap">
          ${levels.map((l, idx) => {
            const obj = d[l.key] || {};
            const steps = Array.isArray(obj.steps) ? obj.steps : [];
            return `<div class="sub-panel ${idx === 0 ? '' : 'hidden'}" data-lvpanel="${l.key}">
              <div style="font-weight:700; color:#67e8f9; margin-bottom:8px;">🎯 Cél: ${esc(obj.goal || '—')}</div>
              ${steps.length ? `<ul style="margin:0 0 10px 18px; color:#e2e8f0; font-size:0.86rem; display:grid; gap:5px;">
                ${steps.map(s => `<li>${esc(s)}</li>`).join('')}
              </ul>` : ''}
              ${obj.avoid ? `<div style="font-size:0.82rem; color:#fda4af;"><strong>Kerülendő ezen a szinten:</strong> ${esc(obj.avoid)}</div>` : ''}
            </div>`;
          }).join('')}
        </div>
      `
    );
  }

  function bindSkillLevels(container) {
    const bar = container.querySelector('#skillTabsBar');
    const wrap = container.querySelector('#skillPanelsWrap');
    if (!bar || !wrap) return;
    bar.querySelectorAll('.skill-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.lv;
        bar.querySelectorAll('.skill-tab-btn').forEach((b) => b.classList.toggle('active-cyan', b === btn));
        wrap.querySelectorAll('[data-lvpanel]').forEach((p) => p.classList.toggle('hidden', p.dataset.lvpanel !== target));
      });
    });
  }

  function renderWhoIsItFor(d) {
    if (!d) return '';
    const ideal = Array.isArray(d.idealFor) ? d.idealFor : [];
    const notFor = Array.isArray(d.notFor) ? d.notFor : [];
    const consult = Array.isArray(d.consultFirst) ? d.consultFirst : [];
    return sectionCard(
      'mod-whoIsItFor',
      '#34d399',
      'Célcsoport & Szűrés',
      'Kinek való / Kinek NEM való?',
      'Személyre szabott alkalmassági és óvatossági áttekintés.',
      `
        <div class="split-2">
          <div class="sub-panel sub-panel-emerald">
            <div style="font-weight:800; color:#6ee7b7; margin-bottom:8px;">✓ Ideális választás</div>
            <ul style="margin:0 0 0 18px; color:#e2e8f0; font-size:0.86rem; display:grid; gap:6px;">${ideal.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          </div>
          <div class="sub-panel sub-panel-rose">
            <div style="font-weight:800; color:#fda4af; margin-bottom:8px;">✕ Nem javasolt / Ellenjavallt</div>
            <ul style="margin:0 0 0 18px; color:#e2e8f0; font-size:0.86rem; display:grid; gap:6px;">${notFor.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
          </div>
        </div>
        ${consult.length ? `<div class="sub-panel sub-panel-amber" style="margin-top:12px;">
          <div style="font-weight:700; color:#fcd34d; margin-bottom:4px;">🩺 Konzultálj szakemberrel előtte, ha:</div>
          <ul style="margin:0 0 0 18px; color:#e2e8f0; font-size:0.84rem; display:grid; gap:4px;">${consult.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>` : ''}
      `
    );
  }

  function renderGearIngredients(d) {
    if (!d) return '';
    const lookFor = Array.isArray(d.lookFor) ? d.lookFor : [];
    const avoid = Array.isArray(d.avoid) ? d.avoid : [];
    return sectionCard(
      'mod-gearIngredients',
      '#22d3ee',
      'Összetevők & Eszközök',
      'Eszköz- és Összetevő-Kalauz',
      'Mit keress a címkén vagy specifikáción, és mit érdemes elkerülni?',
      `<div class="split-2">
        <div class="sub-panel sub-panel-emerald">
          <div style="font-weight:800; color:#6ee7b7; margin-bottom:10px;">🧪 Ezt keresd (Minőségi jelzők)</div>
          <div style="display:grid; gap:10px;">${lookFor.map(l => `
            <div><strong style="color:#fff;">${esc(l.name)}</strong> — <span style="color:#cbd5e1; font-size:0.83rem;">${esc(l.role)}</span>
            ${l.qualitySignal ? `<div style="font-size:0.76rem; color:#6ee7b7; margin-top:2px;">Minőségjelző: ${esc(l.qualitySignal)}</div>` : ''}</div>`).join('')}</div>
        </div>
        <div class="sub-panel sub-panel-rose">
          <div style="font-weight:800; color:#fda4af; margin-bottom:10px;">⚠️ Ezt kerüld el</div>
          <div style="display:grid; gap:10px;">${avoid.map(a => `
            <div><strong style="color:#fff;">${esc(a.name)}</strong>
            <p style="font-size:0.82rem; color:#cbd5e1; margin-top:2px;">${esc(a.reason)}</p></div>`).join('')}</div>
        </div>
      </div>`
    );
  }

  function renderCaseStudies(items) {
    if (!Array.isArray(items) || !items.length) return '';
    return sectionCard(
      'mod-caseStudies',
      '#a5b4fc',
      'Forgatókönyvek',
      'Valós Esettanulmányok',
      'Tipikus kiindulási helyzetek, alkalmazott stratégiák és reális kimenetek.',
      `<div class="split-2">${items.map(cs => `
        <div class="sub-panel">
          <span class="badge badge-indigo" style="margin-bottom:8px;">${esc(cs.persona)}</span>
          <div style="font-size:0.84rem; color:#cbd5e1; display:grid; gap:6px;">
            <div><strong>Kiindulás:</strong> ${esc(cs.startingPoint)}</div>
            <div><strong>Stratégia:</strong> ${esc(cs.strategy)}</div>
            <div><strong style="color:#6ee7b7;">Kimenet:</strong> ${esc(cs.realisticOutcome)}</div>
            <div style="color:#67e8f9;"><strong>Tanulság:</strong> ${esc(cs.takeaway)}</div>
          </div>
        </div>`).join('')}</div>`
    );
  }

  function renderExpertQuestions(d) {
    if (!d || !Array.isArray(d.questions) || !d.questions.length) return '';
    return sectionCard(
      'mod-expertQuestions',
      '#22d3ee',
      'Konzultációs Segédlet',
      'Szakembernek Feltehető Kérdések (' + (d.specialistType || 'Szakértő') + ')',
      'Vidd magaddal ezeket a célzott kérdéseket a következő konzultációra.',
      `
        <div style="margin-top:10px;" class="no-print">
          <button type="button" id="copyExpertQBtn" class="btn-ghost btn-sm">📋 Kérdések másolása</button>
        </div>
        <div class="flow-steps">${d.questions.map((q, idx) => `
          <div class="flow-step">
            <div class="flow-num">${idx + 1}</div>
            <div style="flex:1; min-width:0;">
              <div style="font-weight:700; color:#fff; font-size:0.92rem;">${esc(q.question)}</div>
              <div style="font-size:0.81rem; color:#94a3b8; margin-top:4px;">Miért fontos? ${esc(q.whyAsk)}</div>
            </div>
          </div>`).join('')}</div>
      `
    );
  }

  function renderMediaExtras(report, activeSet) {
    const blocks = [];
    if (activeSet.has('podcasts') && Array.isArray(report.podcasts) && report.podcasts.length) {
      blocks.push(sectionCard(
        'mod-podcasts',
        '#f472b6',
        'Audio & Interjúk',
        'Podcast & Hosszú Interjú Ajánlók',
        'Mélyebb szakértői beszélgetések keresőlinkekkel.',
        `<div class="media-extra-grid">${report.podcasts.map(p => `
          <div class="media-extra-card">
            <div>
              <span class="badge badge-indigo" style="margin-bottom:6px;">🎙️ ${esc(p.hostOrAngle)}</span>
              <h4 style="color:#fff; font-size:0.94rem; font-weight:700;">${esc(p.title)}</h4>
              <p style="font-size:0.82rem; color:#cbd5e1; margin-top:6px;">${esc(p.topicFocus)}</p>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <a href="${esc(p.spotifySearchUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost btn-sm" style="color:#6ee7b7;">Spotify ↗</a>
              <a href="${esc(p.youtubeSearchUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost btn-sm" style="color:#fca5a5;">YouTube ↗</a>
            </div>
          </div>`).join('')}</div>`
      ));
    }

    if (activeSet.has('redditThreads') && Array.isArray(report.redditThreads) && report.redditThreads.length) {
      blocks.push(sectionCard(
        'mod-redditThreads',
        '#fbbf24',
        'Közösségi Tapasztalatok',
        'Reddit & Fórum Közösségi Szálak',
        'Valós felhasználói tapasztalatok és vitatémák.',
        `<div class="media-extra-grid">${report.redditThreads.map(r => `
          <div class="media-extra-card">
            <div>
              <span class="badge badge-amber" style="margin-bottom:6px;">💬 ${esc(r.subreddit)}</span>
              <h4 style="color:#fff; font-size:0.92rem; font-weight:700;">${esc(r.discussionAngle)}</h4>
              <p style="font-size:0.82rem; color:#cbd5e1; margin-top:6px;">${esc(r.communityTakeaway)}</p>
            </div>
            <a href="${esc(r.searchUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost btn-sm">Reddit keresés ↗</a>
          </div>`).join('')}</div>`
      ));
    }

    if (activeSet.has('books') && Array.isArray(report.books) && report.books.length) {
      blocks.push(sectionCard(
        'mod-books',
        '#818cf8',
        'Szakirodalmi Könyvtár',
        'Könyv- & Mélyebb Olvasmányajánló',
        'Meghatározó könyvek és alapművek a téma elmélyítéséhez.',
        `<div class="media-extra-grid">${report.books.map(b => `
          <div class="media-extra-card">
            <div>
              <span class="badge badge-cyan" style="margin-bottom:6px;">📕 ${esc(b.yearOrEra || 'Szakkönyv')}</span>
              <h4 style="color:#fff; font-size:0.94rem; font-weight:700;">${esc(b.title)}</h4>
              <div style="font-size:0.78rem; color:#67e8f9; margin-top:2px;">${esc(b.author)}</div>
              <p style="font-size:0.82rem; color:#cbd5e1; margin-top:6px;">${esc(b.whyRead)}</p>
            </div>
            <a href="${esc(b.searchUrl)}" target="_blank" rel="noopener noreferrer" class="btn-ghost btn-sm">Könyv keresése ↗</a>
          </div>`).join('')}</div>`
      ));
    }
    return blocks.join('');
  }

  function renderSlot(slotEl, report, activeSet, engineBucket) {
    if (!slotEl) return;
    const htmlParts = [];

    if (engineBucket === 'core') {
      if (activeSet.has('communityVsLab') && report.communityVsLab) htmlParts.push(renderCommunityVsLab(report.communityVsLab));
      if (activeSet.has('marketingFilter') && report.marketingFilter) htmlParts.push(renderMarketingFilter(report.marketingFilter));
    } else if (engineBucket === 'deep') {
      if (activeSet.has('statsBox') && report.statsBox) htmlParts.push(renderStatsBox(report.statsBox));
      if (activeSet.has('eli5Analogy') && report.eli5Analogy) htmlParts.push(renderEli5(report.eli5Analogy));
      if (activeSet.has('mechanism') && report.mechanism) htmlParts.push(renderMechanism(report.mechanism));
      if (activeSet.has('historyTimeline') && report.historyTimeline) htmlParts.push(renderHistoryTimeline(report.historyTimeline));
      if (activeSet.has('futureTrends') && report.futureTrends) htmlParts.push(renderFutureTrends(report.futureTrends));
      if (activeSet.has('glossary') && report.glossary) htmlParts.push(renderGlossary(report.glossary));
      if (activeSet.has('faq') && report.faq) htmlParts.push(renderFaq(report.faq));
      if (activeSet.has('miniQuiz') && report.miniQuiz) htmlParts.push(renderMiniQuiz(report.miniQuiz));
      if (activeSet.has('flashcards') && report.flashcards) htmlParts.push(renderFlashcards(report.flashcards));
    } else if (engineBucket === 'action') {
      if (activeSet.has('prosCons') && report.prosCons) htmlParts.push(renderProsCons(report.prosCons));
      if (activeSet.has('pareto8020') && report.pareto8020) htmlParts.push(renderPareto(report.pareto8020));
      if (activeSet.has('checklist') && report.checklist) htmlParts.push(renderChecklist(report.checklist, report.originalQuery));
      if (activeSet.has('mistakes') && report.mistakes) htmlParts.push(renderMistakes(report.mistakes));
      if (activeSet.has('costTimeline') && report.costTimeline) htmlParts.push(renderCostTimeline(report.costTimeline));
      if (activeSet.has('comparisonMatrix') && report.comparisonMatrix) htmlParts.push(renderComparisonMatrix(report.comparisonMatrix));
      if (activeSet.has('skillLevels') && report.skillLevels) htmlParts.push(renderSkillLevels(report.skillLevels));
      if (activeSet.has('whoIsItFor') && report.whoIsItFor) htmlParts.push(renderWhoIsItFor(report.whoIsItFor));
      if (activeSet.has('gearIngredients') && report.gearIngredients) htmlParts.push(renderGearIngredients(report.gearIngredients));
      if (activeSet.has('caseStudies') && report.caseStudies) htmlParts.push(renderCaseStudies(report.caseStudies));
      if (activeSet.has('expertQuestions') && report.expertQuestions) htmlParts.push(renderExpertQuestions(report.expertQuestions));
    } else if (engineBucket === 'media') {
      htmlParts.push(renderMediaExtras(report, activeSet));
    }

    slotEl.innerHTML = htmlParts.join('');
    if (engineBucket === 'deep') {
      if (report.miniQuiz) bindMiniQuiz(slotEl, report.miniQuiz);
      if (report.flashcards) bindFlashcards(slotEl);
    }
    if (engineBucket === 'action') {
      if (report.checklist) bindChecklist(slotEl, report.checklist);
      if (report.skillLevels) bindSkillLevels(slotEl);
      const copyQ = slotEl.querySelector('#copyExpertQBtn');
      if (copyQ && report.expertQuestions?.questions) {
        copyQ.addEventListener('click', () => {
          const text = report.expertQuestions.questions.map((q, i) => `${i + 1}. ${q.question}`).join('\n');
          if (typeof window.__tudasterCopySafe === 'function') {
            window.__tudasterCopySafe(text);
          } else if (navigator.clipboard) {
            navigator.clipboard.writeText(text).catch(() => {});
          }
          if (typeof window.__tudasterToast === 'function') window.__tudasterToast('Szakértői kérdések másolva!');
        });
      }
    }
  }

  function appendExtraMarkdown(lines, rep, activeSet) {
    if (activeSet.has('communityVsLab') && rep.communityVsLab) {
      lines.push('\n## Közösség vs. Labor konszenzus');
      lines.push(`- Közösségi vélemény: ${rep.communityVsLab.communityView}`);
      lines.push(`- Tudományos konszenzus: ${rep.communityVsLab.labConsensus}`);
      lines.push(`- Egyezési index: ${rep.communityVsLab.alignmentScore}%`);
    }
    if (activeSet.has('marketingFilter') && rep.marketingFilter) {
      lines.push('\n## Marketing- & Érdekellentét-Szűrő');
      lines.push(`- Hype kockázat: ${rep.marketingFilter.hypeRiskLevel}`);
      lines.push(`- Okos fogyasztói szabály: ${rep.marketingFilter.smartBuyerRule}`);
    }
    if (activeSet.has('mechanism') && rep.mechanism?.steps?.length) {
      lines.push('\n## Működési mechanizmus');
      if (rep.mechanism.summary) lines.push(rep.mechanism.summary);
      rep.mechanism.steps.forEach((s) => lines.push(`${s.stepNumber}. **${s.title}**: ${s.detail}`));
    }
    if (activeSet.has('prosCons') && rep.prosCons) {
      lines.push('\n## Előnyök vs. Hátrányok');
      rep.prosCons.pros?.forEach((p) => lines.push(`- **Előny (${p.title})**: ${p.detail}`));
      rep.prosCons.cons?.forEach((c) => lines.push(`- **Hátrány (${c.title})**: ${c.detail}`));
    }
    if (activeSet.has('pareto8020') && rep.pareto8020) {
      lines.push('\n## 80/20 Pareto-gyorsítósáv');
      rep.pareto8020.highImpact20?.forEach((x) => lines.push(`- **20% kulcslépés — ${x.action}**: ${x.whyItMatters}`));
      rep.pareto8020.lowImpact80?.forEach((x) => lines.push(`- *80% zaj — ${x.distraction}*: ${x.whySkip}`));
    }
    if (activeSet.has('checklist') && rep.checklist?.length) {
      lines.push('\n## Kipipálható akciólista');
      rep.checklist.forEach((c) => lines.push(`- [ ] **${c.task}** (${c.category}, ${c.priority})`));
    }
    if (activeSet.has('mistakes') && rep.mistakes?.length) {
      lines.push('\n## Gyakori hibák & Red Flag-ek');
      rep.mistakes.forEach((m) => lines.push(`- **Hiba:** ${m.mistake} → **Helyette:** ${m.betterAlternative}`));
    }
    if (activeSet.has('costTimeline') && rep.costTimeline) {
      lines.push('\n## Költség & Időhorizont');
      rep.costTimeline.budgetTiers?.forEach((b) => lines.push(`- **${b.tier} (${b.range})**: ${b.includes}`));
      rep.costTimeline.milestones?.forEach((m) => lines.push(`- **${m.timeframe}**: ${m.realisticOutcome}`));
    }
    if (activeSet.has('glossary') && rep.glossary?.length) {
      lines.push('\n## Szakkifejezés-szótár');
      rep.glossary.forEach((g) => lines.push(`- **${g.term}**: ${g.simpleDefinition}`));
    }
    if (activeSet.has('faq') && rep.faq?.length) {
      lines.push('\n## Gyakori kérdések');
      rep.faq.forEach((f) => lines.push(`- **${f.question}**\n  ${f.answer}`));
    }
    if (activeSet.has('expertQuestions') && rep.expertQuestions?.questions?.length) {
      lines.push('\n## Kérdések szakemberhez');
      rep.expertQuestions.questions.forEach((q, i) => lines.push(`${i + 1}. ${q.question}`));
    }
  }

  window.TUDASTER_RENDERERS = {
    renderSlot,
    appendExtraMarkdown
  };
})();
