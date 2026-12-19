# Erasure Haiku Studio — self-hosted agent (no n8n)

Replaces the n8n workflow **"Agentic Erasure Haiku Studio"** with a Vercel serverless function that calls Gemini directly using your own API key.

```
public/                  the existing built site (now calls /api/erasure-haiku instead of n8n)
api/erasure-haiku.js     POST endpoint — same request/response contract as the n8n webhook
lib/haiku.js             tokenizer + syllable counter, 5-7-5 validator, SVG broadside renderer
lib/gemini.js            the agent: Gemini proposes → validator checks → errors fed back → retry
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
| Validate 5-7-5 Telemetry | `validateSelection()` |
| Render Haiku Broadside | `renderCard()` |

**What changed from n8n:** the workflow called Gemini once and returned a 422 whenever the syllable math was wrong. This version is a real loop. When a selection fails, Gemini gets the exact error back (for example, `line 2 [...] sums to 6, needs 7`) and repairs its answer. It tries up to 3 times within a 70 s budget, so you should see far fewer "No verified 5–7–5 carve" errors.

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

## If you have the frontend source

`public/` holds the already-built bundle, with the n8n URL swapped for `/api/erasure-haiku`. If you rebuild from the Vite/React source, change the constant `https://akshatshuklawrites.app.n8n.cloud/webhook/erasure-haiku` to `/api/erasure-haiku` and put the build output in `public/`.

Once this is live, you can deactivate the n8n workflow.
