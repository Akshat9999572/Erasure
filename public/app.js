const API = '/api/erasure-haiku';

const SAMPLES = [
  {
    id: 'wire', name: 'Morning wire', label: 'a morning wire',
    text: 'Cold rain taps the roof of the old fish market as traders gather before the first boats arrive. Along the waterfront, the city is slowly coming to life. A lone crow waits by the gate while a worker rolls a cart across the wet stones. The morning wire reports that shipping has resumed after three days of winter storms, bringing fresh supplies to the small coastal town. Dawn breaks through the mist beyond the harbour wall. Inside the market, a woman pours tea into a paper cup and watches the empty road. For a moment, even the engines seem to fall silent.',
  },
  {
    id: 'lab', name: 'Lab report', label: 'a lab report',
    text: 'We study the loss of phase in a pair of coupled quantum systems under weak external noise. The dark field is still at the start of each trial, before a brief pulse sends a wave across the thin film. Small changes in the local state appear as bright points on a screen. A single trace moves through the space between two peaks, then fades into the background. Our results suggest that the flow of time can be inferred from the rate at which these patterns lose their shape. Beyond the glass, cold light falls across the floor as the last run comes to an end.',
  },
  {
    id: 'moby', name: 'Moby-Dick', label: 'Moby-Dick, 1851',
    text: 'Call me Ishmael. Some years ago—never mind how long precisely—having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little and see the watery part of the world. It is a way I have of driving off the spleen and regulating the circulation. Whenever I find myself growing grim about the mouth; whenever it is a damp, drizzly November in my soul; whenever I find myself involuntarily pausing before coffin warehouses, and bringing up the rear of every funeral I meet; and especially whenever my hypos get such an upper hand of me, that it requires a strong moral principle to prevent me from deliberately stepping into the street, and methodically knocking people’s hats off—then, I account it high time to get to sea as soon as I can.',
  },
  { id: 'own', name: 'Your own', label: '' },
];

const $ = (id) => document.getElementById(id);
const el = {
  sources: $('sources'), count: $('wordCount'), wrap: document.querySelector('.page-wrap'),
  page: $('page'), input: $('pageInput'), caption: $('caption'), view: document.querySelector('.view'),
  poem: $('poem'), carve: $('carve'), secondary: $('secondary'),
  download: $('download'), copy: $('copy'), reset: $('reset'), status: $('status'),
};

const state = {
  source: 'wire',
  words: [],
  keep: new Set(),
  breaks: null, // indices after which lines 1 and 2 end (from the agent)
  carved: false,
  busy: false,
  editing: false,
};

const clean = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
const sample = () => SAMPLES.find((s) => s.id === state.source);

/* ——— Sources ——— */
function renderSources() {
  el.sources.replaceChildren(...SAMPLES.map((s) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'source'; b.role = 'tab'; b.textContent = s.name;
    b.setAttribute('aria-selected', String(s.id === state.source));
    b.addEventListener('click', () => selectSource(s.id));
    return b;
  }));
}

function selectSource(id) {
  if (state.busy) return;
  const again = id === state.source;
  state.source = id;
  if (id === 'own') {
    state.editing = true;
    el.input.value = localStorage.getItem('erasure:own') || el.input.value;
  } else {
    state.editing = false;
  }
  if (!again || id === 'own') resetCarve();
  renderSources();
  loadPage();
  if (state.editing) el.input.focus();
}

function loadPage() {
  const text = state.source === 'own' ? el.input.value : sample().text;
  state.words = text.trim() ? text.trim().split(/\s+/) : [];
  el.input.hidden = !state.editing;
  el.page.hidden = state.editing;
  el.view.hidden = state.editing || !state.carved;
  el.count.textContent = state.words.length ? `${state.words.length} words` : '';
  if (!state.editing) renderPage();
  renderCaption();
}

el.input.addEventListener('input', () => {
  localStorage.setItem('erasure:own', el.input.value);
  const n = el.input.value.trim() ? el.input.value.trim().split(/\s+/).length : 0;
  el.count.textContent = n ? `${n} words` : '';
});

