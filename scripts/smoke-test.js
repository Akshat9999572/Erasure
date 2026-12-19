// Offline test: stubs Gemini, checks the self-correction loop, validation and card rendering.
import assert from 'node:assert/strict';
import handler from '../api/erasure-haiku.js';
import { tokenize } from '../lib/haiku.js';

process.env.GEMINI_API_KEY = 'test-key';
const source = 'The autumn river carries fallen leaves — past the old stone bridge, while evening light grows quiet on the water.';
const t = tokenize(source);

const good = { line_1_indices: [1, 2], line_2_indices: [4, 5, 9, 10], line_3_indices: [13, 14, 15], kigo_and_cut_note: 'autumn; turn to light' };
const bad = { ...good, line_2_indices: [6, 5] }; // index 6 is the dash, then out of order

let calls = 0; const bodies = [];
const reply = (out) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
globalThis.fetch = async (_url, init) => { calls++; bodies.push(JSON.parse(init.body)); return reply(calls === 1 ? bad : good); };

function call(body) {
  return new Promise((resolve) => {
    const headers = {}; let status = 200;
    const res = { setHeader: (k, v) => { headers[k] = v; }, status(c) { status = c; return this; },
      json(d) { resolve({ status, headers, data: d }); }, end() { resolve({ status, headers }); } };
    handler({ method: 'POST', body }, res);
  });
}

let r = await call({ source_text: source });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(calls, 2, 'should retry once after a bad selection');
assert.ok(!bodies[0].contents[0].parts[0].text.includes('\t—'), 'punctuation-only tokens are not offered');
assert.match(bodies[1].contents[2].parts[0].text, /only punctuation/);
assert.deepEqual(r.data.tokens, t);
assert.deepEqual(r.data.haiku_lines, ['autumn river', 'fallen leaves old stone', 'evening light grows']);
console.log('poem:', r.data.haiku_lines);

globalThis.fetch = async () => reply(bad);
r = await call({ source_text: source });
assert.equal(r.status, 422); assert.equal(typeof r.data.error, 'string');

r = await call({ source_text: '   ' });
assert.equal(r.status, 400);

r = await call({ generate_card: true, haiku_lines: ['a <b>', 'c & d'], source_label: 'Moby-Dick' });
assert.equal(r.status, 200);
const svg = Buffer.from(r.data.card_download_url.split(',')[1], 'base64').toString();
assert.ok(svg.includes('a &lt;b&gt;') && svg.includes('from Moby-Dick'));

r = await call({ generate_card: true, haiku_lines: [] });
assert.equal(r.status, 400);
console.log('All smoke tests passed');
