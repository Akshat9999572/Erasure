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

const TARGET = [5, 7, 5];

// Returns { ok: true, result } or { ok: false, error, feedback } where feedback is
// a precise correction message the agent can act on in the next attempt.
export function validateSelection(tokens, parsed) {
  const keys = ['line_1_indices', 'line_2_indices', 'line_3_indices'];
  const lines = keys.map((k) => parsed?.[k]);
  if (lines.some((x) => !Array.isArray(x) || x.length === 0)) {
    return { ok: false, error: 'Gemini did not return three nonempty index arrays',
      feedback: 'You must return three nonempty integer arrays.' };
  }
  const keep = lines.flat();
  const problems = [];
  keep.forEach((i, p) => {
    if (!Number.isInteger(i) || i < 0 || i >= tokens.length) problems.push(`index ${i} does not exist`);
    else if (tokens[i].syllables < 1) problems.push(`index ${i} ("${tokens[i].word}") is punctuation-only and has 0 syllables`);
    else if (p > 0 && i <= keep[p - 1]) problems.push(`index ${i} is not greater than the previous index ${keep[p - 1]} (indices must strictly ascend across all lines)`);
  });
  if (problems.length) {
    return { ok: false, error: 'Gemini returned invalid, repeated, or reordered indices',
      feedback: 'Invalid selection: ' + problems.join('; ') + '.' };
  }
  const sums = lines.map((line) => line.reduce((s, i) => s + tokens[i].syllables, 0));
  const bad = sums.map((n, i) => (n !== TARGET[i]
    ? `line ${i + 1} [${lines[i].map((j) => `${j}:${tokens[j].clean}=${tokens[j].syllables}`).join(', ')}] sums to ${n}, needs ${TARGET[i]}`
    : null)).filter(Boolean);
  if (bad.length) {
    return { ok: false, error: 'Gemini selection failed strict 5-7-5 validation',
      feedback: 'Syllable totals are wrong: ' + bad.join('; ') + '. Use the provided syllable values only.' };
  }
  return {
    ok: true,
    result: {
      tokens,
      keep_indices: keep,
      line_1_indices: lines[0],
      line_2_indices: lines[1],
      line_3_indices: lines[2],
      line_break_after_indices: [lines[0].at(-1), lines[1].at(-1)],
      haiku_lines: lines.map((line) => line.map((i) => tokens[i].word).join(' ')),
      syllable_counts: { line_1: sums[0], line_2: sums[1], line_3: sums[2] },
      kigo_and_cut_note: String(parsed.kigo_and_cut_note ?? ''),
    },
  };
}

export function renderCard(lines) {
  if (!Array.isArray(lines) || lines.length !== 3 || lines.some((s) => typeof s !== 'string' || !s.trim() || s.length > 160 || /[\r\n]/.test(s))) {
    throw new HttpError(400, 'haiku_lines must contain exactly three nonempty single-line strings, each up to 160 characters');
  }
  const escape = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const fontSize = Math.min(48, Math.floor(820 / (Math.max(...lines.map((s) => Array.from(s).length)) * 0.7)));
  const text = lines.map((s, i) => `<text x="540" y="${550 + i * 110}" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="${fontSize}" fill="#292820">${escape(s.trim())}</text>`).join('');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" role="img" aria-labelledby="title desc"><title id="title">Erasure Haiku Broadside</title><desc id="desc">' + escape(lines.join(' / ')) + '</desc><defs><filter id="paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".58" numOctaves="3" seed="17" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".12"/></feComponentTransfer><feBlend in="SourceGraphic" mode="multiply"/></filter></defs><rect width="1080" height="1350" fill="#f4efdf"/><rect width="1080" height="1350" fill="#f4efdf" filter="url(#paper)"/><rect x="60" y="60" width="960" height="1230" fill="none" stroke="#c7bda4" stroke-width="1"/><text x="540" y="188" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="18" letter-spacing="6" fill="#6c685c">ERASURE HAIKU</text><path d="M 583 284 C 626 341 549 389 503 353 C 458 318 498 266 542 277 C 562 281 575 289 580 303" fill="none" stroke="#302f28" stroke-width="9" stroke-linecap="round" opacity=".88"/>' + text + '<path d="M 510 935 L 570 935" stroke="#8b8270" stroke-width="1"/><rect x="509" y="1001" width="62" height="62" rx="2" fill="#9d4536"/><path d="M 525 1016 L 555 1016 M 540 1016 L 540 1048 M 525 1032 L 555 1032 M 525 1048 L 555 1048" stroke="#f4efdf" stroke-width="2.5" fill="none"/><text x="540" y="1192" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="19" fill="#6c685c">Carved via Agentic Erasure Studio</text></svg>';
  return {
    card_download_url: 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64'),
    card_filename: 'erasure-haiku-broadside.svg',
    card_mime_type: 'image/svg+xml',
    width: 1080,
    height: 1350,
  };
}
