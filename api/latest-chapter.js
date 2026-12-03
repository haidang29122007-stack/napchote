// Vercel serverless function: GET /api/latest-chapter?title=Solo%20Leveling
// MangaDex rejects direct browser calls from other sites, so the lookup runs here.
// 1) search by title (top 3 by relevance)  2) use attributes.lastChapter if set
// 3) otherwise take the highest numeric chapter from /manga/{id}/aggregate.

const API = 'https://api.mangadex.org';
const HEADERS = { Accept: 'application/json', 'User-Agent': 'Napchote/2.0 (personal reading tracker)' };

const toNumber = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const titlesOf = (m) => {
  const a = (m && m.attributes) || {};
  const alt = Array.isArray(a.altTitles) ? a.altTitles.flatMap((x) => Object.values(x || {})) : [];
  return [...Object.values(a.title || {}), ...alt].map((t) => String(t).trim().toLowerCase());
};

export default async function handler(req, res) {
  const title = String((req.query && req.query.title) || '').trim().slice(0, 200);
  if (!title) {
    res.status(400).json({ error: 'Missing title' });
    return;
  }

  try {
    const search = await fetch(
      `${API}/manga?title=${encodeURIComponent(title)}&limit=3&order[relevance]=desc`,
      { headers: HEADERS },
    );
    if (!search.ok) throw new Error(`search ${search.status}`);
    const found = await search.json();
    const list = Array.isArray(found && found.data) ? found.data : [];
    if (!list.length) {
      res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
      res.status(200).json({ latest: null, source: 'mangadex' });
      return;
    }

    const wanted = title.toLowerCase();
    const manga = list.find((m) => titlesOf(m).includes(wanted)) || list[0];

    let latest = toNumber(manga.attributes && manga.attributes.lastChapter);
    if (!latest) {
      const agg = await fetch(`${API}/manga/${manga.id}/aggregate`, { headers: HEADERS });
      if (!agg.ok) throw new Error(`aggregate ${agg.status}`);
      const aj = await agg.json();
      let max = 0;
      Object.values((aj && aj.volumes) || {}).forEach((vol) => {
        Object.keys((vol && vol.chapters) || {}).forEach((key) => {
          const n = parseFloat(key); // keys like "none" are ignored
          if (Number.isFinite(n) && n > max) max = n;
        });
      });
      latest = max > 0 ? max : null;
    }

    res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=86400');
    res.status(200).json({ latest, mangaId: manga.id, source: 'mangadex' });
  } catch (err) {
    res.status(502).json({ error: 'Lookup failed', detail: String((err && err.message) || err) });
  }
}
