# Quiz Agent

[![Live demo](https://img.shields.io/badge/Live_demo-open-2ea44f?style=for-the-badge&logo=githubpages&logoColor=white)](https://kalitka-dzasiki.github.io/quiz-agent/)
[![tests](https://img.shields.io/github/actions/workflow/status/Kalitka-Dzasiki/quiz-agent/test.yml?branch=main&label=tests&style=for-the-badge)](https://github.com/Kalitka-Dzasiki/quiz-agent/actions/workflows/test.yml)
![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Gemini API](https://img.shields.io/badge/Gemini-API-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)

**An AI study coach in the browser.** AI-generated practice quizzes for the German IT specialist apprenticeship **Fachinformatiker/-in für Systemintegration (FISI)** – with spaced repetition of your mistakes and statistics that show your weak topics.

**Live demo:** https://kalitka-dzasiki.github.io/quiz-agent/ – the demo quiz works without an API key.

Type a topic (or paste your own notes), get exam-style questions from Google Gemini, answer them yourself and get an explanation for every mistake. Wrong answers go into a *mistake box* and come back until you really know them.

![Quiz with explanation](docs/screenshot-quiz.png)

## Why

Reading notes again feels productive but does not stick. Two techniques from learning research work much better:

- **Active recall** – answering questions instead of re-reading.
- **Spaced repetition** – repeating a fact just before you would forget it.

This app combines both with an AI that can create unlimited new questions for any FISI topic, at the level of the IHK exam.

## Features

- **Today's plan** – the agent tells you what to practise now: due mistakes, your weakest topic, your streak
- **Adaptive difficulty** – per topic: ≥ 90 % moves you up a level, < 60 % moves you down
- **Any topic or your own notes** – presets like Subnetting, OSI model, Linux permissions, RAID, SQL, IT security, GDPR; or paste a page of notes and get questions only from that text
- **Three question types** – single choice, multiple choice and short answers (numbers, commands, subnet masks)
- **Instant check + explanation**, plus *“Explain in more detail”*: a step-by-step explanation of the calculation and a memory hook
- **Mistake box (Leitner system)** – wrong answers come back after 1, 3, 7 and 16 days
- **Weak-topic training** – per-topic statistics; one click creates a new quiz on your weakest topics
- **Daily streak** to build a habit
- **Levels** from basics to IHK final exam (or *Auto*), questions in German, English or Ukrainian
- **Offline demo quiz** (networking basics) – try it without an API key
- **Keyboard friendly** – `1`–`5` to choose, `Enter` to check / continue
- **No install, no server** – one static page; progress is stored in the browser

![Home screen with mistake box and statistics](docs/screenshot-home.png)

## Quick start

1. Get a free Gemini API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Open `index.html` in a browser (or the GitHub Pages link of this repository).
3. Paste the key in **Settings**, pick a topic and press **Start quiz**.

The API key is stored only in your browser (`localStorage`) and is sent only to Google's Gemini API.

## How it works

```
topic / notes ──► prompt (exam rules, level, language, last questions to avoid)
                        │
                        ▼
                 Gemini API (JSON)  ──► validation (sanitizeQuestions)
                        │
                        ▼
          quiz ──► checkAnswer ──► explanation ──► stats + mistake box
                                                      │
                          review due cards  ◄─────────┘
```

| Part | File | What it does |
|---|---|---|
| Learning logic | `src/logic.js` | Answer checking, input normalization (case, spaces, decimal comma), Leitner scheduling, topic statistics, adaptive level, daily plan, streak – pure functions, unit-tested |
| AI client | `src/gemini.js` | Gemini REST API with JSON output, timeout via `AbortController`, automatic fallback to another model on 429 / 500 / 503 / 404, per-model cooldown for free-tier limits |
| UI | `src/app.js`, `index.html`, `styles.css` | Quiz flow, prompts, mistake box, statistics; vanilla JavaScript, no framework |
| Tests | `tests/logic.test.js` | Node's built-in test runner, run on every push by GitHub Actions |

## Run the tests

```bash
npm test
```

No dependencies needed – it uses Node's built-in `node:test` (Node 18+).

## Limits

- The AI can make mistakes. Calculations are prompted to be double-checked, but if an answer looks wrong, check it in your textbook.
- The free Gemini tier has rate limits; the app switches models automatically, but on a busy day it can still run out.
- A browser-only app means every user brings their own API key. A public product would need a small backend to keep the key on a server.

## Roadmap

- [x] Quiz generation from a topic or own notes (Gemini, JSON output)
- [x] Mistake box with spaced repetition (Leitner system)
- [x] Per-topic statistics and weak-topic quizzes
- [x] Unit tests + GitHub Actions
- [x] Adaptive difficulty: the agent raises or lowers the level after each quiz
- [x] Daily plan: due mistakes, weakest topic, streak
- [x] Offline demo quiz and Ukrainian questions
- [ ] Exam simulation: 30 mixed questions with a timer, like the IHK exam
- [ ] Export / import of progress (JSON file)
- [ ] Integration into my habit RPG *Titan Quest* (quizzes as boss fights)
- [ ] Small backend (Docker + nginx) so users don't need their own API key

## License

MIT © Ihor Kalitochka
