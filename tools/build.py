"""يجمع صفحة الموقع وصفحة الدخول في src/gen/ (تصميم أرشيف مسيلمة + إضافات الكبيطي)."""
import os, re, json
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
S = lambda p: open(os.path.join(R, 'src', p), encoding='utf-8').read()
os.makedirs(os.path.join(R, 'src', 'gen'), exist_ok=True)
ver = json.loads(S('data.json.txt'))['version']
search_js = re.sub(r'^export\s+', '', S('search.js'), flags=re.M)
app_js = S('site_app.js').replace('__DATA_VERSION__', ver)
css = S('site_base.css') + '\n' + S('site_extra.css')
head = f'''<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>قاعدة بيانات الكبيطي</title>
<link rel="icon" type="image/webp" href="/img/logo-96.webp">
<link rel="manifest" href="/manifest.json">
<meta name="theme-color" content="#172B26">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="الكبيطي">
<link rel="apple-touch-icon" href="/img/logo-180.jpg">
<link rel="preload" href="/data.json?v={ver}" as="fetch" crossorigin="use-credentials">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap" rel="stylesheet">
<style>
{css}
</style>
'''
app = head + '</head>\n<body>\n' + S('site_body.html') + '\n<script>\n' + search_js + '\n' + app_js + '\n</script>\n</body>\n</html>\n'
# حذف شاشة كلمة المرور القديمة (الدخول هنا بالمفتاح من الخادم)
open(os.path.join(R, 'src', 'gen', 'app.html'), 'w', encoding='utf-8').write(app)
login = head.replace('<link rel="preload" href="/data.json?v=' + ver + '" as="fetch" crossorigin="use-credentials">\n', '') + '''</head>
<body>
<div class="password-screen">
  <div class="password-container">
    <div class="password-logo"><img src="/img/logo-192.webp" alt="الكبيطي" class="password-logo-img" width="80" height="80"></div>
    <h1 class="password-title">قاعدة بيانات الكبيطي</h1>
    <p class="password-subtitle">أدخل المفتاح للدخول</p>
    <form method="post" action="/login" class="password-form">
      <input type="password" name="key" class="password-input" placeholder="المفتاح" autocomplete="current-password" autofocus required>
      <button type="submit" class="password-btn">دخول</button>
    </form>
    <!--ERR-->
  </div>
</div>
<script>try{const p=JSON.parse(localStorage.getItem('kb_prefs_v1')||'{}');if(p.theme&&p.theme!=='emerald')document.documentElement.setAttribute('data-theme',p.theme);}catch(e){}</script>
</body>
</html>
'''
open(os.path.join(R, 'src', 'gen', 'login.html'), 'w', encoding='utf-8').write(login)
print('app.html', round(len(app.encode()) / 1024), 'KB · version', ver)
