/*
 * Server-rendered share pages (ProjectX-UI: PublicMatch, PublicTournament). The HTML is a shell;
 * page.js fetches the public JSON and polls while anything is live. Everything is drawn from the
 * generic ScoreSummary and fixture views, so there is no per-sport code here either.
 */

import { SCORE_HELPERS_JS } from './public.score.js';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Opens the installed app (expo-router path) — the stores aren't live yet. */
const APP_LINK = 'projectx://';

export function publicPage(title: string, kind: 'match' | 'tournament' | 'missing', key: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Tento</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=DM+Sans:wght@400;500;600;700&family=Kanit:ital,wght@1,800&display=swap">
<style>
  :root { --page:#FFFFFF; --surface:#F7F4F1; --card:#FFFFFF; --line:#EAE3DC; --hair:#F1E8E0; --ink:#17120E; --sub:#6B6158; --dim:#9A8F85;
          --primary:#C2410C; --onPrimary:#FFFFFF; --accent:#C2410C; --accentSoft:#FDEBDF; --accentText:#9A3412;
          --hero:#C2410C; --onHero:#FFFFFF; --heroMuted:#FFE1CF; --heroLine:rgba(255,255,255,.35);
          --live:#DC2626; --liveBg:#FDE4E4; --liveText:#991B1B; --good:#2E6418; --goodBg:#E6F4E1; --bad:#8A2A12;
          --bg:#17120E; --fg:#F5EFE9; --muted:#A69B91; color-scheme: light dark; }
  @media (prefers-color-scheme: dark) {
    :root { --page:#0A0908; --surface:#151210; --card:#1B1714; --line:#2E2722; --hair:#2A231E; --ink:#F5EFE9; --sub:#A69B91; --dim:#7D736A;
            --primary:#FF5A00; --onPrimary:#0A0908; --accent:#FF5A00; --accentSoft:#3A1C0C; --accentText:#FDBA8C;
            --hero:#1D1814; --onHero:#F5EFE9; --heroMuted:#A69B91; --heroLine:#2E2722;
            --live:#F87171; --liveBg:#3A1414; --liveText:#FCA5A5; --good:#9BD88A; --goodBg:#17301A; --bad:#FFB49E;
            --bg:#1B1714; --fg:#F5EFE9; --muted:#A69B91; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--page); color:var(--ink); font:15px/1.45 'DM Sans', system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
  a { color: inherit; text-decoration: none; }
  .d { font-family: 'Barlow Condensed', 'Arial Narrow', Impact, sans-serif; font-weight:700; }
  header { display:flex; align-items:center; gap:12px; max-width:560px; margin:0 auto; padding:18px 20px 4px; }
  header .brand { font-family:'Kanit', 'Arial Black', sans-serif; font-style:italic; font-weight:800; font-size:24px; letter-spacing:-.01em; color:var(--ink); } header .brand b { font-weight:800; color:#FF5A00; }
  header .url { flex:1; }
  .pill { display:inline-flex; align-items:center; gap:6px; padding:4px 10px; border-radius:99px; font-size:12px; font-weight:700; }
  .pill.live { background:var(--liveBg); color:var(--liveText); } .pill.live i { width:6px; height:6px; border-radius:3px; background:var(--live); }
  .pill.done { background:var(--surface); color:var(--sub); }
  .hero { border-radius:24px; background:var(--hero); color:var(--onHero); padding:6px 18px; }
  .hero .row { display:grid; grid-template-columns:minmax(0,1fr) auto 64px; align-items:center; gap:12px; padding:14px 0; }
  .hero .row + .row { border-top:1px solid var(--heroLine); }
  .hero .nm { font-size:17px; font-weight:700; } .hero .nm.lose { font-weight:500; }
  .hero .meta { font-size:12px; color:var(--heroMuted); margin-top:2px; }
  .hero .prev { font-size:20px; font-weight:500; color:var(--heroMuted); letter-spacing:.02em; }
  .hero .now { font-size:52px; line-height:48px; text-align:right; }
  .panel { border-radius:20px; border:1px solid var(--line); background:var(--card); padding:16px; display:flex; flex-direction:column; gap:12px; }
  .panel .top { display:flex; justify-content:space-between; gap:8px; font-size:12px; color:var(--sub); } .panel .top b { color:var(--ink); font-size:14px; }
  .stats { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; } .stats .v { font-size:22px; } .stats .k { font-size:12px; color:var(--sub); }
  .points .p { display:flex; justify-content:space-between; padding:12px 0; border-top:1px solid var(--line); } .points .p.l { color:var(--sub); }
  .points .p .d { font-size:18px; }
  .go { display:flex; align-items:center; justify-content:center; height:56px; border-radius:16px; background:var(--primary); color:var(--onPrimary); font-weight:700; font-size:15px; }
  .foot { text-align:center; font-size:12px; color:var(--sub); }
  .btn { display:inline-flex; align-items:center; justify-content:center; gap:8px; border:0; cursor:pointer; font:inherit; font-weight:700; }
  header .btn { height:36px; padding:0 14px; border-radius:10px; background:var(--primary); color:var(--onPrimary); font-size:13px; }
  main { max-width: 560px; margin: 0 auto; padding: 14px 20px 28px; display:flex; flex-direction:column; gap:16px; min-height: calc(100vh - 68px); }
  .kicker { display:flex; align-items:center; gap:8px; font-size:13px; font-weight:700; letter-spacing:.04em; }
  .dot { width:8px; height:8px; border-radius:4px; display:inline-block; }
  h1 { margin:0; font-size:40px; line-height:40px; font-weight:900; text-transform:uppercase; }
  .sub { font-size:14px; color:var(--sub); }
  .card { border-radius:20px; background:var(--card); border:1px solid var(--line); overflow:hidden; }
  .grid { display:grid; align-items:center; padding:12px 16px; }
  .grid .h { font-size:11px; font-weight:700; letter-spacing:.08em; color:var(--sub); text-align:center; }
  .grid .n { text-align:center; font-size:26px; font-weight:900; } .grid .n.lose { font-weight:800; color:var(--dim); }
  .side { display:flex; align-items:center; gap:8px; font-size:16px; } .side .bar { width:4px; height:24px; border-radius:2px; }
  .hair { height:1px; background:var(--hair); margin:0 16px; }
  .row2 { display:flex; gap:8px; } .row2 .btn { flex:1; height:48px; border-radius:14px; background:var(--card); border:1px solid var(--line); font-size:14px; color:var(--ink); }
  .cta { margin-top:auto; display:flex; flex-direction:column; gap:12px; padding:20px; border-radius:22px; background:var(--bg); color:var(--fg); }
  .cta .t { font-size:30px; line-height:30px; font-weight:900; text-transform:uppercase; } .cta .s { font-size:14px; line-height:20px; color:var(--muted); }
  .cta .two { display:grid; grid-template-columns:1fr 1fr; gap:8px; } .cta .btn { height:48px; border-radius:12px; background:var(--primary); color:var(--onPrimary); font-size:14px; }
  .badge { align-self:flex-start; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:800; letter-spacing:.06em; }
  .live { background:var(--live); color:var(--ink); }
  .label { display:flex; justify-content:space-between; font-size:12px; font-weight:700; letter-spacing:.08em; color:var(--sub); }
  .label span:last-child { font-weight:600; letter-spacing:0; }
  .fx { display:flex; flex-direction:column; gap:6px; padding:12px 14px; border-radius:14px; background:var(--card); border:1px solid var(--line); }
  .fx .m { font-size:12px; color:var(--sub); } .fx .r { display:flex; justify-content:space-between; } .fx .r.b { font-weight:700; } .fx .r.l { color:var(--sub); }
  .fx .r .d { font-size:20px; }
  .list a, .list div.item { display:flex; align-items:center; gap:10px; padding:12px 14px; border-bottom:1px solid var(--hair); cursor:pointer; }
  .list > :last-child { border-bottom:0; } .list .nm { flex:1; font-weight:600; } .list .st { font-size:13px; color:var(--sub); }
  .tabs { display:flex; gap:8px; overflow-x:auto; } .tabs button { height:34px; padding:0 14px; border-radius:17px; border:1px solid var(--line); background:var(--card); font:inherit; font-size:13px; font-weight:600; cursor:pointer; white-space:nowrap; }
  .tabs button[aria-pressed="true"] { background:var(--primary); color:var(--onPrimary); border-color:var(--primary); font-weight:700; }
  table { width:100%; border-collapse:collapse; font-variant-numeric:tabular-nums; font-size:14px; }
  th { font-size:11px; letter-spacing:.06em; color:var(--sub); font-weight:700; padding:10px 6px; text-align:center; }
  td { padding:10px 6px; border-top:1px solid var(--hair); text-align:center; } td.l, th.l { text-align:left; }
  .q { margin-left:6px; font-size:11px; font-weight:700; color:var(--good); }
  nav.tn { display:flex; gap:4px; align-items:center; max-width:560px; margin:0 auto; padding:6px 14px 10px; }
  nav.tn a { padding:9px 12px; border-radius:12px; font-size:14px; font-weight:500; } nav.tn a.app { background:var(--primary); color:var(--onPrimary); font-weight:700; }
  .thero { margin:-14px -20px 0; padding:28px 20px 24px; background:var(--hero); color:var(--onHero); display:flex; flex-direction:column; gap:12px; }
  .thero .k { font-size:12px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; }
  .thero h1 { font-size:42px; line-height:42px; text-transform:none; font-weight:700; }
  .thero .s { font-size:15px; color:var(--heroMuted); }
  .tiles { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:4px; }
  .tiles > div { padding:14px 16px; border-radius:16px; background:rgba(0,0,0,.14); } .tiles .v { font-size:30px; line-height:32px; } .tiles .t { font-size:13px; color:var(--heroMuted); }
  h2 { margin:8px 0 0; font-size:30px; line-height:32px; font-family:'Barlow Condensed', sans-serif; font-weight:700; }
  .lv { display:flex; flex-direction:column; gap:8px; padding:14px 16px; border-radius:18px; background:var(--card); border:1px solid var(--line); }
  .lv.on { background:var(--accentSoft); border:2px solid var(--primary); }
  .lv .m { display:flex; justify-content:space-between; gap:8px; font-size:12px; color:var(--sub); } .lv .m b { color:var(--liveText); font-size:11px; white-space:nowrap; }
  .lv .r { display:flex; align-items:center; gap:10px; font-size:16px; } .lv .r .n { flex:1; } .lv .r.w .n { font-weight:700; }
  .lv .r .pv { font-size:18px; color:var(--sub); } .lv .r .c { font-size:28px; min-width:30px; text-align:right; } .lv.on .r.w .c { color:var(--accentText); }
  .next { display:flex; gap:14px; padding:12px 0; border-top:1px solid var(--line); } .next .tm { font-size:22px; min-width:54px; } .next .w { font-weight:700; } .next .s { font-size:12px; color:var(--sub); }
  .bracket { display:flex; gap:12px; overflow-x:auto; padding-bottom:6px; } .round { min-width:190px; display:flex; flex-direction:column; gap:8px; }
  .round h3 { margin:0; font-size:12px; color:var(--sub); letter-spacing:.06em; text-transform:uppercase; }
  .ph { color:var(--dim); font-style:italic; } .win { font-weight:800; }
  .muted { color:var(--sub); }
  .toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); padding:10px 16px; border-radius:12px; background:var(--bg); color:var(--fg); font-size:14px; display:none; }
</style>
</head>
<body>
<header>
  <span class="brand" aria-label="Tento">TENT<b>O</b></span>
  <span class="url"></span>
  <span id="status"></span>
  <a id="open" href="${APP_LINK}" hidden></a>
</header>
<main id="app" data-kind="${kind}" data-key="${escapeHtml(key)}"><p class="muted">Loading…</p></main>
<div class="toast" id="toast"></div>
<script src="/public-assets/page.js" defer></script>
</body>
</html>`;
}

export const PUBLIC_PAGE_SCRIPT = String.raw`(() => {
${SCORE_HELPERS_JS}
  const app = document.getElementById('app');
  const kind = app.dataset.kind;
  const key = app.dataset.key;
  const APP = 'projectx://';
  const statusEl = document.getElementById('status');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const get = async (path) => {
    const res = await fetch('/api/v1/public' + path, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(res.status === 404 ? 'Not found' : 'Could not load');
    return (await res.json()).data;
  };
  const toast = (text) => { const t = document.getElementById('toast'); t.textContent = text; t.style.display = 'block'; setTimeout(() => (t.style.display = 'none'), 1800); };
  let timer = null;
  const poll = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  const day = (iso) => iso ? new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  const range = (a, b) => {
    if (!a) return '';
    const x = new Date(a), y = b ? new Date(b) : null;
    const m = (d) => d.toLocaleDateString(undefined, { month: 'short' });
    if (!y || a === b) return x.getDate() + ' ' + m(x);
    return x.getMonth() === y.getMonth() ? x.getDate() + '–' + y.getDate() + ' ' + m(y) : x.getDate() + ' ' + m(x) + ' – ' + y.getDate() + ' ' + m(y);
  };
  const cta = (title, sub) => '<div class="cta"><span class="d t">' + title + '</span><span class="s">' + sub + '</span>' +
    '<div class="two"><a class="btn" href="' + APP + '">App Store</a><a class="btn" href="' + APP + '">Google Play</a></div></div>';

  function copyLink() {
    const url = location.href;
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('Link copied'), () => { prompt('Copy this link', url); });
  }
  function whatsapp(text) { window.open('https://wa.me/?text=' + encodeURIComponent(text + ' ' + location.href), '_blank'); }

  // -------------------------------------------------------------------------- match
  const first = (n) => String(n || '').trim().split(/\s+/)[0];
  const clock = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  async function showMatch() {
    try {
      const { match: m } = await get('/matches/' + key);
      const s = m.score;
      const names = m.sides.map((x) => x.name);
      const short = m.sides.map((x) => x.players.length === 1 ? x.players[0].displayName : x.players.length ? x.players.map((p) => first(p.displayName)).join(' & ') : x.name);
      const w = s.winnerSideIndex;
      const live = m.status === 'live';
      const title = live ? names.join(' v ') : w !== null && w !== undefined ? names[w] + ' beat ' + names[1 - w] : names.join(' v ');
      document.title = title + ' · Tento';
      document.getElementById('open').href = APP + 'match/' + m.id;
      statusEl.innerHTML = live ? '<span class="pill live"><i></i>LIVE</span>' : '<span class="pill done">' + (m.status === 'completed' ? 'FINAL' : esc(String(m.status).toUpperCase())) + '</span>';
      const overs = s.scoringModel === 'overs';
      const hoops = s.scoringModel === 'baskets';
      const t = m.tournament;
      const kicker = t ? [t.name, t.eventName, t.roundName || t.groupName] : [m.sport.name, m.format.name, 'Friendly'];
      const unit = s.totals.majorLabel === 'Sets' ? 'Set' : 'Game';
      const inPlay = s.segments.filter((g) => g.complete).length + 1;
      const mins = m.startedAt ? Math.max(1, Math.round(((m.completedAt ? new Date(m.completedAt) : new Date()) - new Date(m.startedAt)) / 60000)) : null;
      const meta = [m.court && m.court.name, m.venue && m.venue.name, m.startedAt ? 'Started ' + clock(m.startedAt) : null, live && !overs && !hoops ? unit + ' ' + inPlay : null, !live && mins && mins < 600 ? mins + ' min' : null].filter(Boolean).map(esc).join(' · ');
      // Finished games/sets as small numbers, the one in play (or the total) big.
      const doneSegs = s.segments.filter((g) => g.complete);
      const big = (i) => live ? (s.sides[i].current ?? s.sides[i].primary) : (overs || hoops ? s.sides[i].primary : String(s.totals.major[i] ?? s.sides[i].primary));
      const prev = (i) => (overs ? '' : doneSegs.map((g) => (g.display ? g.display[i] : g.scores[i])).join(' '));
      const row = (i) => {
        const side = s.sides[i];
        const sub = [live && side.serving ? '● ' + (overs ? 'Batting' : 'Serving') + (side.serveNote ? ' · ' + side.serveNote : '') : null, !live && w === i ? 'Winner' : null].filter(Boolean).join(' · ');
        return '<div class="row"><div><div class="nm' + (w !== null && w !== undefined && w !== i ? ' lose' : '') + '">' + esc(short[i]) + '</div>' + (sub ? '<div class="meta">' + esc(sub) + '</div>' : '') + '</div>' +
          '<span class="d prev">' + esc(prev(i)) + '</span><span class="d now">' + esc(big(i)) + '</span></div>';
      };
      const rally = (m.events || []).some((e) => e.type === 'rally_won');
      let panel = '';
      if (rally) {
        // Rally scoring: every rally is a point, so the game in play is its last (a + b) rallies.
        const curScores = s.segments.length ? s.segments[s.segments.length - 1].scores : null;
        const gameOnly = live && s.scoringModel === 'rally' && curScores && curScores[0] + curScores[1] >= 2;
        const series = momentum(m.events, gameOnly ? curScores[0] + curScores[1] : 40);
        const runs = bestRuns(m.events);
        const top = runs[0] >= runs[1] ? 0 : 1;
        const rallies = m.events.filter((e) => e.type === 'rally_won').length;
        const line = sparkPoints(series, 300, 64);
        const lastPt = line.split(' ').pop().split(',');
        panel = '<div class="panel"><div class="top"><b>' + (live ? esc(unit + ' ' + inPlay) + ' momentum' : 'Momentum') + '</b><span>Up = ' + esc(first(short[0])) + ' · Down = ' + esc(first(short[1])) + '</span></div>' +
          '<svg viewBox="0 0 300 64" width="100%" height="64" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="32" x2="300" y2="32" stroke="var(--line)"/>' +
          '<polyline fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linejoin="round" points="' + line + '"/><circle cx="' + lastPt[0] + '" cy="' + lastPt[1] + '" r="4" fill="var(--primary)"/></svg>' +
          '<div class="stats"><div><div class="d v">' + runs[top] + '</div><div class="k">Best run (' + esc(first(short[top])) + ')</div></div>' +
          '<div><div class="d v">' + rallies + '</div><div class="k">Rallies played</div></div>' +
          '<div><div class="d v">' + (mins ? mins + 'm' : '–') + '</div><div class="k">Duration</div></div></div></div>';
        if (live) {
          const cur = s.segments.length ? s.segments[s.segments.length - 1].scores : null;
          const pts = latestPoints(m.events, s.scoringModel, cur, 3);
          panel += '<div class="points"><div class="d" style="font-size:18px;padding-bottom:8px">Latest points</div>' +
            pts.map((p, i) => '<div class="p' + (i === pts.length - 1 && pts.length > 1 ? ' l' : '') + '"><span>Point ' + esc(first(short[p.side])) + '</span><span class="d">' + (p.score ? esc(p.score.replace('-', '–')) : '') + '</span></div>').join('') + '</div>';
        }
      }
      const callout = live && s.callout && s.scoringModel !== 'side_out' ? '<div class="pill" style="align-self:flex-start;background:var(--accentSoft);color:var(--accentText)">' + esc(s.callout) + '</div>' : '';
      app.innerHTML =
        '<div style="display:flex;flex-direction:column;gap:6px">' +
          '<span style="font-size:12px;font-weight:700;letter-spacing:.06em;color:var(--sub)">' + esc(kicker.filter(Boolean).join(' · ').toUpperCase()) + '</span>' +
          '<span class="sub">' + meta + '</span>' +
        '</div>' +
        '<div class="hero">' + row(0) + row(1) + '</div>' + callout + panel +
        '<div style="margin-top:auto;display:flex;flex-direction:column;gap:10px">' +
          (t && t.slug ? '<a class="go" href="/t/' + esc(t.slug) + '">See the full draw</a>' : '<a class="go" href="' + APP + 'match/' + esc(m.id) + '">Open in Tento</a>') +
          '<div class="row2"><button class="btn" id="copy">Copy link</button><button class="btn" id="wa">WhatsApp</button></div>' +
          '<span class="foot">Score your own matches free with Tento</span></div>';
      document.getElementById('copy').onclick = copyLink;
      document.getElementById('wa').onclick = () => whatsapp(title + ' ' + s.headline);
      if (live) poll(showMatch, 3000);
    } catch (e) { app.innerHTML = '<p class="muted">' + esc(e.message) + '</p>'; }
  }

  // ---------------------------------------------------------------------- tournament
  const entryName = (f, i) => f.entries[i] ? esc(f.entries[i].name) : '<span class="ph">' + esc(f.placeholders[i] || 'TBD') + '</span>';
  const liveCard = (f) => {
    const sides = (f.match && f.match.sides) || [];
    const done = (f.match && f.match.segments) || [];
    const score = (i) => {
      const prev = done.slice(0, -1).map((g) => g[i]).join(' ');
      const cur = sides[i] ? sides[i].current : '';
      return (prev ? prev + ' · ' : '') + (cur ?? '');
    };
    return '<a class="fx" href="/s/' + esc(f.match ? f.match.shareToken : '') + '">' +
      '<span class="m">' + esc([f.court && f.court.name, f.event.name, f.groupName || f.roundName].filter(Boolean).join(' · ')) + '</span>' +
      '<span class="r b"><span>' + entryName(f, 0) + '</span><span class="d">' + esc(score(0)) + '</span></span>' +
      '<span class="r l"><span>' + entryName(f, 1) + '</span><span class="d">' + esc(score(1)) + '</span></span></a>';
  };
  const fixtureCard = (f) => '<div class="fx"><span class="m">' + esc([f.roundName || f.groupName, f.court && f.court.name].filter(Boolean).join(' · ')) +
    (f.status === 'live' ? ' <span class="pill live"><i></i>LIVE</span>' : '') + '</span>' +
    '<span class="r ' + (f.winnerEntryId && f.entries[0] && f.winnerEntryId === f.entries[0].id ? 'b' : '') + '"><span>' + entryName(f, 0) + '</span></span>' +
    '<span class="r ' + (f.winnerEntryId && f.entries[1] && f.winnerEntryId === f.entries[1].id ? 'b' : 'l') + '"><span>' + entryName(f, 1) + '</span></span>' +
    (f.match && f.match.headline ? '<span class="m d" style="font-size:16px;color:var(--ink)">' + esc(f.match.headline) + '</span>' : '') + '</div>';

  function eventHtml(ev) {
    let html = '';
    for (const stage of ev.stages) {
      const fixtures = ev.fixtures.filter((f) => f.stageId === stage.id);
      html += '<div class="label"><span>' + esc(stage.name.toUpperCase()) + '</span></div>';
      if (stage.type === 'knockout') {
        const rounds = [...new Set(fixtures.map((f) => f.round))].sort((a, b) => a - b);
        html += '<div class="bracket">' + rounds.map((r) => {
          const fs = fixtures.filter((f) => f.round === r);
          return '<div class="round"><h3>' + esc(fs[0].roundName || 'Round ' + r) + '</h3>' + fs.map(fixtureCard).join('') + '</div>';
        }).join('') + '</div>';
      } else {
        for (const g of stage.groups) {
          html += '<div class="card"><div style="padding:12px 14px;font-weight:800" class="d">' + esc(g.name.toUpperCase()) + '</div>';
          if (g.standings) {
            const q = (ev.drawConfig && ev.drawConfig.qualifiersPerGroup) || 0;
            html += '<table><thead><tr><th>#</th><th class="l">' + (ev.format.playersPerSide > 1 ? 'PAIR' : 'PLAYER') + '</th><th>P</th><th>W</th><th>L</th><th>G±</th><th>PTS±</th></tr></thead><tbody>' +
              g.standings.map((r) => '<tr><td>' + r.rank + '</td><td class="l">' + esc(r.name) + (stage.sequence === 1 && ev.stages.length > 1 && r.rank <= q ? '<span class="q">Qualified</span>' : '') + '</td><td>' + r.played + '</td><td>' + r.won + '</td><td>' + r.lost + '</td><td>' + (r.majorWon - r.majorLost) + '</td><td>' + (r.minorWon - r.minorLost) + '</td></tr>').join('') + '</tbody></table>';
          }
          html += '</div>';
        }
      }
    }
    if (!ev.stages.length) html += '<p class="muted">The draw has not been made yet. ' + ev.entries.filter((e) => e.status === 'approved').length + ' entries so far.</p>';
    return html;
  }

  let selected = null;
  const isLive = (f) => f.status === 'live' || (f.match && f.match.status === 'live');
  const liveNowCard = (f, on) => {
    const sides = (f.match && f.match.sides) || [];
    const segs = (f.match && f.match.segments) || [];
    const lead = sides.length === 2 ? (Number(sides[0].current ?? sides[0].primary) >= Number(sides[1].current ?? sides[1].primary) ? 0 : 1) : 0;
    const row = (i) => '<div class="r' + (i === lead ? ' w' : '') + '"><span class="n">' + entryName(f, i) + '</span>' +
      (segs.length ? '<span class="d pv">' + esc(segs.map((g) => g[i]).join(' · ')) + '</span>' : '') +
      '<span class="d c">' + esc(sides[i] ? (sides[i].current ?? sides[i].primary) : '') + '</span></div>';
    return '<a class="lv' + (on ? ' on' : '') + '" href="/s/' + esc(f.match ? f.match.shareToken : '') + '"><div class="m"><span>' +
      esc([f.event.sport && f.event.sport.name, f.event.name, f.groupName || f.roundName, f.court && f.court.name].filter(Boolean).join(' · ')) +
      '</span><b>● LIVE</b></div>' + row(0) + row(1) + '</a>';
  };
  async function showTournament() {
    try {
      const { tournament: t } = await get('/tournaments/' + key);
      document.title = t.name + ' · Tento';
      document.getElementById('open').href = APP + 'tournaments/' + t.id;
      if (!document.querySelector('nav.tn')) {
        document.querySelector('header').insertAdjacentHTML('afterend', '<nav class="tn"><a href="#draws">Draws</a><a href="#schedule">Schedule</a><a class="app" href="' + APP + 'tournaments/' + t.id + '">Get the app</a></nav>');
      }
      const events = await Promise.all(t.events.map((e) => get('/tournament-events/' + e.id).then((r) => r.event)));
      const all = events.flatMap((ev) => ev.fixtures.map((f) => ({ ...f, event: { ...f.event, sport: ev.sport } })));
      const real = all.filter((f) => f.status !== 'bye' && f.status !== 'cancelled');
      const played = real.filter((f) => f.status === 'completed').length;
      const liveNow = real.filter(isLive);
      const sports = [...new Set(events.map((e) => e.sport.name))];
      const players = new Set(events.flatMap((e) => e.entries.filter((x) => x.status === 'approved').flatMap((x) => (x.players || []).map((p) => p.playerId || p.displayName)))).size;
      statusEl.innerHTML = t.status === 'in_progress' ? '<span class="pill live"><i></i>LIVE</span>' : t.status === 'completed' ? '<span class="pill done">Complete</span>' : t.status === 'registration_open' ? '<span class="pill done">Entries open</span>' : '';
      const kicker = (sports.length > 1 ? ['Multi-sport', ...sports] : sports).join(' · ');
      const sub = [t.startsOn ? new Date(t.startsOn).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) + (t.endsOn && t.endsOn !== t.startsOn ? ' – ' + range(t.startsOn, t.endsOn) : '') : '', t.venue && t.venue.name, t.courts && t.courts.length ? t.courts.length + ' courts' : '', players ? players + ' players' : ''].filter(Boolean).join(' · ');
      const tile = (v, k) => '<div><div class="d v">' + esc(v) + '</div><div class="t">' + esc(k) + '</div></div>';
      let html = '<section class="thero"><span class="k">' + esc(kicker) + '</span><h1 class="d">' + esc(t.name) + '</h1>' +
        (sub ? '<span class="s">' + esc(sub) + '</span>' : '') + '<div class="tiles">' +
        tile(events.length, events.length === 1 ? 'Category' : 'Categories') +
        tile(real.length ? played + '/' + real.length : '—', 'Matches played') +
        tile(liveNow.length, 'Live right now') +
        tile(players || events.reduce((n, e) => n + e.entries.filter((x) => x.status === 'approved').length, 0), players ? 'Players' : 'Entries') + '</div></section>';
      if (liveNow.length) html += '<h2>Live now</h2>' + liveNow.map((f, i) => liveNowCard(f, i === 0)).join('');
      if (events.length) {
        const ev = events.find((e) => e.id === selected) || events[0];
        html += '<h2 id="draws">Draws</h2><div class="tabs">' + events.map((e) => '<button data-ev="' + e.id + '" aria-pressed="' + (e.id === ev.id) + '">' + esc((sports.length > 1 ? e.sport.name + ' · ' : '') + e.name) + '</button>').join('') + '</div>' +
          '<div style="display:flex;flex-direction:column;gap:10px">' + eventHtml(ev) + '</div>';
      }
      const upcoming = real.filter((f) => !isLive(f) && f.status !== 'completed' && f.scheduledAt).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)).slice(0, 6);
      if (upcoming.length) {
        html += '<h2 id="schedule">Up next</h2><div>' + upcoming.map((f) => '<div class="next"><span class="d tm">' + esc(clock(f.scheduledAt).replace(/\s?[AP]M$/i, '')) + '</span><div><div class="w">' + entryName(f, 0) + ' vs ' + entryName(f, 1) + '</div><div class="s">' +
          esc([f.event.sport && f.event.sport.name, f.event.name, f.groupName || f.roundName, f.court && f.court.name].filter(Boolean).join(' · ')) + '</div></div></div>').join('') + '</div>';
      }
      html += '<p class="foot">Scores update live, point by point.</p><a class="go" href="' + APP + '">Run your own tournament free with Tento</a>';
      app.innerHTML = html;
      app.querySelectorAll('[data-ev]').forEach((b) => b.addEventListener('click', () => { selected = b.dataset.ev; showTournament(); }));
      poll(showTournament, liveNow.length ? 5000 : 30000);
    } catch (e) { app.innerHTML = '<p class="muted">' + esc(e.message) + '</p>'; }
  }

  if (kind === 'match') showMatch();
  else if (kind === 'tournament') showTournament();
  else app.innerHTML = '<p class="muted">Not found</p>';
})();`;
