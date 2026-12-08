/*
 * Pure learning logic (no DOM, no network) – easy to unit-test with Node.
 *  - answer checking for single choice, multiple choice and short text/number answers
 *  - Leitner boxes for spaced repetition of mistakes
 *  - per-topic statistics to find weak areas
 */
(function (root) {
  'use strict';

  const DAY = 24 * 60 * 60 * 1000;
  // Leitner: box -> days until the next review
  const BOX_INTERVALS = [0, 1, 3, 7, 16];

  /** Normalize free text: lower case, unify decimal comma, trim punctuation at the ends. */
  function normalize(text) {
    return String(text == null ? '' : text)
      .toLowerCase()
      .replace(/ /g, ' ')
      .replace(/(\d),(\d)/g, '$1.$2')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[\s.,;:!?"']+|[\s.,;:!?"']+$/g, '');
  }

  /**
   * Check a user answer.
   * question.type: "single" | "multi" | "input"
   * single: answer = index,    question.correct = [index]
   * multi:  answer = [indices], question.correct = [indices]
   * input:  answer = string,   question.accepted = ["...", ...]
   */
  function checkAnswer(question, answer) {
    if (!question) return false;
    if (question.type === 'input') {
      const given = normalize(answer);
      if (!given) return false;
      return (question.accepted || []).some(a => normalize(a) === given);
    }
    const correct = [...new Set((question.correct || []).map(Number))].sort((a, b) => a - b);
    const chosen = [...new Set([].concat(answer == null ? [] : answer).map(Number))].sort((a, b) => a - b);
    return correct.length > 0 && correct.length === chosen.length && correct.every((v, i) => v === chosen[i]);
  }

  /** Validate and clean what the model returned. Invalid questions are dropped. */
  function sanitizeQuestions(raw) {
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.questions) ? raw.questions : []);
    const out = [];
    for (const q of list) {
      if (!q || typeof q.question !== 'string' || !q.question.trim()) continue;
      const type = ['single', 'multi', 'input'].includes(q.type) ? q.type : 'single';
      const clean = {
        type,
        question: q.question.trim(),
        topic: String(q.topic || 'General').trim(),
        explanation: String(q.explanation || '').trim(),
      };
      if (type === 'input') {
        clean.accepted = (Array.isArray(q.accepted) ? q.accepted : [q.accepted])
          .filter(a => a != null && String(a).trim()).map(String);
        if (!clean.accepted.length) continue;
      } else {
        clean.options = (q.options || []).map(String).filter(o => o.trim());
        clean.correct = [].concat(q.correct == null ? [] : q.correct).map(Number)
          .filter(i => Number.isInteger(i) && i >= 0 && i < clean.options.length);
        if (clean.options.length < 2 || !clean.correct.length) continue;
        if (type === 'single' && clean.correct.length !== 1) clean.type = 'multi';
      }
      clean.id = questionId(clean);
      out.push(clean);
    }
    return out;
  }

  /** Stable id from the question text (so the same question is not stored twice). */
  function questionId(q) {
    let h = 2166136261;
    const s = q.type + '|' + q.question;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'q' + (h >>> 0).toString(36);
  }

  /** Put a wrong answer into the mistake box, or move a reviewed card between boxes. */
  function scheduleReview(card, wasCorrect, now) {
    now = now == null ? Date.now() : now;
    const c = Object.assign({ box: 0, reviews: 0 }, card);
    c.box = wasCorrect ? Math.min(c.box + 1, BOX_INTERVALS.length - 1) : 0;
    c.reviews += 1;
    c.due = now + BOX_INTERVALS[c.box] * DAY;
    c.mastered = wasCorrect && c.box === BOX_INTERVALS.length - 1;
    return c;
  }

  /** Cards that are due now, oldest first. */
  function dueCards(box, now) {
    now = now == null ? Date.now() : now;
    return Object.values(box || {})
      .filter(c => !c.mastered && (c.due || 0) <= now)
      .sort((a, b) => (a.due || 0) - (b.due || 0));
  }

  /** Add a result to per-topic stats. */
  function updateStats(stats, topic, wasCorrect) {
    const s = Object.assign({}, stats);
    const t = Object.assign({ right: 0, total: 0 }, s[topic]);
    t.total += 1;
    if (wasCorrect) t.right += 1;
    s[topic] = t;
    return s;
  }

  /** Topics sorted from weakest to strongest (only topics with enough answers). */
  function weakTopics(stats, minAnswers) {
    minAnswers = minAnswers || 3;
    return Object.entries(stats || {})
      .filter(([, v]) => v.total >= minAnswers)
      .map(([topic, v]) => ({ topic, rate: v.right / v.total, total: v.total }))
      .sort((a, b) => a.rate - b.rate);
  }

  /** Daily streak: consecutive days with at least one finished quiz. */
  function updateStreak(streak, now) {
    now = now == null ? Date.now() : now;
    const today = dayKey(now), yesterday = dayKey(now - DAY);
    const s = Object.assign({ count: 0, last: null }, streak);
    if (s.last === today) return s;
    s.count = s.last === yesterday ? s.count + 1 : 1;
    s.last = today;
    return s;
  }
  function dayKey(t) { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  // ---------- adaptive difficulty ----------
  const LEVEL_ORDER = ['basics', 'medium', 'exam'];

  /** Next level for a topic after a quiz: ≥ 90 % → harder, < 60 % → easier, otherwise stay. */
  function nextLevel(current, rate) {
    const i = Math.max(0, LEVEL_ORDER.indexOf(current));
    if (rate >= 0.9) return LEVEL_ORDER[Math.min(i + 1, LEVEL_ORDER.length - 1)];
    if (rate < 0.6) return LEVEL_ORDER[Math.max(i - 1, 0)];
    return LEVEL_ORDER[i];
  }

  /** Key under which a topic's level is stored ("Subnetting  IPv4" and "subnetting ipv4" are the same topic). */
  function topicKey(topic) { return normalize(topic).replace(/\s+/g, ' '); }

  // ---------- daily plan ----------
  /**
   * What to practise today: due mistakes, the weakest topic and whether the streak is at risk.
   * Returns { due, weakTopic, weakRate, streak, streakAtRisk, doneToday }.
   */
  function dailyPlan(box, stats, streak, now) {
    now = now == null ? Date.now() : now;
    const weak = weakTopics(stats, 3).filter(w => w.rate < 0.8)[0] || null;
    const s = Object.assign({ count: 0, last: null }, streak);
    const doneToday = s.last === dayKey(now);
    const aliveYesterday = s.last === dayKey(now - DAY);
    return {
      due: dueCards(box, now).length,
      weakTopic: weak ? weak.topic : null,
      weakRate: weak ? weak.rate : null,
      streak: doneToday || aliveYesterday ? s.count : 0,
      streakAtRisk: aliveYesterday && !doneToday && s.count > 0,
      doneToday,
    };
  }

  const api = { normalize, checkAnswer, sanitizeQuestions, questionId, scheduleReview, dueCards, updateStats, weakTopics, updateStreak,
    nextLevel, topicKey, dailyPlan, LEVEL_ORDER, BOX_INTERVALS };
  root.QuizLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
