# Life in the UK trainer

Personal PWA for the Life in the UK test (3rd edition handbook): a Duolingo-style course with FSRS review.

Unofficial: not affiliated with or endorsed by the Home Office or the handbook's publisher. The cards restate facts
from *Life in the United Kingdom: A Guide for New Residents*, Crown copyright. The official handbook is the only
source for the test.

- **Lessons** — the course in the handbook's order, 24 units in four parts. A lesson tells a short story, then asks:
  a pick from four, tiles for a long list, matching pairs, a pair not to mix up, an order. Each unit ends with a
  timed checkpoint whose star takes 75% on the first try. A timeline round orders dated events. "Let's review"
  runs an FSRS review of the cards due from finished lessons.
- **Practice** — the pass-chance forecast as a ring, a mock test (24 questions, 45 minutes, pass at 18; answers can
  be changed until Finish; distractors come from near-miss cards) and Mistakes: every wrong answer, asked again and
  highlighted once 24 of them are a day old.
- **Progress** — rank (checkpoint stars) and four items (one per part), a score forecast, the hardest cards,
  per-chapter counts, progress export/import.
- **Guide** — how to use the app, links, feedback.

Progress lives in the phone's `localStorage` (`lifeuk:v1`; a mock test in progress in `lifeuk:mock`); export it
before clearing Safari data.

## Install on the home screen

Open <https://life-in-the-uk-6hk.pages.dev> in the phone's browser, then add it to the home screen. It runs full-screen and works offline.

- **iPhone / iPad (Safari or Chrome):** Share → Add to Home Screen (turn on "Open as Web App" if it is offered) → Add.
- **Android (Chrome):** menu ⋮ → Install app.

Progress stays in the browser's storage, so export it from Progress before clearing browser data or reinstalling.

## Content

One file per handbook chapter in `src/data/<chapter>.json`, schema in `src/types.ts`. Each card has an English hint
(`hook`) and its Russian explanation (`ruHook`). The course is in `src/data/lessons/<unit>.json`: stories that point
at cards, match pairs and orders.
Cards start as `draft` and become `checked` after source review and fixes. For the agreed September 2026 review,
`checked` means verified against the supplied 2019 handbook and official public sources where needed;
it does not certify comparison with the unavailable latest impression.
`npm test` validates the deck (ids, confusable links, three distractors where options are shown, acronym expansions
and origin claims in hints only from a verified list) and the lessons.

### Sources

- **Exam reference:** *Life in the United Kingdom: A Guide for New Residents*, 3rd edition, the current update
  that names King Charles III ([official book](https://www.officiallifeintheuk.co.uk/official-guide-new-residents-book)).
  Check the publisher's [official amendments](https://www.tsoshop.co.uk/gempdf/Life_in_the_UK_latest_impression_amendments%2003012025.pdf)
  alongside the book. This list identifies changes across impressions, but does not reproduce every replacement passage.
- **Baseline used in this review:** TSO's third edition, nineteenth impression (2019, with amendments),
  ISBN 9780113413409. It supplies useful corrections to the first impression, but still names Queen Elizabeth II
  and describes the UK as an EU member. It is not the current handbook.
- **Agreed fallback for disputed or outdated facts:** official public sources, including GOV.UK, Parliament,
  Electoral Commission, ONS, devolved governments and the relevant institutions. Their use was authorised for this review.
  Questions distinguish historical handbook wording from current rules when these differ; verified public facts do not
  establish inclusion or wording in the latest exam handbook.
- **Coverage check, not a source:** the practice tests at [lifeintheuktestweb.co.uk](https://lifeintheuktestweb.co.uk/exams/)
  (1,468 unique questions) showed which facts get asked; the 67 cards added for the gaps were checked against the handbook
  like the rest.

## Develop

```bash
npm install
npm run dev
npm test
```

## Deploy

Cloudflare Pages: build `npm run build`, output `dist`.
Every push to `master` deploys. The site is public but `noindex`; Cloudflare Access was skipped because no handbook text ships.

The flag on a card posts to `/api/flag` (`functions/api/flag.ts`, a Pages Function), which opens or comments on a
GitHub issue; feedback from the Guide posts to `/api/feedback`, which opens one. Both share `server/github.ts` and need
a secret `GITHUB_TOKEN` in the Pages project (Settings → Variables and Secrets): a fine-grained token for this repo
only, with Issues: read and write.

## Credits and licence

- **Code:** MIT, see `LICENSE`. The licence does not cover the study content in `src/data/` and `public/hints/`.
- **Rank, item and scene images** (`src/assets/ranks`, `items`, `scenes`): generated with OpenAI Codex for this app.
- **Sounds:** CC0, each credited in `src/lib/sound.ts`.
- **Pictures on cards:** loaded from Wikimedia Commons, each under its own licence. Guide → About and credits lists
  author and licence for each one whose licence asks for it, from `src/lib/picture-credits.json`, written by `node scripts/picture-credits.mjs`.
