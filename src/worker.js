// خادم MCP على Cloudflare: الشرائح ملفات ثابتة، والبرنامج يقرأ منها ما يحتاجه فقط.
import { engine, rpc } from './mcp.js';
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', ...H } });
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname !== '/mcp' && u.pathname !== '/mcp/') return new Response('Not Found', { status: 404, headers: H });   // لا موقع هنا، خادم MCP فقط
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
    if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST', ...H } });
    const en = engine(async (p, t) => { const r = await env.ASSETS.fetch(new Request(new URL('/d/' + p, u.origin))); if (!r.ok) throw new Error('تعذر قراءة ' + p); return t === 'bin' ? r.arrayBuffer() : r.json(); });
    let b; try { b = await req.json(); } catch { return J({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
    const r = Array.isArray(b) ? (await Promise.all(b.slice(0, 20).map(m => rpc(en, m)))).filter(Boolean) : await rpc(en, b);
    return !r || (Array.isArray(r) && !r.length) ? new Response(null, { status: 202, headers: H }) : J(r);
  },
};
