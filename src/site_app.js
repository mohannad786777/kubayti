// ==================== قاعدة بيانات الكبيطي — الواجهة ====================
const DATA_VERSION = '__DATA_VERSION__';
let DATA = null, IX = null;
let section = 'b', mode = 'smart', smartModeEnabled = true, bookFilter = 0;
let searchTimeout = null, lastResult = null, shown = 0, currentView = 'search', curPage = null, lastTier = null, lastOpened = -1;
let historyArmed = false, lastExitBackAt = 0, restoringScroll = null;
const SHOW_STEP = 30;
const SEARCH_HISTORY_KEY = 'kb_search_history';
const PREF = 'kb_prefs_v1';
const prefs = Object.assign({ theme: 'emerald', font: 'plex', lh: '2', photo: 'on', sort: 'hits', foot: 'all', align: 'start' }, (() => { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch (e) { return {}; } })());
const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) {} };

const THEMES = [
  ['emerald', 'الزمرد والذهب', '#172B26', '#C6A45D', '#F8F7F3'],
  ['night', 'الليل الملكي', '#0E1626', '#C9A75E', '#0B111C', 1],
  ['ivory', 'العاج والنحاس', '#3B2A1E', '#B87333', '#FBF8F1'],
  ['andalus', 'الأندلس', '#0F3B3E', '#C8734A', '#F6F4EF'],
  ['manuscript', 'المخطوطة', '#4A3420', '#9C6B2F', '#F3E9D2'],
  ['navy', 'الكحلي والفضة', '#1B2A4A', '#A9B4C6', '#F5F7FA'],
  ['garnet', 'العقيق', '#4A1621', '#C99A7A', '#FAF5F3'],
  ['charcoal', 'الفحم والكهرمان', '#161616', '#E0A84E', '#101010', 1],
  ['turquoise', 'الفيروز والرمل', '#0B4F56', '#D8B77E', '#F4F8F7'],
  ['marble', 'الرخام', '#1E1E1E', '#B89B5E', '#F7F7F5'],
];
function applyPrefs() {
  const h = document.documentElement, t = THEMES.find(x => x[0] === prefs.theme) || THEMES[0];
  if (t[0] === 'emerald') h.removeAttribute('data-theme'); else h.setAttribute('data-theme', t[0]);
  if (t[5]) h.setAttribute('data-dark', ''); else h.removeAttribute('data-dark');
  h.setAttribute('data-font', prefs.font); h.style.setProperty('--read-lh', prefs.lh);
  h.setAttribute('data-photo', prefs.photo); h.setAttribute('data-align', prefs.align);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t[2]);
}
applyPrefs();

// ---------- أدوات ----------
const $ = id => document.getElementById(id);
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = n => Number(n).toLocaleString('en-US');
function toast(t) { const el = $('kbToast'); el.textContent = t; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2200); }
function hl(text, re) { const s = escapeHtml(text); return re ? s.replace(re, '<mark>$1</mark>') : s; }
function curRe() { return lastResult ? termRegex(lastResult.terms, lastResult.mode, lastResult.smart) : null; }

// ---------- حجم الخط (كما في أرشيف مسيلمة) ----------
const FONT_STEPS = [80, 90, 100, 110, 120, 135, 150, 175, 200, 225, 250];
const FONT_SIZE_KEY = 'kb_font_size';
let currentFontStep = 2;
function applyFontStep(idx) {
  currentFontStep = Math.max(0, Math.min(FONT_STEPS.length - 1, idx));
  const pct = FONT_STEPS[currentFontStep];
  document.documentElement.style.setProperty('--fs', pct / 100);
  try { localStorage.setItem(FONT_SIZE_KEY, String(pct)); } catch (e) {}
  document.querySelectorAll('.fs-pct').forEach(el => { el.textContent = pct + '%'; });
  document.querySelectorAll('.fs-dec').forEach(el => { el.disabled = currentFontStep === 0; });
  document.querySelectorAll('.fs-inc').forEach(el => { el.disabled = currentFontStep === FONT_STEPS.length - 1; });
}
function changeFontScale(d) { applyFontStep(currentFontStep + d); }
function resetFontScale() { applyFontStep(FONT_STEPS.indexOf(100)); }
(() => { let v = 100; try { v = parseInt(localStorage.getItem(FONT_SIZE_KEY), 10) || 100; } catch (e) {} const i = FONT_STEPS.indexOf(v); applyFontStep(i >= 0 ? i : 2); })();

