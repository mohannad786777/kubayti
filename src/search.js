// محرك البحث في قاعدة بيانات الكبيطي — مشترك بين الموقع (المتصفح) وخادم MCP (Cloudflare)
// البيانات: pages = [كتاب، صفحة مطبوعة، القسم، النص، الحواشي، فهرس-مطبوع(1/0)]

const DIAC = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200b-\u200f\ufeff]/g;
export function norm(s) {
  if (!s) return '';
  return s.replace(DIAC, '').replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/گ/g, 'ك').replace(/ڤ/g, 'ف').toLowerCase();
}
export function tokens(s) { return norm(s).match(/[\u0621-\u064aa-z0-9]+/g) || []; }
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CH = { 'ا': '[اأإآٱ]', 'ه': '[هة]', 'ي': '[يىئ]', 'و': '[وؤ]', 'ك': '[كگ]', 'ف': '[فڤ]' };
// نمط يطابق الكلمة في النص الأصلي (بالتشكيل والهمزات)
export function smartPattern(q) {
  let p = '';
  for (const ch of norm(q).trim()) p += (CH[ch] || esc(ch)) + '[\u064b-\u065f\u0670\u0640]*';
  return p;
}

// ---- جذّار ISRI (مطابق لما بُنيت به القاعدة) ----
const P3 = ['كال', 'بال', 'ولل', 'وال'], P2 = ['ال', 'لل'], P1 = ['ل', 'ب', 'ف', 'س', 'و', 'ي', 'ت', 'ن', 'ا'];
const S3 = ['تمل', 'همل', 'تان', 'تين', 'كمل'], S2 = ['ون', 'ات', 'ان', 'ين', 'تن', 'كم', 'هن', 'نا', 'يا', 'ها', 'تم', 'كن', 'ني', 'وا', 'ما', 'هم'], S1 = ['ة', 'ه', 'ي', 'ك', 'ت', 'ا', 'ن'];
const PR4 = [['م'], ['ا'], ['ا', 'و', 'ي'], ['ة', 'ه']];
const PR53 = [['ا', 'ت'], ['ا', 'ي', 'و'], ['ا', 'ت', 'م'], ['م', 'ي', 'ت'], ['م', 'ت'], ['ا', 'و'], ['ا', 'م']];
const suf1 = w => { for (const s of S1) if (w.endsWith(s)) return w.slice(0, -1); return w; };
const pre1 = w => { for (const p of P1) if (w.startsWith(p)) return w.slice(1); return w; };
function proW4(w) {
  if (PR4[0].includes(w[0])) w = w.slice(1);
  else if (PR4[1].includes(w[1])) w = w[0] + w.slice(2);
  else if (PR4[2].includes(w[2])) w = w.slice(0, 2) + w[3];
  else if (PR4[3].includes(w[3])) w = w.slice(0, -1);
  else { w = suf1(w); if (w.length === 4) w = pre1(w); }
  return w;
}
function proW53(w) {
  if (PR53[0].includes(w[2]) && w[0] === 'ا') w = w[1] + w.slice(3);
  else if (PR53[1].includes(w[3]) && w[0] === 'م') w = w.slice(1, 3) + w[4];
  else if (PR53[2].includes(w[0]) && w[4] === 'ة') w = w.slice(1, 4);
  else if (PR53[3].includes(w[0]) && w[2] === 'ت') w = w[1] + w.slice(3);
  else if (PR53[4].includes(w[0]) && w[2] === 'ا') w = w[1] + w.slice(3);
  else if (PR53[5].includes(w[2]) && w[4] === 'ة') w = w.slice(0, 2) + w[3];
  else if (PR53[6].includes(w[0]) && w[1] === 'ن') w = w.slice(2);
  else if (w[3] === 'ا' && w[0] === 'ا') w = w.slice(1, 3) + w[4];
  else if (w[4] === 'ن' && w[3] === 'ا') w = w.slice(0, 3);
  else if (w[3] === 'ي' && w[0] === 'ت') w = w.slice(1, 3) + w[4];
  else if (w[3] === 'و' && w[1] === 'ا') w = w[0] + w[2] + w[4];
  else if (w[2] === 'ا' && w[1] === 'و') w = w[0] + w.slice(3);
  else if (w[3] === 'ئ' && w[2] === 'ا') w = w.slice(0, 2) + w[4];
  else if (w[4] === 'ة' && w[1] === 'ا') w = w[0] + w.slice(2, 4);
  else if (w[4] === 'ي' && w[2] === 'ا') w = w.slice(0, 2) + w[3];
  else { w = suf1(w); if (w.length === 5) w = pre1(w); }
  return w;
}
function proW54(w) {
  if (PR53[2].includes(w[0])) w = w.slice(1);
  else if (w[4] === 'ة') w = w.slice(0, 4);
  else if (w[2] === 'ا') w = w.slice(0, 2) + w.slice(3);
  return w;
}
const endW5 = w => w.length === 4 ? proW4(w) : w.length === 5 ? proW54(w) : w;
function proW6(w) {
  if (w.startsWith('است') || w.startsWith('مست')) w = w.slice(3);
  else if (w[0] === 'م' && w[3] === 'ا' && w[5] === 'ة') w = w.slice(1, 3) + w[4];
  else if (w[0] === 'ا' && w[2] === 'ت' && w[4] === 'ا') w = w[1] + w[3] + w[5];
  else if (w[0] === 'ا' && w[3] === 'و' && w[2] === w[4]) w = w[1] + w.slice(4);
  else if (w[0] === 'ت' && w[2] === 'ا' && w[4] === 'ي') w = w[1] + w[3] + w[5];
  else { w = suf1(w); if (w.length === 6) w = pre1(w); }
  return w;
}
const proW64 = w => (w[0] === 'ا' && w[4] === 'ا') ? w.slice(1, 4) + w[5] : w.startsWith('مت') ? w.slice(2) : w;
const endW6 = w => w.length === 5 ? endW5(proW53(w)) : w.length === 6 ? proW64(w) : w;
function pre32(w) {
  if (w.length >= 6) for (const p of P3) if (w.startsWith(p)) return w.slice(3);
  if (w.length >= 5) for (const p of P2) if (w.startsWith(p)) return w.slice(2);
  return w;
}
function suf32(w) {
  if (w.length >= 6) for (const s of S3) if (w.endsWith(s)) return w.slice(0, -3);
  if (w.length >= 5) for (const s of S2) if (w.endsWith(s)) return w.slice(0, -2);
  return w;
}
export function stem(w) {
  if (!/^[\u0621-\u064a]+$/.test(w) || w.length < 3) return w;
  w = pre32(w); w = suf32(w);
  if (w.length >= 4 && w.startsWith('وو')) w = w.slice(1);
  if (w.length === 4) w = proW4(w);
  else if (w.length === 5) w = endW5(proW53(w));
  else if (w.length === 6) w = endW6(proW6(w));
  else if (w.length === 7) { w = suf1(w); if (w.length === 7) w = pre1(w); if (w.length === 6) w = endW6(proW6(w)); }
  return w;
}

