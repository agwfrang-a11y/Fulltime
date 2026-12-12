/* Fulltime: personal sports, news and weather app. Plain JS, no build step. */
{
'use strict';

/* ---------- Leagues (add more here; anything ESPN covers works) ---------- */
const LEAGUES = {
  pl:     {name:'Premier League',       short:'PL',   path:'soccer/eng.1',            color:'#3d195b'},
  champ:  {name:'Championship',         short:'EFL',  path:'soccer/eng.2',            color:'#1d4fa3'},
  ucl:    {name:'Champions League',     short:'UCL',  path:'soccer/uefa.champions',   color:'#0b1f5c'},
  nfl:    {name:'NFL',                  short:'NFL',  path:'football/nfl',            color:'#013369'},
  nba:    {name:'NBA',                  short:'NBA',  path:'basketball/nba',          color:'#c9082a'},
  nhl:    {name:'NHL',                  short:'NHL',  path:'hockey/nhl',              color:'#222222'},
  mlb:    {name:'MLB',                  short:'MLB',  path:'baseball/mlb',            color:'#0a6e3a'},
  cfb:    {name:'College Football',     short:'CFB',  path:'football/college-football', color:'#8a5a2b'},
  cbb:    {name:'College Basketball',   short:'CBB',  path:'basketball/mens-college-basketball', color:'#e0701b'},
  wcbb:   {name:"Women's College Basketball", short:'WCBB', path:'basketball/womens-college-basketball', color:'#b5487a'},
  l1:     {name:'League One',           short:'L1',   path:'soccer/eng.3',            color:'#4a6b8a'},
  fac:    {name:'FA Cup',               short:'FAC',  path:'soccer/eng.fa',           color:'#a3122a'},
  efl:    {name:'League Cup',           short:'CUP',  path:'soccer/eng.league_cup',   color:'#2b7a4b'},
  uel:    {name:'Europa League',        short:'UEL',  path:'soccer/uefa.europa',      color:'#f07a00'},
  spl:    {name:'Scottish Premiership', short:'SPFL', path:'soccer/sco.1',            color:'#3a2a7a'},
  laliga: {name:'LaLiga',               short:'LIGA', path:'soccer/esp.1',            color:'#e0442c'},
  bund:   {name:'Bundesliga',           short:'BUN',  path:'soccer/ger.1',            color:'#c8102e'},
  seriea: {name:'Serie A',              short:'SA',   path:'soccer/ita.1',            color:'#0a3a7a'},
  ligue1: {name:'Ligue 1',              short:'L1F',  path:'soccer/fra.1',            color:'#0d2a4a'},
  mls:    {name:'MLS',                  short:'MLS',  path:'soccer/usa.1',            color:'#1b3a6b'},
  wnba:   {name:'WNBA',                 short:'WNBA', path:'basketball/wnba',         color:'#f26a21'},
};
const SPECIAL = {
  news:    {name:'News',    short:'News', color:'#121212', href:'#news'},
  weather: {name:'Weather', short:'Wx',   color:'#2a7fd4', href:'#weather'},
};
const DEFAULT_SHORTCUTS = ['pl','champ','ucl','nfl','nba','nhl','mlb','cfb','cbb','news','weather'];
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
const LIVE_REFRESH_MS = 60 * 1000;
const NEWS_REFRESH_MS = 30 * 60 * 1000;

/* ---------- Small helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const store = {
  get(k, d){ try { const v = localStorage.getItem('ft.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v){ try { localStorage.setItem('ft.' + k, JSON.stringify(v)); } catch {} },
};
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const hhmm = d => d.toLocaleTimeString('en-GB', {hour:'2-digit', minute:'2-digit'});
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
function ago(iso){
  const t = new Date(iso); if (isNaN(t)) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return t.toLocaleDateString('en-GB', {day:'numeric', month:'short'});
}
function dayLabel(d){
  const t = new Date();
  if (sameDay(d, t)) return 'Today';
  if (sameDay(d, addDays(t, -1))) return 'Yesterday';
  if (sameDay(d, addDays(t, 1))) return 'Tomorrow';
  return d.toLocaleDateString('en-GB', {weekday:'short', day:'numeric', month:'short'});
}

/* ---------- Fetch with short memory cache + offline fallback ---------- */
const mem = new Map();
async function getJSON(url, maxAge = 60000){
  const hit = mem.get(url);
  if (hit && Date.now() - hit.t < maxAge) return hit.data;
  try {
    const r = await fetch(url, {cache:'no-store'});
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    mem.set(url, {t:Date.now(), data});
    if (JSON.stringify(data).length < 400000) store.set('c:' + url, data);
    return data;
  } catch (e) {
    if (hit) return hit.data;
    const old = store.get('c:' + url, null);
    if (old) return old;
    throw e;
  }
}
const settle = ps => Promise.allSettled(ps).then(rs => rs.map(r => r.status === 'fulfilled' ? r.value : null));

/* ---------- ESPN parsing ---------- */
function parseEvent(ev, id){
  const c = ev.competitions?.[0] || {};
  // Football lists home team first (UK style); US sports list away team first.
  const homeFirst = LEAGUES[id]?.path.startsWith('soccer');
  const teams = (c.competitors || []).slice().sort((a, b) => ((a.homeAway === 'home') - (b.homeAway === 'home')) * (homeFirst ? -1 : 1));
  const st = ev.status?.type || c.status?.type || {};
  const tv = [...new Set([
    ...(c.broadcasts || []).flatMap(b => b.names || []),
    ...(c.geoBroadcasts || []).map(g => g.media?.shortName).filter(Boolean),
  ])];
  const link = (ev.links || []).find(l => (l.rel || []).includes('summary') || (l.rel || []).includes('live'))?.href || ev.links?.[0]?.href || '';
  return {
    id: ev.id, league: id, date: new Date(ev.date),
    state: st.state || 'pre', detail: st.shortDetail || st.detail || '', completed: !!st.completed,
    tv, link,
    teams: teams.map(t => ({
      name: t.team?.shortDisplayName || t.team?.displayName || t.athlete?.displayName || '?',
      abbr: t.team?.abbreviation || '',
      logo: t.team?.logo || '',
      score: t.score ?? '',
      winner: !!t.winner,
    })),
    highlights: (c.highlights || []).map(h => ({
      title: h.headline || h.description || 'Highlights',
      img: h.thumbnail || h.images?.[0]?.url || '',
      href: h.links?.web?.href || h.links?.mobile?.href || h.links?.source?.href || '',
      league: id,
    })).filter(h => h.href),
  };
}
function statusText(g){
  if (g.state === 'pre') return sameDay(g.date, new Date()) ? hhmm(g.date) : `${g.date.toLocaleDateString('en-GB', {weekday:'short'})} ${hhmm(g.date)}`;
  if (g.state === 'post') return /final|ft|full/i.test(g.detail) ? (LEAGUES[g.league]?.path.startsWith('soccer') ? 'FT' : 'Final') : (g.detail || 'Final');
  return g.detail || 'Live';
}
function parseArticles(data, id){
  return (data?.articles || []).map(a => {
    const imgs = a.images || [];
    const head = imgs.find(i => i.type === 'header') || imgs.find(i => i.url && i.type !== 'Media') || imgs[0];
    return {
      id: String(a.id || a.headline), league: id, title: a.headline || '', desc: a.description || '',
      by: a.byline || '', time: a.published || a.lastModified || '',
      img: head?.url || '', video: a.type === 'Media' || a.type === 'video',
      href: a.links?.web?.href || a.links?.mobile?.href || '',
    };
  }).filter(a => a.title && a.href);
}

const scoreboard = (id, date) => getJSON(ESPN + LEAGUES[id].path + '/scoreboard' + (date ? '?dates=' + date : ''), 45000)
  .then(d => (d.events || []).map(e => parseEvent(e, id)));
const leagueNews = id => getJSON(ESPN + LEAGUES[id].path + '/news?limit=15', 10 * 60000).then(d => parseArticles(d, id));

/* ---------- Shortcuts ---------- */
let shortcuts = store.get('shortcuts', DEFAULT_SHORTCUTS).filter(k => LEAGUES[k] || SPECIAL[k]);
if (!shortcuts.length) shortcuts = DEFAULT_SHORTCUTS.slice();
const leagueIds = () => shortcuts.filter(k => LEAGUES[k]);
const info = k => LEAGUES[k] || SPECIAL[k];
const hrefFor = k => SPECIAL[k]?.href || '#l-' + k;

function renderShortcuts(route){
  const editBub = `<a class="sc edit${route === 'edit' ? ' on' : ''}" href="#edit"><div class="bub"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg></div>Edit</a>`;
  $('#shortcuts').innerHTML = editBub + shortcuts.map(k => {
    const i = info(k), on = route === k || route === 'l-' + k;
    const inner = k === 'weather' ? weatherBubble() : esc(i.short);
    return `<a class="sc${on ? ' on' : ''}" href="${hrefFor(k)}"><div class="bub" style="background:${i.color}">${inner}</div>${esc(i.short === 'Wx' ? 'Weather' : i.short)}</a>`;
  }).join('');
  const on = $('#shortcuts .sc.on');
  if (on) on.scrollIntoView({block:'nearest', inline:'nearest'});
}
function weatherBubble(){
  const w = store.get('wxmini', null);
  return w ? `<span style="font-size:17px">${esc(w.icon)}<br>${esc(w.t)}°</span>` : '☀︎';
}

/* ---------- Score strip ---------- */
let lastGames = [];
function chip(g){
  const live = g.state === 'in';
  const showScore = g.state !== 'pre';
  return `<a class="chip" href="${esc(safeUrl(g.link) || '#scores')}" ${g.link ? 'target="_blank" rel="noopener"' : ''}>
    <div class="meta"><span>${esc(LEAGUES[g.league].short)}</span><span class="${live ? 'live' : ''}">${esc(statusText(g))}</span></div>
    ${g.teams.map(t => `<div class="row"><span>${t.logo ? `<img src="${esc(t.logo)}" alt="" loading="lazy">` : ''}${esc(t.abbr || t.name)}</span><b>${showScore ? esc(t.score) : ''}</b></div>`).join('')}
  </a>`;
}
function stripPick(games){
  const now = Date.now(), day = 864e5;
  const rank = g => g.state === 'in' ? 0 : g.state === 'pre' ? 1 : 2;
  return games.filter(g => g.state === 'in' || Math.abs(g.date - now) < day * 1.1)
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.date - a.date : a.date - b.date))
    .slice(0, 40);
}
async function loadStrip(ids){
  const lists = await settle(ids.map(id => scoreboard(id)));
  const games = lists.flat().filter(Boolean);
  lastGames = games;
  $('#strip').innerHTML = stripPick(games).map(chip).join('');
  return games;
}

