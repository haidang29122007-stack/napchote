// Vercel serverless proxy for metadata sources that block browser calls (CORS / IP rate limits).
// GET /api/meta-search?source=mangaupdates|jikan|googlebooks&q=Solo%20Leveling[&mode=author]
// Always answers { items: [...] } in the shared result shape used by src/search.js.

const TIMEOUT_MS = 4500;
const UA = 'Napchote/2.0 (personal reading tracker)';

const https = (u) => {
  const s = String(u || '')
    .trim()
    .replace(/^http:\/\//i, 'https://');
  return /^https:\/\//i.test(s) ? s : '';
};
const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const MU_KIND = {
  manga: 'Manga',
  manhwa: 'Manhwa',
  manhua: 'Manhua',
  novel: 'Novel',
  oel: 'Comic',
  doujinshi: 'Comic',
};
const JIKAN_KIND = {
  manga: 'Manga',
  manhwa: 'Manhwa',
  manhua: 'Manhua',
  'light novel': 'Novel',
  novel: 'Novel',
  'one-shot': 'Manga',
  doujinshi: 'Comic',
};

const list = (v) => (Array.isArray(v) ? v : []);
// "Sung-Lak, Jang" -> "Jang Sung-Lak" (MAL stores names as "Last, First").
const flipName = (n) => {
  const s = String(n || '').trim();
  const parts = s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return parts.length === 2 ? `${parts[1]} ${parts[0]}` : s;
};
const fold = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

async function getJson(url, init, signal) {
  const res = await fetch(url, {
    ...init,
    signal,
    headers: { Accept: 'application/json', 'User-Agent': UA, ...(init && init.headers) },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function mangaUpdates(q, signal) {
  const json = await getJson(
    'https://api.mangaupdates.com/v1/series/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ search: q, perpage: 8 }),
    },
    signal,
  );
  return (json.results || []).slice(0, 8).map((r) => {
    const s = r.record || {};
    const kind = MU_KIND[String(s.type || '').toLowerCase()] || 'Comic';
    return {
      id: `mu-${s.series_id}`,
      source: 'mangaupdates',
      title: String(s.title || r.hit_title || 'Untitled'),
      altTitle: r.hit_title && r.hit_title !== s.title ? String(r.hit_title) : '',
      kind,
      category: kind === 'Novel' ? 'Novel' : 'Comic',
      year: s.year || '',
      statusLabel: s.completed ? 'Finished' : '',
      chapters: num(s.latest_chapter),
      genres: (s.genres || []).map((g) => String(g.genre || g)).filter(Boolean),
      coverUrl: https(s.image && s.image.url && (s.image.url.original || s.image.url.thumb)),
      siteUrl: https(s.url),
    };
  });
}

// Author mode: best-matching MangaUpdates author, then their series.
async function mangaUpdatesByAuthor(q, signal) {
  const found = await getJson(
    'https://api.mangaupdates.com/v1/authors/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ search: q, perpage: 1 }),
    },
    signal,
  );
  const rec = (list(found.results)[0] || {}).record || {};
  const authorId = rec.id || rec.author_id;
  if (!authorId) return [];
  const works = await getJson(
    `https://api.mangaupdates.com/v1/authors/${authorId}/series`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderby: 'year' }) },
    signal,
  );
  const author = String(rec.name || q);
  return list(works.series_list)
    .slice(0, 12)
    .map((w) => {
      const kind = MU_KIND[String(w.type || '').toLowerCase()] || 'Comic';
      return {
        id: `mu-${w.series_id}`,
        source: 'mangaupdates',
        title: String(w.title || 'Untitled'),
        altTitle: '',
        kind,
        category: kind === 'Novel' ? 'Novel' : 'Comic',
        year: w.year || '',
        statusLabel: '',
        chapters: 0,
        genres: list(w.genres)
          .map((g) => String((g && g.genre) || g))
          .filter(Boolean),
        coverUrl: https(w.image && w.image.url && (w.image.url.original || w.image.url.thumb)),
        siteUrl: https(w.url),
        author,
      };
    });
}

