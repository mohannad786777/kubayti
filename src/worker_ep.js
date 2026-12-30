// خادم MCP للحلقات المفرغة وحدها: https://kobaiti-ep.pages.dev/mcp (يستدعيه خادم kobaiti.pages.dev/mcp)
import { epTool, EP_META } from './episodes_core.js';
const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', ...h } });
export default {
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (!(path === '/mcp' || path.startsWith('/mcp/'))) return json({ name: 'kobaiti-episodes', episodes: EP_META.count });
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Mcp-Session-Id, Mcp-Protocol-Version', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: cors });
    let m; try { m = await req.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400, cors); }
    if (m.method === 'tools/call') {
      try { return json({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(epTool(m.params?.name, m.params?.arguments || {}), null, 1) }] } }, 200, cors); }
      catch (e) { return json({ jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: String(e.message || e) }] } }, 200, cors); }
    }
    if (m.method === 'initialize') return json({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'kobaiti-episodes', version: '1' } } }, 200, cors);
    return json({ jsonrpc: '2.0', id: m.id ?? null, result: {} }, 200, cors);
  },
};
