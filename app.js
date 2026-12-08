/* Quiz Agent – generates practice quizzes with the Gemini API.
 * Plain JavaScript, no dependencies. */
(function(){
"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const store = {
  get(k, d){ try { const v = localStorage.getItem(k); return v === null ? d : v; } catch(e){ return d; } },
  set(k, v){ try { localStorage.setItem(k, v); } catch(e){} },
  del(k){ try { localStorage.removeItem(k); } catch(e){} }
};
const KEY = "quiz-agent-key", MODELS = "quiz-agent-models";
const DEFAULT_MODELS = "gemini-2.5-flash, gemini-2.5-flash-lite, gemini-2.0-flash";
const API = "https://generativelanguage.googleapis.com/v1beta/models/";

/* ---------- state ---------- */
let quiz = null;      // {topic, questions:[{question, options[], answer, explanation}]}
let idx = 0;
let answers = [];     // chosen option index per question

/* ---------- Gemini ---------- */
function buildPrompt(topic, count, level, lang){
  return `You are an IT trainer preparing a learner for a vocational IT exam.
Create ${count} multiple-choice questions about: "${topic}".
Level: ${level}. Write questions, options and explanations in ${lang}.
Rules:
- exactly 4 options per question, exactly one correct
- wrong options must be plausible, no "all of the above"
- mix theory and practical questions (commands, calculations, scenarios)
- explanation: 1-3 sentences, say why the right answer is right and why a typical wrong answer is wrong
- vary the position of the correct answer
Return only JSON in this shape:
{"questions":[{"question":"...","options":["...","...","...","..."],"answer":0,"explanation":"..."}]}`;
}

/* Extract and validate JSON from the model reply. */
function parseQuiz(text){
  let t = String(text || "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1];
  const start = t.indexOf("{"), end = t.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("The model did not return JSON.");
  const data = JSON.parse(t.slice(start, end + 1));
  const qs = (data.questions || []).filter(q =>
    q && typeof q.question === "string" && Array.isArray(q.options) && q.options.length >= 2 &&
    Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
  if (!qs.length) throw new Error("The quiz was empty or malformed.");
  return qs.map(q => ({question: q.question, options: q.options.map(String), answer: q.answer, explanation: String(q.explanation || "")}));
}

/* Try each model in order; move on when a model is missing, overloaded or rate-limited. */
async function generate(prompt, key){
  const models = store.get(MODELS, DEFAULT_MODELS).split(",").map(s => s.trim()).filter(Boolean);
  let lastErr = null;
  for (const model of models){
    setStatus(`Asking ${model}…`);
    let res;
    try {
      res = await fetch(API + encodeURIComponent(model) + ":generateContent", {
        method: "POST",
        headers: {"Content-Type": "application/json", "x-goog-api-key": key},
        body: JSON.stringify({
          contents: [{role: "user", parts: [{text: prompt}]}],
          generationConfig: {temperature: 0.7, responseMimeType: "application/json"}
        })
      });
    } catch(e){ lastErr = new Error("Network error: " + e.message); continue; }
    if (res.status === 400 || res.status === 401 || res.status === 403){
      throw new Error("The API key was rejected (HTTP " + res.status + "). Check the key in Google AI Studio.");
    }
    if (res.status === 404 || res.status === 429 || res.status >= 500){
      lastErr = new Error(`${model}: HTTP ${res.status}` + (res.status === 429 ? " (rate limit, wait a minute)" : ""));
      continue;
    }
    if (!res.ok){ lastErr = new Error(`${model}: HTTP ${res.status}`); continue; }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
    try { return parseQuiz(text); } catch(e){ lastErr = e; }
  }
  throw lastErr || new Error("No model configured.");
}

/* ---------- UI helpers ---------- */
function setStatus(msg, isErr){ const s = $("#status"); s.textContent = msg || ""; s.classList.toggle("err", !!isErr); }
function show(id){ ["#setup", "#quiz", "#result"].forEach(s => $(s).hidden = s !== id); }
function refreshKeyState(){
  const has = !!store.get(KEY, "");
  $("#keyState").textContent = has ? "· saved" : "· not set";
  $("#keyBox").open = !has;
}

/* ---------- quiz flow ---------- */
function start(q){
  quiz = q; idx = 0; answers = [];
  $("#qTopic").textContent = q.topic;
  show("#quiz"); renderQuestion();
}
function renderQuestion(){
  const q = quiz.questions[idx], n = quiz.questions.length;
  $("#qProgress").textContent = `${idx + 1} / ${n}`;
  $("#qBar").style.width = (idx / n * 100) + "%";
  $("#qText").textContent = q.question;
  $("#qOptions").innerHTML = q.options.map((o, i) =>
    `<button type="button" class="opt" data-i="${i}"><b>${"ABCDEF"[i]}</b><span>${esc(o)}</span></button>`).join("");
  $("#qExplain").hidden = true;
  $("#nextBtn").hidden = true;
  const first = $("#qOptions .opt"); if (first) first.focus();
}
function choose(i){
  const q = quiz.questions[idx];
  answers[idx] = i;
  document.querySelectorAll("#qOptions .opt").forEach(b => {
    const k = +b.dataset.i; b.disabled = true;
    if (k === q.answer) b.classList.add("correct");
    else if (k === i) b.classList.add("wrong");
  });
  const ok = i === q.answer;
  const ex = $("#qExplain");
  ex.className = "explain" + (ok ? "" : " bad");
  ex.innerHTML = `<b>${ok ? "Correct." : "Not quite. Right answer: " + "ABCDEF"[q.answer] + "."}</b> ${esc(q.explanation)}`;
  ex.hidden = false;
  const next = $("#nextBtn");
  next.textContent = idx + 1 < quiz.questions.length ? "Next question" : "Show result";
  next.hidden = false; next.focus();
}
function next(){
  if (idx + 1 < quiz.questions.length){ idx++; renderQuestion(); }
  else finish();
}
function finish(){
  const n = quiz.questions.length;
  const right = quiz.questions.filter((q, i) => answers[i] === q.answer).length;
  $("#score").textContent = `${right} / ${n} correct (${Math.round(right / n * 100)} %)`;
  $("#review").innerHTML = quiz.questions.map((q, i) => {
    const ok = answers[i] === q.answer;
    return `<div class="rv"><span class="mark ${ok ? "ok" : "no"}">${ok ? "✓" : "✗"}</span> ${esc(q.question)}
      ${ok ? "" : `<div class="muted small">Right answer: ${esc(q.options[q.answer])}</div>`}</div>`;
  }).join("");
  $("#retryWrong").hidden = right === n;
  $("#qBar").style.width = "100%";
  show("#result");
}

/* ---------- events ---------- */
$("#setupForm").addEventListener("submit", async e => {
  e.preventDefault();
  const key = store.get(KEY, "") || $("#apiKey").value.trim();
  if (!key){ setStatus("Add a Gemini API key first, or try the demo.", true); $("#keyBox").open = true; return; }
  const topic = $("#topic").value.trim();
  const btn = $("#startBtn"); btn.disabled = true;
  try {
    const questions = await generate(buildPrompt(topic, $("#count").value, $("#level").value, $("#lang").value), key);
    setStatus("");
    start({topic, questions});
  } catch(err){
    setStatus(err.message, true);
  } finally { btn.disabled = false; }
});
$("#demoBtn").addEventListener("click", () => { setStatus(""); start(JSON.parse(JSON.stringify(window.DEMO_QUIZ))); });
$("#qOptions").addEventListener("click", e => { const b = e.target.closest(".opt"); if (b && !b.disabled) choose(+b.dataset.i); });
document.addEventListener("keydown", e => {
  if ($("#quiz").hidden) return;
  const k = "abcdef".indexOf(e.key.toLowerCase());
  if (k >= 0 && $("#nextBtn").hidden && k < quiz.questions[idx].options.length) choose(k);
});
$("#nextBtn").addEventListener("click", next);
$("#retryWrong").addEventListener("click", () => {
  const wrong = quiz.questions.filter((q, i) => answers[i] !== q.answer);
  start({topic: quiz.topic + " – review", questions: wrong});
});
$("#newQuiz").addEventListener("click", () => show("#setup"));
$("#saveKey").addEventListener("click", () => {
  const v = $("#apiKey").value.trim(); if (!v) return;
  store.set(KEY, v); $("#apiKey").value = ""; refreshKeyState(); setStatus("Key saved in this browser.");
});
$("#clearKey").addEventListener("click", () => { store.del(KEY); refreshKeyState(); setStatus("Key removed."); });
$("#models").value = store.get(MODELS, DEFAULT_MODELS);
$("#models").addEventListener("change", e => store.set(MODELS, e.target.value.trim() || DEFAULT_MODELS));

refreshKeyState();

/* Exposed for tests. */
window.QuizAgent = {parseQuiz, buildPrompt};
})();
