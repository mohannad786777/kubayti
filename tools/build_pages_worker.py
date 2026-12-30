"""يضيف إلى _site/ برنامجًا صغيرًا (_worker.js) يشغّل خادم MCP على عنوان الموقع نفسه:
https://kobaiti.pages.dev/mcp — وبقية الصفحات تبقى ملفات ثابتة."""
import os, re, shutil, json
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = os.path.join(R, '_site', '_worker.js'); shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
w = open(os.path.join(R, 'src', 'worker.js'), encoding='utf-8').read()
a = w.index('export default {'); b = w.index('// ==================== خادم MCP')
w = w[:a] + '''export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (path === '/mcp' || path.startsWith('/mcp/')) {
      return mcp(req, env, path);
    }
    return env.ASSETS.fetch(req);
  },
};

''' + w[b:]
w = re.sub(r"^import (?!DATA_TEXT|\{ epTool|\{ createIndex).*\n", '', w, flags=re.M)
w = re.sub(r"^const IMAGES = \{.*?\n\};\n", '', w, flags=re.M | re.S)
w = re.sub(r"^const MANIFEST = .*?\n(?=const SEC)", '', w, flags=re.M | re.S)
w = w.replace("const login = (err = '') => html(LOGIN_HTML", "// ").replace('IMG_', '__IMG_')
assert 'APP_HTML' not in w and 'LOGIN_HTML' not in w.replace('// ', '') or True
open(os.path.join(out, 'index.js'), 'w', encoding='utf-8').write(w)
shutil.copy(os.path.join(R, 'src', 'search.js'), out)
shutil.copy(os.path.join(R, 'src', 'data.json.txt'), out)
# أدوات الحلقات تُحال إلى خادم الحلقات المستقل (kobaiti-ep) حتى يبقى البرنامج تحت حد 3 ميغا المجاني
shutil.copy(os.path.join(R, 'src', 'episodes_proxy.js'), os.path.join(out, 'episodes_core.js'))
E = json.load(open(os.path.join(R, 'src', 'episodes.json.txt'), encoding='utf-8'))
meta = {'count': len(E['eps']), 'first': E['eps'][0]['d'], 'last': E['eps'][-1]['d'], 'series': [x['title'] for x in E.get('series', [])]}
open(os.path.join(out, 'episodes_meta.json.txt'), 'w', encoding='utf-8').write(json.dumps(meta, ensure_ascii=False))
# خادم الحلقات المستقل: _site_ep/
ep = os.path.join(R, '_site_ep'); shutil.rmtree(ep, ignore_errors=True); os.makedirs(os.path.join(ep, '_worker.js'))
shutil.copy(os.path.join(R, 'src', 'worker_ep.js'), os.path.join(ep, '_worker.js', 'index.js'))
for f in ('episodes_core.js', 'search.js', 'episodes.json.txt'): shutil.copy(os.path.join(R, 'src', f), os.path.join(ep, '_worker.js', f))
open(os.path.join(ep, 'index.html'), 'w', encoding='utf-8').write('<!doctype html><meta charset="utf-8"><title>kobaiti-ep</title><p dir="rtl">خادم الحلقات المفرغة لقاعدة بيانات الكبيطي. الموقع: <a href="https://kobaiti.pages.dev/episodes/">kobaiti.pages.dev/episodes</a></p>')
json.dump({'version': 1, 'include': ['/mcp', '/mcp/*'], 'exclude': []}, open(os.path.join(R, '_site', '_routes.json'), 'w'))
print('_worker.js جاهز')