// ---------- تحميل البيانات ----------
async function loadData() {
  const r = await fetch('/data.json?v=' + DATA_VERSION, { credentials: 'same-origin' });
  if (r.status === 401) { location.href = '/login'; return; }
  if (!r.ok) throw new Error('data ' + r.status);
  const total = +r.headers.get('X-Raw-Length') || 0;
  let txt;
  if (r.body && total) {
    const rd = r.body.getReader(), chunks = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; $('loadingProgress').textContent = Math.min(99, Math.round(got / total * 100)) + '%'; }
    const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
    txt = new TextDecoder().decode(buf);
  } else txt = await r.text();
  DATA = JSON.parse(txt);
  IX = createIndex(DATA);
}

function renderStats() {
  const words = DATA.books.reduce((s, b) => s + b.words, 0);
  const v = { books: DATA.books.length, pages: DATA.pages.length, words, toc: DATA.toc.length };
  document.querySelectorAll('[data-stat]').forEach(el => { el.textContent = fmtN(v[el.dataset.stat]); });
  $('dataVer').textContent = DATA.version;
  $('bookFilter').innerHTML = '<option value="0">في كل الكتب</option>' + DATA.books.map(b => `<option value="${b.id}">${escapeHtml(b.title.split(':')[0])}</option>`).join('');
}

// ---------- الأقسام وأنواع البحث ----------
function setSection(s) {
  if (s === 't') { location.href = 'episodes/'; return; }
  section = s;
}
const checkIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 12 2 2 4-4"/></svg>';
const boltIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>';
function toggleAdv() { const p = $('advPanel'), b = $('advBtn'); p.hidden = !p.hidden; b.classList.toggle('active', !p.hidden); b.setAttribute('aria-expanded', String(!p.hidden)); }
function renderAdvDot() { const d = $('advDot'); if (d) d.hidden = mode === 'smart' && !bookFilter; }
function renderSmartBtn() {
  const btn = $('smartToggleBtn');
  btn.className = smartModeEnabled ? 'search-mode-btn active' : 'search-mode-btn';
  btn.innerHTML = smartModeEnabled ? `${checkIcon} البحث الذكي (الهمزات والتاءات)` : `${boltIcon} البحث الحرفي`;
}
function toggleSmartMode() { smartModeEnabled = !smartModeEnabled; renderSmartBtn(); rerun(); }
function setMode(m) {
  mode = m;
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  renderAdvDot(); rerun();
}
function onBookFilter() { bookFilter = +$('bookFilter').value; renderAdvDot(); rerun(); }
function rerun() { const q = $('mainSearch').value.trim(); if (q.length >= 2 && IX) doSearch(true); }

