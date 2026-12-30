// في خادم الموقع الرئيسي: أدوات الحلقات تُحال إلى خادم الحلقات المستقل (حتى لا يتجاوز البرنامج حد الحجم المجاني)
import META from './episodes_meta.json.txt';
export const EP_META = JSON.parse(META);
const EP_URL = 'https://kobaiti-ep.pages.dev/mcp';
export async function epTool(name, a = {}) {
  const r = await fetch(EP_URL, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a } }) });
  const j = await r.json();
  const t = j && j.result && j.result.content && j.result.content[0] ? j.result.content[0].text : null;
  if (!t || j.result.isError) throw new Error(t || 'تعذر الوصول إلى خادم الحلقات');
  return JSON.parse(t);
}
