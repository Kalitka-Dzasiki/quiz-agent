# Quiz Agent

[![Live demo](https://img.shields.io/badge/Live_demo-open-2ea44f?style=for-the-badge&logo=githubpages&logoColor=white)](https://kalitka-dzasiki.github.io/quiz-agent/)
![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Gemini API](https://img.shields.io/badge/Gemini-API-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)

A small browser app that turns any IT topic into a practice quiz. You type a topic (for example *Subnetting IPv4* or *Linux file permissions*), the app asks the Gemini API for multiple-choice questions, and after each answer it explains why the answer is right or wrong.

I built it to prepare for IT exams: networks, Linux, databases and IT security.

**Live demo:** https://kalitka-dzasiki.github.io/quiz-agent/ (the demo quiz works without an API key)

![Quiz Agent screenshot](docs/question.png)

## Features

- Quiz on any topic, 5–15 questions, three difficulty levels
- Questions in English, German or Ukrainian
- Explanation after every answer, result overview at the end
- "Practice wrong answers again" mode
- Keyboard support: press A–D to answer
- Offline demo quiz (networking basics) without an API key
- Model fallback: if one Gemini model is missing, overloaded or rate-limited (404 / 429 / 5xx), the next one is tried
- Robust JSON parsing and validation of the model output

## How it works

1. The app builds a prompt with topic, level, language and strict rules (4 options, one correct answer, short explanation).
2. It calls the Gemini `generateContent` endpoint with `responseMimeType: application/json`.
3. The reply is parsed and validated; broken questions are dropped.
4. The quiz runs fully in the browser.

## Privacy

There is no backend. Your Gemini API key is stored only in your browser (`localStorage`) and is sent only to Google's API. Get a free key at [Google AI Studio](https://aistudio.google.com/apikey).

## Run locally

```bash
git clone https://github.com/Kalitka-Dzasiki/quiz-agent.git
cd quiz-agent
python3 -m http.server 8000
# open http://localhost:8000
```

## Tech

Plain HTML, CSS and JavaScript · Gemini API · GitHub Pages

## Roadmap

- [ ] Save results over time and show weak topics
- [ ] Export a quiz as JSON / import it again
- [ ] Use the quiz engine for boss battles in [Habit Quest](https://github.com/Kalitka-Dzasiki/habit-quest)

## License

MIT
