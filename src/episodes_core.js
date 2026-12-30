// محرك الحلقات المفرغة لخادم MCP (يُبنى معه src/episodes.json.txt)
import { norm, tokens } from './search.js';
import EPS_TEXT from './episodes.json.txt';
// الحلقات المفرغة: [n, العنوان, التاريخ, معرّف يوتيوب, المقاطع [ثانية، نص]]
const EPS_DATA = JSON.parse(EPS_TEXT);
const EPS = EPS_DATA.eps.map(e => ({ ...e, N: e.s.map(x => norm(x[1])) }));
const SERIES = new Map((EPS_DATA.series || []).map(x => [x.key, x]));
const serOf = e => e.sr && SERIES.get(e.sr) ? { series: SERIES.get(e.sr).title, lesson: e.si } : {};
const fmtT = sec => [Math.floor(sec / 3600), Math.floor(sec % 3600 / 60), sec % 60].map(x => String(x).padStart(2, '0')).join(':');
const ytLink = (v, sec) => `https://www.youtube.com/watch?v=${v}&t=${sec}s`;
export function searchEpisodes(q, a) {
  const ts = [...new Set(tokens(q))]; if (!ts.length) return { query: q, total_episodes: 0, hits: [] };
  const phrase = norm(q).replace(/\s+/g, ' ').trim(), mode = a.mode || 'smart', lim = Math.max(1, Math.min(+a.limit || 20, 100));
  const out = [];
  for (const e of EPS) {
    if (a.episode && e.n !== +a.episode) continue;
    const segs = [];
    e.N.forEach((n, k) => {   // النافذة: المقطع مع التالي (العبارة قد تنقسم بين مقطعين)
      const w = n + ' ' + (e.N[k + 1] || '');
      const nx = e.N[k + 1] || '';
      const ph = w.includes(phrase) && !nx.includes(phrase), all = !ph && ts.every(t => w.includes(t)) && !ts.every(t => nx.includes(t)), any = ts.some(t => n.includes(t));
      const tier = ph ? 3 : all ? 2 : any ? 1 : 0;
      if (!tier || (mode === 'phrase' && tier < 3) || (mode === 'all' && tier < 2)) return;
      if (tier === 1 && !n.includes(ts[0]) && mode !== 'any' && ts.length > 1) return;
      segs.push({ k, tier });
    });
    const tN = norm(e.t), inTitle = tN.includes(phrase) ? 2 : ts.every(t => tN.includes(t)) ? 1 : 0;   // العنوان يرفع الحلقة
    if (!segs.length && !inTitle) continue;
    const best = segs.length ? Math.max(...segs.map(x => x.tier)) : 3;
    const keep = mode === 'smart' ? segs.filter(x => x.tier === best) : segs;
    out.push({ episode: e.n, title: e.t, date: e.d, ...serOf(e), match: (inTitle ? 'في العنوان، ' : '') + ['', 'بعض الكلمات', 'كل الكلمات', 'العبارة متصلة'][best], best, inTitle, count: keep.length,
      moments: keep.slice(0, 6).map(({ k }) => ({ time: fmtT(e.s[k][0]), sec: e.s[k][0], text: e.s[k][1], youtube: ytLink(e.v, e.s[k][0]) })) });
  }
  out.sort((x, y) => y.inTitle - x.inTitle || y.best - x.best || y.count - x.count || y.episode - x.episode);
  return { query: q, mode, total_episodes: out.length, hits: out.slice(+a.offset || 0, (+a.offset || 0) + lim).map(({ best, inTitle, ...r }) => r) };
}

export const EP_META = { count: EPS.length, first: EPS[0]?.d, last: EPS[EPS.length - 1]?.d, series: (EPS_DATA.series || []).map(x => x.title) };
export function epTool(name, a = {}) {
  if (name === 'list_episodes') return EPS.slice().reverse().map(e => ({ episode: e.n, title: e.t, date: e.d, ...serOf(e), duration: fmtT(e.s.length ? e.s[e.s.length - 1][0] : 0), youtube: 'https://www.youtube.com/watch?v=' + e.v }));
  if (name === 'search_episodes') return searchEpisodes(String(a.query || ''), a);
  if (name === 'get_transcript') {
    const e = EPS.find(x => x.n === +a.episode); if (!e) return { error: 'رقم الحلقة غير موجود (انظر list_episodes)' };
    let from = 0, to = 1e9;
    if (a.around_sec != null) { const w = Math.max(20, Math.min(+a.window || 120, 1800)); from = +a.around_sec - w; to = +a.around_sec + w; }
    if (a.start_sec != null) from = +a.start_sec; if (a.end_sec != null) to = +a.end_sec;
    return { episode: e.n, title: e.t, date: e.d, ...serOf(e), youtube: 'https://www.youtube.com/watch?v=' + e.v,
      segments: e.s.filter(x => x[0] >= from && x[0] <= to).map(x => ({ time: fmtT(x[0]), sec: x[0], text: x[1] })) };
  }
  throw new Error('أداة غير معروفة: ' + name);
}