/* ---------- Story blocks ---------- */
function leadHTML(a){
  return `<a class="lead" href="${esc(safeUrl(a.href))}" target="_blank" rel="noopener">
    <div class="ph">${a.img ? `<img src="${esc(a.img)}" alt="">` : ''}</div>
    <h2>${esc(a.title)}</h2>${a.desc ? `<p>${esc(a.desc)}</p>` : ''}
    <div class="by"><span class="tag">${esc(tagOf(a))}</span>${a.by ? `<span>${esc(a.by)}</span>` : ''}<span>${esc(ago(a.time))}</span></div></a>`;
}
function storyHTML(a){
  return `<a class="story${a.img ? '' : ' noimg'}" href="${esc(safeUrl(a.href))}" target="_blank" rel="noopener">
    <div><h3>${esc(a.title)}</h3><div class="by"><span class="tag">${esc(tagOf(a))}</span><span>${esc(ago(a.time))}</span></div></div>
    ${a.img ? `<div class="th"><img src="${esc(a.img)}" alt="" loading="lazy"></div>` : ''}</a>`;
}
const tagOf = a => a.source || LEAGUES[a.league]?.short || '';
function clipsHTML(clips){
  if (!clips.length) return '';
  return `<h2 class="sec">Clips and highlights <small>opens ESPN</small></h2><div class="clips">${clips.slice(0, 12).map(c =>
    `<a class="clip" href="${esc(safeUrl(c.href))}" target="_blank" rel="noopener"><div class="ph">${c.img ? `<img src="${esc(c.img)}" alt="" loading="lazy">` : ''}</div>${esc(c.title)}</a>`).join('')}</div>`;
}
function mergeStories(lists){
  const seen = new Set(), out = [];
  for (const a of lists.flat().filter(Boolean)) { if (!seen.has(a.id)) { seen.add(a.id); out.push(a); } }
  return out.sort((a, b) => new Date(b.time) - new Date(a.time));
}
const skeleton = () => `<div class="skel" style="aspect-ratio:16/9"></div><div style="padding:16px"><div class="skel" style="height:26px;margin-bottom:8px"></div><div class="skel" style="height:26px;width:70%"></div></div>`;

