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
    t = re.sub(r'\s*(?:ـ|-|–|\.\.|،|,)?\s*(?:مع\s+|تحت\s+إشراف\s+|بإشراف\s+)?(?:ل?فضيلة\s+)?(?:(?:ال|لل|ل)?شيخ\s+)?(?:الدكتور\s+|د\s*\.?\s*)?عزيز\s+(?:إدريسي\s+)?الكبيطي(?:\s+(?:ال)?إد?ريسي)?(?:\s+الحسني)?(?:\s+حفظه\s+الله)?\s*ـ?\s*$', '', t)
    if t != t0: t = re.sub(r'\s+(?:ال)?شيخ\s*$', '', t.strip(' .-–،'))   # «… الشيخ، د. عزيز الكبيطي»
    t = re.sub(r'\s+(?:تحت\s+إشراف|بإشراف)\s*$', '', t)
    t = re.sub(r'\s*(?:مع\s+)?(?:ل?فضيلة\s+)?(?:ال)?شيخ\s+(?:د\.?\s*)?عزيز(?:\s+\S{1,2})?\s*$', '', t)   # عنوان مقطوع: «… مع فضيلة الشيخ عزيز»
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
    last = {}
    for e in eps:
        if e['series']: last[e['series']] = max(last.get(e['series'], ''), dk(e['d']))
    series = [{'key': s['key'], 'title': s['title'], 'short': s['short'], 'count': cnt.get(s['key'], 0)} for s in SER['series'] if cnt.get(s['key'])]
    series.sort(key=lambda x: last.get(x['key'], ''), reverse=True)   # السلسلة الأحدث أولًا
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

