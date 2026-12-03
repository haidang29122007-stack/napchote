/*
 * Multi-source metadata search for comics and novels.
 * AniList and Kitsu are called directly from the browser; MangaUpdates, Jikan and
 * Google Books go through /api/meta-search (they block browser calls or rate-limit by IP).
 * Every source has its own timeout and error handling, so one failure never blocks the rest.
 */

const SOURCE_TIMEOUT_MS = 5000;

export const SEARCH_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'comics', label: 'Comics' },
  { key: 'novels', label: 'Novels' },
];

export const SOURCE_LABELS = {
  anilist: 'AniList',
  mangaupdates: 'MangaUpdates',
  jikan: 'Jikan',
  kitsu: 'Kitsu',
  googlebooks: 'Google Books',
};

const httpsUrl = (v) => {
  const s = String(v || '').trim();
  return /^https:\/\//i.test(s) && s.length <= 2048 ? s : '';
};
const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

// Coerce any source's item into one safe shape.
const clean = (r, source) => {
  const kind = String(r.kind || 'Comic');
  return {
    id: String(r.id || `${source}-${Math.random().toString(36).slice(2)}`),
    source,
    title:
      String(r.title || 'Untitled')
        .trim()
        .slice(0, 300) || 'Untitled',
    altTitle: String(r.altTitle || '')
      .trim()
      .slice(0, 300),
    author: String(r.author ?? '')
      .trim()
      .slice(0, 200),
    kind,
    category: r.category === 'Novel' ? 'Novel' : 'Comic',
    year: r.year ? String(r.year) : '',
    statusLabel: String(r.statusLabel || ''),
    chapters: num(r.chapters),
    genres: Array.isArray(r.genres) ? r.genres.map(String).slice(0, 12) : [],
    coverUrl: httpsUrl(r.coverUrl),
    siteUrl: httpsUrl(r.siteUrl),
  };
};

/* --------------------------------- AniList -------------------------------- */

const ANILIST_QUERY = `
query ($search: String) {
  Page(perPage: 8) {
    media(search: $search, type: MANGA, sort: SEARCH_MATCH, isAdult: false) {
      id
      format
      status
      chapters
      countryOfOrigin
      siteUrl
      genres
      startDate { year }
      title { english romaji }
      coverImage { large }
      staff(perPage: 2, sort: RELEVANCE) { nodes { name { full } } }
    }
  }
}`;

// Author mode: find staff by name, then list their works.
const ANILIST_AUTHOR_QUERY = `
query ($search: String) {
  Page(perPage: 4) {
    staff(search: $search) {
      name { full }
      staffMedia(type: MANGA, sort: POPULARITY_DESC, perPage: 10) {
        nodes {
          id
          format
          status
          chapters
          countryOfOrigin
          siteUrl
          genres
          startDate { year }
          title { english romaji }
          coverImage { large }
        }
      }
    }
  }
}`;

const ANILIST_STATUSES = {
  FINISHED: 'Finished',
  RELEASING: 'Ongoing',
  NOT_YET_RELEASED: 'Upcoming',
  CANCELLED: 'Cancelled',
  HIATUS: 'Hiatus',
};

async function anilistRequest(query, q, signal) {
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { search: q } }),
    signal,
  });
  if (!res.ok) throw new Error(`AniList ${res.status}`);
  const json = await res.json();
  return (json && json.data && json.data.Page) || {};
}

function anilistItem(m, author) {
  const t = (m && m.title) || {};
  const kind =
    m.format === 'NOVEL'
      ? 'Novel'
      : m.countryOfOrigin === 'KR'
        ? 'Manhwa'
        : m.countryOfOrigin === 'CN' || m.countryOfOrigin === 'TW'
          ? 'Manhua'
          : 'Manga';
  return {
    id: `al-${m.id}`,
    title: t.english || t.romaji || 'Untitled',
    altTitle: t.english && t.romaji && t.english !== t.romaji ? t.romaji : '',
    kind,
    category: kind === 'Novel' ? 'Novel' : 'Comic',
    year: (m.startDate && m.startDate.year) || '',
    statusLabel: ANILIST_STATUSES[m.status] || '',
    chapters: m.chapters,
    genres: m.genres,
    coverUrl: m.coverImage && m.coverImage.large,
    siteUrl: m.siteUrl || `https://anilist.co/manga/${m.id}`,
    author,
  };
}