/* ---------- Views ---------- */
async function viewHome(v){
  v.innerHTML = skeleton();
  const ids = leagueIds();
  const [games, lists, news] = await Promise.all([loadStrip(ids), settle(ids.map(leagueNews)), loadNews().catch(() => null)]);
  const all = mergeStories(lists);
  const stories = all.filter(a => !a.video);
  const clips = [...all.filter(a => a.video && a.img), ...games.flatMap(g => g.highlights)];
  const lead = stories.find(a => a.img) || stories[0];
  const rest = stories.filter(a => a !== lead);
  const top = news?.sections?.[0]?.items?.slice(0, 4) || [];
  v.innerHTML = (lead ? leadHTML(lead) : '<p class="note">No stories yet. Pull to refresh or tap ↻.</p>')
    + rest.slice(0, 6).map(storyHTML).join('')
    + clipsHTML(clips)
    + (top.length ? `<h2 class="sec"><a href="#news">Top news</a> <small><a href="#news">More</a></small></h2>` + top.map(storyHTML).join('') : '')
    + (rest.length > 6 ? `<h2 class="sec">More sport</h2>` + rest.slice(6, 30).map(storyHTML).join('') : '')
    + `<p class="updated">Updated ${hhmm(new Date())}</p>`;
}

async function viewLeague(v, id){
  const L = LEAGUES[id];
  v.innerHTML = `<h2 class="sec" style="margin-top:14px">${esc(L.name)}</h2>` + skeleton();
  const [games, news] = await Promise.all([loadStrip([id]), leagueNews(id).catch(() => [])]);
  const stories = news.filter(a => !a.video), lead = stories.find(a => a.img);
  const clips = [...news.filter(a => a.video && a.img), ...games.flatMap(g => g.highlights)];
  const sorted = games.slice().sort((a, b) => a.date - b.date);
  v.innerHTML = `<h2 class="sec" style="margin-top:14px">${esc(L.name)} <small><a href="#scores-${id}">All fixtures</a></small></h2>`
    + (sorted.length ? `<section class="lg">${sorted.map(gameHTML).join('')}</section>` : '<p class="note">No games in the current round.</p>')
    + (lead ? `<div style="margin-top:16px">${leadHTML(lead)}</div>` : '')
    + stories.filter(a => a !== lead).map(storyHTML).join('')
    + clipsHTML(clips)
    + `<p class="updated">Updated ${hhmm(new Date())}</p>`;
}

