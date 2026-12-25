// محرك قاعدة ابن رشد: يقرأ شرائح صغيرة عند الحاجة، فلا يحمّل النصوص كلها.
const DIAC = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g;
export const norm = s => (s || '').replace(DIAC, '').replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/گ/g, 'ك').replace(/ڤ/g, 'ف').toLowerCase();
export const tokens = s => norm(s).match(/[\u0621-\u064aa-z0-9]+/g) || [];
const hash = (s, n) => { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0; return x % n; };
const undelta = a => { let q = 0; const o = new Array(a.length); for (let i = 0; i < a.length; i++) o[i] = q += a[i]; return o; };
const ASK = new Set('هل كيف لماذا متي اين ماذا راي ابن رشد قال يقول قول حكم معني اذا'.split(' '));
const ART = ['وبال', 'فبال', 'وكال', 'فكال', 'وال', 'فال', 'بال', 'كال', 'ولل', 'فلل', 'لل', 'ال'];

export class Engine {
  constructor(load) { this.load = load; this.cache = new Map(); }
  async json(path) {
    let v = this.cache.get(path);
    if (v) { this.cache.delete(path); this.cache.set(path, v); return v; }
    v = this.load(path, 'json'); this.cache.set(path, v); v.catch(() => this.cache.delete(path));
    if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value);
    return v;
  }
  async init() { return this.ready ||= this._init().catch(e => { this.ready = null; throw e; }); }
  async _init() {
    const m = this.m = await this.load('meta.json', 'json');
    const n = m.plen.length; this.n = n; this.off = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) this.off[i + 1] = this.off[i] + m.plen[i];
    this.psec = Int32Array.from(undelta(m.psec)); this.stop = new Set(m.stop);
    this.books = new Map(m.books.map(b => [b.id, b])); this.pbook = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.pbook[i] = m.secs[this.psec[i]][0];
    this.avg = this.off[n] / n;
    // مسار كل قسم
    this.path = []; let st = [], bk = 0;
    m.secs.forEach((s, i) => { if (s[0] !== bk) { bk = s[0]; st = []; } if (s[1]) { st = st.filter(x => x[0] < s[1]); st.push([s[1], s[2]]); } this.path[i] = s[1] ? st.map(x => x[1]).join(' › ') : ''; });
    this.con1 = new Map(); this.conM = [];
    m.kt.forEach((ts, i) => ts.forEach(t => { if (t.includes(' ')) this.conM.push([' ' + t + ' ', i + 1]); else { if (!this.con1.has(t)) this.con1.set(t, new Set()); this.con1.get(t).add(i + 1); } }));
  }
  pOf(pos) { let a = 0, b = this.n; while (b - a > 1) { const k = (a + b) >> 1; if (this.off[k] <= pos) a = k; else b = k; } return a; }
  async word(w) {   // كلمة -> [المفتاح، الجذر] ولو لم ترد بصيغتها
    const get = async x => (await this.json(`w/${hash(x, 24)}.json`))[x];
    let r = await get(w); if (r) return r;
    const c = [];
    for (const a of ART) if (w.startsWith(a) && w.length - a.length > 2) { c.push(w.slice(a.length), 'ال' + w.slice(a.length)); break; }
    if (/^[وفبكل]/.test(w) && w.length > 3) c.push(w.slice(1));
    c.push('ال' + w);
    for (const x of c) if ((r = await get(x))) return r;
    return [w, null];
  }
  async forms(l) { const o = (await this.json(`p/${hash(l, 96)}.json`))[l] || {}; return Object.fromEntries(Object.entries(o).map(([f, d]) => [f, undelta(d)])); }
  filter(o) {
    const m = this.m, bk = o.book ? +o.book : 0, tag = o.type ? m.tags.indexOf(o.type) : -1;
    const bs = new Set(m.books.filter(b => bk ? b.id === bk : ((o.all_editions || !b.dup) && (!o.field || b.field === o.field))).map(b => b.id));
    const sp = o.speaker === 'ابن رشد' ? '0' : o.speaker === 'الغزالي' ? '1' : null;
    return i => bs.has(this.pbook[i]) && (sp === null || m.pspk[i] === sp) && (tag < 0 || (m.ptag[i] >> tag) & 1);
  }
  concepts(ls) { const s = ' ' + ls.join(' ') + ' ', c = new Map(); const add = (i, k) => c.set(i, (c.get(i) || 0) + k); for (const l of ls) for (const i of this.con1.get(l) || []) add(i, 1); for (const [t, i] of this.conM) if (s.includes(t)) add(i, 2); return c; }
  async vector(text) {
    const ts = tokens(text), ws = await Promise.all(ts.map(t => this.word(t))), f = new Map(), D = this.m.dims;
    const add = (k, n = 1) => f.set(k, (f.get(k) || 0) + n);
    ws.forEach(([l, r], i) => { if (this.stop.has(l) || l.length < 2) return; add(l); if (r && l.length > 2) add('ج_' + r); });
    for (const [i, n] of this.concepts(ws.map(w => w[0]))) add('م_' + i, Math.min(n, 4));
    const v = new Float32Array(D); let any = false;
    await Promise.all([...f].map(async ([k, n]) => {
      const e = (await this.json(`e/${hash(k, 20)}.json`))[k]; if (!e) return; any = true;
      const b = atob(e[1]), g = e[0] / 127 * (1 + Math.log(n)); for (let i = 0; i < D; i++) v[i] += ((b.charCodeAt(i) << 24) >> 24) * g;
    }));
    let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s); if (!any || !s) return null; for (let i = 0; i < D; i++) v[i] /= s; return v;
  }
  async vecs() { return this._v ||= Promise.all([this.load('v.bin', 'bin'), this.load('vn.bin', 'bin')]).then(([a, b]) => [new Int8Array(a), new Float32Array(b)]).catch(e => { this._v = null; throw e; }); }
  async meaning(text, ok, k = 60) {
    const q = await this.vector(text); if (!q) return []; const [V, N] = await this.vecs(), D = this.m.dims, out = [];
    for (let i = 0; i < this.n; i++) { if (!N[i] || !ok(i)) continue; let s = 0; for (let j = 0, o = i * D; j < D; j++) s += q[j] * V[o + j]; out.push([s * N[i], i]); }
    return out.sort((a, b) => b[0] - a[0]).slice(0, k);
  }
  async search(query, o = {}) {
    await this.init(); const mode = o.mode || 'smart', ok = this.filter(o), lim = Math.max(1, Math.min(+o.limit || 12, 50)), from = Math.max(0, +o.offset || 0);
    const ts = tokens(query); if (!ts.length) return { query, mode, total: 0, results: [] };
    let list = [], note, hl = [];
    if (mode === 'meaning') list = (await this.meaning(query, ok, 400)).filter(x => x[0] > .3).map(([s, i]) => ({ i, s, match: 'قرب في المعنى ' + s.toFixed(2) }));
    else if (mode === 'root') {
      const rs = await Promise.all([...new Set(ts.filter(t => !this.stop.has(t)))].map(async t => { const w = await this.word(t); return w[1] && (await this.json(`r/${hash(w[1], 128)}.json`))[w[1]]; }));
      if (rs.length && rs.every(Boolean)) {
        const ms = rs.map(r => { const id = undelta(r[0]); return new Map(id.map((p, j) => [p, r[1][j]])); }); hl = rs.flatMap(r => r[2]);
        for (const [i, c] of ms[0]) if (ok(i) && ms.every(m => m.has(i))) list.push({ i, s: ms.reduce((a, m) => a + Math.log1p(m.get(i)), 0) / Math.log(20 + this.m.plen[i]), match: 'من الجذر' });
        list.sort((a, b) => b.s - a.s || a.i - b.i); note = 'صيغ الجذر: ' + rs.map(r => r[2].slice(0, 14).join('، ')).join(' | ');
      }
    } else list = await this.lexical(ts, mode, ok, hl);
    let total = list.length, lexTotal = total;
    if (mode === 'smart') {   // دمج اللفظ والمعنى
      const sem = await this.meaning(query, ok, 80), sc = new Map(); const best = list.filter(x => x.t >= 2).length;
      list.forEach((x, r) => sc.set(x.i, { ...x, f: x.t + 1 / (30 + r) }));
      sem.forEach(([s, i], r) => { if (s < .38) return; const e = sc.get(i); if (e) e.f += 1 / (30 + r); else sc.set(i, { i, f: 0 + 1 / (30 + r) + s / 10, match: 'قرب في المعنى ' + s.toFixed(2), sem: 1 }); });
      list = [...sc.values()].sort((a, b) => b.f - a.f || a.i - b.i); total = list.length;
    }
    if (o.sort === 'order') list.sort((a, b) => a.i - b.i);
    const per = new Map(); for (const x of list) if (!x.sem) per.set(this.pbook[x.i], (per.get(this.pbook[x.i]) || 0) + 1);
    const page = list.slice(from, from + lim), wh = hl.length ? new Set(hl) : null;
    const res = await Promise.all(page.map(async x => this.hit(x, wh, ts)));
    return { query, mode, total, ...(mode === 'smart' ? { lexical_matches: lexTotal } : {}), per_book: [...per].sort((a, b) => b[1] - a[1]).map(([b, c]) => ({ book: b, title: this.books.get(b).short, passages: c })), offset: from, next_offset: from + lim < total ? from + lim : null, ...(note ? { note } : {}), results: res };
  }
  async lexical(ts, mode, ok, hl) {
    let content = ts.filter(t => !this.stop.has(t)); const c2 = content.filter(t => !ASK.has(t)); if (c2.length && content.length > 2) content = c2; const phrase = mode === 'phrase', use = phrase ? ts : (content.length ? content : ts);
    const uniq = [...new Set(use)], ws = await Promise.all(uniq.map(t => this.word(t))), ls = [...new Set(ws.map(w => w[0]))];
    const lemOf = new Map(uniq.map((t, i) => [t, ws[i][0]]));
    const F = new Map(await Promise.all(ls.map(async l => [l, await this.forms(l)])));
    const pos = new Map(ls.map(l => [l, Object.values(F.get(l)).flat().sort((a, b) => a - b)]));
    for (const l of ls) hl.push(...Object.keys(F.get(l)));
    const seq = use.map(t => lemOf.get(t));
    const run = (gap) => {   // مواضع التتابع بترتيب السؤال
      const out = []; const sets = seq.map(l => pos.get(l)); if (sets.some(s => !s.length)) return out;
      const S = sets.map(s => new Set(s));
      for (const p of sets[0]) { let q = p, k = 1; for (; k < seq.length; k++) { let f = 0; for (let g = 1; g <= gap; g++) if (S[k].has(q + g)) { f = q + g; break; } if (!f) break; q = f; } if (k === seq.length) out.push(p); }
      return out;
    };
    if (phrase) {
      const exact = new Set(); const E = ts.map(t => new Set((F.get(lemOf.get(t)) || {})[t] || []));
      const by = new Map(); for (const p of run(1)) { const i = this.pOf(p); if (!ok(i)) continue; const ex = E.every((s, k) => s.has(p + k)); const e = by.get(i) || { i, n: 0, ex: 0 }; e.n++; if (ex) e.ex++; by.set(i, e); }
      return [...by.values()].map(e => ({ i: e.i, s: e.ex * 10 + e.n, match: e.ex ? 'العبارة بنصها' : 'العبارة مع اختلاف السوابق' })).sort((a, b) => b.s - a.s || a.i - b.i);
    }
    const tf = new Map();
    ls.forEach((l, k) => { for (const p of pos.get(l)) { const i = this.pOf(p); let a = tf.get(i); if (!a) tf.set(i, a = new Uint16Array(ls.length)); a[k]++; } });
    const df = ls.map((l, k) => { let c = 0; for (const a of tf.values()) if (a[k]) c++; return c; });
    const ph = new Map(), nr = new Map(); if (seq.length > 1) { for (const p of run(content.length === ts.length ? 1 : 4)) { const i = this.pOf(p); ph.set(i, (ph.get(i) || 0) + 1); }
      const all = ls.flatMap((l, k) => pos.get(l).map(p => [p, k])).sort((a, b) => a[0] - b[0]), last = new Array(ls.length).fill(-1e9), pr = this._pr = new Map(), W = ls.length * 4 + 4;
      for (let z = 1; z < all.length; z++) { const d = all[z][0] - all[z - 1][0]; if (d <= 3 && all[z][1] === all[z - 1][1] + 1) { const i = this.pOf(all[z][0]); if (!pr.has(i)) pr.set(i, new Set()); pr.get(i).add(all[z][1]); } }
      for (const [p, k] of all) { last[k] = p; if (p - Math.min(...last) <= W) nr.set(this.pOf(p), 1); } }
    const out = [];
    for (const [i, a] of tf) {
      if (!ok(i)) continue; let s = 0, c = 0; for (let k = 0; k < ls.length; k++) if (a[k]) { c++; s += Math.log(1 + (this.n - df[k] + .5) / (df[k] + .5)) * a[k] * 2.2 / (a[k] + 1.2 * (.25 + .75 * this.m.plen[i] / this.avg)); }
      if (seq.length > 1) { s *= c / ls.length; const e = this._pr.get(i); if (e) for (const k of e) s += .5 * Math.log(1 + this.n / (df[k] + 1)); } const full = c === ls.length; if (mode === 'all' && !full) continue;
      const t = ls.length === 1 ? 3 : ph.has(i) ? 3 : nr.has(i) ? 2 : full ? 1 : 0;
      out.push({ i, s, t, match: ls.length === 1 ? 'الكلمة' : ['بعض الكلمات', 'كل الكلمات متفرقة', 'الكلمات متقاربة', 'الكلمات متتابعة'][t] });
    }
    const some = mode === 'smart' && out.some(x => x.t > 0);
    return out.filter(x => !some || x.t > 0 || ls.length > 3).sort((a, b) => b.t - a.t || b.s - a.s || a.i - b.i);
  }
  async rec(i) { return (await this.json(`t/${Math.floor(i / 40)}.json`))[i % 40]; }
  cite(b, p1, p2) { const B = this.books.get(b); return `${B.short}، ص ${p1}${p2 && p2 !== p1 ? '-' + p2 : ''}`; }
  async hit(x, wh, ts, full) {
    const r = await this.rec(x.i), b = this.pbook[x.i], B = this.books.get(b); let text = r[0], page = r[1];
    // صفحة أول موضع
    const tk = tokens(text), tset = new Set(ts || []); let at = tk.findIndex(w => wh ? wh.has(w) : tset.has(w)); if (at < 0) at = 0;
    for (const [o, p] of r[3]) if (o <= at) page = p;
    if (!full && text.length > 700) { const ws = [...text.matchAll(/\S+/g)], k = Math.min(ws.length - 1, Math.floor(at * ws.length / Math.max(1, tk.length))), a = ws[Math.max(0, k - 35)].index, z = Math.min(text.length, a + 650); text = (a ? '…' : '') + text.slice(a, z).replace(/\S*$/, z < text.length ? '…' : '$&'); }
    return { passage: x.i + 1, cite: this.cite(b, page), book: b, page, pages: [r[1], r[2]], section: this.path[this.psec[x.i]] || undefined, speaker: this.m.pspk[x.i] === '1' ? 'الغزالي (منقول، تمييز آلي)' : 'ابن رشد', ...(r[4].length ? { types: r[4] } : {}), ...(x.match ? { match: x.match } : {}), text };
  }
  async page(book, page, radius = 0) {
    await this.init(); const B = this.books.get(+book); if (!B) return { error: 'لا يوجد كتاب بهذا الرقم. استعمل list_books.' };
    page = +page; if (!(page >= B.pages[0] && page <= B.pages[1])) return { error: `صفحات هذا الكتاب من ${B.pages[0]} إلى ${B.pages[1]}` };
    const out = []; for (let p = Math.max(B.pages[0], page - radius); p <= Math.min(B.pages[1], page + radius); p++) { const k = p - B.pages[0], g = (await this.json(`g/${B.id}-${Math.floor(k / 30)}.json`))[k % 30]; out.push({ page: p, cite: this.cite(B.id, p), text: g[0], ...(g[1] ? { ocr_loose_words: g[1] } : {}) }); }
    const par = B.dup ? (await this.json(`x/${B.id}.json`))[page - B.pages[0]] : null;
    return { book: B.id, title: B.title, caution: B.caution, ...(par ? { same_text_in: this.cite(B.dup, par), same_text_book: B.dup, same_text_page: par } : {}), pages: out };
  }
  async passage(id, radius = 1) {
    await this.init(); const i = +id - 1; if (!(i >= 0 && i < this.n)) return { error: 'رقم المقطع غير موجود' };
    const b = this.pbook[i], ctx = []; for (let k = i - radius; k <= i + radius; k++) if (k >= 0 && k < this.n && this.pbook[k] === b) ctx.push(await this.hit({ i: k }, null, null, true));
    const r = await this.rec(i), sim = await Promise.all(r[5].map(([j, s]) => this.hit({ i: j, match: 'تشابه ' + s }))); return { center: +id, context: ctx, similar: sim };
  }
  toc(book) { const S = this.m.secs; return S.map((s, i) => ({ section: i + 1, lvl: s[1], title: s[2], page: s[3], b: s[0] })).filter(s => s.b === +book && s.lvl).map(({ b, ...x }) => x); }
  async summary({ book, section }) {
    await this.init(); const S = this.m.secs; let k = section ? +section - 1 : S.findIndex(s => s[0] === +book && !s[1]); const s = S[k]; if (!s) return { error: 'اذكر book أو section' };
    const B = this.books.get(s[0]); if (B.dup) return { error: `هذه نشرة ثانية للنص نفسه؛ التلخيص متاح في الكتاب ${B.dup}: ${this.books.get(B.dup).title}` };
    const all = await this.json(`s/${s[0]}.json`), show = i => (all[i] || []).map(([p, pg, t]) => ({ cite: this.cite(s[0], pg), passage: p + 1, speaker: this.m.pspk[p] === '1' ? 'الغزالي (منقول)' : 'ابن رشد', sentence: t }));
    const kids = []; for (let j = k + 1; j < S.length && S[j][0] === s[0] && S[j][1] > s[1]; j++) if (S[j][1] === s[1] + 1) kids.push(j);
    const cc = await this.json('c.json'), top = cc.map(c => [c[2], c[6].filter(p => p >= (s[4] ?? 1e9) && p <= (s[5] ?? -1)).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
    return { book: s[0], title: B.title, section: s[1] ? this.path[k] : undefined, page: s[3], ...(s[1] ? {} : { about: B.about }), caution: B.caution, note: 'الجمل منقولة بنصها من كلام الكتاب، واختيارها آلي. اقرأ الصفحات قبل الحكم.', key_sentences: show(k), key_concepts: top, subsections: kids.slice(0, 60).map(j => ({ section: j + 1, title: S[j][2], page: S[j][3], ...(kids.length <= 25 && all[j] ? { key: all[j][0][2] } : {}) })) };
  }
  async concept(name, o = {}) {
    await this.init(); const cc = await this.json('c.json'), q = norm(name).trim(), ws = await Promise.all(tokens(name).map(t => this.word(t))), ls = ws.map(w => w[0]);
    let c = cc.find(c => norm(c[2]) === q || c[3].some(t => norm(t) === q)); if (!c) { const m = [...this.concepts(ls)].sort((a, b) => b[1] - a[1])[0]; if (m) c = cc[m[0] - 1]; }
    const ok = this.filter({ book: o.book }), pick = async (type, extra = {}) => (await this.search(c ? c[2] + ' ' + name : name, { book: o.book, type, limit: 4, ...extra })).results;
    const main = c ? await Promise.all(c[6].filter(ok).slice(0, 7).map(i => this.hit({ i }, null, null, true))) : (await this.search(name, { book: o.book, limit: 7 })).results;
    const [def, op, obj] = await Promise.all([pick('تعريف'), pick('رأي صريح'), pick('اعتراض ورد')]);
    const rel = [...new Set((await Promise.all([...new Set(ls)].filter(l => !this.stop.has(l)).map(async l => (await this.json(`l/${hash(l, 8)}.json`))[l] || []))).flat())].slice(0, 16);
    return { query: name, ...(c ? { concept: c[2], group: c[1], gloss: c[4] + ' (تعريف موجز من صانع القاعدة، لا من كلام ابن رشد)', terms: c[3], passages_count: c[5], books: c[7].filter(x => !this.books.get(x[0]).dup).map(([b, n]) => ({ book: b, title: this.books.get(b).short, passages: n })) } : { note: 'ليس في فهرس المفاهيم؛ هذه نتائج البحث باللفظ والمعنى.' }), main_passages: main, definitions: def, explicit_opinions: op, objections_and_replies: obj, related_words: rel };
  }
  async verify(quote) {   // هل قال ابن رشد هذا؟
    await this.init(); const ts = tokens(quote); if (ts.length < 2) return { error: 'أعطني عبارة من كلمتين فأكثر' };
    const all = { all_editions: true }, ex = (await this.search(quote, { ...all, mode: 'phrase', limit: 6 }));
    const strict = ex.results.filter(r => r.match === 'العبارة بنصها');
    if (strict.length) return { quote, verdict: strict.some(r => r.speaker === 'ابن رشد') ? 'وردت بنصها' : 'وردت بنصها، لكن في كلام منقول عن الغزالي', matches: strict, reminder: 'انظر السياق: قد يكون يحكي قول غيره.' };
    const near = ex.results.length ? ex.results : null;
    const cont = [...new Set(ts.filter(t => !this.stop.has(t)))].slice(0, 24), ws = await Promise.all(cont.map(t => this.word(t))), ls = [...new Set(ws.map(w => w[0]))], sc = new Map();
    await Promise.all(ls.map(async l => { const ps = new Set(Object.values(await this.forms(l)).flat().map(p => this.pOf(p))); const w = Math.log(this.n / (1 + ps.size)) + .1; for (const i of ps) { const e = sc.get(i) || [0, 0]; e[0] += w; e[1]++; sc.set(i, e); } }));
    const top = [...sc].sort((a, b) => b[1][0] - a[1][0]).slice(0, 6), cov = top.length ? top[0][1][1] / ls.length : 0;
    const m = await Promise.all(top.map(([i, [, c]]) => this.hit({ i, match: `${c} من ${ls.length} كلمات السؤال` }, new Set(ls), ts, true)));
    return { quote, verdict: near ? 'وردت مع اختلاف يسير في السوابق أو الرسم' : cov >= .8 ? 'لم ترد بنصها متصلة، ويوجد نص قريب جدا منها' : cov >= .5 ? 'لم ترد بنصها، ويوجد كلام في معناها أو في موضوعها' : 'لم أجدها في كتب هذه القاعدة', ...(near ? { matches: near } : {}), closest: m, reminder: 'القاعدة 14 كتابا من كتب ابن رشد لا كلها. وعدم الوجود هنا لا يعني أنه لم يقله. والكشف والتهافت من تعرف ضوئي فقد تختلف حروف.' };
  }
  titles(q, book) { const ts = tokens(q); return this.m.secs.map((s, i) => ({ s, i, n: norm(s[2]) })).filter(x => x.s[1] && (!book || x.s[0] === +book) && (book || !this.books.get(x.s[0]).dup) && ts.every(t => x.n.includes(t))).slice(0, 100).map(({ s, i }) => ({ section: i + 1, book: s[0], book_title: this.books.get(s[0]).short, path: this.path[i], page: s[3] })); }
}
