import { Engine } from './engine.js';
const RO = { readOnlyHint: true, openWorldHint: false };
const str = d => ({ type: 'string', description: d }), int = d => ({ type: 'integer', description: d });
export const TOOLS = [
  { name: 'archive_stats', title: 'إحصاءات القاعدة', description: 'عدد الكتب والكلمات والمقاطع، وأنواع الكلام المتاحة للتصفية، وطريقة الاستعمال.', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_books', title: 'كتب ابن رشد', description: 'قائمة الكتب: الرقم والعنوان والمجال والصفحات، ونبذة عن كل كتاب، وتنبيه على نسبة الكلام فيه.', inputSchema: { type: 'object', properties: {} } },
  { name: 'search', title: 'بحث', description: 'البحث في كلام ابن رشد. smart (الافتراضي) يجمع اللفظ والمعنى: المتتابع أولا ثم المتقارب ثم القريب في المعنى. phrase: العبارة متصلة. all: كل الكلمات. any: أي كلمة. root: كل ما اشتق من الجذر. meaning: بالمعنى وحده، ويصلح للسؤال بجملة كاملة.',
    inputSchema: { type: 'object', properties: { query: str('الكلمة أو العبارة أو السؤال، بالعربية؛ لا حاجة إلى التشكيل'), mode: { type: 'string', enum: ['smart', 'phrase', 'all', 'any', 'root', 'meaning'] }, book: int('حصر البحث في كتاب'), field: { type: 'string', enum: ['العقيدة والفلسفة', 'الطبيعيات والنفس', 'المنطق', 'الفقه وأصوله'] }, type: { type: 'string', enum: ['تعريف', 'رأي صريح', 'سبب الخلاف', 'اعتراض ورد', 'مثال', 'دليل', 'نتيجة', 'تقسيم', 'اتفاق'], description: 'نوع الكلام (وسم آلي)' }, speaker: { type: 'string', enum: ['ابن رشد', 'الغزالي'], description: 'المتكلم؛ يفيد في تهافت التهافت' }, all_editions: { type: 'boolean', description: 'إدخال النشرات المكررة من البداية والقياس' }, sort: { type: 'string', enum: ['best', 'order'] }, limit: int('1-50، الافتراضي 12'), offset: int('للتصفح') }, required: ['query'] } },
  { name: 'explain_concept', title: 'تفكيك مفهوم', description: 'يفكك مفهوما عند ابن رشد (التأويل، دليل العناية، السببية، العقل الهيولاني…): أهم المواضع، والتعريفات، والآراء الصريحة، والاعتراضات والردود، وتوزعه على الكتب، والكلمات القريبة منه. ابدأ به في أسئلة «ما رأي ابن رشد في…».', inputSchema: { type: 'object', properties: { concept: str('المفهوم'), book: int('حصره في كتاب') }, required: ['concept'] } },
  { name: 'list_concepts', title: 'فهرس المفاهيم', description: 'المفاهيم المفهرسة (109) بمجموعاتها.', inputSchema: { type: 'object', properties: {} } },
  { name: 'summarize', title: 'خلاصة كتاب أو قسم', description: 'خلاصة كتاب (book) أو قسم منه (section من get_toc): نبذة، وأهم الجمل بنصها مع صفحاتها، والمفاهيم الغالبة، والأقسام الفرعية.', inputSchema: { type: 'object', properties: { book: int('رقم الكتاب'), section: int('رقم القسم') } } },
  { name: 'verify_quote', title: 'تحقق من نسبة قول', description: 'هل قال ابن رشد هذا؟ يبحث عن العبارة بنصها في كل الكتب والنشرات، ويعطي حكما وأقرب النصوص إن لم ترد.', inputSchema: { type: 'object', properties: { quote: str('العبارة المنسوبة') }, required: ['quote'] } },
  { name: 'get_page', title: 'قراءة صفحة', description: 'نص صفحة كاملة من كتاب، مع صفحات قبلها وبعدها.', inputSchema: { type: 'object', properties: { book: int('رقم الكتاب'), page: int('رقم الصفحة'), radius: int('0-3') }, required: ['book', 'page'] } },
  { name: 'get_passage', title: 'سياق مقطع', description: 'مقطع كامل بسياقه، ومعه أقرب المقاطع إليه في المعنى من سائر الكتب.', inputSchema: { type: 'object', properties: { passage: int('رقم المقطع من نتائج البحث'), radius: int('0-4، الافتراضي 1') }, required: ['passage'] } },
  { name: 'get_toc', title: 'فهرس كتاب', description: 'أبواب الكتاب وفصوله بمستوياتها وصفحاتها وأرقام أقسامها.', inputSchema: { type: 'object', properties: { book: int('رقم الكتاب') }, required: ['book'] } },
  { name: 'search_titles', title: 'بحث في العناوين', description: 'البحث في عناوين الأبواب والفصول.', inputSchema: { type: 'object', properties: { query: str('كلمات العنوان'), book: int('رقم الكتاب') }, required: ['query'] } },
].map(t => ({ ...t, annotations: { ...RO, title: t.title } }));
const INSTRUCTIONS = `قاعدة بيانات ابن رشد الحفيد (أبو الوليد محمد بن أحمد، ت 595 هـ): كلامه في 14 كتابا (17 نشرة) مع البحث باللفظ والجذر والمعنى.
للسؤال عن رأيه في مسألة: explain_concept أولا، ثم search، ثم اقرأ get_page أو get_passage قبل نسبة أي كلام إليه. وللتحقق من قول منسوب: verify_quote.
قواعد النسبة: في تهافت التهافت كلام الغزالي منقول داخل النص (الحقل speaker تمييز آلي فتحقق من السياق). وفي التلاخيص «قال» تعني أرسطو بصياغة ابن رشد. وفي بداية المجتهد يحكي مذاهب الفقهاء ورأيه حيث يصرح به. ما ورد في gloss وabout من صانع القاعدة لا من ابن رشد.
أحل دائما إلى الكتاب والصفحة. أرقام الصفحات في الكشف (2) وتهافت التهافت (3) موافقة للمطبوع، وفي سائر الكتب هي ترقيم النسخة الإلكترونية وكتاب الشاملة المصاحب. لا تنسب إلى ابن رشد ما لم تجده بنصه.`;
let E = null;
export function engine(load) { return E ||= new Engine(load); }
export async function call(en, name, a = {}) {
  await en.init(); const m = en.m;
  switch (name) {
    case 'archive_stats': return { name: m.name, version: m.version, works: m.books.filter(b => !b.dup).length, editions: m.books.length, words: m.books.reduce((s, b) => s + b.words, 0), words_without_duplicates: m.books.filter(b => !b.dup).reduce((s, b) => s + b.words, 0), passages: en.n, sections: m.secs.length, concepts: m.cn.length, passage_types: m.tags, usage: INSTRUCTIONS };
    case 'list_books': return m.books.map(b => ({ book: b.id, title: b.title, field: b.field, pages: b.pages, words: b.words, ...(b.dup ? { same_text_as: b.dup } : {}), printed_page_numbers: b.printed, about: b.about, caution: b.caution }));
    case 'search': return en.search(String(a.query || ''), a);
    case 'explain_concept': return en.concept(String(a.concept || ''), a);
    case 'list_concepts': { const c = await en.json('c.json'), g = {}; for (const x of c) (g[x[1]] ||= []).push(`${x[2]} (${x[5]})`); return g; }
    case 'summarize': return en.summary(a);
    case 'verify_quote': return en.verify(String(a.quote || ''));
    case 'get_page': return en.page(a.book, a.page, Math.max(0, Math.min(+a.radius || 0, 3)));
    case 'get_passage': return en.passage(a.passage, Math.max(0, Math.min(a.radius === undefined ? 1 : +a.radius || 0, 4)));
    case 'get_toc': { const B = en.books.get(+a.book); return B ? { book: B.id, title: B.title, toc: en.toc(a.book) } : { error: 'لا يوجد كتاب بهذا الرقم' }; }
    case 'search_titles': return en.titles(String(a.query || ''), a.book);
  }
  throw new Error('أداة غير معروفة: ' + name);
}
const VERS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export async function rpc(en, m) {
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
  if (m.id === undefined || m.id === null) return null;
  const ok = result => ({ jsonrpc: '2.0', id: m.id, result });
  if (m.method === 'initialize') { const v = m.params?.protocolVersion; return ok({ protocolVersion: VERS.includes(v) ? v : VERS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'ibn-rushd-db', title: 'قاعدة بيانات ابن رشد الحفيد', version: '1.0.0' }, instructions: INSTRUCTIONS }); }
  if (m.method === 'ping') return ok({});
  if (m.method === 'tools/list') return ok({ tools: TOOLS });
  if (m.method === 'resources/list') return ok({ resources: [] });
  if (m.method === 'prompts/list') return ok({ prompts: [] });
  if (m.method === 'tools/call') {
    try { return ok({ content: [{ type: 'text', text: JSON.stringify(await call(en, m.params?.name, m.params?.arguments || {})) }] }); }
    catch (e) { return ok({ isError: true, content: [{ type: 'text', text: 'خطأ: ' + String(e?.message || e) }] }); }
  }
  return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found: ' + m.method } };
}