// ---- الفهرس ----
export function createIndex(data, opt = {}) {
  const pages = data.pages;
  const N = new Array(pages.length), L = new Array(pages.length);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    L[i] = (p[3] ? p[3].split('\n') : []).concat(p[4] ? p[4].split('\n').map(x => '\u2063' + x) : []);   // \u2063 = حاشية
    N[i] = norm(L[i].join('\n'));
  }
  const vocabRoot = new Map();
  for (const [root, forms] of Object.entries(data.roots || {})) for (const f of forms.split(' ')) vocabRoot.set(f, root);
  const bookTitle = new Map(data.books.map(b => [b.id, b.title]));
  const bookStart = new Map();
  pages.forEach((p, i) => { if (!bookStart.has(p[0])) bookStart.set(p[0], i); });
  const IX = { data, pages, N, L, vocabRoot, bookTitle, bookStart, post: null };
  if (opt.postings) postings(IX);
  return IX;
}
// فهرس الكلمات: كلمة ← الصفحات التي وردت فيها (يُبنى مرة واحدة، ويُسرّع البحث بالجذر)
function postings(IX) {
  if (IX.post) return IX.post;
  const post = new Map();
  IX.N.forEach((n, i) => { for (const w of new Set(n.match(/[\u0621-\u064aa-z0-9]+/g) || [])) { let a = post.get(w); if (!a) post.set(w, a = []); a.push(i); } });
  return (IX.post = post);
}