async function jikan(q, signal) {
  const json = await getJson(`https://api.jikan.moe/v4/manga?q=${encodeURIComponent(q)}&limit=6&sfw=true`, {}, signal);
  return (json.data || []).map((m) => {
    const kind = JIKAN_KIND[String(m.type || '').toLowerCase()] || 'Comic';
    return {
      id: `mal-${m.mal_id}`,
      source: 'jikan',
      title: String(m.title_english || m.title || 'Untitled'),
      altTitle: m.title_english && m.title && m.title !== m.title_english ? String(m.title) : '',
      kind,
      category: kind === 'Novel' ? 'Novel' : 'Comic',
      year: (m.published && m.published.prop && m.published.prop.from && m.published.prop.from.year) || '',
      statusLabel: m.status === 'Finished' ? 'Finished' : m.publishing ? 'Ongoing' : '',
      chapters: num(m.chapters),
      genres: (m.genres || []).map((g) => String(g.name)).filter(Boolean),
      coverUrl: https(m.images && m.images.jpg && (m.images.jpg.large_image_url || m.images.jpg.image_url)),
      siteUrl: https(m.url),
      author: list(m.authors)
        .map((a) => flipName(a && a.name))
        .filter(Boolean)
        .join(', '),
    };
  });
}

// Author mode: best-matching MAL person, then their manga / novels.
async function jikanByAuthor(q, signal) {
  const people = await getJson(`https://api.jikan.moe/v4/people?q=${encodeURIComponent(q)}&limit=1`, {}, signal);
  const person = list(people.data)[0];
  if (!person) return [];
  const works = await getJson(`https://api.jikan.moe/v4/people/${person.mal_id}/manga`, {}, signal);
  const author = flipName(person.name);
  return list(works.data)
    .slice(0, 12)
    .map((w) => {
      const m = (w && w.manga) || {};
      return {
        id: `mal-${m.mal_id}`,
        source: 'jikan',
        title: String(m.title || 'Untitled'),
        altTitle: '',
        kind: 'Comic',
        category: 'Comic',
        year: '',
        statusLabel: w && w.position ? String(w.position) : '',
        chapters: 0,
        genres: [],
        coverUrl: https(m.images && m.images.jpg && (m.images.jpg.large_image_url || m.images.jpg.image_url)),
        siteUrl: https(m.url),
        author,
      };
    });
}

async function googleBooks(q, signal, mode) {
  const byAuthor = mode === 'author';
  const json = await getJson(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${byAuthor ? 12 : 5}&printType=books${process.env.GOOGLE_BOOKS_API_KEY ? `&key=${process.env.GOOGLE_BOOKS_API_KEY}` : ''}`,
    {},
    signal,
  );
  const wanted = fold(q);
  return list(json.items)
    .filter((b) => {
      if (!byAuthor) return true;
      // Plain query (no inauthor:), then keep only books whose authors match the name.
      const authors = list(b && b.volumeInfo && b.volumeInfo.authors).map(fold);
      return authors.some((a) => a.includes(wanted) || wanted.includes(a));
    })
    .map((b) => {
      const v = b.volumeInfo || {};
      const img = v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail);
      return {
        id: `gb-${b.id}`,
        source: 'googlebooks',
        title: [v.title, v.subtitle].filter(Boolean).join(': ') || 'Untitled',
        altTitle: '',
        kind: 'Book',
        category: 'Novel',
        year: String(v.publishedDate || '').slice(0, 4),
        statusLabel: '',
        author: list(v.authors).slice(0, 3).join(', '),
        chapters: 0,
        genres: Array.isArray(v.categories) ? v.categories.map(String) : [],
        coverUrl: https(img && String(img).replace('&edge=curl', '')),
        siteUrl: https(v.infoLink || v.canonicalVolumeLink),
      };
    });
}

const SOURCES = {
  title: { mangaupdates: mangaUpdates, jikan, googlebooks: googleBooks },
  author: { mangaupdates: mangaUpdatesByAuthor, jikan: jikanByAuthor, googlebooks: googleBooks },
};

export default async function handler(req, res) {
  const source = String((req.query && req.query.source) || '');
  const q = String((req.query && req.query.q) || '')
    .trim()
    .slice(0, 120);
  const mode = req.query && req.query.mode === 'author' ? 'author' : 'title';
  const run = SOURCES[mode][source];
  if (!run || !q) {
    res.status(400).json({ items: [], error: 'Use ?source=mangaupdates|jikan|googlebooks&q=title' });
    return;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const items = await run(q, ctrl.signal, mode);
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    res.status(200).json({ items });
  } catch (err) {
    res.status(502).json({ items: [], error: String((err && err.message) || err) });
  } finally {
    clearTimeout(timer);
  }
}