/* ——— The page ——— */
function renderPage() {
  const nodes = [];
  state.words.forEach((word, i) => {
    if (i > 0) {
      const sp = document.createElement('span');
      sp.className = 'sp'; sp.textContent = ' '; sp.dataset.after = i - 1;
      nodes.push(sp);
    }
    const w = document.createElement('span');
    w.className = 'w'; w.textContent = word; w.dataset.i = i;
    nodes.push(w);
  });
  el.page.replaceChildren(...nodes);
  markPage(false);
}

function markPage(stagger) {
  const ends = new Set(state.carved && state.breaks ? lines().slice(0, -1).map((l) => l.at(-1)) : []);
  el.page.classList.toggle('is-carved', state.carved);
  let n = 0;
  for (const node of el.page.children) {
    let gone = false;
    if (state.carved) {
      if (node.classList.contains('w')) {
        const i = Number(node.dataset.i);
        gone = !state.keep.has(i);
        node.classList.toggle('kept', !gone);
        node.classList.toggle('end', ends.has(i));
      } else {
        const a = Number(node.dataset.after);
        gone = !state.keep.has(a) && !state.keep.has(a + 1);
      }
    } else {
      node.classList.remove('kept', 'end');
    }
    node.style.setProperty('--d', stagger && gone ? `${Math.min(n++ * 4, 1600)}ms` : '0ms');
    node.classList.toggle('gone', gone);
  }
}

el.page.addEventListener('click', (e) => {
  const w = e.target.closest('.w');
  if (!w || state.busy) return;
  const i = Number(w.dataset.i);
  if (!state.carved) {
    // Begin by hand: the touched word stays, everything else goes dark.
    state.carved = true; state.keep = new Set([i]); state.breaks = null;
    markPage(true); renderPoem(true); afterCarve();
    return;
  }
  state.keep.has(i) ? state.keep.delete(i) : state.keep.add(i);
  markPage(false); renderPoem(false);
  el.secondary.hidden = state.keep.size === 0;
});

/* ——— The poem ——— */
function lines() {
  const kept = [...state.keep].sort((a, b) => a - b);
  let groups;
  if (state.breaks) {
    const [b1, b2] = state.breaks;
    groups = [kept.filter((i) => i <= b1), kept.filter((i) => i > b1 && i <= b2), kept.filter((i) => i > b2)];
  } else {
    const per = Math.ceil(kept.length / 3) || 1;
    groups = [kept.slice(0, per), kept.slice(per, 2 * per), kept.slice(2 * per)];
  }
  return groups.filter((g) => g.length);
}

const poemText = () => lines().map((l) => l.map((i) => clean(state.words[i])).filter(Boolean).join(' ')).filter(Boolean);

function renderPoem(animate) {
  const ls = lines();
  el.poem.classList.toggle('is-empty', !state.carved || ls.length === 0);
  if (!state.carved) {
    el.poem.innerHTML = '<p class="line">the poem is already here,</p><p class="line">hidden among</p><p class="line">the other words</p>';
    return;
  }
  if (!ls.length) {
    el.poem.innerHTML = '<p class="line">nothing remains</p>';
    return;
  }
  let n = 0;
  el.poem.replaceChildren(...ls.map((line) => {
    const p = document.createElement('p');
    p.className = 'line';
    line.forEach((i, k) => {
      const word = clean(state.words[i]);
      if (!word) return;
      if (k) p.append(' ');
      const s = document.createElement('span');
      s.textContent = word;
      if (animate) { s.className = 'pw'; s.style.setProperty('--d', `${900 + n++ * 110}ms`); }
      p.append(s);
    });
    return p;
  }));
}

/* ——— Carving ——— */
function renderCaption() {
  el.caption.textContent = state.editing
    ? 'Paste any page. The agent will only take words away.'
    : state.carved ? 'Tap any word to keep or erase it.' : 'Tap a word to begin by hand, or let the agent read.';
}

function afterCarve() {
  el.secondary.hidden = false;
  el.view.hidden = false;
  el.carve.textContent = 'Find another';
  renderCaption();
}

function resetCarve() {
  state.carved = false; state.keep = new Set(); state.breaks = null;
  el.secondary.hidden = true; el.view.hidden = true;
  el.carve.textContent = 'Find the poem';
  setStatus('');
  renderPoem(false);
}

function setStatus(msg, error = false) {
  el.status.textContent = msg;
  el.status.classList.toggle('is-error', error);
}

