"""يبني نسخة ثابتة من موقع قاعدة بيانات الكبيطي لـ GitHub Pages في المجلد _site/.
كلمة الدخول = ACCESS_KEY (من أسرار المستودع)، ولا يُكتب في الصفحة إلا بصمتها (SHA-256)."""
import os, re, json, shutil, hashlib, sys, subprocess
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
key = os.environ.get('ACCESS_KEY', '').strip()
if not key:
    sys.exit('ACCESS_KEY غير موجود في أسرار المستودع: أضفه ثم أعد التشغيل')
subprocess.run([sys.executable, os.path.join(R, 'tools', 'build.py')], check=True)
out = os.path.join(R, '_site'); shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
app = open(os.path.join(R, 'src', 'gen', 'app.html'), encoding='utf-8').read()
raw = open(os.path.join(R, 'src', 'data.json.txt'), 'rb').read()
khash = hashlib.sha256(('kubayti-db:' + key).encode()).hexdigest()

app = app.replace('"/img/', '"img/').replace(' /img/', ' img/').replace('href="/manifest.json"', 'href="manifest.json"')
app = app.replace('<link rel="preload" href="/data.json', '<link rel="preload" href="data.json').replace('crossorigin="use-credentials"', 'crossorigin="anonymous"')
app = app.replace("fetch('/data.json?v=' + DATA_VERSION, { credentials: 'same-origin' })", "fetch('data.json?v=' + DATA_VERSION)")
app = app.replace("if (r.status === 401) { location.href = '/login'; return; }", '')
app = app.replace("+r.headers.get('X-Raw-Length') || 0", "+r.headers.get('X-Raw-Length') || %d" % len(raw))
app = app.replace("onclick=\"location.href='/logout'\"", 'onclick="kbLogout()"')
assert '/data.json' not in app and "'/logout'" not in app and '"/img/' not in app

gate_html = '''<div class="password-screen" id="kbGate" style="position:fixed;inset:0;z-index:100000;display:none">
  <div class="password-container">
    <div class="password-logo"><img src="img/logo-192.webp" alt="الكبيطي" class="password-logo-img" width="80" height="80"></div>
    <h1 class="password-title">قاعدة بيانات الكبيطي</h1>
    <p class="password-subtitle">أدخل المفتاح للدخول</p>
    <form class="password-form" id="kbGateForm">
      <input type="password" id="kbGateKey" class="password-input" placeholder="المفتاح" autocomplete="current-password" required>
      <button type="submit" class="password-btn">دخول</button>
    </form>
    <p id="kbGateErr" style="color:#DC2626;font-weight:600;margin-top:12px;display:none">المفتاح غير صحيح</p>
  </div>
</div>
'''
gate_js = '''
// ---------- الدخول بالمفتاح (نسخة GitHub Pages) ----------
const KB_HASH = '%s';
async function kbHash(k) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('kubayti-db:' + k)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
function kbLogout() { try { localStorage.removeItem('kb_auth'); } catch (e) {} location.reload(); }
async function kbGate() {
  let saved = ''; try { saved = localStorage.getItem('kb_auth') || ''; } catch (e) {}
  if (saved === KB_HASH) return;
  const u = new URL(location.href), qk = u.searchParams.get('key');
  if (qk) { u.searchParams.delete('key'); history.replaceState({}, '', u.pathname + u.search + u.hash);
    if (await kbHash(qk.trim()) === KB_HASH) { try { localStorage.setItem('kb_auth', KB_HASH); } catch (e) {} return; } }
  const g = $('kbGate'); g.style.display = ''; setTimeout(() => $('kbGateKey').focus(), 50);
  await new Promise(res => { $('kbGateForm').onsubmit = async ev => { ev.preventDefault();
    if (await kbHash($('kbGateKey').value.trim()) === KB_HASH) { try { localStorage.setItem('kb_auth', KB_HASH); } catch (e) {} g.style.display = 'none'; res(); }
    else { $('kbGateErr').style.display = ''; $('kbGateKey').select(); } }; });
}
''' % khash
app = app.replace('<body>\n', '<body>\n' + gate_html, 1)
assert app.count('loadData().then(() => {') == 1
app = app.replace('loadData().then(() => {', 'kbGate().then(loadData).then(() => {')
app = app.replace('// ---------- البدء ----------', gate_js + '\n// ---------- البدء ----------')
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(app)
open(os.path.join(out, 'data.json'), 'wb').write(raw)
shutil.copytree(os.path.join(R, 'public', 'img'), os.path.join(out, 'img'))
json.dump({'name': 'قاعدة بيانات الكبيطي', 'short_name': 'الكبيطي', 'dir': 'rtl', 'lang': 'ar', 'start_url': './', 'display': 'standalone',
           'background_color': '#F8F7F3', 'theme_color': '#172B26',
           'icons': [{'src': 'img/logo-192.webp', 'sizes': '192x192', 'type': 'image/webp'}, {'src': 'img/logo-512.webp', 'sizes': '512x512', 'type': 'image/webp'}]},
          open(os.path.join(out, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False)
open(os.path.join(out, 'robots.txt'), 'w').write('User-agent: *\nDisallow: /\n')
open(os.path.join(out, '.nojekyll'), 'w').write('')
print('_site جاهز:', sorted(os.listdir(out)), round(len(app.encode()) / 1024), 'KB')
