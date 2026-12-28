// قاعدة بيانات الكبيطي — برنامج Cloudflare واحد: صفحة الدخول بالمفتاح + الموقع + خادم MCP
import DATA_TEXT from './data.json.txt';
import APP_HTML from './gen/app.html';
import LOGIN_HTML from './gen/login.html';
import IMG_LOGO96 from '../public/img/logo-96.webp';
import IMG_LOGO192 from '../public/img/logo-192.webp';
import IMG_LOGO512 from '../public/img/logo-512.webp';
import IMG_LOGO180 from '../public/img/logo-180.jpg';
import IMG_HERO520 from '../public/img/hero-520.webp';
import IMG_HERO900 from '../public/img/hero-900.webp';
import { createIndex, search, getPage, findPage, bookToc, searchTitles, norm, tokens } from './search.js';
import EPS_TEXT from './episodes.json.txt';

const DATA = JSON.parse(DATA_TEXT);
const IX = createIndex(DATA, { postings: true });
const RAW_LEN = new TextEncoder().encode(DATA_TEXT).length;
// الحلقات المفرغة: [n, العنوان, التاريخ, معرّف يوتيوب, المقاطع [ثانية، نص]]
const EPS_DATA = JSON.parse(EPS_TEXT);
const EPS = EPS_DATA.eps.map(e => ({ ...e, N: e.s.map(x => norm(x[1])) }));
const SERIES = new Map((EPS_DATA.series || []).map(x => [x.key, x]));
const serOf = e => e.sr && SERIES.get(e.sr) ? { series: SERIES.get(e.sr).title, lesson: e.si } : {};
const fmtT = sec => [Math.floor(sec / 3600), Math.floor(sec % 3600 / 60), sec % 60].map(x => String(x).padStart(2, '0')).join(':');
const ytLink = (v, sec) => `https://www.youtube.com/watch?v=${v}&t=${sec}s`;
function searchEpisodes(q, a) {
  const ts = [...new Set(tokens(q))]; if (!ts.length) return { query: q, total_episodes: 0, hits: [] };
  const phrase = norm(q).replace(/\s+/g, ' ').trim(), mode = a.mode || 'smart', lim = Math.max(1, Math.min(+a.limit || 20, 100));
  const out = [];
  for (const e of EPS) {
    if (a.episode && e.n !== +a.episode) continue;
    const segs = [];
    e.N.forEach((n, k) => {   // النافذة: المقطع مع التالي (العبارة قد تنقسم بين مقطعين)
      const w = n + ' ' + (e.N[k + 1] || '');
      const nx = e.N[k + 1] || '';
      const ph = w.includes(phrase) && !nx.includes(phrase), all = !ph && ts.every(t => w.includes(t)) && !ts.every(t => nx.includes(t)), any = ts.some(t => n.includes(t));
      const tier = ph ? 3 : all ? 2 : any ? 1 : 0;
      if (!tier || (mode === 'phrase' && tier < 3) || (mode === 'all' && tier < 2)) return;
      if (tier === 1 && !n.includes(ts[0]) && mode !== 'any' && ts.length > 1) return;
      segs.push({ k, tier });
    });
    if (!segs.length) continue;
    const best = Math.max(...segs.map(x => x.tier));
    const keep = mode === 'smart' ? segs.filter(x => x.tier === best) : segs;
    out.push({ episode: e.n, title: e.t, date: e.d, ...serOf(e), match: ['', 'بعض الكلمات', 'كل الكلمات', 'العبارة متصلة'][best], best, count: keep.length,
      moments: keep.slice(0, 6).map(({ k }) => ({ time: fmtT(e.s[k][0]), sec: e.s[k][0], text: e.s[k][1], youtube: ytLink(e.v, e.s[k][0]) })) });
  }
  out.sort((x, y) => y.best - x.best || y.count - x.count || y.episode - x.episode);
  return { query: q, mode, total_episodes: out.length, hits: out.slice(+a.offset || 0, (+a.offset || 0) + lim).map(({ best, ...r }) => r) };
}
const IMAGES = {
  '/img/logo-96.webp': [IMG_LOGO96, 'image/webp'], '/img/logo-192.webp': [IMG_LOGO192, 'image/webp'], '/img/logo-512.webp': [IMG_LOGO512, 'image/webp'],
  '/img/logo-180.jpg': [IMG_LOGO180, 'image/jpeg'], '/img/hero-520.webp': [IMG_HERO520, 'image/webp'], '/img/hero-900.webp': [IMG_HERO900, 'image/webp'],
};
const MANIFEST = JSON.stringify({ name: 'قاعدة بيانات الكبيطي', short_name: 'الكبيطي', dir: 'rtl', lang: 'ar', start_url: '/', display: 'standalone',
  background_color: '#F8F7F3', theme_color: '#172B26', icons: [{ src: '/img/logo-192.webp', sizes: '192x192', type: 'image/webp' }, { src: '/img/logo-512.webp', sizes: '512x512', type: 'image/webp' }] });
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex, nofollow' };