async function post(body, ms = 90000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(API, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || `The studio is unavailable (${res.status}).`);
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('That took too long. Please try again.');
    if (e instanceof TypeError) throw new Error('Could not reach the studio. Check your connection.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function carve() {
  if (state.busy) return;
  const text = state.editing ? el.input.value : sample().text;
  const n = text.trim() ? text.trim().split(/\s+/).length : 0;
  if (n < 15) { setStatus('Give the agent a little more to work with — at least a few sentences.', true); return; }

  if (state.editing) { state.editing = false; loadPage(); }
  state.busy = true;
  resetCarve();
  markPage(false);
  el.carve.disabled = true; el.carve.textContent = 'Reading the page…';
  el.wrap.classList.add('is-reading');
  document.body.classList.add('is-reading');

  try {
    const data = await post({ source_text: text, generate_card: false });
    if (!Array.isArray(data.tokens) || data.tokens.length !== state.words.length) throw new Error('The returned poem does not match this page. Please try again.');
    state.carved = true;
    state.keep = new Set(data.keep_indices);
    state.breaks = data.line_break_after_indices;
    el.wrap.classList.remove('is-reading');
    markPage(true);
    renderPoem(true);
    afterCarve();
    if (matchMedia('(max-width: 900px)').matches) {
      setTimeout(() => document.querySelector('.remains').scrollIntoView({ behavior: 'smooth', block: 'start' }), 1400);
    }
  } catch (e) {
    setStatus(e.message, true);
    el.carve.textContent = 'Try again';
  } finally {
    state.busy = false;
    el.carve.disabled = false;
    el.wrap.classList.remove('is-reading');
    document.body.classList.remove('is-reading');
  }
}

el.carve.addEventListener('click', carve);
el.reset.addEventListener('click', () => { resetCarve(); markPage(false); renderCaption(); });

el.copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(poemText().join('\n')); setStatus('Copied.'); }
  catch { setStatus('Could not copy — select the poem instead.', true); }
});

/* ——— Card: the poem set onto the Canva-designed template ——— */
let templateImage;
const loadTemplate = () => (templateImage ??= new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => { templateImage = null; reject(new Error('Could not load the card template.')); };
  img.src = '/card-template.png';
}));

async function renderCard(lines, label) {
  const [img] = await Promise.all([
    loadTemplate(),
    document.fonts.load('400 64px "Source Serif 4"').catch(() => {}),
    document.fonts.load('italic 400 26px "Source Serif 4"').catch(() => {}),
  ]);
  const W = 1080, H = 1350;
  const CX = 555, CY = 670, MAX_W = 740; // middle of the torn paper in the template
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, W, H);

  // Fit the longest line inside the template's clear area.
  const family = '"Source Serif 4", Georgia, serif';
  let size = 68;
  do {
    ctx.font = `400 ${size}px ${family}`;
  } while (size > 34 && Math.max(...lines.map((l) => ctx.measureText(l).width)) > MAX_W && (size -= 2));

  const lead = Math.round(size * 1.5);
  const top = CY - ((lines.length - 1) * lead) / 2;
  ctx.fillStyle = '#141413';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => ctx.fillText(line, CX, top + i * lead));

  if (label) {
    ctx.font = `italic 400 26px ${family}`;
    ctx.fillStyle = '#73726c';
    ctx.fillText(`from ${label}`, CX, top + (lines.length - 1) * lead + size + 70);
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the card.'))), 'image/png'));
}

el.download.addEventListener('click', async () => {
  const lines = poemText();
  if (!lines.length) return;
  el.download.disabled = true; setStatus('Setting the card…');
  try {
    const blob = await renderCard(lines, sample().label);
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: 'erasure-studio.png' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Your card is downloading.');
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    el.download.disabled = false;
  }
});

el.view.addEventListener('click', (e) => {
  const b = e.target.closest('.view-btn');
  if (!b) return;
  for (const x of el.view.querySelectorAll('.view-btn')) x.setAttribute('aria-pressed', String(x === b));
  el.page.classList.toggle('ghost', b.dataset.view === 'ghost');
});

/* ——— About ——— */
$('aboutOpen').addEventListener('click', () => $('about').showModal());
$('about').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

renderSources();
loadPage();
renderPoem(false);