function rootOf(IX, w) { return IX.vocabRoot.get(w) || stem(w); }
function formsOf(IX, w) {
  const r = rootOf(IX, w);
  const f = (IX.data.roots[r] || '').split(' ').filter(Boolean);
  if (!f.includes(w)) f.push(w);
  return f;
}
function countSub(hay, needle) { let c = 0, i = 0; while ((i = hay.indexOf(needle, i)) !== -1) { c++; i += needle.length; } return c; }

/**
 * mode: smart (الذكي، الافتراضي: الكلمات المتتالية أولًا، ثم المتقاربة، ثم المتفرقة، ثم أي كلمة إن لم يوجد غيرها)
 *       | phrase (عبارة كما كُتبت) | all (كل الكلمات في الصفحة) | any (أي كلمة) | root (كل الصيغ من الجذر)
 * smart: توحيد الهمزات والتاءات والتشكيل (افتراضي true). بدونه يُبحث بالنص كما كُتب حرفيًا.
 */
export function search(IX, query, opt = {}) {
  const t0 = Date.now();
  const mode = opt.mode || 'smart', smart = opt.smart !== false, book = opt.book ? +opt.book : 0;
  const includeContents = !!opt.includeContents, footnotes = opt.footnotes !== false;
  const q = (query || '').trim();
  const empty = { query: q, mode, results: [], totalPages: 0, totalHits: 0, perBook: [], ms: 0, terms: [] };
  if (q.length < 2) return empty;
  if (mode === 'smart') return smartSearch(IX, q, opt, t0, empty);
  let tests, terms;
  if (mode === 'phrase') {
    const nq = smart ? norm(q).replace(/\s+/g, ' ') : q;
    terms = [q];
    tests = [smart ? (n => countSub(n, nq)) : ((n, raw) => countSub(raw, nq))];
  } else if (mode === 'root') {
    const ts = tokens(q); if (!ts.length) return empty;
    terms = [];
    tests = ts.map(t => {
      const forms = formsOf(IX, t); terms.push(...forms);
      const re = new RegExp('(?:^|[^\\u0621-\\u064aa-z0-9])(?:' + forms.map(esc).join('|') + ')(?=$|[^\\u0621-\\u064aa-z0-9])', 'g');
      const pages = new Set(); for (const f of forms) for (const i of (postings(IX).get(f) || [])) pages.add(i);
      const fn = n => (n.match(re) || []).length; fn.pages = pages; return fn;
    });
  } else {
    const ts = smart ? tokens(q) : q.split(/\s+/).filter(Boolean); if (!ts.length) return empty;
    terms = ts;
    tests = ts.map(t => smart ? (n => countSub(n, t)) : ((n, raw) => countSub(raw, t)));
  }
  const results = []; let totalHits = 0; const perBook = new Map();
  // في البحث بالجذر: الصفحات المرشحة من فهرس الكلمات (تقاطع جذور الكلمات)
  let cand = null;
  if (mode === 'root') for (const f of tests) { cand = cand ? new Set([...cand].filter(i => f.pages.has(i))) : new Set(f.pages); }
  const from = book ? IX.bookStart.get(book) : 0;
  for (let i = from || 0; i < IX.pages.length; i++) {
    const p = IX.pages[i];
    if (book && p[0] !== book) break;
    if (p[5] && !includeContents) continue;
    if (cand && !cand.has(i)) continue;
    const n = IX.N[i]; let raw = null; let hits = 0, ok = mode !== 'any';
    for (const f of tests) {
      const c = f(n, raw || (raw = IX.L[i].join('\n')));
      if (c) hits += c; else if (mode !== 'any') { ok = false; break; }
    }
    if (mode === 'any') ok = hits > 0;
    if (!ok || !hits) continue;
    if (!footnotes) {   // استبعاد ما وُجد في الحواشي فقط
      const body = norm((p[3] || ''));
      if (!tests.every(f => f(body, p[3] || '')) && mode !== 'any') continue;
    }
    totalHits += hits; perBook.set(p[0], (perBook.get(p[0]) || 0) + 1);
    results.push({ i, hits });
  }
  if (opt.sort === 'order') results.sort((a, b) => a.i - b.i);
  else results.sort((a, b) => b.hits - a.hits || a.i - b.i);
  const off = opt.offset || 0, lim = Math.min(opt.limit || 50, 500);
  const out = results.slice(off, off + lim).map(r => hitInfo(IX, r.i, r.hits, terms, mode, smart, opt.snippets ?? 3));
  return {
    query: q, mode, smart, terms, totalPages: results.length, totalHits, ms: Date.now() - t0,
    perBook: [...perBook].map(([b, c]) => ({ book: b, title: IX.bookTitle.get(b), pages: c })).sort((a, b) => b.pages - a.pages),
    results: out, all: opt.keepAll ? results.map(r => r.i) : undefined,
  };
}