SMART_WORKER = r"""function performSearch(query, smartMode, arc, opts) {
  opts = opts || {};
  if (!query || query.length < 2) return { results: [], totalHits: 0, totalEpisodes: 0, searchTime: 0 };
  const startTime = performance.now();
  const mode = opts.mode || 'smart', sort = opts.sort || 'rel', titlesOnly = !!opts.titles;
  const yFrom = +opts.yFrom || 0, yTo = +opts.yTo || 9999;
  const Q = (smartMode ? normAr(query) : query).replace(/\s+/g, ' ').trim();
  let W = [...new Set(Q.split(' ').filter(w => w.length >= 2))]; if (!W.length) W = [Q];
  const multi = W.length > 1;
  const LABEL = ['بعض الكلمات', 'كل الكلمات متفرقة', 'كل الكلمات متقاربة', 'العبارة متصلة'];
  const cnt = (t, w) => (t.length && t.includes(w)) ? t.split(w).length - 1 : 0;
  const snip = seg => ({ ts: fmtSec(seg.sec), sec: seg.sec, text: seg.txt.substring(0, 200) });
  const results = []; let totalHits = 0;
  for (const ep of (ARCHIVES[arc] || [])) {
    const y = +String(ep.date).slice(-4); if (y < yFrom || y > yTo) continue;
    const TT = smartMode ? ep.titleNorm : ep.title;
    const tPhrase = cnt(TT, Q) > 0, tAll = W.every(w => TT.includes(w)), tAny = W.some(w => TT.includes(w));
    let tier = -1, hits = 0, firstMatchSec = -1;
    const P = [], N = [], A = [];   // مقاطع: العبارة متصلة / كل الكلمات متقاربة / بعض الكلمات
    if (titlesOnly) {
      if (tPhrase) tier = 3; else if (multi && tAll && mode !== 'phrase') tier = 1; else if (tAny && (mode === 'any' || (mode === 'smart' && !multi))) tier = 0;
      if (tier >= 0) hits = 1;
    } else {
      const segs = ep.segments, seen = new Set();
      let phraseHits = 0, nearN = 0, anyHits = 0;
      for (let k = 0; k < segs.length; k++) {
        const seg = segs[k], T = smartMode ? seg.txtNorm : seg.txt;
        const c = cnt(T, Q);
        if (c) { phraseHits += c; P.push(seg); }
        let wc = 0; for (const w of W) { const x = cnt(T, w); if (x) { wc += x; seen.add(w); } }
        anyHits += wc;
        if (!c && multi && wc) {
          const nx = segs[k + 1] ? (smartMode ? segs[k + 1].txtNorm : segs[k + 1].txt) : '';
          if (W.every(w => (T + ' ' + nx).includes(w))) { nearN++; N.push(seg); } else A.push(seg);
        } else if (!c && wc) A.push(seg);
      }
      if (tPhrase) phraseHits++;
      const allSeen = seen.size === W.length || tAll;
      if (mode === 'phrase') { if (phraseHits) { tier = 3; hits = phraseHits; } }
      else if (mode === 'any') { if (anyHits || tAny) { tier = phraseHits ? 3 : nearN ? 2 : allSeen ? 1 : 0; hits = anyHits + (tAny ? 1 : 0); } }
      else if (mode === 'all') { if (allSeen && (anyHits || tAll)) { tier = phraseHits ? 3 : nearN ? 2 : 1; hits = anyHits + (tAll ? 1 : 0); } }
      else {   // البحث الذكي
        if (phraseHits) { tier = 3; hits = phraseHits; }
        else if (multi && nearN) { tier = 2; hits = nearN; }
        else if (multi && allSeen) { tier = 1; hits = anyHits; }
      }
    }
    if (tier < 0 || hits <= 0) continue;
    const pick = (tier === 3 ? P.concat(N, A) : tier === 2 ? N.concat(A) : A.concat(N)).slice(0, 3);
    if (mode === 'phrase') pick.splice(0, 3, ...P.slice(0, 3));
    const snippets = pick.map(snip);
    firstMatchSec = snippets.length ? snippets[0].sec : 0;
    totalHits += hits;
    results.push({ id: ep.id, n: ep.n, title: ep.title, date: ep.date, url: ep.url, hits, tier, match: multi ? LABEL[tier] : '', snippets, firstMatchSec: Math.max(0, firstMatchSec) });
  }
  // الترتيب: الأنسب (المتصلة أولًا ثم المتقاربة ثم المتفرقة، وفي كلٍّ الأكثر ذكرًا ثم الأحدث) أو الأحدث أو الأقدم
  if (sort === 'new') results.sort((a, b) => b.n - a.n);
  else if (sort === 'old') results.sort((a, b) => a.n - b.n);
  else results.sort((a, b) => b.tier - a.tier || b.hits - a.hits || b.n - a.n);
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
               '<p class="hero-subtitle">تفريغات نصية لأهم سلاسل دروس الدجال الكبيطي وحلقاته المنشورة، وشروحه لكتبه، لرصد دعاويه ومغالطاته وتناقضاته، مع تحديد التوقيت بالدقيقة والثانية، من <span class="hero-date" data-stat="b.first">…</span> إلى <span class="hero-date" data-stat="b.last">…</span>.</p>\n'
               '              <p class="hero-subtitle hero-others">وفي القاعدة أيضًا: <a href="../" style="color:inherit;text-decoration:underline">كتب الدجال الكبيطي</a> بنصها الكامل وأرقام صفحاتها.</p>\n'
               '              <p class="hero-subtitle hero-others nav-note">التنقل بين الكتب والتفريغات بزرَّي «الكتب | الحلقات المفرغة» تحت مربع البحث، والبحث يكون في القسم المحدد منهما.</p>', s, count=1, flags=re.S)
    s = s.replace('رصد الأكاذيب والمغالطات', 'رصد الدعاوى والمغالطات').replace('<span class="footer-text">أرشيف الأكاذيب والمغالطات</span>', '<span class="footer-text">قاعدة بيانات الكبيطي · الحلقات المفرغة</span>')
    # ---- البحث المتقدم: زر يفتح خيارات البحث، والبحث الذكي هو الافتراضي ----
    s = rep(s, '''                البحث الذكي (الهمزات والتاءات)
              </button>
            </div>''', '''                البحث الذكي (الهمزات والتاءات)
              </button>
              <button type="button" id="advBtn" class="search-mode-btn" onclick="toggleAdv()" aria-expanded="false" aria-controls="advPanel">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
                البحث المتقدم<span class="adv-dot" id="advDot" hidden></span>
              </button>
            </div>
            <div class="adv-panel" id="advPanel" hidden>
              <div class="adv-row"><span class="adv-label">نوع البحث</span><div class="adv-seg" data-k="mode">
                <button type="button" data-v="smart">ذكي</button><button type="button" data-v="phrase">عبارة</button><button type="button" data-v="all">كل الكلمات</button><button type="button" data-v="any">أي كلمة</button></div></div>
              <div class="adv-row"><span class="adv-label">الترتيب</span><div class="adv-seg" data-k="sort">
                <button type="button" data-v="rel">الأنسب</button><button type="button" data-v="new">الأحدث</button><button type="button" data-v="old">الأقدم</button></div></div>
              <div class="adv-row"><span class="adv-label">البحث في</span><div class="adv-seg" data-k="titles">
                <button type="button" data-v="0">النص والعناوين</button><button type="button" data-v="1">العناوين فقط</button></div></div>
              <div class="adv-row"><span class="adv-label">السنوات</span><div class="adv-years">من <select id="advYFrom" onchange="setAdv('yFrom', this.value)"></select> إلى <select id="advYTo" onchange="setAdv('yTo', this.value)"></select></div></div>
              <div class="adv-foot"><p class="adv-note">«ذكي» بلا إعدادات: الحلقات التي فيها كلماتك متتالية أولًا، ثم المتقاربة، ثم المتفرقة.</p><button type="button" class="adv-reset" onclick="resetAdv()">الإعدادات الافتراضية</button></div>
            </div>''')
    s = rep(s, "      data: { query: q, smartMode: smartModeEnabled, arc } ", "      data: { query: q, smartMode: smartModeEnabled, arc, opts: advOpts() } ")
    s = rep(s, "function toggleSmartMode() {", r'''const ADV_DEF = { mode: 'smart', sort: 'rel', titles: '0', yFrom: '', yTo: '' };
let ADV = (() => { try { return Object.assign({}, ADV_DEF, JSON.parse(localStorage.getItem('kb_ep_adv') || '{}')); } catch (e) { return Object.assign({}, ADV_DEF); } })();
function advOpts() { return { mode: ADV.mode, sort: ADV.sort, titles: ADV.titles === '1', yFrom: ADV.yFrom, yTo: ADV.yTo }; }
function renderAdv() {
  document.querySelectorAll('.adv-seg').forEach(g => g.querySelectorAll('button').forEach(b => { b.classList.toggle('active', String(ADV[g.dataset.k]) === b.dataset.v); b.onclick = () => setAdv(g.dataset.k, b.dataset.v); }));
  const ys = [...new Set((EPS[searchArc] || []).map(e => String(e.date).slice(-4)))].sort();
  const opt = (lbl, v) => `<option value="">${lbl}</option>` + ys.map(y => `<option${y === v ? ' selected' : ''}>${y}</option>`).join('');
  const f = document.getElementById('advYFrom'), t = document.getElementById('advYTo');
  if (f) f.innerHTML = opt('الأقدم', ADV.yFrom); if (t) t.innerHTML = opt('الأحدث', ADV.yTo);
  const changed = Object.keys(ADV_DEF).some(k => String(ADV[k]) !== String(ADV_DEF[k]));
  const d = document.getElementById('advDot'); if (d) d.hidden = !changed;
}
function toggleAdv() { const p = document.getElementById('advPanel'), b = document.getElementById('advBtn'); p.hidden = !p.hidden; b.classList.toggle('active', !p.hidden); b.setAttribute('aria-expanded', String(!p.hidden)); renderAdv(); }
function rerunSearch() { const q = document.getElementById('mainSearch').value.trim(); if (q.length >= 2 && document.getElementById('resultsSummary').classList.contains('active')) doSearch(true); }
function setAdv(k, v) { ADV[k] = v; try { localStorage.setItem('kb_ep_adv', JSON.stringify(ADV)); } catch (e) {} renderAdv(); rerunSearch(); }
function resetAdv() { ADV = Object.assign({}, ADV_DEF); try { localStorage.removeItem('kb_ep_adv'); } catch (e) {} renderAdv(); rerunSearch(); }

function toggleSmartMode() {''')
    # لا أعداد للحلقات في الفهرس
    s = rep(s, "  document.getElementById('listCount').textContent = `(${filtered.length.toLocaleString('en-US')} حلقة)`;", "  document.getElementById('listCount').textContent = '';")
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
function seriesInline(ep) {   // في شريط الفيديو: مع العنوان في سطره، لا في سطر مستقل
  const e = (ep && EP_BY_KEY.get(ep.id)) || ep; const s = e && e.series ? seriesInfo(e.series) : null;
  if (!s || normAr(e.title).includes(normAr(s.short))) return '';   // اسم السلسلة في العنوان أصلًا
  return ` <span class="vt-series">· ${s.short} – الحصة ${e.si}</span>`;
}
function setListSeries(k) { listSeries = k; listPage = 1; renderList(); window.scrollTo(0, 0); }
function renderSeriesChips() {
  const el = document.getElementById('seriesChips'); if (!el) return;
  const eps = EPS[listArc] || [], mixed = eps.filter(e => !e.series).length;
  const chip = (k, label) => `<button type="button" class="series-chip${listSeries === k ? ' active' : ''}" onclick="setListSeries('${k}')">${label}</button>`;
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
            "  let lastGrp = null;\n  const grpHead = ep => { const g = ep.series || 'mixed'; if (g === lastGrp) return ''; lastGrp = g; const x = seriesInfo(ep.series); const n = x ? x.count : (EPS[listArc] || []).filter(e => !e.series).length; return `<div class=\"series-head\"><span>${x ? 'سلسلة: ' + x.title : SERIES_MIXED}</span></div>`; };\n  document.getElementById('listContainer').innerHTML = pageItems.map(ep => grpHead(ep) + `")
    s = rep(s, "        <p class=\"directory-item-meta\">📅 ${ep.date} <span class=\"seg-n\">· ${ep.segCount} مقطع</span></p>",
            "        <p class=\"directory-item-meta\">📅 ${ep.date} ${seriesTag(ep)} <span class=\"seg-n\">· ${ep.segCount} مقطع</span></p>")
    assert s.count('<h3 class="episode-title">${ep.title}</h3>') == 2
    s = s.replace('<h3 class="episode-title">${ep.title}</h3>', '<h3 class="episode-title">${ep.title}</h3>${(seriesTag(ep) || ep.match) ? `<div class="ep-tags">${seriesTag(ep)}${ep.match ? `<span class="match-tag t${ep.tier}">${ep.match}</span>` : \'\'}</div>` : \'\'}')
    s = rep(s, '            <h1 class="video-title">${ep.title}</h1>', '            <h1 class="video-title">${ep.title}${seriesInline(ep)}</h1>')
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
:root { --fs-title: 1; }   /* عناوين الحلقات ثابتة: لا تكبر مع تكبير خط التفريغ */
.vt-series { font-size: .78em; font-weight: 600; opacity: .85; }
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
.adv-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #e0583f; margin-inline-start: 4px; vertical-align: middle; }
.adv-panel { margin: 14px auto 0; max-width: 640px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.18); border-radius: 16px; padding: 12px 14px; text-align: start; }
.adv-panel[hidden] { display: none; }
.adv-dot[hidden] { display: none !important; }
.adv-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 6px 0; }
.adv-label { min-width: 76px; color: rgba(255,255,255,.8); font-size: 13px; font-weight: 600; }
.adv-seg { display: flex; flex-wrap: wrap; gap: 6px; }
.adv-seg button { border: 1px solid rgba(255,255,255,.25); background: transparent; color: #fff; font-family: inherit; font-size: 13px; font-weight: 600; padding: 6px 12px; border-radius: 100px; cursor: pointer; }
.adv-seg button.active { background: var(--gold, #C9A961); border-color: var(--gold, #C9A961); color: var(--forest, #172B26); }
.adv-years { color: rgba(255,255,255,.85); font-size: 13px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.adv-years select { font-family: inherit; font-size: 13px; padding: 5px 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,.3); background: rgba(0,0,0,.15); color: #fff; }
.adv-years select option { color: #000; }
.adv-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; border-top: 1px solid rgba(255,255,255,.12); margin-top: 6px; padding-top: 8px; }
.adv-note { margin: 0; color: rgba(255,255,255,.7); font-size: 12px; line-height: 1.6; flex: 1; min-width: 200px; }
.adv-reset { border: 0; background: transparent; color: var(--gold, #C9A961); font-family: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; text-decoration: underline; }
.nav-note { font-size: 13px !important; opacity: .85; }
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
    wk = rep(wk, "performSearch(data.query, data.smartMode, data.arc || 'm')", "performSearch(data.query, data.smartMode, data.arc || 'm', data.opts)")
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