// ---------- البحث ----------
function handleSearchInput() {
  const q = $('mainSearch').value.trim();
  if (q.length > 0) $('searchHistory').classList.remove('active');
  if (q.length < 2) return;
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => doSearch(true), 280);
}
function doSearch(fromLive = false) {
  const q = $('mainSearch').value.trim();
  if (!q || q.length < 2 || !IX) return;
  $('searchHistory').classList.remove('active');
  if (!fromLive) { saveToSearchHistory(q); $('mainSearch').blur(); }
  lastResult = search(IX, q, { mode, smart: smartModeEnabled, book: bookFilter, limit: 500, snippets: 3, sort: prefs.sort, footnotes: prefs.foot !== 'body', keepAll: true });
  lastResult.byId = new Map(lastResult.results.map(r => [r.page_id - 1, r]));
  shown = 0; lastTier = null; lastOpened = -1;
  renderResults();
  if (currentView !== 'search') showView('search');
  if (location.hash !== '#results') { try { history.replaceState(Object.assign({}, history.state || {}, { y: window.scrollY }), '', location.hash || '#search'); } catch (e) {} history.pushState({ app: 'page' }, '', '#results'); }
  updateNav('results');
  if (!fromLive) requestAnimationFrame(() => scrollToResults('smooth'));
}
function scrollToResults(behavior) {
  const t = $('resultsHeading'); if (!t) return;
  const h = document.querySelector('.site-header');
  window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - ((h ? h.offsetHeight : 0) + 12), behavior });
}
const MODE_LABEL = { smart: 'البحث الذكي', phrase: 'عبارة', all: 'كل الكلمات', any: 'أي كلمة', root: 'الجذر' };
function renderResults() {
  const R = lastResult;
  $('resultsHeadingQuery').textContent = R.query;
  $('resultsHeadingWhere').textContent = `— ${MODE_LABEL[R.mode]}` + (bookFilter ? ` — في «${IX.bookTitle.get(bookFilter).split(':')[0]}»` : ' — في كل الكتب');
  $('resultsHeading').classList.add('active');
  $('resultsSummary').classList.add('active');
  $('bookCount').textContent = fmtN(R.perBook.length);
  $('epCount').textContent = fmtN(R.totalPages);
  $('hitCount').textContent = fmtN(R.totalHits);
  $('ctaBanner').style.display = R.totalPages ? 'none' : 'block';
  $('navResults').hidden = false;
  // توزيع النتائج على الكتب
  const bb = $('byBook');
  if (R.perBook.length > 1 || bookFilter) {
    const max = Math.max(...R.perBook.map(x => x.pages), 1);
    bb.innerHTML = `<div class="by-book-title">توزيع النتائج على الكتب <small>${R.ms} ملّي ثانية${bookFilter ? ' · <a href="#" onclick="clearBookFilter(event)">كل الكتب</a>' : ''}</small></div>` +
      R.perBook.map(x => `<div class="bb-row${bookFilter === x.book ? ' on' : ''}" onclick="filterBook(${x.book})" title="${escapeHtml(x.title)}"><span class="bb-name">${escapeHtml(x.title.split(':')[0])}</span><span class="bb-bar"><i style="width:${Math.max(4, x.pages / max * 100)}%"></i></span><span class="bb-n">${fmtN(x.pages)}</span></div>`).join('');
    bb.classList.add('active');
  } else bb.classList.remove('active');
  if (!R.totalPages) {
    $('results').innerHTML = `<div style="text-align:center; padding:60px 20px; color:var(--text-secondary);">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="margin-bottom:16px; opacity:0.5;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
      <p style="font-size:17px; margin:0 0 8px;">لا توجد نتائج مطابقة</p>
      <p style="font-size:14px; margin:0;">جرّب كلمة واحدة، أو «الجذر» لكل صيغ الكلمة، أو تحقق من الإملاء</p></div>`;
    $('moreResults').hidden = true; return;
  }
  $('results').innerHTML = ''; showMore();
}
const TIER_HEAD = { 3: 'الصفحات التي فيها العبارة متصلة كما كتبتها', 2: 'الصفحات التي فيها الكلمات متقاربة', 1: 'الصفحات التي فيها الكلمات كلها متفرقة', 0: 'الصفحات التي فيها بعض الكلمات (لا توجد صفحة فيها كلها)' };
const TIER_CHIP = { 3: 'متصلة', 2: 'متقاربة', 1: 'متفرقة', 0: 'بعض الكلمات' };
function showMore() {
  const R = lastResult, re = curRe(), grouped = R.tierOf && prefs.sort !== 'order' && R.terms.length > 1;
  const out = [];
  R.all.slice(shown, shown + SHOW_STEP).forEach((i, k) => {
    const t = R.tierOf ? R.tierOf.get(i) : null;
    if (grouped && t !== lastTier) {
      const n = R.all.filter(x => R.tierOf.get(x) === t).length;
      out.push(`<div class="tier-head t${t}"><span>${TIER_HEAD[t]}</span><b>${fmtN(n)}</b></div>`);
      lastTier = t;
    }
    out.push(hitCard(i, re, shown + k + 1, t));
  });
  $('results').insertAdjacentHTML('beforeend', out.join(''));
  shown = Math.min(R.all.length, shown + SHOW_STEP);
  $('moreResults').hidden = shown >= R.all.length;
  $('moreResults').textContent = `عرض المزيد (${fmtN(R.all.length - shown)} صفحة)`;
}
function hitCard(i, re, no, tier) {
  const p = IX.pages[i];
  let info = lastResult.byId.get(i);
  if (!info) { info = hitOne(i); }
  const bt = IX.bookTitle.get(p[0]).split(':')[0];
  return `<article class="res-card${i === lastOpened ? ' visited' : ''}" id="rc${i}" onclick="if(!event.target.closest('button'))openPage(${i + 1})">
    <div class="res-head">
      <span class="res-no">${fmtN(no)}</span>
      <div class="res-where"><b class="res-book">${escapeHtml(bt)}</b><span class="page-chip">ص ${p[1]}</span>${tier != null && lastResult.terms.length > 1 ? `<span class="tier-chip t${tier}">${TIER_CHIP[tier]}</span>` : ''}
        ${p[2] ? `<div class="res-sec">${escapeHtml(p[2])}</div>` : ''}</div>
    </div>
    ${info.snippets.length ? `<div class="res-snips">${info.snippets.map(s => `<p class="res-snip${s.footnote ? ' foot' : ''}">${s.footnote ? '<span class="foot-tag">حاشية</span> ' : ''}${hl(s.text, re)}</p>`).join('')}</div>` : ''}
    <div class="res-foot"><span class="res-hits">${info.hits} مرة</span>
      <button class="res-act" onclick="copyHit(${i}, this)">نسخ مع الإحالة</button>
      <button class="res-act main" onclick="openPage(${i + 1})">عرض الصفحة</button></div>
  </article>`;
}
// مقتطفات صفحة لم تحسب في الدفعة الأولى (عند عرض المزيد)
function hitOne(i) {
  const R = lastResult, p = IX.pages[i];
  const r = search(IX, R.query, { mode: R.mode, smart: R.smart, book: p[0], limit: 500, snippets: 3, footnotes: prefs.foot !== 'body' });
  const f = r.results.find(x => x.page_id === i + 1) || { hits: 0, snippets: [] };
  R.byId.set(i, f); return f;
}
function cite(bookId, page) { return `[${IX.bookTitle.get(bookId)}، ص ${page}]`; }
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); } catch (e) { const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
}
async function copyHit(i, btn) {
  const p = IX.pages[i], info = lastResult.byId.get(i) || hitOne(i);
  await copyText(info.snippets.map(s => s.text).join('\n') + '\n\n' + cite(p[0], p[1]));
  btn.textContent = 'تم النسخ ✓'; setTimeout(() => { btn.textContent = 'نسخ مع الإحالة'; }, 1600);
}
function backToResults() { if (lastResult) navigateTo('#results'); }
function filterBook(b) { bookFilter = bookFilter === b ? 0 : b; $('bookFilter').value = String(bookFilter); renderAdvDot(); doSearch(true); }
function clearBookFilter(e) { e.preventDefault(); filterBook(0); }
function clearSearch() {
  $('mainSearch').value = ''; lastResult = null;
  ['resultsHeading', 'resultsSummary', 'byBook'].forEach(id => $(id).classList.remove('active'));
  $('results').innerHTML = ''; $('moreResults').hidden = true; $('ctaBanner').style.display = 'block'; $('navResults').hidden = true;
  if (location.hash === '#results') history.replaceState({ app: (history.state || {}).app || 'home' }, '', '#search');
  updateNav('home');
}