// ---- البحث الذكي: بلا إعدادات، يقدّم الكلمات المتتالية كما كُتبت على غيرها ----
const LET = '\\u0621-\\u064aa-z0-9';
const WORD_RE = new RegExp('[' + LET + ']+', 'g');
const TIER_LABEL = ['بعض الكلمات', 'كل الكلمات متفرقة', 'كل الكلمات متقاربة', 'العبارة متصلة'];
function smartSearch(IX, q, opt, t0, empty) {
  const smart = opt.smart !== false, book = opt.book ? +opt.book : 0;
  const includeContents = !!opt.includeContents, footnotes = opt.footnotes !== false;
  const ts = [...new Set(smart ? tokens(q) : q.split(/\s+/).filter(Boolean))];
  if (!ts.length) return empty;
  const multi = ts.length > 1;
  const phraseRe = multi ? new RegExp(ts.map(esc).join('[' + LET + ']*[^' + LET + ']+[' + LET + ']*'), 'g') : null;
  const win = ts.length + 4;
  const scored = []; let anyMode = false;
  const from = book ? IX.bookStart.get(book) : 0;
  const scan = (needAll) => {
    for (let i = from || 0; i < IX.pages.length; i++) {
      const p = IX.pages[i];
      if (book && p[0] !== book) break;
      if (p[5] && !includeContents) continue;
      let n = smart ? IX.N[i] : IX.L[i].join('\n');
      if (!footnotes) n = smart ? norm(p[3] || '') : (p[3] || '');
      let hits = 0, distinct = 0;
      for (const t of ts) { const c = countSub(n, t); if (c) { hits += c; distinct++; } }
      if (!hits || (needAll && distinct < ts.length)) continue;
      let tier = 0, phrase = 0;
      if (distinct === ts.length) {
        tier = 1;
        if (multi) {
          phrase = (n.match(phraseRe) || []).length;
          if (phrase) tier = 3;
          else {   // كل الكلمات في نافذة قصيرة؟
            const words = n.match(WORD_RE) || [], last = new Array(ts.length).fill(-1e9);
            for (let w = 0; w < words.length && tier < 2; w++) {
              ts.forEach((t, k) => { if (words[w].includes(t)) last[k] = w; });
              if (Math.min(...last) > w - win) tier = 2;
            }
          }
        } else tier = 3;
      }
      scored.push({ i, hits, tier, phrase, distinct, score: tier * 1e7 + phrase * 1e5 + distinct * 1e4 + Math.min(hits, 9999) });
    }
  };
  scan(true);
  if (!scored.length && multi) { anyMode = true; scan(false); }
  const perBook = new Map(); let totalHits = 0;
  const tiers = [0, 0, 0, 0];
  for (const r of scored) { totalHits += r.hits; perBook.set(IX.pages[r.i][0], (perBook.get(IX.pages[r.i][0]) || 0) + 1); tiers[r.tier]++; }
  if (opt.sort === 'order') scored.sort((a, b) => a.i - b.i);
  else scored.sort((a, b) => b.score - a.score || a.i - b.i);
  const terms = multi ? [q.replace(/\s+/g, ' '), ...ts] : ts;
  const off = opt.offset || 0, lim = Math.min(opt.limit || 50, 500);
  const out = scored.slice(off, off + lim).map(r => Object.assign(hitInfo(IX, r.i, r.hits, terms, 'smart', smart, opt.snippets ?? 3), { tier: r.tier, match: TIER_LABEL[r.tier] }));
  return {
    query: q, mode: 'smart', smart, terms, anyFallback: anyMode, tiers: { phrase: tiers[3], near: tiers[2], all: tiers[1], some: tiers[0] },
    totalPages: scored.length, totalHits, ms: Date.now() - t0,
    perBook: [...perBook].map(([b, c]) => ({ book: b, title: IX.bookTitle.get(b), pages: c })).sort((a, b) => b.pages - a.pages),
    results: out, all: opt.keepAll ? scored.map(r => r.i) : undefined, tierOf: opt.keepAll ? new Map(scored.map(r => [r.i, r.tier])) : undefined,
  };
}