function gameHTML(g){
  const live = g.state === 'in', show = g.state !== 'pre';
  const day = sameDay(g.date, new Date()) ? '' : g.date.toLocaleDateString('en-GB', {weekday:'short', day:'numeric', month:'short'}) + ' · ';
  return `<a class="game" href="${esc(safeUrl(g.link) || '#')}" target="_blank" rel="noopener">
    <div>${g.teams.map(t => `<div class="t${g.completed && t.winner ? ' win' : ''}">${t.logo ? `<img src="${esc(t.logo)}" alt="" loading="lazy">` : ''}${esc(t.name)}</div>`).join('')}</div>
    <div class="sc2">${show ? g.teams.map(t => `<div>${esc(t.score)}</div>`).join('') : ''}</div>
    <div class="st"><span class="${live ? 'live' : ''}">${g.state === 'pre' ? esc(day + hhmm(g.date)) : esc(statusText(g))}</span>
      <span class="tv">${g.tv.map(n => `<span>${esc(n)}</span>`).join('')}</span></div></a>`;
}

let scoreDay = 0, scoreFilter = 'all';
async function viewScores(v, only){
  if (only) scoreFilter = only;
  const today = new Date(), d = addDays(today, scoreDay);
  const dayChips = Array.from({length:11}, (_, i) => i - 3).map(n =>
    `<button class="day${n === scoreDay ? ' on' : ''}" data-day="${n}">${esc(dayLabel(addDays(today, n)))}</button>`).join('');
  const ids = leagueIds();
  const filt = `<button class="day${scoreFilter === 'all' ? ' on' : ''}" data-f="all">All</button>` + ids.map(id =>
    `<button class="day${scoreFilter === id ? ' on' : ''}" data-f="${id}">${esc(LEAGUES[id].short)}</button>`).join('');
  v.innerHTML = `<div class="days">${dayChips}</div><div class="filter">${filt}</div><div id="games">${skeleton()}</div>`;
  v.querySelector('.days .on')?.scrollIntoView({block:'nearest', inline:'center'});
  v.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.day) scoreDay = +b.dataset.day;
    if (b.dataset.f) scoreFilter = b.dataset.f;
    viewScores(v);
  };
  const want = scoreFilter === 'all' ? ids : [scoreFilter];
  const res = await settle(want.flatMap(id => [scoreboard(id, ymd(addDays(d, -1))), scoreboard(id, ymd(d))]));
  const seen = new Set();
  const games = res.flat().filter(g => g && sameDay(g.date, d) && !seen.has(g.league + g.id) && seen.add(g.league + g.id));
  const box = v.querySelector('#games'); if (!box) return;
  lastGames = games;
  box.innerHTML = want.map(id => {
    const gs = games.filter(g => g.league === id).sort((a, b) => (a.state === 'in' ? -1 : 0) - (b.state === 'in' ? -1 : 0) || a.date - b.date);
    if (!gs.length) return '';
    return `<section class="lg"><h3><i style="background:${LEAGUES[id].color}"></i>${esc(LEAGUES[id].name)}</h3>${gs.map(gameHTML).join('')}</section>`;
  }).join('') || `<p class="note">No games on ${esc(dayLabel(d).toLowerCase())} for these leagues.</p>`;
  box.insertAdjacentHTML('beforeend', `<p class="updated">Times are UK time. TV channels are US listings from ESPN.</p>`);
}

