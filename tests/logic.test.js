// Run with: npm test  (or: node --test)
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/logic.js');

const DAY = 24 * 60 * 60 * 1000;

test('single choice: only the correct index passes', () => {
  const q = { type: 'single', options: ['a', 'b', 'c', 'd'], correct: [2] };
  assert.equal(L.checkAnswer(q, 2), true);
  assert.equal(L.checkAnswer(q, 1), false);
  assert.equal(L.checkAnswer(q, undefined), false);
});

test('multiple choice: all and only the correct options', () => {
  const q = { type: 'multi', options: ['a', 'b', 'c', 'd'], correct: [0, 3] };
  assert.equal(L.checkAnswer(q, [3, 0]), true);
  assert.equal(L.checkAnswer(q, [0]), false);
  assert.equal(L.checkAnswer(q, [0, 1, 3]), false);
});

test('input: case, spaces and decimal comma are ignored', () => {
  const q = { type: 'input', accepted: ['255.255.255.192', '/26'] };
  assert.equal(L.checkAnswer(q, ' 255.255.255.192 '), true);
  assert.equal(L.checkAnswer(q, '/26'), true);
  assert.equal(L.checkAnswer(q, '255.255.255.128'), false);
  const n = { type: 'input', accepted: ['2,5'] };
  assert.equal(L.checkAnswer(n, '2.5'), true);
  assert.equal(L.checkAnswer({ type: 'input', accepted: ['chmod'] }, 'CHMOD'), true);
  assert.equal(L.checkAnswer(q, ''), false);
});

test('sanitizeQuestions drops broken items and fixes types', () => {
  const out = L.sanitizeQuestions({
    questions: [
      { type: 'single', question: 'OK?', options: ['x', 'y'], correct: [1], topic: 'T' },
      { type: 'single', question: 'Two correct', options: ['x', 'y', 'z'], correct: [0, 2] },
      { type: 'single', question: 'Bad index', options: ['x', 'y'], correct: [5] },
      { type: 'input', question: 'No answer', accepted: [] },
      { question: '' },
      { type: 'input', question: 'Hosts in /26?', accepted: '62' },
    ],
  });
  assert.equal(out.length, 3);
  assert.equal(out[1].type, 'multi');
  assert.deepEqual(out[2].accepted, ['62']);
  assert.ok(out[0].id && out[0].id !== out[1].id);
});

test('Leitner boxes: wrong resets, right moves up to mastered', () => {
  const now = 1_000_000;
  let c = L.scheduleReview({}, false, now);
  assert.equal(c.box, 0);
  assert.equal(c.due, now);
  for (let i = 1; i <= 4; i++) c = L.scheduleReview(c, true, now);
  assert.equal(c.box, 4);
  assert.equal(c.mastered, true);
  assert.equal(c.due, now + 16 * DAY);
  c = L.scheduleReview(c, false, now);
  assert.equal(c.box, 0);
  assert.equal(c.mastered, false);
});

test('dueCards returns only due, not mastered cards', () => {
  const now = 10 * DAY;
  const box = {
    a: { due: now - 1 }, b: { due: now + DAY }, c: { due: 0, mastered: true }, d: { due: now - 5 },
  };
  assert.deepEqual(L.dueCards(box, now).map(x => x.due), [now - 5, now - 1]);
});

test('weakTopics sorts by success rate', () => {
  let s = {};
  for (let i = 0; i < 4; i++) s = L.updateStats(s, 'OSI', i < 3);
  for (let i = 0; i < 4; i++) s = L.updateStats(s, 'Subnetting', i < 1);
  s = L.updateStats(s, 'DNS', false);
  const weak = L.weakTopics(s, 3);
  assert.deepEqual(weak.map(w => w.topic), ['Subnetting', 'OSI']);
  assert.equal(weak[0].rate, 0.25);
});

test('streak counts consecutive days', () => {
  const d1 = new Date(2026, 11, 1, 10).getTime();
  let s = L.updateStreak(undefined, d1);
  assert.equal(s.count, 1);
  s = L.updateStreak(s, d1 + 3600e3);
  assert.equal(s.count, 1);
  s = L.updateStreak(s, d1 + DAY);
  assert.equal(s.count, 2);
  s = L.updateStreak(s, d1 + 3 * DAY);
  assert.equal(s.count, 1);
});

test('adaptive level: up at 90 %, down below 60 %, clamped at both ends', () => {
  assert.equal(L.nextLevel('medium', 0.9), 'exam');
  assert.equal(L.nextLevel('medium', 0.59), 'basics');
  assert.equal(L.nextLevel('medium', 0.75), 'medium');
  assert.equal(L.nextLevel('exam', 1), 'exam');
  assert.equal(L.nextLevel('basics', 0), 'basics');
  assert.equal(L.nextLevel(undefined, 0.95), 'medium');
});

test('topicKey ignores case and extra spaces', () => {
  assert.equal(L.topicKey('  Subnetting   IPv4 '), L.topicKey('subnetting ipv4'));
});

test('daily plan: due mistakes, weakest topic, streak at risk', () => {
  const now = new Date(2026, 11, 8, 12).getTime();
  const box = { a: { due: now - 1 }, b: { due: now + DAY } };
  let stats = {};
  for (let i = 0; i < 4; i++) stats = L.updateStats(stats, 'Subnetting', i === 0);
  for (let i = 0; i < 4; i++) stats = L.updateStats(stats, 'OSI', true);
  const yesterday = { count: 5, last: (() => { const d = new Date(now - DAY); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); })() };
  const p = L.dailyPlan(box, stats, yesterday, now);
  assert.equal(p.due, 1);
  assert.equal(p.weakTopic, 'Subnetting');
  assert.equal(p.streak, 5);
  assert.equal(p.streakAtRisk, true);
  assert.equal(p.doneToday, false);
  const old = L.dailyPlan({}, {}, { count: 9, last: '2020-1-1' }, now);
  assert.equal(old.streak, 0);
  assert.equal(old.streakAtRisk, false);
  assert.equal(old.weakTopic, null);
});