async function searchAniList(q, signal) {
  const page = await anilistRequest(ANILIST_QUERY, q, signal);
  const media = Array.isArray(page.media) ? page.media : [];
  return media.map((m) => {
    const nodes = (m.staff && Array.isArray(m.staff.nodes) && m.staff.nodes) || [];
    const author = nodes
      .map((n) => n && n.name && n.name.full)
      .filter(Boolean)
      .join(', ');
    return anilistItem(m, author);
  });
}

async function searchAniListByAuthor(q, signal) {
  const page = await anilistRequest(ANILIST_AUTHOR_QUERY, q, signal);
  const staff = Array.isArray(page.staff) ? page.staff : [];
  return staff.flatMap((p) => {
    const name = (p && p.name && p.name.full) || '';
    const nodes = (p && p.staffMedia && Array.isArray(p.staffMedia.nodes) && p.staffMedia.nodes) || [];
    return nodes.map((m) => anilistItem(m, name));
  });
}

/* ---------------------------------- Kitsu --------------------------------- */

const KITSU_KIND = {
  manga: 'Manga',
  manhwa: 'Manhwa',
  manhua: 'Manhua',
  novel: 'Novel',
  oneshot: 'Manga',
  oel: 'Comic',
  doujin: 'Comic',
};

async function searchKitsu(q, signal) {
  const res = await fetch(`https://kitsu.io/api/edge/manga?filter[text]=${encodeURIComponent(q)}&page[limit]=6`, {
    headers: { Accept: 'application/vnd.api+json' },
    signal,
  });
  if (!res.ok) throw new Error(`Kitsu ${res.status}`);
  const json = await res.json();
  return (json.data || []).map((d) => {
    const a = d.attributes || {};
    const titles = a.titles || {};
    const kind = KITSU_KIND[String(a.subtype || '').toLowerCase()] || 'Manga';
    const title = titles.en || a.canonicalTitle || titles.en_jp || 'Untitled';
    const alt = [a.canonicalTitle, titles.en_jp, titles.ko_kr, titles.en_kr].find((x) => x && x !== title) || '';
    return {
      id: `kitsu-${d.id}`,
      title,
      altTitle: alt,
      kind,
      category: kind === 'Novel' ? 'Novel' : 'Comic',
      year: String(a.startDate || '').slice(0, 4),
      statusLabel: a.status === 'finished' ? 'Finished' : a.status === 'current' ? 'Ongoing' : '',
      chapters: a.chapterCount,
      genres: [],
      coverUrl: a.posterImage && (a.posterImage.large || a.posterImage.original),
      siteUrl: a.slug ? `https://kitsu.io/manga/${a.slug}` : '',
    };
  });
}

/* --------------------------- Proxied (Vercel API) ------------------------- */