/* ---------- News (news.json is built every 30 min by the GitHub Action) ---------- */
async function loadNews(){
  const d = await getJSON('news.json?v=' + Math.floor(Date.now() / 300000), 5 * 60000);
  for (const s of d.sections || []) s.items = (s.items || []).map(i => ({...i, href:i.link, time:i.published, source:i.source}));
  return d;
}
let newsTab = 0;
async function viewNews(v){
  v.innerHTML = skeleton();
  let d;
  try { d = await loadNews(); } catch {
    v.innerHTML = `<p class="note">The UK and world news feed starts once the app is live on GitHub Pages. It refreshes every 30 minutes.</p>`;
    return;
  }
  const secs = (d.sections || []).filter(s => s.items.length);
  if (newsTab >= secs.length) newsTab = 0;
  const s = secs[newsTab];
  v.innerHTML = `<div class="filter" style="padding-top:12px">${secs.map((x, i) => `<button class="day${i === newsTab ? ' on' : ''}" data-i="${i}">${esc(x.title)}</button>`).join('')}</div>`
    + (s ? ((s.items[0]?.image ? leadHTML({...s.items[0], img:s.items[0].image, desc:s.items[0].summary}) : storyHTML(s.items[0]))
      + s.items.slice(1).map(i => storyHTML({...i, img:i.image})).join('')) : '<p class="note">No headlines right now.</p>')
    + `<p class="updated">From BBC News and The Guardian · updated ${esc(ago(d.updated))}</p>`;
  v.onclick = e => { const b = e.target.closest('button[data-i]'); if (b) { newsTab = +b.dataset.i; viewNews(v); } };
}