// ---------- سجل البحث ----------
function getSearchHistory() { try { return JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY)) || []; } catch { return []; } }
function saveToSearchHistory(q) { try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify([q, ...getSearchHistory().filter(h => h !== q)].slice(0, 10))); } catch {} }
function clearSearchHistory() { localStorage.removeItem(SEARCH_HISTORY_KEY); $('searchHistory').classList.remove('active'); }
function showSearchHistory() {
  const h = getSearchHistory(); if (!h.length) return;
  $('searchHistoryItems').innerHTML = h.map((q, k) => `<span class="search-history-item" onclick="searchFromHistory(${k})">${escapeHtml(q)}</span>`).join('');
  $('searchHistory').classList.add('active');
}
function searchFromHistory(k) { $('mainSearch').value = getSearchHistory()[k]; $('searchHistory').classList.remove('active'); doSearch(); }
document.addEventListener('click', e => {
  const sc = document.querySelector('.search-container'), h = $('searchHistory');
  if (sc && h && !sc.contains(e.target) && !h.contains(e.target)) h.classList.remove('active');
});

// ---------- فهرس الكتب ----------
function renderList() {
  const f = norm($('listFilter').value.trim());
  $('listCount').textContent = `(${DATA.books.length} كتابًا)`;
  let html = '<div class="books-grid">' + DATA.books.filter(b => !f || norm(b.title + ' ' + b.subtitle).includes(f)).map(b => `
    <div class="book-card" onclick="navigateTo('#book/${b.id}')">
      <div class="book-spine">${b.id}</div>
      <div><h3>${escapeHtml(b.title.split(':')[0])}</h3>${b.title.includes(':') ? `<p class="sub">${escapeHtml(b.title.split(':').slice(1).join(':').trim())}</p>` : ''}
      <div class="meta"><span>${fmtN(b.pages)} صفحة</span>${b.edition ? `<span>${escapeHtml(b.edition)}</span>` : ''}</div></div>
    </div>`).join('') + '</div>';
  if (f) {
    const ts = searchTitles(IX, $('listFilter').value.trim());
    if (ts.length) html += `<h2 class="results-heading active" style="margin-top:22px">العناوين المطابقة (${ts.length})</h2><div class="toc-list">` +
      ts.slice(0, 200).map(t => `<div class="toc-item" onclick="openPage(${t.page_id})"><span>${escapeHtml(t.title)} <small style="color:var(--text-muted)">— ${escapeHtml(t.book_title.split(':')[0])}</small></span><span class="pg">ص ${t.page}</span></div>`).join('') + '</div>';
  }
  $('listContainer').innerHTML = html;
}
function renderToc(bid) {
  const b = DATA.books.find(x => x.id === bid); if (!b) return goHome();
  const toc = bookToc(IX, bid), first = IX.bookStart.get(bid) + 1;
  $('tocContent').innerHTML = `<div class="toc-head"><h1>${escapeHtml(b.title)}</h1>
    ${b.publisher ? `<p>${escapeHtml(b.publisher)}</p>` : ''}<p>${b.edition ? escapeHtml(b.edition) + ' · ' : ''}${fmtN(b.pages)} صفحة</p>
    <div class="toc-actions"><button class="toc-btn" onclick="openPage(${first})">ابدأ القراءة</button><button class="toc-btn ghost" onclick="searchInBook(${bid})">البحث في هذا الكتاب</button></div></div>
    <div class="toc-list">${toc.map(t => `<div class="toc-item l${t.lvl}" onclick="openPage(${t.page_id})"><span>${escapeHtml(t.title)}</span><span class="pg">ص ${t.page}</span></div>`).join('') || '<p style="padding:14px">لا فهرس</p>'}</div>`;
}
function searchInBook(bid) { bookFilter = bid; $('bookFilter').value = String(bid); goHome(); setTimeout(() => $('mainSearch').focus(), 50); }

