/* Quiz Agent – UI and quiz flow. */
(function () {
  'use strict';
  const L = window.QuizLogic;
  const $ = id => document.getElementById(id);

  const PRESETS = ['Subnetting IPv4', 'OSI-Modell', 'IPv6', 'DNS & DHCP', 'Linux-Rechte', 'RAID & Backup',
    'SQL-Grundlagen', 'IT-Sicherheit', 'Datenschutz (DSGVO)', 'Virtualisierung'];
  const LANGS = { de: 'Deutsch', en: 'English', uk: 'Українська' };
  const LEVEL_NAMES = { basics: 'Basics', medium: 'Intermediate', exam: 'IHK exam' };
  const LEVELS = {
    basics: 'Grundlagen (Einsteiger, erstes Ausbildungsjahr)',
    medium: 'Mittel (Zwischenprüfung)',
    exam: 'IHK-Abschlussprüfung (anspruchsvoll, mit Rechenaufgaben und Praxisfällen)',
  };

  // ---------- storage ----------
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem('qa.' + key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
    set(key, value) { try { localStorage.setItem('qa.' + key, JSON.stringify(value)); } catch (e) { /* storage full or blocked */ } },
  };
  const state = {
    key: store.get('apiKey', ''),
    box: store.get('box', {}),          // mistake box: id -> card (question + Leitner data)
    stats: store.get('stats', {}),      // topic -> {right, total}
    streak: store.get('streak', { count: 0, last: null }),
    recent: store.get('recent', []),    // recent question texts, to avoid repeats
    levels: store.get('levels', {}),    // topic -> adaptive level
    quiz: null,                         // current quiz
    lastRequest: null,                  // to repeat "same topic"
    abort: null,
  };
  const save = () => { store.set('box', state.box); store.set('stats', state.stats); store.set('streak', state.streak); store.set('recent', state.recent.slice(-60)); store.set('levels', state.levels); };

  // ---------- helpers ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function rich(s) { return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); }
  function show(view) {
    for (const v of ['home', 'loading', 'quiz', 'result']) $('view-' + v).hidden = v !== view;
    window.scrollTo(0, 0);
  }

  // ---------- prompts ----------
  function questionPrompt({ topic, notes, count, level, lang }) {
    const language = LANGS[lang] || LANGS.de;
    const avoid = state.recent.slice(-25).map(q => '- ' + q).join('\n');
    return `Du bist erfahrener Prüfer der IHK für den Ausbildungsberuf Fachinformatiker/-in für Systemintegration.
Erstelle ${count} Übungsfragen.
Thema: ${topic || 'gemischte Themen der Abschlussprüfung'}
Niveau: ${LEVELS[level] || LEVELS.medium}
Sprache der Fragen, Antworten und Erklärungen: ${language}
${notes ? `\nNutze AUSSCHLIESSLICH Inhalte aus diesen Notizen des Lernenden:\n"""\n${notes.slice(0, 12000)}\n"""\n` : ''}
Regeln:
- Mische die Fragetypen:
  "single": genau eine richtige Antwort, 4 Optionen.
  "multi": 2 oder 3 richtige Antworten, 4–5 Optionen. Schreibe in die Frage "(mehrere Antworten richtig)".
  "input": kurze, eindeutige Antwort (Zahl, Befehl, Adresse, Fachbegriff), z. B. Subnetz-Rechnungen. "accepted" enthält alle gleichwertigen Schreibweisen.
- Falsche Optionen sollen plausibel sein (typische Denkfehler), nicht offensichtlich falsch.
- Prüfe jede Rechnung zweimal. Keine Fragen mit umstrittener Antwort.
- "topic": kurzer Name des Unterthemas (2–3 Wörter).
- "explanation": 2–4 Sätze: warum die Lösung stimmt und welcher Fehler typisch ist. Befehle und Adressen in \`Backticks\`.
- "correct": Indizes der richtigen Optionen (ab 0).
${avoid ? `- Wiederhole diese Fragen NICHT:\n${avoid}\n` : ''}
Antworte NUR mit JSON in genau diesem Format:
{"questions":[{"type":"single","topic":"...","question":"...","options":["...","...","...","..."],"correct":[1],"explanation":"..."},
{"type":"input","topic":"...","question":"...","accepted":["..."],"explanation":"..."}]}`;
  }

  function explainPrompt(q, answerText, lang) {
    const language = LANGS[lang] || LANGS.de;
    return `Ein Auszubildender (Fachinformatiker Systemintegration) hat diese Frage bearbeitet.
Frage: ${q.question}
${q.options ? 'Optionen: ' + q.options.map((o, i) => `${i}: ${o}`).join(' | ') : ''}
Richtige Lösung: ${q.type === 'input' ? q.accepted.join(' / ') : q.correct.map(i => q.options[i]).join(' / ')}
Antwort des Auszubildenden: ${answerText || '(keine)'}
Erkläre auf ${language}, einfach und genau:
1. Warum die richtige Lösung stimmt – Schritt für Schritt (bei Rechnungen jeden Rechenschritt).
2. Warum seine Antwort falsch ist (falls falsch).
3. Eine kurze Eselsbrücke oder ein Vergleich aus dem Alltag.
Höchstens 150 Wörter. Befehle und Adressen in \`Backticks\`.
Antworte NUR mit JSON: {"explanation":"..."}`;
  }

  // ---------- home ----------
  function renderPlan() {
    const p = L.dailyPlan(state.box, state.stats, state.streak);
    const items = [];
    if (p.due) items.push(`<li><span>📦 <b>${p.due}</b> mistake${p.due > 1 ? 's' : ''} to review</span><button class="secondary" data-act="review">Review</button></li>`);
    if (p.weakTopic) items.push(`<li><span>🎯 Weakest topic: <b>${esc(p.weakTopic)}</b> (${Math.round(p.weakRate * 100)} %)</span><button class="secondary" data-act="weak" data-topic="${esc(p.weakTopic)}">Practise</button></li>`);
    if (p.doneToday) items.push(`<li><span>✓ Done for today – streak 🔥 ${p.streak}</span></li>`);
    else if (p.streakAtRisk) items.push(`<li><span>🔥 Finish one quiz today to keep your <b>${p.streak}-day</b> streak</span></li>`);
    if (!items.length) items.push('<li><span>No plan yet: start your first quiz below – or try the demo.</span></li>');
    $('plan-list').innerHTML = items.join('');
    $('streak').textContent = '🔥 ' + p.streak;
  }

  function renderHome() {
    renderPlan();
    const due = L.dueCards(state.box);
    const total = Object.values(state.box).filter(c => !c.mastered).length;
    $('due-badge').textContent = '📦 ' + due.length;
    $('box-info').innerHTML = total
      ? `<b>${due.length}</b> due now · ${total} in the box · ${Object.values(state.box).filter(c => c.mastered).length} mastered`
      : 'Empty – great! Mistakes from your quizzes will land here.';
    $('btn-review').disabled = due.length === 0;

    const weak = L.weakTopics(state.stats, 1).slice(0, 6);
    if (weak.length) {
      $('topic-stats').innerHTML = weak.map(w => {
        const pct = Math.round(w.rate * 100), color = pct >= 80 ? 'var(--green)' : pct >= 50 ? '#d39b2a' : 'var(--red)';
        return `<div class="bar-row"><span>${esc(w.topic)}</span><div class="bar"><div style="width:${pct}%;background:${color}"></div></div><span>${pct}%</span></div>`;
      }).join('');
    } else {
      $('topic-stats').textContent = 'Finish a quiz to see your stats.';
    }
    $('btn-weak').hidden = L.weakTopics(state.stats, 3).filter(w => w.rate < 0.8).length === 0;
  }

  // ---------- quiz generation ----------
  async function startGenerated(request) {
    if (!state.key) { openSettings(); return; }
    request = Object.assign({}, request);
    request.auto = request.level === 'auto';
    request.key = L.topicKey(request.topic || 'my notes');
    if (request.auto) request.level = state.levels[request.key] || 'medium';
    state.lastRequest = Object.assign({}, request, { level: request.auto ? 'auto' : request.level });
    $('home-error').hidden = true;
    $('loading-text').textContent = 'Generating questions…';
    $('loading-log').textContent = '';
    show('loading');
    state.abort = new AbortController();
    try {
      const raw = await Gemini.generateJSON(state.key, questionPrompt(request), { signal: state.abort.signal });
      const questions = L.sanitizeQuestions(raw).slice(0, request.count);
      if (!questions.length) throw new Error('The AI returned no usable questions. Please try again.');
      state.recent.push(...questions.map(q => q.question.slice(0, 120)));
      save();
      startQuiz(questions, { mode: 'new', lang: request.lang, level: request.level, auto: request.auto, key: request.key, topic: request.topic });
    } catch (e) {
      show('home');
      if (e.message !== 'Cancelled') { $('home-error').textContent = e.message; $('home-error').hidden = false; }
    }
  }

  function startQuiz(questions, meta) {
    state.quiz = Object.assign({ questions, index: 0, results: [] }, meta, { lang: meta.lang || 'de' });
    renderQuestion();
    show('quiz');
  }

  // ---------- question ----------
  function renderQuestion() {
    const qz = state.quiz, q = qz.questions[qz.index];
    qz.checked = false;
    $('progress-bar').style.width = (qz.index / qz.questions.length * 100) + '%';
    $('q-counter').textContent = `Question ${qz.index + 1} of ${qz.questions.length}` +
      (qz.mode === 'review' ? ' · review' : qz.mode === 'demo' ? ' · demo' : qz.level ? ' · ' + LEVEL_NAMES[qz.level] : '');
    $('q-topic').textContent = q.topic;
    $('q-text').innerHTML = rich(q.question);
    $('q-hint').textContent = q.type === 'multi' ? 'Select all correct answers.' : q.type === 'input' ? 'Type your answer and press Enter.' : '';
    $('feedback').hidden = true;
    $('btn-check').hidden = false; $('btn-next').hidden = true; $('btn-more').hidden = true;

    const box = $('q-answers');
    if (q.type === 'input') {
      box.innerHTML = '<input id="answer-input" type="text" autocomplete="off" placeholder="Your answer">';
      setTimeout(() => $('answer-input').focus(), 0);
    } else {
      const inputType = q.type === 'multi' ? 'checkbox' : 'radio';
      box.innerHTML = q.options.map((o, i) =>
        `<label class="option" data-i="${i}"><input type="${inputType}" name="opt" value="${i}"><span class="key">${i + 1}</span><span>${rich(o)}</span></label>`).join('');
    }
  }

  function currentAnswer() {
    const q = state.quiz.questions[state.quiz.index];
    if (q.type === 'input') return $('answer-input').value;
    const chosen = [...document.querySelectorAll('#q-answers input:checked')].map(i => Number(i.value));
    return q.type === 'single' ? chosen[0] : chosen;
  }
  function answerText(q, a) {
    if (q.type === 'input') return String(a || '');
    return [].concat(a == null ? [] : a).map(i => q.options[i]).join(' / ');
  }

  function check() {
    const qz = state.quiz, q = qz.questions[qz.index];
    if (qz.checked) return;
    const a = currentAnswer();
    if (a == null || (Array.isArray(a) && !a.length) || (q.type === 'input' && !String(a).trim())) return;
    const ok = L.checkAnswer(q, a);
    qz.checked = true;
    qz.results.push({ q, ok, answer: answerText(q, a) });

    // learning data
    state.stats = L.updateStats(state.stats, q.topic, ok);
    const existing = state.box[q.id];
    if (!ok || existing) {
      // wrong -> box 0; a correct review moves the card up
      state.box[q.id] = Object.assign({ question: q }, L.scheduleReview(existing || {}, ok));
    }
    save();

    // visual feedback
    if (q.type !== 'input') {
      document.querySelectorAll('#q-answers .option').forEach(el => {
        const i = Number(el.dataset.i);
        el.classList.add('locked');
        el.querySelector('input').disabled = true;
        if (q.correct.includes(i)) el.classList.add('right');
        else if (el.querySelector('input').checked) el.classList.add('wrong');
      });
    } else {
      $('answer-input').disabled = true;
    }
    const solution = q.type === 'input' ? q.accepted[0] : q.correct.map(i => q.options[i]).join(' / ');
    const fb = $('feedback');
    fb.className = 'feedback ' + (ok ? 'ok' : 'bad');
    fb.innerHTML = (ok ? '<b>✓ Correct!</b>' : `<b>✗ Not quite.</b> Correct answer: <b>${rich(solution)}</b>`) +
      (q.explanation ? '\n\n' + rich(q.explanation) : '') + '<div id="more-box"></div>';
    fb.hidden = false;
    $('btn-check').hidden = true; $('btn-next').hidden = false; $('btn-more').hidden = !state.key;
    $('btn-more').disabled = false;
    $('btn-next').focus();
  }

  async function explainMore() {
    const qz = state.quiz, r = qz.results[qz.results.length - 1];
    $('btn-more').disabled = true;
    const box = $('more-box');
    box.className = 'more'; box.textContent = 'Thinking…';
    try {
      const res = await Gemini.generateJSON(state.key, explainPrompt(r.q, r.answer, qz.lang), { temperature: 0.4 });
      box.innerHTML = rich(res.explanation || 'No explanation returned.');
    } catch (e) {
      box.textContent = e.message; $('btn-more').disabled = false;
    }
  }

  function next() {
    const qz = state.quiz;
    if (qz.index + 1 < qz.questions.length) { qz.index++; renderQuestion(); }
    else finish();
  }

  // ---------- result ----------
  function finish() {
    const qz = state.quiz;
    state.streak = L.updateStreak(state.streak);
    save();
    const right = qz.results.filter(r => r.ok).length, total = qz.results.length;
    const pct = total ? Math.round(right / total * 100) : 0;
    $('progress-bar').style.width = '100%';
    $('result-score').textContent = `${right} / ${total} · ${pct}%`;
    $('result-text').textContent = pct >= 90 ? 'Excellent – you know this topic.' : pct >= 70 ? 'Good. Your mistakes are in the mistake box for review.' : 'Keep going – review your mistakes and try a new quiz on this topic.';
    if (qz.mode === 'new' && qz.auto && total) {
      const before = qz.level, after = L.nextLevel(before, right / total);
      state.levels[qz.key] = after;
      save();
      if (after !== before) {
        const up = L.LEVEL_ORDER.indexOf(after) > L.LEVEL_ORDER.indexOf(before);
        $('result-text').insertAdjacentHTML('beforeend', `<br><span class="level-change ${up ? '' : 'down'}">Level for this topic: ${LEVEL_NAMES[before]} → ${LEVEL_NAMES[after]}</span>`);
      }
    }
    $('result-list').innerHTML = qz.results.map(r =>
      `<li><span class="${r.ok ? 'ok' : 'bad'}">${r.ok ? '✓' : '✗'}</span> ${rich(r.q.question)}${r.ok ? '' : `<br><span class="muted small">Your answer: ${rich(r.answer || '—')}</span>`}</li>`).join('');
    $('btn-retry-wrong').hidden = !qz.results.some(r => !r.ok);
    $('btn-again').hidden = !state.lastRequest || qz.mode !== 'new';
    show('result');
  }

  // ---------- settings ----------
  function openSettings() { $('api-key').value = state.key; $('settings').showModal(); }

  // ---------- events ----------
  function init() {
    $('chips').innerHTML = PRESETS.map(p => `<button type="button" class="chip">${esc(p)}</button>`).join('');
    $('chips').addEventListener('click', e => { if (e.target.classList.contains('chip')) $('topic').value = e.target.textContent; });

    const request = () => ({ topic: $('topic').value.trim(), notes: $('notes').value.trim(), count: Number($('count').value), level: $('level').value, lang: $('lang').value });
    $('btn-start').onclick = () => {
      const r = request();
      if (!r.topic && !r.notes) { $('home-error').textContent = 'Enter a topic or paste your notes.'; $('home-error').hidden = false; return; }
      startGenerated(r);
    };
    $('topic').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-start').click(); });
    $('btn-review').onclick = () => {
      const due = L.dueCards(state.box).slice(0, 15).map(c => c.question);
      if (due.length) startQuiz(due, { mode: 'review', lang: $('lang').value });
    };
    $('btn-weak').onclick = () => {
      const topics = L.weakTopics(state.stats, 3).filter(w => w.rate < 0.8).slice(0, 3).map(w => w.topic);
      startGenerated(Object.assign(request(), { topic: 'Schwerpunkt auf meine Schwachstellen: ' + topics.join(', '), notes: '' }));
    };
    $('btn-demo').onclick = () => {
      const demo = window.DEMO_QUIZ;
      const qs = L.sanitizeQuestions(demo.questions.map(q => ({ type: 'single', topic: 'Networking basics', question: q.question, options: q.options, correct: [q.answer], explanation: q.explanation })));
      startQuiz(qs, { mode: 'demo', lang: 'en' });
    };
    $('plan-list').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'review') $('btn-review').click();
      if (b.dataset.act === 'weak') startGenerated(Object.assign(request(), { topic: b.dataset.topic, notes: '' }));
    });
    $('btn-cancel').onclick = () => { if (state.abort) state.abort.abort(); };
    $('btn-check').onclick = check;
    $('btn-next').onclick = next;
    $('btn-more').onclick = explainMore;
    $('btn-quit').onclick = () => { renderHome(); show('home'); };
    $('btn-home').onclick = () => { renderHome(); show('home'); };
    $('btn-again').onclick = () => startGenerated(state.lastRequest);
    $('btn-retry-wrong').onclick = () => startQuiz(state.quiz.results.filter(r => !r.ok).map(r => r.q), { mode: 'review', lang: state.quiz.lang });

    $('btn-settings').onclick = openSettings;
    $('btn-save-key').onclick = () => { state.key = $('api-key').value.trim(); store.set('apiKey', state.key); };
    $('btn-reset').onclick = () => {
      if (!confirm('Delete all progress (mistake box, stats, streak)?')) return;
      state.box = {}; state.stats = {}; state.streak = { count: 0, last: null }; state.recent = [];
      save(); renderHome(); $('settings').close();
    };

    // keyboard: 1–5 choose, Enter = check / next
    document.addEventListener('keydown', e => {
      if ($('view-quiz').hidden || $('settings').open) return;
      const qz = state.quiz; if (!qz) return;
      const q = qz.questions[qz.index];
      if (e.key === 'Enter') { e.preventDefault(); qz.checked ? next() : check(); return; }
      if (!qz.checked && q.type !== 'input' && /^[1-9]$/.test(e.key)) {
        const input = document.querySelectorAll('#q-answers input')[Number(e.key) - 1];
        if (input) input.checked = q.type === 'multi' ? !input.checked : true;
      }
    });

    Gemini.setLogger(msg => { $('loading-log').textContent = msg; });
    renderHome();
    show('home');
  }

  init();
})();
