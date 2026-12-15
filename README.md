# StudyBuddy — study platform

A local, private study platform: your slides, notes, quiz history and plan stay on this computer in the `data/` folder.

## Start

Double-click **`start.bat`** (or run `npm start`), then open <http://localhost:4321>.
Keep the console window open while studying; close it to stop the server.

## What's inside

| Page | What it does |
|---|---|
| **Dashboard** | Today's tasks, exam countdown, readiness score, streak, focus time, exam-focus reminders, progress by unit, score history |
| **Topics** | 26-topic syllabus (probability → testing). Each topic: summary, key formulas (rendered math), your slides, notes, questions, progress. Mark *Studying → Studied* and it offers a quiz right away and schedules reviews in 2 and 7 days |
| **Materials** | Drag-and-drop slides/PDFs/past exams. PDFs open inside the app. Files are auto-tagged to topics by filename (e.g. `Week5_MLE.pdf`) |
| **Quiz & Review** | Topic quiz, spaced-repetition review (Leitner boxes 1→3→7→14→30 days), weak spots, timed exam simulation weighted by past-exam importance. 141 built-in questions + your own |
| **Study Planner** | Weekly calendar, auto-generated plan up to your exam date, drag-and-drop, export to Google/Outlook/Apple Calendar (`.ics`) with reminders |
| **Exams** | Upcoming exams (countdown + readiness) and past exams (each question → topic + points). Produces topic priorities, a "what the exams focus on" table and a priority map |
| **Visual Lab** | Distribution explorer (live probability tables), CLT, CI coverage, power & errors, likelihood/MLE, Bayesian updating, LLN, estimator comparison |
| **Formula Sheet** | All formulas + distribution table, searchable and printable |

## Adding questions in bulk (e.g. from your slides)

Put a JSON file in `data/question-packs/` and reload. Format is shown in **Settings → Question bank**.
Topic ids are listed there too. You can ask Claude Code to read your slides in `data/materials/` and write such a pack.

## Put it online (Cloudflare)

The same app runs on Cloudflare's free tier as a Worker: progress in **D1**, slides in **R2**, protected by a password.

1. In the VS Code terminal, run:
   ```
   npm run cf:setup
   ```
   It logs you in to Cloudflare (browser), creates the database and storage, deploys, asks you to choose your
   StudyBuddy password, and offers to copy your local progress and files up. It prints your address,
   e.g. `https://studybuddy.<your-name>.workers.dev`.
2. If it says R2 isn't enabled: in the Cloudflare dashboard open **R2 Object Storage** and enable it
   (free up to 10 GB, Cloudflare requires a card on file), then run `npm run cf:setup` again.
3. After changing the code later: `npm run deploy`.

Notes
- Change the password: `npx wrangler secret put APP_PASSWORD`. Sign out: Settings → Backup & data.
- Use it on several devices — saves are versioned and merged, and tabs refresh when you come back to them.
- Daily progress backups are kept in R2 under `backups/`.
- Test the cloud version locally: create `.dev.vars` with `APP_PASSWORD=...` and `SESSION_SECRET=<random>`, run
  `npx wrangler d1 migrations apply studybuddy --local`, then `npm run dev`.
- Requires Node.js ≥ 22.12 (Wrangler is pinned to 4.172.1 to work with Node 22.17).

## Your data (local version)

- `data/state.json` — all progress (auto-saved, daily backups in `data/backups/`, last 14 kept)
- `data/materials/` — uploaded files
- **Settings → Backup & data** — export/import a backup file


<img width="1917" height="868" alt="image" src="https://github.com/user-attachments/assets/dd68396b-29cc-4a45-9d8c-adb87fcf2504" />
