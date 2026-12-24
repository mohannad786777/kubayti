"""يصنع src/data.json.txt (بيانات الموقع وخادم MCP) من أرشيف الكبيطي alkubaiti.db"""
import sqlite3, json, hashlib, sys, os
DB = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/kdb3/alkubaiti/alkubaiti.db'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'data.json.txt')
con = sqlite3.connect(DB)
books = [dict(id=r[0], title=r[1], subtitle=r[2] or '', publisher=r[3] or '', edition=r[4] or '', pages=r[5])
         for r in con.execute('SELECT id,title,subtitle,publisher,edition,pages FROM books ORDER BY id')]
rows = con.execute('SELECT id,book,page,section,kind,text,foot FROM pages ORDER BY id').fetchall()
idx = {r[0]: i for i, r in enumerate(rows)}
pages = [[r[1], r[2], r[3] or '', r[5], r[6] or '', 1 if r[4] == 'contents' else 0] for r in rows]   # كتاب، صفحة، قسم، نص، حواش، فهرس-مطبوع
toc = [[r[0], idx[r[1]], r[2], r[3]] for r in con.execute('SELECT book,page_id,title,lvl FROM toc ORDER BY id')]
vocab = {}
for w, root in con.execute('SELECT word,root FROM vocab'):
    vocab.setdefault(root, []).append(w)
roots = {k: ' '.join(v) for k, v in vocab.items() if len(v) > 1 or k != v[0]}
for b in books:
    ps = [p for p in pages if p[0] == b['id']]
    b['words'] = sum(len(p[3].split()) for p in ps)
data = dict(name='قاعدة بيانات الكبيطي', author='عزيز الكبيطي الإدريسي الحسني', books=books, pages=pages, toc=toc, roots=roots)
txt = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
data['version'] = hashlib.sha1(txt.encode()).hexdigest()[:10]
txt = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
open(OUT, 'w', encoding='utf-8').write(txt)
import gzip
print('pages', len(pages), 'toc', len(toc), 'roots', len(roots), 'raw MB', round(len(txt.encode()) / 1e6, 2), 'gz MB', round(len(gzip.compress(txt.encode(), 9)) / 1e6, 2), 'version', data['version'])
