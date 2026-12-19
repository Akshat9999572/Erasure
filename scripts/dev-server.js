// Local runner without the Vercel CLI: serves public/ and the API on http://localhost:3000
// Reads GEMINI_API_KEY from .env. Set MOCK_GEMINI=1 to fake Gemini (no key needed).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && m[2] && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

if (process.argv.includes('--mock')) process.env.MOCK_GEMINI = '1';
if (process.env.MOCK_GEMINI === '1') {
  process.env.GEMINI_API_KEY ||= 'mock';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('generativelanguage.googleapis.com')) return realFetch(url, init);
    // Greedy 5-7-5 picker over the word list sent in the prompt
    const rows = JSON.parse(init.body).contents[0].parts[0].text.split('\n').slice(1).map((r) => r.split('\t')).map(([i, , s]) => [Number(i), Number(s)]);
    let k = 0; const lines = [5, 7, 5].map((target) => { const out = []; let sum = 0; for (; k < rows.length && sum < target; k++) if (sum + rows[k][1] <= target) { out.push(rows[k][0]); sum += rows[k][1]; } return out; });
    const out = { line_1_indices: lines[0], line_2_indices: lines[1], line_3_indices: lines[2], kigo_and_cut_note: 'mock carve' };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
  };
}

const { default: handler } = await import('../api/erasure-haiku.js');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/erasure-haiku') {
    let raw = ''; for await (const c of req) raw += c;
    let body; try { body = raw ? JSON.parse(raw) : {}; } catch { body = raw; }
    const shim = Object.assign(res, {
      status(c) { res.statusCode = c; return shim; },
      json(d) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(d)); },
    });
    return handler(Object.assign(req, { body }), shim);
  }
  const file = path.join(root, 'public', url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
  if (!file.startsWith(path.join(root, 'public')) || !fs.existsSync(file)) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log(`Erasure Haiku Studio on http://localhost:${process.env.PORT || 3000}${process.env.MOCK_GEMINI === '1' ? ' (mock Gemini)' : ''}`));