export function termRegex(terms, mode, smart) {
  const ps = (terms || []).filter(Boolean).sort((a, b) => b.length - a.length)
    .map(t => smart || mode === 'root' ? smartPattern(t) : esc(t));
  return ps.length ? new RegExp('(' + ps.join('|') + ')', 'g') : null;
}

function hitInfo(IX, i, hits, terms, mode, smart, nSnip) {
  const p = IX.pages[i];
  const nt = terms.map(t => norm(t)).filter(Boolean);
  const snippets = [];
  let lines = IX.L[i], pre = null;
  if (mode === 'smart' && nt.length > 1) {   // الأسطر التي فيها العبارة متصلة أولًا، ثم الأكثر كلمات
    const ws = nt.slice(1); pre = new RegExp(ws.map(esc).join('[' + LET + ']*[^' + LET + ']+[' + LET + ']*'));
    const sc = l => { const nl = norm(l); return (pre.test(nl) ? 100 : 0) + ws.filter(t => nl.includes(t)).length; };
    lines = lines.map((l, k) => [sc(l), k, l]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, nSnip).map(x => x[2]);
  }
  for (const line of lines) {
    if (snippets.length >= nSnip) break;
    const nl = norm(line);
    let pos = Math.min(...nt.map(t => { const k = nl.indexOf(t); return k < 0 ? 1e9 : k; }));
    if (pos === 1e9) continue;
    if (pre) { const k = nl.search(pre); if (k >= 0) pos = k; }
    const foot = line.startsWith('\u2063');
    let s = foot ? line.slice(1) : line;
    // مقتطف حول موضع الكلمة (≈ 240 حرفًا)
    const ratio = s.length / Math.max(1, nl.length), at = Math.round(pos * ratio);
    if (s.length > 260) { const a = Math.max(0, at - 90); s = (a ? '…' : '') + s.slice(a, a + 240) + (a + 240 < s.length ? '…' : ''); }
    snippets.push({ text: s, footnote: foot });
  }
  return { page_id: i + 1, book: p[0], book_title: IX.bookTitle.get(p[0]), page: p[1], section: p[2], hits, snippets };
}

export function getPage(IX, id) {
  const i = id - 1, p = IX.pages[i];
  if (!p) return null;
  return { page_id: id, book: p[0], book_title: IX.bookTitle.get(p[0]), page: p[1], section: p[2], text: p[3], footnotes: p[4], printed_contents: !!p[5],
           prev: i > 0 && IX.pages[i - 1][0] === p[0] ? id - 1 : null, next: i + 1 < IX.pages.length && IX.pages[i + 1][0] === p[0] ? id + 1 : null };
}
export function findPage(IX, book, page) {
  const s = IX.bookStart.get(+book); if (s == null) return null;
  for (let i = s; i < IX.pages.length && IX.pages[i][0] === +book; i++) if (IX.pages[i][1] === +page) return i + 1;
  return null;
}
export function bookToc(IX, book) {
  return IX.data.toc.filter(t => t[0] === +book).map(([b, i, title, lvl]) => ({ title, lvl, page_id: i + 1, page: IX.pages[i][1] }));
}
export function searchTitles(IX, q, book) {
  const nq = norm(q).trim(); if (!nq) return [];
  return IX.data.toc.filter(t => (!book || t[0] === +book) && norm(t[2]).includes(nq))
    .map(([b, i, title, lvl]) => ({ book: b, book_title: IX.bookTitle.get(b), title, lvl, page_id: i + 1, page: IX.pages[i][1] }));
}
