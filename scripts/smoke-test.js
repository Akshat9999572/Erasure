// Offline test: stubs Gemini, checks the self-correction loop, validation and card rendering.
import assert from 'node:assert/strict';
import handler from '../api/erasure-haiku.js';
import { tokenize } from '../lib/haiku.js';

process.env.GEMINI_API_KEY = 'test-key';
const source = 'The autumn river carries fallen leaves past the old stone bridge while evening light grows quiet on the water';
const t = tokenize(source);
console.log(t.map((x) => `${x.index}:${x.clean}=${x.syllables}`).join(' '));

// pick a valid 5-7-5 greedily for the stub
function pick(target, from) { let s = 0, out = []; for (let i = from; i < t.length && s < target; i++) { if (s + t[i].syllables <= target) { out.push(i); s += t[i].syllables; } } return s === target ? out : null; }
const l1 = pick(5, 0), l2 = pick(7, l1.at(-1) + 1), l3 = pick(5, l2.at(-1) + 1);
const good = { line_1_indices: l1, line_2_indices: l2, line_3_indices: l3, kigo_and_cut_note: 'autumn; cut before line 3' };
const bad = { ...good, line_2_indices: l2.slice(0, -1) };

let calls = 0; const bodies = [];
globalThis.fetch = async (_url, init) => {
  calls++; bodies.push(JSON.parse(init.body));
  const out = calls === 1 ? bad : good;
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }), { status: 200 });
};

function call(body) {
  return new Promise((resolve) => {
    const headers = {}; let status = 200;
    const res = { setHeader: (k, v) => { headers[k] = v; }, status(c) { status = c; return this; },
      json(d) { resolve({ status, headers, data: d }); }, end() { resolve({ status, headers }); } };
    handler({ method: 'POST', body }, res);
  });
}

let r = await call({ source_text: source, generate_card: false });
assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(calls, 2, 'should retry once after a bad selection');
assert.equal(bodies[1].contents.length, 3, 'retry must include model answer + feedback');
console.log('feedback sent to Gemini:', bodies[1].contents[2].parts[0].text.split('\n')[0]);
assert.deepEqual(r.data.syllable_counts, { line_1: 5, line_2: 7, line_3: 5 });
assert.deepEqual(r.data.tokens, t);
console.log('haiku:', r.data.haiku_lines);

calls = 0; globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(bad) }] } }] }));
r = await call({ source_text: source });
assert.equal(r.status, 422); assert.equal(typeof r.data.error, 'string');

r = await call({ source_text: '   ' });
assert.equal(r.status, 400);

r = await call({ generate_card: true, haiku_lines: r.data ? ['a <b>', 'c & d', 'e'] : [] });
assert.equal(r.status, 200); assert.ok(r.data.card_download_url.startsWith('data:image/svg+xml;base64,'));
assert.ok(Buffer.from(r.data.card_download_url.split(',')[1], 'base64').toString().includes('a &lt;b&gt;'));

r = await call({ generate_card: true, haiku_lines: ['only one'] });
assert.equal(r.status, 400);
console.log('All smoke tests passed');