/* ---------- Weather (Open-Meteo, phone location) ---------- */
const WX = {0:['Clear','☀️','🌙'],1:['Mostly clear','🌤️','🌙'],2:['Partly cloudy','⛅','☁️'],3:['Overcast','☁️','☁️'],45:['Fog','🌫️'],48:['Freezing fog','🌫️'],
  51:['Light drizzle','🌦️'],53:['Drizzle','🌦️'],55:['Heavy drizzle','🌧️'],56:['Freezing drizzle','🌧️'],57:['Freezing drizzle','🌧️'],
  61:['Light rain','🌦️'],63:['Rain','🌧️'],65:['Heavy rain','🌧️'],66:['Freezing rain','🌧️'],67:['Freezing rain','🌧️'],
  71:['Light snow','🌨️'],73:['Snow','🌨️'],75:['Heavy snow','❄️'],77:['Snow grains','🌨️'],80:['Showers','🌦️'],81:['Showers','🌧️'],82:['Heavy showers','⛈️'],
  85:['Snow showers','🌨️'],86:['Snow showers','❄️'],95:['Thunderstorm','⛈️'],96:['Thunderstorm, hail','⛈️'],99:['Thunderstorm, hail','⛈️']};
const wxDesc = c => (WX[c] || ['—'])[0];
const wxIcon = (c, day = 1) => { const w = WX[c] || ['', '🌡️']; return (!day && w[2]) ? w[2] : w[1]; };