// ---------- القارئ ----------
function openPage(id) { navigateTo('#p/' + id); }
function openBookToc() { if (curPage) navigateTo('#book/' + IX.pages[curPage - 1][0]); }
function renderPage(id) {
  const P = getPage(IX, id); if (!P) return goHome();
  curPage = id;
  const re = curRe();
  const toc = bookToc(IX, P.book);
  let cur = -1; toc.forEach((t, k) => { if (t.page_id <= id) cur = k; });
  const paras = (P.text || '').split('\n').filter(l => l.trim()).map(l => `<p>${hl(l, re)}</p>`).join('');
  const foot = P.footnotes ? `<div class="reader-foot">${P.footnotes.split('\n').filter(l => l.trim()).map(l => `<p>${hl(l, re)}</p>`).join('')}</div>` : '';
  const pIdx = id - 1, start = IX.bookStart.get(P.book), b = DATA.books.find(x => x.id === P.book);
  const pos = pIdx - start + 1, total = b ? b.pages : pos;
  $('fullContent').innerHTML = `<div class="reader">
    <article class="reader-main" id="readerMain">
      <header class="reader-meta">
        <div class="reader-titles"><h2 class="reader-book" onclick="openBookToc()">${escapeHtml(P.book_title.split(':')[0])}</h2>${toc[cur] ? `<p class="reader-section">${escapeHtml(toc[cur].title)}</p>` : (P.section ? `<p class="reader-section">${escapeHtml(P.section)}</p>` : '')}</div>
        <span class="page-chip big">ص ${P.page}</span>
      </header>
      <div class="reader-text">${paras || '<p style="color:var(--text-muted)">صفحة بلا نص</p>'}</div>${foot}
      <div class="reader-cite">${escapeHtml(P.book_title)}، ص ${P.page}</div>
      <nav class="reader-pager">
        <button class="rp-btn" ${P.prev ? `onclick="turnPage(-1)"` : 'disabled'}>→ السابقة</button>
        <span class="rp-jump">ص <input id="jumpIn" type="number" inputmode="numeric" value="${P.page}" onkeydown="if(event.key==='Enter') jumpTo()" aria-label="انتقل إلى صفحة"><button class="rp-go" onclick="jumpTo()">انتقال</button></span>
        <button class="rp-btn" ${P.next ? `onclick="turnPage(1)"` : 'disabled'}>التالية ←</button>
      </nav>
    </article>
    <aside class="reader-side" id="readerSide"><div class="side-head"><h4>عناوين الكتاب</h4><button class="side-close" onclick="toggleSide(false)" aria-label="إغلاق">×</button></div>${toc.map((t, k) => `<button class="side-item l${t.lvl}${k === cur ? ' cur' : ''}" onclick="toggleSide(false); navigateTo('#p/${t.page_id}', true)">${escapeHtml(t.title)} <span class="side-pg">${t.page}</span></button>`).join('') || '<p style="padding:10px">لا عناوين</p>'}</aside>
  </div>`;
  $('rdProg').style.width = Math.max(1, Math.round(pos / Math.max(1, total) * 100)) + '%';
  // تنقل بين نتائج البحث
  const all = lastResult ? lastResult.all : [];
  const k = all.indexOf(pIdx);
  if (k >= 0) lastOpened = pIdx;
  $('rdRes').hidden = !all.length;
  $('resNavInfo').textContent = all.length ? (k >= 0 ? `النتيجة ${fmtN(k + 1)} من ${fmtN(all.length)}` : `${fmtN(all.length)} نتيجة`) : '-';
  const t = k >= 0 && lastResult.tierOf ? lastResult.tierOf.get(pIdx) : null;
  $('resNavTier').textContent = t != null && lastResult.terms.length > 1 ? TIER_CHIP[t] : 'قائمة النتائج';
  $('prevResBtn').disabled = !(all.length && k > 0);
  $('nextResBtn').disabled = !(all.length && (k < 0 || k < all.length - 1));
  if (restoringScroll !== null) return;
  requestAnimationFrame(() => {
    const side = document.querySelector('.side-item.cur'); if (side) side.scrollIntoView({ block: 'center' });
    const m = document.querySelector('.reader-text mark, .reader-foot mark');
    if (m) { const bar = $('rdBar'); window.scrollTo({ top: m.getBoundingClientRect().top + window.scrollY - (bar ? bar.offsetHeight : 0) - 110 }); }
    else window.scrollTo(0, 0);
  });
}
function turnPage(d) { const P = getPage(IX, curPage); const n = d > 0 ? P.next : P.prev; if (n) navigateTo('#p/' + n, true); }
function jumpTo() { const v = +$('jumpIn').value; const id = findPage(IX, IX.pages[curPage - 1][0], v); if (id) navigateTo('#p/' + id, true); else toast('لا توجد صفحة بهذا الرقم في الكتاب'); }
function goResult(d) {
  const all = lastResult?.all || []; if (!all.length) return;
  const k = all.indexOf(curPage - 1);
  const n = k < 0 ? all.findIndex(i => i > curPage - 1) : k + d;
  if (n >= 0 && n < all.length) navigateTo('#p/' + (all[n] + 1), true);
}
function toggleSide(open) { $('readerSide')?.classList.toggle('open', open); $('sideBackdrop').classList.toggle('open', open); }
async function copyPage(btn) {
  const P = getPage(IX, curPage);
  await copyText(`${P.text}${P.footnotes ? '\n__________\n' + P.footnotes : ''}\n\n${cite(P.book, P.page)}`);
  btn.classList.add('copied'); setTimeout(() => btn.classList.remove('copied'), 1600); toast('نُسخت الصفحة مع اسم الكتاب ورقم الصفحة');
}
// نسخ جزء محدد من الصفحة: يضاف إليه اسم الكتاب ورقم الصفحة تلقائيًا
document.addEventListener('copy', e => {
  if (currentView !== 'page' || !curPage) return;
  const sel = window.getSelection(); const txt = sel ? sel.toString().trim() : '';
  if (!txt || !sel.anchorNode || !$('fullContent').contains(sel.anchorNode)) return;
  const P = getPage(IX, curPage);
  e.clipboardData.setData('text/plain', txt + '\n\n' + cite(P.book, P.page)); e.preventDefault();
  toast('نُسخ النص مع الإحالة');
});
// تقليب الصفحات بالسحب في الهاتف
(() => {
  let x0 = null, y0 = 0, t0 = 0;
  document.addEventListener('touchstart', e => { if (currentView !== 'page' || e.touches.length !== 1 || !e.target.closest('#readerMain')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); }, { passive: true });
  document.addEventListener('touchend', e => {
    if (x0 === null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
    if (Date.now() - t0 > 600 || Math.abs(dx) < 70 || Math.abs(dy) > 45 || String(window.getSelection() || '')) return;
    turnPage(dx > 0 ? 1 : -1);   // السحب إلى اليمين: الصفحة التالية (اتجاه الكتاب العربي)
  }, { passive: true });
})();

// ---------- التنقل (زر الرجوع في الهاتف لا يخرج من الموقع) ----------
function showView(v) {
  currentView = v;
  $('searchView').style.display = v === 'search' ? '' : 'none';
  $('listView').style.display = v === 'list' ? '' : 'none';
  $('tocView').style.display = v === 'toc' ? '' : 'none';
  $('bookView').style.display = v === 'page' ? '' : 'none';
  document.body.classList.toggle('in-reader', v === 'page');
  $('navBack').hidden = v === 'search';
  toggleSide(false);
}
function updateNav(which) { document.querySelectorAll('.nav-link[data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === which)); }
const isHomeHash = h => !h || h === '#' || h === '#search';
function setupAppHistory() {
  const st = history.state || {};
  if (st.app) { historyArmed = st.app !== 'guard'; return; }
  history.replaceState({ app: 'guard' }, '', location.hash || '#search');
  historyArmed = false;
  if (navigator.userActivation && navigator.userActivation.hasBeenActive) armAppHistory();
}
function armAppHistory() {
  if (historyArmed) return;
  const st = history.state || {};
  if (!st.app) return;
  if (st.app !== 'guard') { historyArmed = true; return; }
  historyArmed = true;
  history.pushState({ app: isHomeHash(location.hash) ? 'home' : 'page' }, '', location.hash || '#search');
}
['pointerup', 'touchend', 'keydown', 'click'].forEach(ev => window.addEventListener(ev, armAppHistory, { capture: true, passive: true }));
function navigateTo(route, replace = false) {
  try { history.replaceState(Object.assign({}, history.state || {}, { y: window.scrollY }), '', location.hash || '#search'); } catch (e) {}
  if (location.hash === route && !replace) { handleRoute(); return; }
  if (replace) history.replaceState({ app: 'page' }, '', route);
  else history.pushState({ app: isHomeHash(route) ? 'home' : 'page' }, '', route);
  handleRoute();
}
function goHome() { navigateTo('#search'); }
function appBack() { const st = history.state || {}; if (st.app === 'page') history.back(); else goHome(); }
window.addEventListener('popstate', e => {
  const st = e.state || {};
  if ($('settingsPanel').classList.contains('open')) closeSettings();
  if (st.app === 'guard') {
    historyArmed = false;
    if (currentView !== 'search' || !isHomeHash(location.hash)) {   // من صفحة داخلية: إلى الرئيسية لا الخروج
      history.replaceState({ app: 'guard' }, '', '#search'); armAppHistory(); handleRoute(); return;
    }
    const now = Date.now();
    if (now - lastExitBackAt < 2500) { history.back(); return; }
    lastExitBackAt = now; armAppHistory();
    toast('اضغط «رجوع» مرة أخرى للخروج من الموقع');
    return;
  }
  restoringScroll = typeof st.y === 'number' ? st.y : null;
  handleRoute();
  if (restoringScroll !== null) {
    const y = restoringScroll;
    requestAnimationFrame(() => setTimeout(() => { window.scrollTo(0, y); restoringScroll = null; }, 30));
  }
});
function handleRoute() {
  if (!IX) return;
  const h = location.hash || '#search';
  const top = () => { if (restoringScroll === null) window.scrollTo(0, 0); };
  let m;
  if (h === '#search' || h === '#') { showView('search'); updateNav(lastResult ? 'results' : 'home'); top(); }
  else if (h === '#results') {
    showView('search'); updateNav('results');
    if (lastResult && restoringScroll === null) requestAnimationFrame(() => {
      const c = lastOpened >= 0 && $('rc' + lastOpened);
      document.querySelectorAll('.res-card.visited').forEach(x => x.classList.remove('visited'));
      if (c) { c.classList.add('visited'); const bar = document.querySelector('.site-header'); window.scrollTo({ top: c.getBoundingClientRect().top + window.scrollY - (bar ? bar.offsetHeight : 0) - 16 }); }
      else scrollToResults('auto');
    });
    else if (lastResult && lastOpened >= 0) { const c = $('rc' + lastOpened); document.querySelectorAll('.res-card.visited').forEach(x => x.classList.remove('visited')); if (c) c.classList.add('visited'); }
  }
  else if (h === '#books') { showView('list'); updateNav('list'); renderList(); top(); }
  else if ((m = h.match(/^#book\/(\d+)/))) { showView('toc'); updateNav('list'); renderToc(+m[1]); top(); }
  else if ((m = h.match(/^#p\/(\d+)/))) { showView('page'); updateNav(''); renderPage(+m[1]); }
  else { showView('search'); updateNav('home'); }
}
window.addEventListener('scroll', () => { $('toTop')?.classList.toggle('show', window.scrollY > 700); }, { passive: true });
document.addEventListener('keydown', e => {
  if (currentView !== 'page' || /input|textarea|select/i.test(e.target.tagName)) return;
  const P = getPage(IX, curPage);
  if (e.key === 'ArrowLeft' && P.next) turnPage(1);
  if (e.key === 'ArrowRight' && P.prev) turnPage(-1);
});

// ---------- الإعدادات ----------
function seg(id, key, opts) {
  $(id).innerHTML = opts.map(([v, l]) => `<button class="${prefs[key] === v ? 'on' : ''}" onclick="setPref('${key}','${v}')">${l}</button>`).join('');
}
function renderSettings() {
  $('themes').innerHTML = THEMES.map(([k, name, p, a, bg]) => `<button class="theme-card${prefs.theme === k ? ' on' : ''}" onclick="setPref('theme','${k}')">
    <span class="theme-prev" style="--c-acc:${a}"><span class="t1" style="background:${p}"></span><span style="background:${bg}"></span></span><span class="theme-name">${name}</span></button>`).join('');
  seg('segFont', 'font', [['plex', 'بلكس العصري'], ['amiri', 'الأميري'], ['naskh', 'النسخ'], ['cairo', 'القاهرة']]);
  seg('segLh', 'lh', [['1.7', 'متقارب'], ['2', 'متوسط'], ['2.35', 'واسع']]);
  seg('segAlign', 'align', [['start', 'إلى اليمين (أنسب)'], ['justify', 'مضبوطة الطرفين']]);
  seg('segPhoto', 'photo', [['on', 'إظهار'], ['off', 'إخفاء']]);
  seg('segSort', 'sort', [['hits', 'الأكثر ذكرًا'], ['order', 'ترتيب الكتب والصفحات']]);
  seg('segFoot', 'foot', [['all', 'النص والحواشي'], ['body', 'النص دون الحواشي']]);
}
function setPref(k, v) { prefs[k] = v; savePrefs(); applyPrefs(); renderSettings(); if (k === 'sort' || k === 'foot') rerun(); if (k === 'font' || k === 'lh') loadFonts(); }
function openSettings() { renderSettings(); $('settingsPanel').classList.add('open'); }
function closeSettings() { $('settingsPanel').classList.remove('open'); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSettings(); toggleSide(false); } });
let fontsLoaded = {};
function loadFonts() {   // الخطوط الإضافية لا تُنزَّل إلا عند اختيارها
  const fam = { amiri: 'Amiri:wght@400;700', naskh: 'Noto+Naskh+Arabic:wght@400;600' }[prefs.font];
  if (!fam || fontsLoaded[fam]) return; fontsLoaded[fam] = 1;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${fam}&display=swap`; document.head.appendChild(l);
}

// ---------- البدء ----------
renderSmartBtn(); loadFonts();
loadData().then(() => {
  if (!IX) return;
  renderStats();
  $('loadingOverlay').style.display = 'none';
  if (!location.hash) history.replaceState(history.state, '', '#search');
  setupAppHistory();
  handleRoute();
}).catch(err => {
  console.error(err);
  $('loadingOverlay').innerHTML = '<p style="color:#DC2626; font-weight:600; text-align:center;">خطأ في تحميل قاعدة البيانات<br><small>تحقق من الاتصال ثم أعد تحميل الصفحة</small></p>';
});
