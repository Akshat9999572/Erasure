// Pure logic ported from the n8n "Agentic Erasure Haiku Studio" workflow.
// Tokenizer + syllable counter MUST stay identical to the frontend's, because the
// frontend verifies that the returned `tokens` match its own tokenization exactly.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const KNOWN = {
  original: 4, haiku: 2, poem: 2, poetry: 3, fire: 1, hour: 1, our: 1, quiet: 2, every: 2,
  family: 3, different: 3, beautiful: 3, season: 2, autumn: 2, winter: 2, summer: 2, spring: 1,
  leaves: 1, fallen: 2, flowers: 2, flower: 2, through: 1, though: 1, people: 2, evening: 2,
  water: 2, river: 2, orange: 2, carved: 1, loved: 1, moved: 1, walked: 1, blessed: 1, naked: 2,
  wicked: 2, aged: 1, learned: 1, created: 3,
};

export function countSyllables(w) {
  if (Object.prototype.hasOwnProperty.call(KNOWN, w)) return KNOWN[w];
  if (w.length <= 3) return 1;
  const x = w.replace(/'/g, '');
  let n = (x.match(/[aeiouy]+/g) || []).length;
  if (/e$/.test(x) && !/[^aeiou]le$/.test(x) && !/(ee|ye|oe)$/.test(x)) n--;
  if (/ed$/.test(x) && !/[td]ed$/.test(x) && /[aeiouy]/.test(x.slice(0, -2)) && !/[aeiou]ed$/.test(x)) n--;
  if (/es$/.test(x) && !/(s|x|z|ch|sh|c|g)es$/.test(x) && !/[^aeiou]les$/.test(x)) n--;
  if (/(ia|io|eo)/.test(x)) n++;
  return Math.max(1, n);
}

export function tokenize(source) {
  if (typeof source !== 'string' || !source.trim()) throw new HttpError(400, 'source_text must be a nonempty string');
  if (source.length > 30000) throw new HttpError(400, 'source_text exceeds 30000 characters');
  const tokens = source.trim().split(/\s+/).map((word, index) => {
    const clean = word.toLowerCase().replace(/[^a-z']/g, '').replace(/^'+|'+$/g, '');
    return { index, word, clean, syllables: clean ? countSyllables(clean) : 0 };
  });
  if (tokens.length > 3000) throw new HttpError(400, 'source_text exceeds 3000 tokens');
  return tokens;
}

const MAX_WORDS_PER_LINE = 8;

// Strip surrounding punctuation for display ("arrive." -> "arrive"), keep inner apostrophes.
export const displayWord = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// Structural checks only — no syllable target. Returns { ok: true, result } or
// { ok: false, error, feedback } where feedback is a precise correction for the agent.
export function validateSelection(tokens, parsed) {
  const keys = ['line_1_indices', 'line_2_indices', 'line_3_indices'];
  const lines = keys.map((k) => parsed?.[k]);
  if (lines.some((x) => !Array.isArray(x) || x.length === 0)) {
    return { ok: false, error: 'The agent did not return three lines',
      feedback: 'You must return three nonempty integer arrays, one per line.' };
  }
  const keep = lines.flat();
  const problems = [];
  keep.forEach((i, p) => {
    if (!Number.isInteger(i) || i < 0 || i >= tokens.length) problems.push(`index ${i} does not exist`);
    else if (!displayWord(tokens[i].word)) problems.push(`index ${i} ("${tokens[i].word}") is only punctuation`);
    else if (p > 0 && i <= keep[p - 1]) problems.push(`index ${i} comes after ${keep[p - 1]} (indices must strictly ascend across all lines)`);
  });
  lines.forEach((line, n) => {
    if (line.length > MAX_WORDS_PER_LINE) problems.push(`line ${n + 1} has ${line.length} words; keep each line to at most ${MAX_WORDS_PER_LINE}`);
  });
  if (problems.length) {
    return { ok: false, error: 'The agent returned an invalid selection',
      feedback: 'Invalid selection: ' + problems.join('; ') + '.' };
  }
  const sums = lines.map((line) => line.reduce((sum, i) => sum + tokens[i].syllables, 0));
  return {
    ok: true,
    result: {
      tokens,
      keep_indices: keep,
      line_1_indices: lines[0],
      line_2_indices: lines[1],
      line_3_indices: lines[2],
      line_break_after_indices: [lines[0].at(-1), lines[1].at(-1)],
      haiku_lines: lines.map((line) => line.map((i) => displayWord(tokens[i].word)).join(' ')),
      syllable_counts: { line_1: sums[0], line_2: sums[1], line_3: sums[2] },
      kigo_and_cut_note: String(parsed.kigo_and_cut_note ?? ''),
    },
  };
}

const escapeXml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// A quiet 1080x1350 broadside: warm paper, centred poem, a small vermilion seal.
export function renderCard(lines, sourceLabel) {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 4 || lines.some((s) => typeof s !== 'string' || !s.trim() || s.length > 160 || /[\r\n]/.test(s))) {
    throw new HttpError(400, 'haiku_lines must contain one to four nonempty single-line strings, each up to 160 characters');
  }
  const label = typeof sourceLabel === 'string' ? sourceLabel.trim().slice(0, 60) : '';
  const longest = Math.max(...lines.map((s) => Array.from(s.trim()).length));
  const fontSize = Math.max(34, Math.min(64, Math.floor(860 / (longest * 0.5))));
  const lead = Math.round(fontSize * 1.55);
  const top = 675 - ((lines.length - 1) * lead) / 2;
  const serif = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
  const text = lines.map((s, i) => `<text x="540" y="${Math.round(top + i * lead)}" text-anchor="middle" font-family="${serif}" font-size="${fontSize}" fill="#1f1d19">${escapeXml(s.trim())}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" role="img" aria-labelledby="t d"><title id="t">An erasure</title><desc id="d">${escapeXml(lines.join(' / '))}</desc>`
    + '<defs><filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".07"/></feComponentTransfer><feBlend in="SourceGraphic" mode="multiply"/></filter></defs>'
    + '<rect width="1080" height="1350" fill="#f3eee3"/><rect width="1080" height="1350" fill="#f3eee3" filter="url(#grain)"/>'
    + `<text x="540" y="250" text-anchor="middle" font-family="${serif}" font-size="17" letter-spacing="7" fill="#8a8274">AN ERASURE</text>`
    + '<line x1="520" y1="290" x2="560" y2="290" stroke="#b9b09d" stroke-width="1"/>'
    + text
    + `<rect x="526" y="1030" width="28" height="28" rx="2" fill="#a8402e" opacity=".92"/>`
    + (label ? `<text x="540" y="1110" text-anchor="middle" font-family="${serif}" font-style="italic" font-size="20" fill="#8a8274">from ${escapeXml(label)}</text>` : '')
    + '</svg>';
  return {
    card_download_url: 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64'),
    card_filename: 'erasure.svg',
    card_mime_type: 'image/svg+xml',
    width: 1080,
    height: 1350,
  };
}
