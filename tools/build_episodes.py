"""قسم «الحلقات المفرغة» في موقع قاعدة بيانات الكبيطي.
يأخذ واجهة موقع مسيلمة كما هي (vendor/musaylima: الفيديو والتوقيت والخط والبحث والترتيب)
ويكيّفها للكبيطي، ويبني بياناتها من episodes_txt/*.txt بالتنسيق نفسه.
المخرجات: _site/episodes/ (الصفحة + data/) و src/episodes.json.txt (لخادم MCP)."""
import os, re, json, gzip, glob, hashlib, shutil, sys
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC, VEN = os.path.join(R, 'episodes_txt'), os.path.join(R, 'vendor', 'musaylima')
ARC, WORDS_PER_PAGE = 'b', 300
TS = re.compile(r'^\[(\d{1,2}):(\d{2}):(\d{2})\]\s*(.*)$')
NOISE = re.compile(r'\s*(?:\[(?!\d)[^\]\n]{1,30}\]|>>|&gt;&gt;)\s*')   # [موسيقى] [غناء] [تنحنح] [صمت …] و>>
ORD = {'الأولى': 1, 'الثانية': 2, 'الثالثة': 3, 'الرابعة': 4, 'الخامسة': 5, 'السادسة': 6, 'السابعة': 7, 'الثامنة': 8,
       'التاسعة': 9, 'العاشرة': 10, 'الحادية عشرة': 11, 'الثانية عشرة': 12, 'الثالثة عشرة': 13, 'الأخيرة': 999}

def clean_title(t):
    t = re.sub(r'\s+', ' ', t).strip()
    t0 = t
    t = re.sub(r'\s*(?:ـ|-|–|\.\.|،|,)?\s*(?:مع\s+)?(?:ل?فضيلة\s+)?(?:(?:ال|لل|ل)?شيخ\s+)?(?:الدكتور\s+|د\s*\.?\s*)?عزيز\s+الكبيطي(?:\s+(?:ال)?إدريسي)?(?:\s+الحسني)?\s*ـ?\s*$', '', t)
    if t != t0: t = re.sub(r'\s+(?:ال)?شيخ\s*$', '', t.strip(' .-–،'))   # «… الشيخ، د. عزيز الكبيطي»
    t2 = t.strip(' .-–،')
    return t2 or t

def ordinal(t):
    m = re.search(r'الحلقة\s+(\d+)', t)
    if m: return int(m.group(1))
    for k, v in sorted(ORD.items(), key=lambda x: -len(x[0])):
        if re.search(r'الحلقة\s+' + k, t): return v
    return 0

def parse(path):
    raw = open(path, encoding='utf-8-sig').read().replace('\r\n', '\n')
    head, _, body = raw.partition('\n' + '=' * 40)
    meta = {}
    for line in head.split('\n'):
        if ':' in line: k, v = line.split(':', 1); meta[k.strip()] = v.strip()
    d = re.search(r'\d{2}-\d{2}-\d{4}', meta['التاريخ']); assert d, path; d = d.group(0)
    segs, cur = [], None
    for line in body.lstrip('=\n').split('\n'):
        line = line.strip().strip('\u200f\u200e\ufeff').strip()
        m = TS.match(line)
        if m:
            h, mi, s = map(int, m.groups()[:3]); cur = [h * 3600 + mi * 60 + s, []]; segs.append(cur)
            if m.group(4).strip(): cur[1].append(m.group(4).strip())
        elif line:
            if cur is None: cur = [0, []]; segs.append(cur)
            cur[1].append(line)
    out = []
    for s, t in segs:
        txt = re.sub(r'\s+', ' ', NOISE.sub(' ', ' '.join(t))).strip()
        if txt: out.append([s, txt])
    v = re.search(r'(?:v=|youtu\.be/|embed/|shorts/)([\w-]{6,})', meta.get('الرابط', ''))
    t = clean_title(meta.get('العنوان', os.path.basename(path)))
    return {'t': t, 'd': d, 'v': v.group(1) if v else '', 's': out, 'o': ordinal(t)}