const viaProxy =
  (source, mode = 'title') =>
  async (q, signal) => {
    const res = await fetch(`/api/meta-search?source=${source}&mode=${mode}&q=${encodeURIComponent(q)}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) throw new Error(`${source} ${res.status}`);
    const json = await res.json();
    return Array.isArray(json && json.items) ? json.items : [];
  };

// Order = merge priority (earlier sources win the cover when several match).
const SOURCES = [
  { key: 'anilist', run: searchAniList },
  { key: 'mangaupdates', run: viaProxy('mangaupdates') },
  { key: 'kitsu', run: searchKitsu },
  { key: 'jikan', run: viaProxy('jikan') },
  { key: 'googlebooks', run: viaProxy('googlebooks'), novelsOnly: true },
];

// Author mode: works by a writer/artist (Kitsu has no author search).
const AUTHOR_SOURCES = [
  { key: 'anilist', run: searchAniListByAuthor },
  { key: 'mangaupdates', run: viaProxy('mangaupdates', 'author') },
  { key: 'jikan', run: viaProxy('jikan', 'author') },
  { key: 'googlebooks', run: viaProxy('googlebooks', 'author'), novelsOnly: true },
];

/* --------------------------------- Merging -------------------------------- */

export const normTitle = (s) =>
  String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g, '');

const SPECIFIC_KINDS = ['Manhwa', 'Manhua', 'Novel'];

export function mergeResults(items, query) {
  const byKey = new Map();
  const merged = [];
  const prio = (src) => SOURCES.findIndex((s) => s.key === src);
  const sorted = [...items].sort((a, b) => prio(a.source) - prio(b.source));

  sorted.forEach((it) => {
    const keys = [it.title, it.altTitle]
      .map(normTitle)
      .filter(Boolean)
      .map((k) => `${it.category}:${k}`);
    const hit = keys.map((k) => byKey.get(k)).find(Boolean);
    if (!hit) {
      const entry = { ...it, sources: [it.source], genres: [...it.genres] };
      merged.push(entry);
      keys.forEach((k) => byKey.set(k, entry));
      return;
    }
    if (!hit.sources.includes(it.source)) hit.sources.push(it.source);
    if (!hit.coverUrl && it.coverUrl) hit.coverUrl = it.coverUrl;
    if (!hit.siteUrl && it.siteUrl) hit.siteUrl = it.siteUrl;
    if (!hit.altTitle && it.altTitle && normTitle(it.altTitle) !== normTitle(hit.title)) hit.altTitle = it.altTitle;
    if (!hit.year && it.year) hit.year = it.year;
    if (!hit.author && it.author) hit.author = it.author;
    if (!hit.statusLabel && it.statusLabel) hit.statusLabel = it.statusLabel;
    hit.chapters = Math.max(hit.chapters, it.chapters);
    if (!SPECIFIC_KINDS.includes(hit.kind) && SPECIFIC_KINDS.includes(it.kind)) hit.kind = it.kind;
    it.genres.forEach((g) => {
      if (!hit.genres.some((x) => x.toLowerCase() === g.toLowerCase())) hit.genres.push(g);
    });
    keys.forEach((k) => byKey.has(k) || byKey.set(k, hit));
  });

  const q = normTitle(query);
  const score = (r) => (normTitle(r.title) === q || normTitle(r.altTitle) === q ? 100 : 0) + r.sources.length * 10;
  return merged
    .map((r, i) => ({ r, i }))
    .sort((a, b) => score(b.r) - score(a.r) || a.i - b.i)
    .map(({ r }) => r)
    .slice(0, 14);
}

/* ------------------------------ Orchestration ----------------------------- */

const withTimeout = (fn, signal) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SOURCE_TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  return fn(ctrl.signal).finally(() => {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  });
};

/**
 * Query every source in parallel (by title, or by author when mode === 'author'). `onUpdate({ items, done, failed })` is called each time a
 * source answers, so results appear as soon as the fastest source is back.
 */
export async function multiSearch(query, filter, signal, onUpdate, mode = 'title') {
  const q = String(query || '').trim();
  const pool = mode === 'author' ? AUTHOR_SOURCES : SOURCES;
  const sources = pool.filter((s) => !(s.novelsOnly && filter === 'comics'));
  const collected = [];
  const failed = [];
  let finished = 0;

  const keep = (r) => filter === 'all' || (filter === 'comics' ? r.category === 'Comic' : r.category === 'Novel');
  const emit = () => {
    if (signal && signal.aborted) return;
    onUpdate({
      items: mergeResults(collected.filter(keep), q),
      done: finished === sources.length,
      failed: [...failed],
    });
  };

  await Promise.allSettled(
    sources.map((s) =>
      withTimeout((sig) => s.run(q, sig), signal)
        .then((list) => {
          (Array.isArray(list) ? list : []).forEach((r) => collected.push(clean(r, s.key)));
        })
        .catch(() => {
          failed.push(s.key);
        })
        .finally(() => {
          finished += 1;
          emit();
        }),
    ),
  );
}
