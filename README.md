# Erasure Haiku Studio — self-hosted agent (no n8n)

Replaces the n8n workflow **"Agentic Erasure Haiku Studio"** with a Vercel serverless function that calls Gemini directly using your own API key.

```
public/                  the site: index.html, styles.css, app.js (plain files, no build step)
api/erasure-haiku.js     POST endpoint: carve a poem, or render an SVG card
lib/haiku.js             tokenizer, erasure validator, SVG card renderer
lib/gemini.js            the agent: Gemini proposes, the validator checks, errors go back, retry
scripts/dev-server.js    run locally without the Vercel CLI
scripts/smoke-test.js    offline tests (Gemini stubbed)
```

## How the agent works

| n8n node | Here |
|---|---|
| Webhook Trigger + Respond nodes | `api/erasure-haiku.js` |
| Check Generate Card Mode | `if (body.generate_card === true)` |
| Tokenize & Count Syllables | `tokenize()` (identical, since the frontend re-verifies tokens) |
| Carve Erasure Haiku + Gemini model + Structured Output Parser | `carveHaiku()` with Gemini JSON `responseSchema` |
| Validate 5-7-5 Telemetry | `validateSelection()` (erasure checks only, no syllable count) |
| Render Haiku Broadside | `renderCard()` |

**What changed from n8n:** there is no 5-7-5 syllable rule any more. The agent picks three short lines freely. The server still checks that it is a true erasure: every word is real, in source order, nothing added or repeated, at most 8 words per line. If a check fails, the exact problem goes back to Gemini and it tries again (up to 3 times).

## Deploy to Vercel

1. Get a key at https://aistudio.google.com/apikey
2. Push this folder to GitHub, then on vercel.com: **Add New → Project → import the repo**. Framework preset: **Other**. Leave the build command empty.
3. In **Settings → Environment Variables**, add `GEMINI_API_KEY` (optionally `GEMINI_MODEL`, default `gemini-3.5-flash-lite`).
4. Deploy. The site and the API are both served from the same domain.

Or with the CLI: `npx vercel`, then `npx vercel env add GEMINI_API_KEY`, then `npx vercel --prod`.

The key lives only on the server. It is never sent to the browser.

## Run locally

```bash
cp .env.example .env      # put your GEMINI_API_KEY in it
npm start                 # http://localhost:3000 with real Gemini
npm run mock              # http://localhost:3000 with fake Gemini (no key needed)
npm test                  # offline tests
```

## The site

The page is plain HTML, CSS and JS in `public/`, with no build step. Pick a sample page or paste your own, then press **Find the poem**. Tap any word afterwards to keep or erase it, switch between **Ink** and **Ghost** views, and download the poem as a PNG card. The card's design was made in Canva and lives at `public/card-template.png`. The browser draws the poem onto it, so to change the card's look you only need to re-export that image (1080 × 1350, with the middle left clear).

Once this is live, you can deactivate the n8n workflow.
