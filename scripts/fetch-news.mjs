// Builds news.json from free BBC News and Guardian RSS feeds.
// Run by .github/workflows/news.yml every 30 minutes (RSS feeds don't allow direct browser access).
// No dependencies: Node 20+.
import { writeFile } from 'node:fs/promises';

const SECTIONS = [
  { id: 'top',   title: 'Top stories', feeds: [['BBC', 'https://feeds.bbci.co.uk/news/rss.xml'], ['Guardian', 'https://www.theguardian.com/uk/rss']] },
  { id: 'uk',    title: 'UK',          feeds: [['BBC', 'https://feeds.bbci.co.uk/news/uk/rss.xml'], ['Guardian', 'https://www.theguardian.com/uk-news/rss']] },
  { id: 'world', title: 'World',       feeds: [['BBC', 'https://feeds.bbci.co.uk/news/world/rss.xml'], ['Guardian', 'https://www.theguardian.com/world/rss']] },
  { id: 'biz',   title: 'Business',    feeds: [['BBC', 'https://feeds.bbci.co.uk/news/business/rss.xml'], ['Guardian', 'https://www.theguardian.com/uk/business/rss']] },
  { id: 'tech',  title: 'Tech',        feeds: [['BBC', 'https://feeds.bbci.co.uk/news/technology/rss.xml'], ['Guardian', 'https://www.theguardian.com/uk/technology/rss']] },
];
const PER_SECTION = 30;

const decode = s => s
  .replace(/^<!\[CDATA\[|\]\]>$/g, '')
  .replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  .trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? decode(m[1]) : ''; };

function image(item) {
  // Guardian: several <media:content width=".." url="..">; BBC: <media:thumbnail url="..">
  const opts = [...item.matchAll(/<media:(?:content|thumbnail)\b([^>]*)>/gi)].map(m => ({
    url: (m[1].match(/url="([^"]+)"/) || [])[1],
    w: +((m[1].match(/width="(\d+)"/) || [])[1] || 0),
  })).filter(o => o.url);
  if (!opts.length) return '';
  opts.sort((a, b) => Math.abs(a.w - 460) - Math.abs(b.w - 460));
  return decode(opts[0].url).replace(/\/standard\/\d+\//, '/standard/480/');
}

async function feed(source, url) {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (personal news reader)' } });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  const xml = await r.text();
  return [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map(([it]) => ({
    title: tag(it, 'title'),
    link: tag(it, 'link').split('#')[0].split('?at_')[0],
    summary: tag(it, 'description').slice(0, 280),
    published: new Date(tag(it, 'pubDate') || tag(it, 'dc:date') || Date.now()).toISOString(),
    image: image(it),
    source,
  })).filter(i => i.title && /^https?:/.test(i.link));
}

const sections = [];
for (const s of SECTIONS) {
  const lists = await Promise.allSettled(s.feeds.map(([src, url]) => feed(src, url)));
  lists.filter(l => l.status === 'rejected').forEach(l => console.warn('feed failed:', l.reason?.message));
  const seen = new Set();
  // Interleave sources so neither dominates, newest first within each.
  const per = lists.map(l => l.status === 'fulfilled' ? l.value.sort((a, b) => b.published.localeCompare(a.published)) : []);
  const items = [];
  for (let i = 0; items.length < PER_SECTION && per.some(p => p[i]); i++) {
    for (const p of per) {
      const it = p[i];
      if (it && !seen.has(it.title.toLowerCase())) { seen.add(it.title.toLowerCase()); items.push(it); }
    }
  }
  sections.push({ id: s.id, title: s.title, items: items.slice(0, PER_SECTION) });
}

if (!sections.some(s => s.items.length)) { console.error('No items from any feed; keeping the old news.json'); process.exit(1); }
await writeFile('news.json', JSON.stringify({ updated: new Date().toISOString(), sections }));
console.log('news.json:', sections.map(s => `${s.id}=${s.items.length}`).join(' '));