function locate(){
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('no geolocation'));
    navigator.geolocation.getCurrentPosition(p => res({lat:+p.coords.latitude.toFixed(3), lon:+p.coords.longitude.toFixed(3)}), rej, {maximumAge:15 * 60000, timeout:12000});
  });
}
async function placeName(lat, lon){
  try {
    const d = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`, 6 * 3600000);
    return d.city || d.locality || d.principalSubdivision || '';
  } catch { return ''; }
}
async function viewWeather(v){
  let loc = store.get('loc', null);
  v.innerHTML = skeleton();
  if (!loc || loc.auto) {
    try { const p = await locate(); loc = {...p, auto:true, name: await placeName(p.lat, p.lon)}; store.set('loc', loc); }
    catch { if (!loc) return weatherSearch(v, 'Allow location for local weather, or search for a town.'); }
  }
  const q = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}`
    + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day'
    + '&hourly=temperature_2m,weather_code,precipitation_probability,is_day'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max'
    + '&timezone=auto&forecast_days=7&wind_speed_unit=mph';
  let d;
  try { d = await getJSON(q, 10 * 60000); } catch { v.innerHTML = '<p class="note">Weather is unavailable right now.</p>'; return; }
  const c = d.current, H = d.hourly, D = d.daily;
  store.set('wxmini', {icon:wxIcon(c.weather_code, c.is_day), t:Math.round(c.temperature_2m)});
  const nowIdx = Math.max(0, H.time.findIndex(t => t >= c.time.slice(0, 13)));
  const hrs = H.time.slice(nowIdx, nowIdx + 24).map((t, i) => {
    const j = nowIdx + i, p = H.precipitation_probability[j];
    return `<div class="hr"><div>${i ? esc(t.slice(11, 13)) : 'Now'}</div><div class="e">${wxIcon(H.weather_code[j], H.is_day[j])}</div><b>${Math.round(H.temperature_2m[j])}°</b><div class="rain">${p >= 20 ? p + '%' : ''}</div></div>`;
  }).join('');
  const lo = Math.min(...D.temperature_2m_min), hi = Math.max(...D.temperature_2m_max), span = Math.max(1, hi - lo);
  const days = D.time.map((t, i) => {
    const a = D.temperature_2m_min[i], b = D.temperature_2m_max[i];
    const name = i ? new Date(t + 'T12:00').toLocaleDateString('en-GB', {weekday:'short'}) : 'Today';
    const p = D.precipitation_probability_max[i];
    return `<div class="dx"><span>${esc(name)}</span><span>${wxIcon(D.weather_code[i])}</span><span class="lo">${Math.round(a)}°</span>
      <div class="bar"><i style="left:${(a - lo) / span * 100}%;right:${100 - (b - lo) / span * 100}%"></i></div><b style="text-align:right">${Math.round(b)}°</b></div>`;
  }).join('');
  v.innerHTML = `<div class="wx-now"><div><div class="place">${esc(loc.name || 'Your location')}</div><div class="temp">${Math.round(c.temperature_2m)}°</div>
      <div class="desc">${esc(wxDesc(c.weather_code))} · feels ${Math.round(c.apparent_temperature)}°</div>
      <div class="desc">H ${Math.round(D.temperature_2m_max[0])}° L ${Math.round(D.temperature_2m_min[0])}°</div></div>
      <div class="big">${wxIcon(c.weather_code, c.is_day)}</div></div>
    <div class="hours">${hrs}</div>
    <div class="wx-extra">
      <div>Rain chance<b>${D.precipitation_probability_max[0] ?? 0}%</b></div>
      <div>Wind<b>${Math.round(c.wind_speed_10m)} mph</b></div>
      <div>Humidity<b>${c.relative_humidity_2m}%</b></div>
      <div>UV index<b>${Math.round(D.uv_index_max[0] ?? 0)}</b></div>
      <div>Sunrise<b>${esc(D.sunrise[0].slice(11))}</b></div>
      <div>Sunset<b>${esc(D.sunset[0].slice(11))}</b></div>
    </div>
    <h2 class="sec">7 days</h2><div class="daysx">${days}</div>
    <p class="note"><button class="btn ghost" id="wxloc">${loc.auto ? 'Choose another place' : 'Use my location'}</button></p>
    <p class="updated">Forecast from Open-Meteo</p>`;
  $('#wxloc').onclick = () => {
    if (loc.auto) weatherSearch(v);
    else { store.set('loc', null); viewWeather(v); }
  };
}
function weatherSearch(v, msg = ''){
  v.innerHTML = `<form id="wxf" style="padding:16px"><p class="note" style="padding:0 0 10px">${esc(msg)}</p>
    <input id="wxq" type="search" placeholder="Town or city" autocomplete="off" style="width:100%;font-size:16px;padding:12px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink)">
    <div id="wxr"></div><p class="note"><button type="button" class="btn ghost" id="wxme">Use my location</button></p></form>`;
  $('#wxme').onclick = () => { store.set('loc', null); viewWeather(v); };
  $('#wxf').onsubmit = async e => {
    e.preventDefault();
    const name = $('#wxq').value.trim(); if (!name) return;
    try {
      const d = await getJSON('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=' + encodeURIComponent(name), 3600000);
      const rs = d.results || [];
      $('#wxr').innerHTML = rs.length ? rs.map((r, i) => `<button type="button" class="day" style="display:block;width:100%;text-align:left;margin-top:8px" data-r="${i}">${esc(r.name)}${r.admin1 ? ', ' + esc(r.admin1) : ''}${r.country ? ', ' + esc(r.country) : ''}</button>`).join('') : '<p class="note">No places found.</p>';
      $('#wxr').onclick = ev => {
        const b = ev.target.closest('[data-r]'); if (!b) return;
        const r = rs[+b.dataset.r];
        store.set('loc', {lat:r.latitude, lon:r.longitude, name:r.name, auto:false});
        viewWeather(v);
      };
    } catch { $('#wxr').innerHTML = '<p class="note">Search is unavailable right now.</p>'; }
  };
}

/* ---------- Edit shortcuts ---------- */
function viewEdit(v){
  const avail = [...Object.keys(LEAGUES), ...Object.keys(SPECIAL)].filter(k => !shortcuts.includes(k));
  const dot = k => `<span class="dot" style="background:${info(k).color}">${esc(info(k).short)}</span>`;
  v.innerHTML = `<h2 class="sec" style="margin-top:14px">Your shortcuts</h2>
    <ul class="edit-list">${shortcuts.map((k, i) => `<li>${dot(k)}<span class="nm">${esc(info(k).name)}</span>
      <button class="mini" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button>
      <button class="mini" data-dn="${i}" aria-label="Move down" ${i < shortcuts.length - 1 ? '' : 'disabled'}>↓</button>
      <button class="mini" data-rm="${i}" aria-label="Remove">✕</button></li>`).join('')}</ul>
    <h2 class="sec">Add more</h2>
    <ul class="edit-list">${avail.map(k => `<li>${dot(k)}<span class="nm">${esc(info(k).name)}</span><button class="mini add" data-add="${k}" aria-label="Add">+</button></li>`).join('') || '<li class="note">Everything is added.</li>'}</ul>
    <p class="note"><button class="btn ghost" id="reset">Reset to default</button> <a class="btn" href="#home">Done</a></p>`;
  v.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.up) { const i = +d.up; [shortcuts[i - 1], shortcuts[i]] = [shortcuts[i], shortcuts[i - 1]]; }
    else if (d.dn) { const i = +d.dn; [shortcuts[i + 1], shortcuts[i]] = [shortcuts[i], shortcuts[i + 1]]; }
    else if (d.rm) shortcuts.splice(+d.rm, 1);
    else if (d.add) shortcuts.push(d.add);
    else if (b.id === 'reset') shortcuts = DEFAULT_SHORTCUTS.slice();
    else return;
    store.set('shortcuts', shortcuts);
    renderShortcuts('edit'); viewEdit(v);
  };
}

