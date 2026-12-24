# قاعدة بيانات الكبيطي

موقع بمفتاح سري على GitHub Pages، وخادم MCP على Cloudflare Workers (الخطتان المجانيتان تكفيان).
النصوص: كتب عزيز الكبيطي الإدريسي الحسني الثمانية عشر من النسخة المنظفة (3,066 صفحة بأرقام المطبوع).

## العناوين
- الموقع (GitHub Pages): `https://mohannad786777.github.io/kubayti/`  (يطلب المفتاح مرة واحدة على كل جهاز)
- دخول مباشر: `https://mohannad786777.github.io/kubayti/?key=<المفتاح>`
- خادم MCP لـ Claude (Cloudflare): `https://kubayti-db.<اسم-حسابك>.workers.dev/mcp/<المفتاح>`
  يضاف في claude.ai: الإعدادات ← Connectors ← Add custom connector ← الصق العنوان.
- نسخة من الموقع على Cloudflare أيضًا: `https://kubayti-db.<اسم-حسابك>.workers.dev/`

المستودع ظاهر، فالنصوص ظاهرة فيه. المفتاح يمنع فتح الموقع فقط، ولا يُكتب في الصفحة إلا بصمته.

## النشر التلقائي (عند كل تحديث في main)
أسرار المستودع: Settings ← Secrets and variables ← Actions ← New repository secret:
- `ACCESS_KEY` = المفتاح السري (طويل: 20 حرفًا فأكثر) — للموقع ولخادم MCP معًا
- `CLOUDFLARE_API_TOKEN` = رمز Cloudflare (My Profile ← API Tokens ← قالب «Edit Cloudflare Workers»)
- `CLOUDFLARE_ACCOUNT_ID` = رقم الحساب من صفحة Workers & Pages

وفي Settings ← Pages ← Source اختر «GitHub Actions». ثم Actions ← deploy-kubayti ← Run workflow.

## النشر من الحاسوب (بدون GitHub Actions)
    npm install
    npx wrangler login
    npx wrangler secret put ACCESS_KEY
    npm run deploy

## تغيير المفتاح
غيّر `ACCESS_KEY` في GitHub Secrets ثم أعد تشغيل النشر من Actions.
كل الأجهزة والروابط القديمة تتوقف فورًا، ويلزم تحديث عنوان MCP في Claude.

## تحديث النصوص
    python3 tools/make_data.py /path/alkubaiti.db   # من أرشيف الكبيطي
    python3 tools/build.py
ثم ارفع التغيير، فيُنشر تلقائيًا.

## البنية
- `src/worker.js`: الدخول بالمفتاح، والموقع، والبيانات، وخادم MCP (archive_stats, list_books, search_books, get_page, get_toc, search_titles).
- `src/search.js`: محرك البحث المشترك بين الموقع والخادم (عبارة، كل الكلمات، أي كلمة، الجذر؛ توحيد الهمزات والتاءات).
- `src/site_*.{html,css,js}`: الموقع على تصميم أرشيف مسيلمة، مع عشرة تصميمات وخطوط القراءة في الإعدادات.
- `src/data.json.txt`: النصوص (6.5 ميغا، وتُضغط إلى 1.7 ميغا).
- قسم «الحلقات المفرغة» ظاهر في الواجهة وعليه «قريبًا»، ويُضاف لاحقًا بالطريقة نفسها.

حدود الخطة المجانية: 100 ألف طلب يوميًا، وحجم البرنامج حتى 3 ميغا مضغوطًا (البرنامج الحالي 1.8 ميغا).