def build_data(out_dir):
    eps = [parse(f) for f in sorted(glob.glob(os.path.join(SRC, '*.txt')))]
    # الترتيب: حسب التاريخ، وفي اليوم نفسه حسب رقم الحلقة في السلسلة (قائمة التشغيل)
    dk = lambda d: d[6:10] + d[3:5] + d[0:2]
    eps.sort(key=lambda e: (dk(e['d']), e['o'], e['t'], e['v']))
    data = os.path.join(out_dir, 'data'); os.makedirs(data, exist_ok=True)
    SER = json.load(open(os.path.join(R, 'episodes_series.json'), encoding='utf-8'))
    of = {}
    for s in SER['series']:
        for v in s['vids']: of[v] = s['key']
    idx, cnt = {}, {}
    for e in eps:   # رقم الحصة داخل السلسلة حسب التاريخ
        k = of.get(e['v'])
        if k: cnt[k] = cnt.get(k, 0) + 1; idx[e['v']] = cnt[k]
    cat_eps, pages_t, words_t, segs_t = [], 0, 0, 0
    for i, e in enumerate(eps, 1):
        w = sum(len(t.split()) for _, t in e['s']); p = max(1, -(-w // WORDS_PER_PAGE))
        pages_t += p; words_t += w; segs_t += len(e['s'])
        cat_eps.append([i, e['t'], e['d'], e['v'], len(e['s']), p, of.get(e['v'], ''), idx.get(e['v'], 0)])
        e['series'] = of.get(e['v'], ''); e['si'] = idx.get(e['v'], 0)
    series = [{'key': s['key'], 'title': s['title'], 'short': s['short'], 'count': cnt.get(s['key'], 0)} for s in SER['series']]
    blob = json.dumps({'arc': ARC, 'eps': [{'n': i, 's': e['s']} for i, e in enumerate(eps, 1)]}, ensure_ascii=False, separators=(',', ':')).encode()
    gz = gzip.compress(blob, 9, mtime=0)
    name = '%s-01.%s.json.gz' % (ARC, hashlib.sha1(gz).hexdigest()[:8])
    open(os.path.join(data, name), 'wb').write(gz)
    cat = {'archives': {ARC: {'label': 'الكبيطي', 'name': 'عزيز الكبيطي', 'count': len(eps), 'pages': pages_t, 'words': words_t,
                              'segments': segs_t, 'first': eps[0]['d'], 'last': eps[-1]['d'],
                              'shards': [{'f': name, 'from': 1, 'to': len(eps), 'bytes': len(gz)}], 'eps': cat_eps}},
           'wordsPerPage': WORDS_PER_PAGE, 'series': series, 'mixed': SER['mixed']}
    ver = hashlib.sha1(json.dumps(cat, ensure_ascii=False).encode()).hexdigest()[:10]; cat['version'] = ver
    json.dump(cat, open(os.path.join(data, 'catalog.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'version': ver, ARC: {'count': len(eps), 'pages': pages_t}}, open(os.path.join(out_dir, 'version.json'), 'w'), ensure_ascii=False)
    # لخادم MCP
    mcp = {'version': ver, 'series': series, 'mixed': SER['mixed'],
           'eps': [{'n': i, 't': e['t'], 'd': e['d'], 'v': e['v'], 'sr': e['series'], 'si': e['si'], 's': e['s']} for i, e in enumerate(eps, 1)]}
    open(os.path.join(R, 'src', 'episodes.json.txt'), 'w', encoding='utf-8').write(json.dumps(mcp, ensure_ascii=False, separators=(',', ':')))
    return cat['archives'][ARC]

SMART_WORKER = r"""function performSearch(query, smartMode, arc) {
  if (!query || query.length < 2) return { results: [], totalHits: 0, totalEpisodes: 0, searchTime: 0 };
  const startTime = performance.now();
  const results = [];
  const normQ = normAr(query).replace(/\s+/g, ' ').trim();
  const words = smartMode ? [...new Set(normQ.split(' ').filter(w => w.length >= 2))] : [];
  const multi = words.length > 1;
  const LABEL = ['', 'كل الكلمات متفرقة', 'كل الكلمات متقاربة', 'العبارة متصلة'];
  let totalHits = 0;
  for (const ep of (ARCHIVES[arc] || [])) {
    let hits = 0, tier = 0, firstMatchSec = -1, near = 0;
    const phraseSnips = [], nearSnips = [], seen = new Set(words.length ? [] : null);
    const segs = ep.segments;
    for (let k = 0; k < segs.length; k++) {
      const seg = segs[k];
      let c = 0;
      if (smartMode) { if (seg.txtNorm.includes(normQ)) c = seg.txtNorm.split(normQ).length - 1; }
      else if (seg.txt.includes(query)) c = seg.txt.split(query).length - 1;
      if (c) {
        hits += c; tier = 3;
        if (firstMatchSec < 0) firstMatchSec = seg.sec;
        if (phraseSnips.length < 3) phraseSnips.push({ ts: fmtSec(seg.sec), sec: seg.sec, text: seg.txt.substring(0, 200) });
      } else if (multi) {
        const w2 = seg.txtNorm + ' ' + (segs[k + 1] ? segs[k + 1].txtNorm : '');
        if (words.every(w => w2.includes(w)) && words.some(w => seg.txtNorm.includes(w))) {
          near++;
          if (nearSnips.length < 3) nearSnips.push({ ts: fmtSec(seg.sec), sec: seg.sec, text: seg.txt.substring(0, 200) });
        }
      }
      if (multi) for (const w of words) if (seg.txtNorm.includes(w)) seen.add(w);
    }
    if (smartMode ? ep.titleNorm.includes(normQ) : ep.title.includes(query)) { hits++; tier = Math.max(tier, 3); }
    if (!tier && multi) {
      if (near) { tier = 2; hits = near; firstMatchSec = nearSnips[0].sec; }
      else if (seen.size === words.length) {
        tier = 1;
        for (const seg of segs) { if (words.some(w => seg.txtNorm.includes(w))) { hits++; if (firstMatchSec < 0) firstMatchSec = seg.sec; if (nearSnips.length < 3) nearSnips.push({ ts: fmtSec(seg.sec), sec: seg.sec, text: seg.txt.substring(0, 200) }); } }
      }
    }
    if (hits > 0 && tier) {
      totalHits += hits;
      results.push({ id: ep.id, n: ep.n, title: ep.title, date: ep.date, url: ep.url, hits, tier, match: multi ? LABEL[tier] : '',
        snippets: tier === 3 ? phraseSnips : nearSnips, firstMatchSec: Math.max(0, firstMatchSec) });
    }
  }
  // البحث الذكي: الحلقات التي فيها الكلمات متتالية أولًا، ثم المتقاربة، ثم المتفرقة؛ وفي كلٍّ الأكثر ذكرًا ثم الأحدث
  results.sort((a, b) => b.tier - a.tier || b.hits - a.hits || b.n - a.n);
  const endTime = performance.now();
  return { results: results.slice(0, 50), totalHits, totalEpisodes: results.length, searchTime: endTime - startTime };
}
"""

def rep(s, a, b, n=1):
    c = s.count(a)
    assert c == n, (c, a[:90])
    return s.replace(a, b)

def build_page(out_dir, khash, theme_css):
    s = open(os.path.join(VEN, 'index.html'), encoding='utf-8').read()
    s = rep(s, '<title>أرشيف الأكاذيب والمغالطات</title>', '<title>الحلقات المفرغة · قاعدة بيانات الكبيطي</title>')
    s = s.replace('musaylima.jpeg', '../img/logo-192.webp').replace('href="manifest.json"', 'href="../manifest.json"')
    s = rep(s, '<meta name="apple-mobile-web-app-title" content="مسيلمة">', '<meta name="apple-mobile-web-app-title" content="الكبيطي">')
    s = s.replace('alt="مسيلمة"', 'alt="الكبيطي"')
    s = rep(s, '<h1 class="password-title">أرشيف الأكاذيب والمغالطات</h1>', '<h1 class="password-title">قاعدة بيانات الكبيطي</h1>')
    s = rep(s, '<p class="password-subtitle">أدخل كلمة المرور للدخول</p>', '<p class="password-subtitle">أدخل المفتاح للدخول</p>')
    s = rep(s, '<span class="brand-title">أرشيف مسيلمة العشاب</span>', '<span class="brand-title">قاعدة بيانات الكبيطي</span>')
    s = rep(s, '<span class="brand-subtitle">أرشيف الأكاذيب والمغالطات</span>', '<span class="brand-subtitle">الحلقات المفرغة</span>')
    s = rep(s, '<h1 class="hero-title">قاعدة بيانات: حلقات مسيلمة العشاب</h1>', '<h1 class="hero-title">قاعدة بيانات: حلقات الكبيطي المفرغة</h1>')
    # التبديل بين القسمين بدل أزرار الأرشيفات الثلاثة
    sw = ('<button type="button" class="source-btn" role="radio" aria-checked="false" onclick="location.href=\'../\'">الكتب</button>\n'
          '                <button type="button" class="source-btn active" data-arc="b" role="radio" aria-checked="true" onclick="setSearchArc(\'b\')">الحلقات المفرغة</button>')
    s = re.sub(r'<button type="button" class="source-btn active" data-arc="m".*?</button>\s*<button type="button" class="source-btn" data-arc="a".*?</button>\s*<button type="button" class="source-btn" data-arc="k".*?</button>', sw, s, count=1, flags=re.S)
    s = rep(s, 'aria-label="البحث في أرشيف"', 'aria-label="قسم القاعدة"')
    tabs = ('<button type="button" class="source-tab" onclick="location.href=\'../#books\'">الكتب</button>\n'
            '          <button type="button" class="source-tab active" data-arc="b" onclick="setListArc(\'b\')">الحلقات المفرغة</button>')
    s = re.sub(r'<button type="button" class="source-tab active" data-arc="m".*?</button>\s*<button type="button" class="source-tab" data-arc="a".*?</button>\s*<button type="button" class="source-tab" data-arc="k".*?</button>', tabs, s, count=1, flags=re.S)
    s = re.sub(r'<p class="hero-subtitle">أرشيف شامل يضم جميع التفريغات النصية لحلقات مسيلمة العشاب.*?</p>\s*<p class="hero-subtitle hero-others">.*?</p>',
               '<p class="hero-subtitle">التفريغات النصية لحلقات عزيز الكبيطي الإدريسي الحسني (<span class="hero-count" data-stat="b.count">…</span> حلقة في <span class="hero-count" data-stat="b.pages">…</span> صفحة) لرصد دعاويه ومغالطاته وتناقضاته، مع تحديد التوقيت بالدقيقة والثانية. التفريغ النصي من تاريخ <span class="hero-date" data-stat="b.first">…</span> إلى تاريخ <span class="hero-date" data-stat="b.last">…</span>.</p>\n'
               '              <p class="hero-subtitle hero-others">وفي القاعدة أيضًا: <a href="../" style="color:inherit;text-decoration:underline">كتب الكبيطي الثمانية عشر</a> بنصها الكامل وأرقام صفحاتها.</p>', s, count=1, flags=re.S)
    s = s.replace('رصد الأكاذيب والمغالطات', 'رصد الدعاوى والمغالطات').replace('<span class="footer-text">أرشيف الأكاذيب والمغالطات</span>', '<span class="footer-text">قاعدة بيانات الكبيطي · الحلقات المفرغة</span>')
    s = rep(s, "const ARCS = ['m', 'a', 'k'];", "const ARCS = ['b'];")
    s = re.sub(r"const ARC_LABEL = \{[^}]*\};", "const ARC_LABEL = { b: 'الكبيطي' };", s, count=1)
    s = rep(s, "let searchArc = 'm';", "let searchArc = 'b';")
    s = rep(s, "let listArc = 'm';", "let listArc = 'b';")
    # مفاتيح التخزين الخاصة بهذا الموقع
    for a, b in [("'musaylima_search_arc'", "'kb_ep_arc'"), ("'musaylima-shards'", "'kobaiti-ep-shards'"), ("'musaylima_ext_player'", "'kb_ep_ext_player'"),
                 ("'fayed_font_size'", "'kb_ep_font_size'"), ("'fayed_search_history'", "'kb_ep_search_history'"), ("'musaylima_tv_player_v2'", "'kb_ep_tv_player'")]:
        s = rep(s, a, b)
    # الدخول: المفتاح نفسه الذي يفتح الكتب (يتذكره الجهاز للقسمين معًا)
    a = s.index('// ==================== PASSWORD PROTECTION ===================='); b = s.index('// ==================== STATE ====================')
    s = s[:a] + '''// ==================== الدخول بمفتاح قاعدة بيانات الكبيطي ====================
const KB_HASH = '%s';
async function kbHash(k) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('kubayti-db:' + k)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
function kbAuthed() { try { return localStorage.getItem('kb_auth') === KB_HASH; } catch (e) { return false; } }
function kbOpen() { document.getElementById('passwordScreen').classList.add('hidden'); document.getElementById('mainApp').style.display = ''; loadApp(); }
async function checkPassword(e) {
  e.preventDefault();
  const input = document.getElementById('passwordInput'), error = document.getElementById('passwordError');
  if (await kbHash(input.value.trim()) === KB_HASH) { try { localStorage.setItem('kb_auth', KB_HASH); } catch (x) {} kbOpen(); }
  else { error.textContent = 'المفتاح غير صحيح'; input.value = ''; }
}
async function checkAuth() {
  const u = new URL(location.href), qk = u.searchParams.get('key');
  if (qk) { u.searchParams.delete('key'); history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    if (await kbHash(qk.trim()) === KB_HASH) { try { localStorage.setItem('kb_auth', KB_HASH); } catch (x) {} } }
  if (kbAuthed()) kbOpen();
}

''' % khash + s[b:]
    # ---- السلاسل (قوائم التشغيل) في الفهرس، وشارتها في النتائج وصفحة الحلقة ----
    s = rep(s, "EPS[arc] = (info ? info.eps : []).map(([n, title, date, vid, segCount, pages]) => {\n      const ep = { id: arc + '-' + n, arc, n, title, date, url: 'https://www.youtube.com/watch?v=' + vid, segCount, pages, segments: null };",
            "EPS[arc] = (info ? info.eps : []).map(([n, title, date, vid, segCount, pages, series, si]) => {\n      const ep = { id: arc + '-' + n, arc, n, title, date, url: 'https://www.youtube.com/watch?v=' + vid, segCount, pages, series: series || '', si: si || 0, segments: null };")
    s = rep(s, "let listPage = 1;", r"""let listPage = 1;
let listSeries = 'all';   // all | مفتاح سلسلة | mixed
let SERIES = [], SERIES_MIXED = 'دروس ومجالس متفرقة';
function seriesInfo(k) { return SERIES.find(x => x.key === k); }
function seriesTag(ep) {
  const e = (ep && EP_BY_KEY.get(ep.id)) || ep; if (!e || !e.series) return '';
  const s = seriesInfo(e.series); return s ? `<span class="series-tag" title="${s.title}">${s.short} · الحصة ${e.si}</span>` : '';
}
function setListSeries(k) { listSeries = k; listPage = 1; renderList(); window.scrollTo(0, 0); }
function renderSeriesChips() {
  const el = document.getElementById('seriesChips'); if (!el) return;
  const eps = EPS[listArc] || [], mixed = eps.filter(e => !e.series).length;
  const chip = (k, label, n) => `<button type="button" class="series-chip${listSeries === k ? ' active' : ''}" onclick="setListSeries('${k}')">${label} <b>${n}</b></button>`;
  el.innerHTML = chip('all', 'كل الحلقات', eps.length) + SERIES.map(x => chip(x.key, x.short, x.count)).join('') + chip('mixed', SERIES_MIXED, mixed);
}""")
    s = rep(s, "    sortedListCache = { arc: listArc, len: EPS[listArc].length, items: EPS[listArc].slice().reverse() };",
            r"""    // السلاسل أولًا (الأحدث فالأحدث، وفي كل سلسلة الحصص بترتيبها: الأحدث فوق)، ثم الحلقات المتفرقة
    const rev = EPS[listArc].slice().reverse(), items = [];
    for (const x of SERIES) rev.filter(e => e.series === x.key).forEach(e => items.push(e));
    rev.filter(e => !e.series).forEach(e => items.push(e));
    sortedListCache = { arc: listArc, len: EPS[listArc].length, items };""")
    s = rep(s, "  let filtered = filter ? all.filter(ep => String(ep.n) === filter.replace(/^0+/, '') || normAr(ep.title).includes(nf)) : all;",
            "  renderSeriesChips();\n  const pool = listSeries === 'all' ? all : all.filter(ep => listSeries === 'mixed' ? !ep.series : ep.series === listSeries);\n  let filtered = filter ? pool.filter(ep => String(ep.n) === filter.replace(/^0+/, '') || normAr(ep.title).includes(nf)) : pool;")
    s = rep(s, "  document.getElementById('listContainer').innerHTML = pageItems.map(ep => `",
            "  let lastGrp = null;\n  const grpHead = ep => { const g = ep.series || 'mixed'; if (g === lastGrp) return ''; lastGrp = g; const x = seriesInfo(ep.series); const n = x ? x.count : (EPS[listArc] || []).filter(e => !e.series).length; return `<div class=\"series-head\"><span>${x ? 'سلسلة: ' + x.title : SERIES_MIXED}</span><b>${n}</b></div>`; };\n  document.getElementById('listContainer').innerHTML = pageItems.map(ep => grpHead(ep) + `")
    s = rep(s, "        <p class=\"directory-item-meta\">📅 ${ep.date} <span class=\"seg-n\">· ${ep.segCount} مقطع</span></p>",
            "        <p class=\"directory-item-meta\">📅 ${ep.date} ${seriesTag(ep)} <span class=\"seg-n\">· ${ep.segCount} مقطع</span></p>")
    assert s.count('<h3 class="episode-title">${ep.title}</h3>') == 2
    s = s.replace('<h3 class="episode-title">${ep.title}</h3>', '<h3 class="episode-title">${ep.title}</h3>${(seriesTag(ep) || ep.match) ? `<div class="ep-tags">${seriesTag(ep)}${ep.match ? `<span class="match-tag t${ep.tier}">${ep.match}</span>` : \'\'}</div>` : \'\'}')
    s = rep(s, "              <span class=\"meta-badge meta-date\">${ep.date}</span>", "              <span class=\"meta-badge meta-date\">${ep.date}</span>${seriesTag(ep)}")
    s = rep(s, '            <input type="text" id="listFilter" placeholder="ابحث برقم أو عنوان الحلقة..." oninput="listPage=1; renderList()">\n          </div>\n        </div>',
            '            <input type="text" id="listFilter" placeholder="ابحث برقم أو عنوان الحلقة..." oninput="listPage=1; renderList()">\n          </div>\n        </div>\n        <div class="series-chips" id="seriesChips" role="tablist" aria-label="قوائم الحلقات"></div>')
    # قراءة السلاسل من الفهرس
    s = rep(s, "function buildEpisodes(cat) {\n  EP_BY_KEY.clear();", "function buildEpisodes(cat) {\n  EP_BY_KEY.clear();\n  if (cat.series) { SERIES = cat.series; SERIES_MIXED = cat.mixed || SERIES_MIXED; }")
    # إبراز كل كلمات البحث (العبارة أولًا ثم الكلمات) في البحث الذكي
    s = s.replace("const smartRegex = smartModeEnabled ? buildSmartRegex(q) : null;", "const smartRegex = smartModeEnabled ? buildSmartRegexMulti(q) : null;")
    s = rep(s, "function toggleSmartMode() {", r"""function buildSmartRegexMulti(q) {
  const parts = [q, ...normAr(q).split(/\s+/).filter(w => w.length >= 2)];
  const src = [...new Set(parts)].map(p => { const r = buildSmartRegex(p); return r ? r.source.slice(1, -1) : null; }).filter(Boolean);
  return src.length ? new RegExp('(' + src.join('|') + ')', 'gi') : null;
}

function toggleSmartMode() {""")
    css = """
.series-chips { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 0 6px; }
.series-chip { border: 1px solid var(--border); background: var(--bg-white); color: var(--text-primary); font-family: inherit; font-weight: 600; font-size: 13.5px; padding: 7px 14px; border-radius: 100px; cursor: pointer; }
.series-chip b { font-weight: 700; color: var(--text-muted); margin-inline-start: 4px; font-variant-numeric: tabular-nums; }
.series-chip.active { background: var(--forest, #172B26); color: var(--gold, #C9A961); border-color: var(--forest, #172B26); }
.series-chip.active b { color: inherit; }
.series-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin: 16px 2px 8px; padding: 9px 14px; border-radius: 12px; background: var(--gold-soft, rgba(201,169,97,.15)); color: var(--text-primary); font-weight: 700; font-size: 14px; border-inline-start: 4px solid var(--gold, #C9A961); }
.series-head b { background: var(--bg-white); border-radius: 100px; padding: 1px 10px; font-size: 13px; }
.ep-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.ep-tags .series-tag, .ep-tags .match-tag { margin: 0; }
.series-tag { display: inline-block; font-size: 12px; font-weight: 700; padding: 2px 9px; border-radius: 100px; background: var(--gold-soft, rgba(201,169,97,.15)); color: var(--text-primary); border: 1px solid var(--gold, #C9A961); margin-inline-start: 6px; white-space: nowrap; }
.match-tag { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 2px 9px; border-radius: 100px; background: var(--bg-subtle, #f3f2ee); color: var(--text-secondary); border: 1px solid var(--border); margin-inline-start: 6px; }
.match-tag.t3 { background: var(--gold-soft, rgba(201,169,97,.15)); color: var(--text-primary); border-color: var(--gold, #C9A961); }
"""
    s = rep(s, '</head>', '<style>' + css + '</style>\n</head>')

    # التصميمات العشرة لموقع الكبيطي (المختار في إعدادات الكتب يطبق هنا أيضًا)
    s = rep(s, '</head>', '<style>\n' + theme_css + '\n</style>\n<script>try{const p=JSON.parse(localStorage.getItem("kb_prefs_v1")||"{}");if(p.theme&&p.theme!=="emerald")document.documentElement.setAttribute("data-theme",p.theme);if(["night","charcoal"].includes(p.theme))document.documentElement.setAttribute("data-dark","");}catch(e){}</script>\n</head>')
    assert 'مسيلمة' not in re.sub(r'<!--.*?-->|//[^\n]*', '', s, flags=re.S).replace('kobaiti', ''), [m.start() for m in re.finditer('مسيلمة', s)][:5]
    os.makedirs(out_dir, exist_ok=True)
    open(os.path.join(out_dir, 'index.html'), 'w', encoding='utf-8').write(s)
    wk = open(os.path.join(VEN, 'search-worker.js'), encoding='utf-8').read()
    a = wk.index('function performSearch(')
    wk = wk[:a] + SMART_WORKER
    open(os.path.join(out_dir, 'search-worker.js'), 'w', encoding='utf-8').write(wk)
    w = open(os.path.join(VEN, 'sw.js'), encoding='utf-8').read()
    w = re.sub(r"const STATIC_ASSETS = \[.*?\];", "const STATIC_ASSETS = ['./search-worker.js'];", w, count=1, flags=re.S)
    w = w.replace("'musaylima-v", "'kobaiti-ep-v").replace("'musaylima-catalog-v", "'kobaiti-ep-catalog-v")
    open(os.path.join(out_dir, 'sw.js'), 'w', encoding='utf-8').write(w)

if __name__ == '__main__':
    import hashlib as H
    key = os.environ.get('ACCESS_KEY', '').strip()
    if not key: sys.exit('ACCESS_KEY غير موجود')
    out = os.path.join(R, '_site', 'episodes')
    shutil.rmtree(out, ignore_errors=True)
    info = build_data(out)
    css = open(os.path.join(R, 'src', 'site_extra.css'), encoding='utf-8').read()
    theme_css = '\n'.join(l for l in css.split('\n')[:40] if l.startswith('html[data-theme'))
    build_page(out, H.sha256(('kubayti-db:' + key).encode()).hexdigest(), theme_css)
    print('الحلقات:', info['count'], 'حلقة،', info['pages'], 'صفحة،', info['first'], '←', info['last'])
