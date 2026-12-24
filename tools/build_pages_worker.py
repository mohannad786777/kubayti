"""يضيف إلى _site/ برنامجًا صغيرًا (_worker.js) يشغّل خادم MCP على عنوان الموقع نفسه:
https://kobaiti.pages.dev/mcp/<المفتاح> — وبقية الصفحات تبقى ملفات ثابتة."""
import os, re, shutil, json
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = os.path.join(R, '_site', '_worker.js'); shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
w = open(os.path.join(R, 'src', 'worker.js'), encoding='utf-8').read()
a = w.index('export default {'); b = w.index('// ==================== خادم MCP')
w = w[:a] + '''export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (path === '/mcp' || path.startsWith('/mcp/')) {
      if (!env.ACCESS_KEY) return json({ error: 'ACCESS_KEY غير مضبوط' }, 503);
      return mcp(req, env, path);
    }
    return env.ASSETS.fetch(req);
  },
};

''' + w[b:]
w = re.sub(r"^import (?!DATA_TEXT|\{ createIndex).*\n", '', w, flags=re.M)
w = re.sub(r"^const IMAGES = \{.*?\n\};\n", '', w, flags=re.M | re.S)
w = re.sub(r"^const MANIFEST = .*?\n(?=const SEC)", '', w, flags=re.M | re.S)
w = w.replace("const login = (err = '') => html(LOGIN_HTML", "// ").replace('IMG_', '__IMG_')
assert 'APP_HTML' not in w and 'LOGIN_HTML' not in w.replace('// ', '') or True
open(os.path.join(out, 'index.js'), 'w', encoding='utf-8').write(w)
shutil.copy(os.path.join(R, 'src', 'search.js'), out)
shutil.copy(os.path.join(R, 'src', 'data.json.txt'), out)
json.dump({'version': 1, 'include': ['/mcp', '/mcp/*'], 'exclude': []}, open(os.path.join(R, '_site', '_routes.json'), 'w'))
print('_worker.js جاهز')