/* ---------- Router ---------- */
let route = '';
async function show(force){
  const h = (location.hash || '#home').slice(1);
  route = h;
  const v = $('#view');
  v.onclick = null;
  const tab = h.startsWith('scores') ? 'scores' : ['news', 'weather'].includes(h) ? h : 'home';
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  renderShortcuts(h);
  const stripOn = h === 'home' || h.startsWith('l-');
  $('#strip').style.display = stripOn ? '' : 'none';
  if (!force) window.scrollTo(0, 0);
  try {
    if (h.startsWith('l-') && LEAGUES[h.slice(2)]) await viewLeague(v, h.slice(2));
    else if (h.startsWith('scores')) await viewScores(v, LEAGUES[h.slice(7)] ? h.slice(7) : null);
    else if (h === 'news') await viewNews(v);
    else if (h === 'weather') await viewWeather(v);
    else if (h === 'edit') viewEdit(v);
    else await viewHome(v);
  } catch (e) {
    console.error(e);
    v.innerHTML = `<p class="note">Couldn't load this right now. Check your connection and tap ↻.</p>`;
  }
  if (h === 'weather') renderShortcuts(h);
}
window.addEventListener('hashchange', () => show());
$('#refresh').onclick = async () => {
  mem.clear();
  const b = $('#refresh'); b.classList.add('spin');
  await show(true); b.classList.remove('spin');
};

/* Live refresh: every minute while a game is live and the app is open. News every 30 min. */
let lastFull = Date.now();
setInterval(() => {
  if (document.hidden || !['home', 'scores'].some(p => route.startsWith(p)) && !route.startsWith('l-')) return;
  if (lastGames.some(g => g.state === 'in') || Date.now() - lastFull > NEWS_REFRESH_MS) { lastFull = Date.now(); show(true); }
}, LIVE_REFRESH_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastFull > 5 * 60000) { lastFull = Date.now(); mem.clear(); show(true); } });

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
show();
}