// ---------- المفتاح ----------
async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function same(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
async function token(env) { return sha('kubayti-db:' + (env.ACCESS_KEY || '')); }
async function authed(req, env) {
  if (!env.ACCESS_KEY) return false;
  const m = (req.headers.get('Cookie') || '').match(/(?:^|;\s*)kb=([a-f0-9]{64})/);
  return !!m && same(m[1], await token(env));
}
const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...SEC, ...extra } });
const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...SEC, ...extra } });
const login = (err = '') => html(LOGIN_HTML.replace('<!--ERR-->', err ? `<p class="password-error">${err}</p>` : ''), err ? 401 : 200);

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname;
    if (!env.ACCESS_KEY) return html('<meta charset=utf-8><p dir=rtl style="font-family:sans-serif;padding:40px">لم يُضبط المفتاح السري ACCESS_KEY بعد في إعدادات Cloudflare.</p>', 503);

    if (path.startsWith('/mcp')) return mcp(req, env, path);
    if (IMAGES[path]) { const [b, t] = IMAGES[path]; return new Response(b, { headers: { 'Content-Type': t, 'Cache-Control': 'public, max-age=31536000, immutable' } }); }
    if (path === '/manifest.json') return new Response(MANIFEST, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=86400' } });
    if (path === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain' } });

    if (path === '/login') {
      if (req.method === 'POST') {
        const f = await req.formData().catch(() => null);
        const key = String(f?.get('key') || '').trim();
        if (!same(key, env.ACCESS_KEY)) { await new Promise(r => setTimeout(r, 700)); return login('المفتاح غير صحيح'); }
        return new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': `kb=${await token(env)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`, ...SEC } });
      }
      return login();
    }
    if (path === '/logout') return new Response(null, { status: 303, headers: { Location: '/login', 'Set-Cookie': 'kb=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' } });
    // دخول مباشر برابط فيه المفتاح: /?key=...
    if (url.searchParams.has('key') && same(url.searchParams.get('key'), env.ACCESS_KEY))
      return new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': `kb=${await token(env)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`, ...SEC } });

    const ok = await authed(req, env);
    if (path === '/data.json') {
      if (!ok) return json({ error: 'unauthorized' }, 401);
      return new Response(DATA_TEXT, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Raw-Length': String(RAW_LEN), ...SEC } });
    }
    if (path === '/' || path === '/index.html') return ok ? html(APP_HTML) : Response.redirect(url.origin + '/login', 303);
    return ok ? Response.redirect(url.origin + '/', 303) : Response.redirect(url.origin + '/login', 303);
  },
};

// ==================== خادم MCP ====================
const INSTRUCTIONS = `قاعدة بيانات الكبيطي: النص الكامل لكتب عزيز الكبيطي الإدريسي الحسني (${DATA.books.length} كتابًا، ${DATA.pages.length} صفحة) مع أرقام الصفحات المطبوعة والأبواب والحواشي. ` +
  `ابدأ بـ search_books (mode: smart الافتراضي يقدّم الصفحات التي فيها الكلمات متتالية ثم المتقاربة ثم المتفرقة، phrase للعبارة كما هي فقط، all لكل الكلمات في الصفحة، any لأي كلمة، root لكل الصيغ من الجذر مثل كشف ← المكاشفة، الكشوفات). ` +
  `ثم اقرأ الصفحة كاملة بـ get_page قبل نسبة أي كلام إلى الكبيطي، وأحِل دائمًا إلى: اسم الكتاب، ص (الرقم المطبوع). ` +
  `get_toc يعطي فهرس كتاب، وsearch_titles يبحث في عناوين الأبواب والفصول، وlist_books يعرض الكتب. ` +
  `وفي القاعدة أيضًا الحلقات المفرغة (${EPS.length} حلقة بالتوقيت): search_episodes للبحث فيها، ثم get_transcript لقراءة السياق حول التوقيت قبل النسبة، وlist_episodes لقائمتها؛ أحِل إلى عنوان الحلقة وتاريخها والتوقيت مع رابط يوتيوب. ` +
  `التفريغ آلي فقد يقع فيه خطأ في بعض الكلمات. لا تنسب إليه ما لم يرد في النتائج بنصه. يُكتب اسمه «الكبيطي» بالكاف.`;
const TOOLS = [
  { name: 'archive_stats', description: 'إحصاءات قاعدة بيانات الكبيطي: عدد الكتب والصفحات والكلمات والعناوين، ونسخة البيانات، والأقسام (الكتب، والحلقات المفرغة قريبًا).', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_books', description: 'قائمة كتب الكبيطي: رقم الكتاب وعنوانه وناشره وطبعته وعدد صفحاته.', inputSchema: { type: 'object', properties: {} } },
  { name: 'search_books', description: 'البحث في نصوص كتب الكبيطي وحواشيها. يعيد الصفحات المطابقة مع اسم الكتاب ورقم الصفحة المطبوعة والباب ومقتطفات، وتوزيع النتائج على الكتب.',
    inputSchema: { type: 'object', properties: {
      query: { type: 'string', description: 'الكلمة أو العبارة (لا حاجة إلى التشكيل أو ضبط الهمزات)' },
      mode: { type: 'string', enum: ['smart', 'phrase', 'all', 'any', 'root'], description: 'smart: البحث الذكي (الافتراضي): المتتالية أولًا ثم المتقاربة ثم المتفرقة | phrase: العبارة كما هي | all: كل الكلمات في الصفحة | any: أي كلمة | root: كل الصيغ من الجذر' },
      book: { type: 'integer', description: 'رقم الكتاب لحصر البحث فيه (من list_books)' },
      smart: { type: 'boolean', description: 'توحيد الهمزات والتاءات والتشكيل (الافتراضي true)' },
      sort: { type: 'string', enum: ['hits', 'order'], description: 'hits: الأكثر ذكرًا أولًا (الافتراضي) | order: بترتيب الكتب والصفحات' },
      limit: { type: 'integer', description: 'عدد الصفحات في النتيجة (الافتراضي 20، الأقصى 100)' },
      offset: { type: 'integer', description: 'للتصفح: يبدأ من هذا الموضع' },
      include_printed_contents: { type: 'boolean', description: 'إدخال صفحات الفهرس المطبوع في آخر الكتب (الافتراضي false)' },
    }, required: ['query'] } },
  { name: 'get_page', description: 'قراءة صفحة كاملة بنصها وحواشيها، بـ page_id (من نتائج البحث) أو بـ book وpage (الرقم المطبوع). radius يضيف صفحات قبلها وبعدها للسياق.',
    inputSchema: { type: 'object', properties: { page_id: { type: 'integer' }, book: { type: 'integer' }, page: { type: 'integer', description: 'رقم الصفحة المطبوع' }, radius: { type: 'integer', description: 'صفحات السياق قبل وبعد (0-3)' } } } },
  { name: 'get_toc', description: 'فهرس كتاب: الأبواب والفصول بمستوياتها وأرقام صفحاتها.', inputSchema: { type: 'object', properties: { book: { type: 'integer' } }, required: ['book'] } },
  { name: 'search_titles', description: 'البحث في عناوين الأبواب والفصول في كل الكتب أو في كتاب واحد.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, book: { type: 'integer' } }, required: ['query'] } },
  { name: 'list_episodes', description: 'قائمة الحلقات المفرغة للكبيطي: الرقم والعنوان والتاريخ والسلسلة (شرح الكتاب) ورقم الحصة فيها والمدة ورابط يوتيوب، الأحدث أولًا.', inputSchema: { type: 'object', properties: {} } },
  { name: 'search_episodes', description: 'البحث في التفريغات النصية لحلقات الكبيطي. يعيد الحلقات مع اللحظات المطابقة (التوقيت والنص ورابط يوتيوب على التوقيت).',
    inputSchema: { type: 'object', properties: {
      query: { type: 'string', description: 'الكلمة أو العبارة (التفريغ بلا تشكيل وبلا ضبط للهمزات غالبًا)' },
      mode: { type: 'string', enum: ['smart', 'phrase', 'all', 'any'], description: 'smart (الافتراضي): العبارة متصلة أولًا ثم كل الكلمات ثم بعضها | phrase | all | any' },
      episode: { type: 'integer', description: 'رقم الحلقة لحصر البحث فيها' },
      limit: { type: 'integer' }, offset: { type: 'integer' },
    }, required: ['query'] } },
  { name: 'get_transcript', description: 'قراءة تفريغ حلقة بالتوقيت: كاملة، أو حول ثانية معينة (around_sec مع window بالثواني، الافتراضي 120)، أو من start_sec إلى end_sec.',
    inputSchema: { type: 'object', properties: { episode: { type: 'integer' }, around_sec: { type: 'integer' }, window: { type: 'integer' }, start_sec: { type: 'integer' }, end_sec: { type: 'integer' } }, required: ['episode'] } },
];

function callTool(name, a = {}) {
  if (name === 'archive_stats') return {
    name: DATA.name, author: DATA.author, data_version: DATA.version, books: DATA.books.length, pages: DATA.pages.length,
    words: DATA.books.reduce((s, b) => s + b.words, 0), toc_entries: DATA.toc.length,
    sections: { books: 'متاح', transcripts: { episodes: EPS.length, first: EPS[0]?.d, last: EPS[EPS.length - 1]?.d } },
  };
  if (name === 'list_episodes') return EPS.slice().reverse().map(e => ({ episode: e.n, title: e.t, date: e.d, ...serOf(e), duration: fmtT(e.s.length ? e.s[e.s.length - 1][0] : 0), youtube: 'https://www.youtube.com/watch?v=' + e.v }));
  if (name === 'search_episodes') return searchEpisodes(String(a.query || ''), a);
  if (name === 'get_transcript') {
    const e = EPS.find(x => x.n === +a.episode); if (!e) return { error: 'رقم الحلقة غير موجود (انظر list_episodes)' };
    let from = 0, to = 1e9;
    if (a.around_sec != null) { const w = Math.max(20, Math.min(+a.window || 120, 1800)); from = +a.around_sec - w; to = +a.around_sec + w; }
    if (a.start_sec != null) from = +a.start_sec; if (a.end_sec != null) to = +a.end_sec;
    return { episode: e.n, title: e.t, date: e.d, ...serOf(e), youtube: 'https://www.youtube.com/watch?v=' + e.v,
      segments: e.s.filter(x => x[0] >= from && x[0] <= to).map(x => ({ time: fmtT(x[0]), sec: x[0], text: x[1] })) };
  }
  if (name === 'list_books') return DATA.books.map(b => ({ book: b.id, title: b.title, publisher: b.publisher, edition: b.edition, pages: b.pages }));
  if (name === 'search_books') {
    const lim = Math.max(1, Math.min(+a.limit || 20, 100));
    const r = search(IX, String(a.query || ''), { mode: a.mode, book: a.book, smart: a.smart, sort: a.sort, limit: lim, offset: +a.offset || 0, includeContents: !!a.include_printed_contents, snippets: 3 });
    return { query: r.query, mode: r.mode, ...(r.tiers ? { tiers: r.tiers } : {}), total_pages: r.totalPages, total_hits: r.totalHits, per_book: r.perBook, offset: +a.offset || 0, returned: r.results.length,
      next_offset: (+a.offset || 0) + r.results.length < r.totalPages ? (+a.offset || 0) + r.results.length : null,
      hits: r.results.map(h => ({ page_id: h.page_id, book: h.book, book_title: h.book_title, page: h.page, section: h.section, hits: h.hits, ...(h.match ? { match: h.match } : {}), snippets: h.snippets.map(s => (s.footnote ? '[حاشية] ' : '') + s.text) })) };
  }
  if (name === 'get_page') {
    let id = +a.page_id || 0;
    if (!id && a.book && a.page) id = findPage(IX, a.book, a.page);
    const P = id && getPage(IX, id);
    if (!P) return { error: 'لم أجد الصفحة. استعمل page_id من نتائج البحث، أو book مع page (الرقم المطبوع).' };
    const rad = Math.max(0, Math.min(+a.radius || 0, 3));
    if (!rad) return P;
    const out = [];
    for (let k = id - rad; k <= id + rad; k++) { const q = getPage(IX, k); if (q && q.book === P.book) out.push(q); }
    return { center_page_id: id, pages: out };
  }
  if (name === 'get_toc') return { book: +a.book, title: IX.bookTitle.get(+a.book) || null, toc: bookToc(IX, a.book) };
  if (name === 'search_titles') return searchTitles(IX, String(a.query || ''), a.book).slice(0, 200);
  throw new Error('أداة غير معروفة: ' + name);
}

async function mcp(req, env, path) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  // خادم MCP مفتوح بلا مفتاح (مثل خادم مسيلمة)؛ المفتاح للموقع فقط. ويقبل العنوان القديم /mcp/<أي شيء> أيضًا.
  if (req.method === 'GET') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST', ...cors } });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: cors });
  let body; try { body = await req.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400, cors); }
  const one = m => {
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
    if (m.id === undefined || m.id === null) return null;   // إشعار
    try {
      if (m.method === 'initialize') return { jsonrpc: '2.0', id: m.id, result: {
        protocolVersion: m.params?.protocolVersion || '2025-03-26', capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'kubayti-db', title: 'قاعدة بيانات الكبيطي', version: DATA.version }, instructions: INSTRUCTIONS } };
      if (m.method === 'ping') return { jsonrpc: '2.0', id: m.id, result: {} };
      if (m.method === 'tools/list') return { jsonrpc: '2.0', id: m.id, result: { tools: TOOLS } };
      if (m.method === 'tools/call') {
        try {
          const out = callTool(m.params?.name, m.params?.arguments || {});
          return { jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] } };
        } catch (e) { return { jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: String(e.message || e) }] } }; }
      }
      if (m.method === 'resources/list') return { jsonrpc: '2.0', id: m.id, result: { resources: [] } };
      if (m.method === 'prompts/list') return { jsonrpc: '2.0', id: m.id, result: { prompts: [] } };
      return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + m.method } };
    } catch (e) { return { jsonrpc: '2.0', id: m.id, error: { code: -32603, message: String(e.message || e) } }; }
  };
  const res = Array.isArray(body) ? body.map(one).filter(Boolean) : one(body);
  if (!res || (Array.isArray(res) && !res.length)) return new Response(null, { status: 202, headers: cors });
  return json(res, 200, cors);
}
