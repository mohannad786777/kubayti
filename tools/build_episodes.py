"""قسم «الحلقات المفرغة» في موقع قاعدة بيانات الكبيطي.
يأخذ واجهة موقع مسيلمة كما هي (vendor/musaylima: الفيديو والتوقيت والخط والبحث والترتيب)
ويكيّفها للكبيطي، ويبني بياناتها من episodes_txt/*.txt بالتنسيق نفسه.
المخرجات: _site/episodes/ (الصفحة + data/) و src/episodes.json.txt (لخادم MCP)."""
import os, re, json, gzip, glob, hashlib, shutil, sys
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC, VEN = os.path.join(R, 'episodes_txt'), os.path.join(R, 'vendor', 'musaylima')
ARC, WORDS_PER_PAGE = 'b', 300
TS = re.compile(r'^\[(\d{1,2}):(\d{2}):(\d{2})\]\s*(.*)$')
NOISE = re.compile(r'\s*\[(?:موسيقى|تصفيق|ضحك|Music|music)\]\s*')
ORD = {'الأولى': 1, 'الثانية': 2, 'الثالثة': 3, 'الرابعة': 4, 'الخامسة': 5, 'السادسة': 6, 'السابعة': 7, 'الثامنة': 8,
       'التاسعة': 9, 'العاشرة': 10, 'الحادية عشرة': 11, 'الثانية عشرة': 12, 'الثالثة عشرة': 13, 'الأخيرة': 999}

def clean_title(t):
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'\s*(?:\.\.|-|–|،|,)?\s*(?:مع\s+)?(?:فضيلة\s+)?(?:(?:ال|لل|ل)?شيخ\s+)?(?:الدكتور|د\s*\.?)\s*عزيز\s+الكبيطي(?:\s+الإدريسي)?(?:\s+الحسني)?\s*$', '', t)
    t = re.sub(r'\s+(?:لل)?شيخ\s*$', '', t)
    return t.strip(' .-–،') or t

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
    d = meta['التاريخ']; assert re.match(r'^\d{2}-\d{2}-\d{4}$', d), path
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
    cat_eps, pages_t, words_t, segs_t = [], 0, 0, 0
    for i, e in enumerate(eps, 1):
        w = sum(len(t.split()) for _, t in e['s']); p = max(1, -(-w // WORDS_PER_PAGE))
        pages_t += p; words_t += w; segs_t += len(e['s'])
        cat_eps.append([i, e['t'], e['d'], e['v'], len(e['s']), p])
    blob = json.dumps({'arc': ARC, 'eps': [{'n': i, 's': e['s']} for i, e in enumerate(eps, 1)]}, ensure_ascii=False, separators=(',', ':')).encode()
    gz = gzip.compress(blob, 9, mtime=0)
    name = '%s-01.%s.json.gz' % (ARC, hashlib.sha1(gz).hexdigest()[:8])
    open(os.path.join(data, name), 'wb').write(gz)
    cat = {'archives': {ARC: {'label': 'الكبيطي', 'name': 'عزيز الكبيطي', 'count': len(eps), 'pages': pages_t, 'words': words_t,
                              'segments': segs_t, 'first': eps[0]['d'], 'last': eps[-1]['d'],
                              'shards': [{'f': name, 'from': 1, 'to': len(eps), 'bytes': len(gz)}], 'eps': cat_eps}},
           'wordsPerPage': WORDS_PER_PAGE}
    ver = hashlib.sha1(json.dumps(cat, ensure_ascii=False).encode()).hexdigest()[:10]; cat['version'] = ver
    json.dump(cat, open(os.path.join(data, 'catalog.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'version': ver, ARC: {'count': len(eps), 'pages': pages_t}}, open(os.path.join(out_dir, 'version.json'), 'w'), ensure_ascii=False)
    # لخادم MCP
    mcp = {'version': ver, 'eps': [{'n': i, 't': e['t'], 'd': e['d'], 'v': e['v'], 's': e['s']} for i, e in enumerate(eps, 1)]}
    open(os.path.join(R, 'src', 'episodes.json.txt'), 'w', encoding='utf-8').write(json.dumps(mcp, ensure_ascii=False, separators=(',', ':')))
    return cat['archives'][ARC]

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
    # التصميمات العشرة لموقع الكبيطي (المختار في إعدادات الكتب يطبق هنا أيضًا)
    s = rep(s, '</head>', '<style>\n' + theme_css + '\n</style>\n<script>try{const p=JSON.parse(localStorage.getItem("kb_prefs_v1")||"{}");if(p.theme&&p.theme!=="emerald")document.documentElement.setAttribute("data-theme",p.theme);if(["night","charcoal"].includes(p.theme))document.documentElement.setAttribute("data-dark","");}catch(e){}</script>\n</head>')
    assert 'مسيلمة' not in re.sub(r'<!--.*?-->|//[^\n]*', '', s, flags=re.S).replace('kobaiti', ''), [m.start() for m in re.finditer('مسيلمة', s)][:5]
    os.makedirs(out_dir, exist_ok=True)
    open(os.path.join(out_dir, 'index.html'), 'w', encoding='utf-8').write(s)
    shutil.copy(os.path.join(VEN, 'search-worker.js'), out_dir)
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
