// POST /api/erasure-haiku — drop-in replacement for the n8n webhook.
//   { source_text, generate_card: false } -> carved 5-7-5 haiku JSON
//   { generate_card: true, haiku_lines: [a, b, c] } -> SVG broadside as data URL
import { HttpError, tokenize, renderCard } from '../lib/haiku.js';
import { carveHaiku } from '../lib/gemini.js';

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: 'Body must be JSON' }); }
  }
  body = body || {};

  try {
    if (body.generate_card === true) {
      return res.status(200).json(renderCard(body.haiku_lines, body.source_label));
    }
    const tokens = tokenize(body.source_text);
    const { attempts, ...result } = await carveHaiku(tokens);
    res.setHeader('X-Carve-Attempts', String(attempts));
    return res.status(200).json(result);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error(err);
    return res.status(status).json({ error: err instanceof HttpError ? err.message : 'Unexpected server error' });
  }
}
