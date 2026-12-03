/*
 * Library filtering, sorting and genre/format helpers.
 * Every accessor is null-safe: legacy stories may lack author, genres, format or rating.
 */

export const FORMATS = ['Manga', 'Manhwa', 'Manhua', 'Light Novel', 'Web Novel', 'Book'];

export const FORMAT_FILTERS = [
  { key: 'Manga', label: 'Manga', match: ['Manga'] },
  { key: 'Manhwa', label: 'Manhwa', match: ['Manhwa'] },
  { key: 'Manhua', label: 'Manhua', match: ['Manhua'] },
  { key: 'Light Novel', label: 'Light Novel', match: ['Light Novel'] },
  { key: 'Web Novel', label: 'Web Novel / Book', match: ['Web Novel', 'Book'] },
];

export const STANDARD_GENRES = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Horror',
  'Isekai',
  'Mystery',
  'Psychological',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Sports',
];

export const PROGRESS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Has unread chapters' },
  { key: 'neglect14', label: 'Neglected > 14 days' },
  { key: 'neglect30', label: 'Neglected > 30 days' },
  { key: 'nosource', label: 'Missing source URL' },
];

export const SORT_OPTIONS = [
  { key: 'recent', label: 'Recently updated' },
  { key: 'neglected', label: 'Longest neglected' },
  { key: 'title', label: 'Title (A–Z)' },
  { key: 'author', label: 'Author (A–Z)' },
  { key: 'newchaps', label: 'Most unread chapters' },
  { key: 'rating', label: 'Highest rated' },
];

const GENRE_ALIASES = {
  'sci fi': 'Sci-Fi',
  'sci-fi': 'Sci-Fi',
  scifi: 'Sci-Fi',
  'science fiction': 'Sci-Fi',
  'slice of life': 'Slice of Life',
  'slice-of-life': 'Slice of Life',
  psychological: 'Psychological',
  isekai: 'Isekai',
  'romantic comedy': 'Romance',
};

export function normalizeGenre(g) {
  const s = String(g ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  if (!s) return '';
  const alias = GENRE_ALIASES[s.toLowerCase()];
  if (alias) return alias;
  return s
    .split(' ')
    .map((w) => (w.length <= 2 && !/^[a-z]/i.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

export function normalizeGenres(list) {
  const out = [];
  (Array.isArray(list) ? list : []).forEach((g) => {
    const n = normalizeGenre(g);
    if (n && !out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
  });
  return out.slice(0, 20);
}

// Search-result kind → stored story format.
export function kindToFormat(kind) {
  const k = String(kind ?? '');
  if (k === 'Manga' || k === 'Manhwa' || k === 'Manhua') return k;
  if (k === 'Novel') return 'Light Novel';
  if (k === 'Book') return 'Book';
  return '';
}

export const storyAuthor = (s) => String(s?.author ?? '');
export const storyGenres = (s) => (Array.isArray(s?.genres) ? s.genres.map(String) : []);
const storyTags = (s) => (Array.isArray(s?.tags) ? s.tags.map(String) : []);

const DAY_MS = 86400000;
const toTime = (v) => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
};
const activity = (s) => toTime(s?.lastReadAt) || toTime(s?.addedAt);
const unread = (s) => Math.max(0, (Number(s?.latestChap) || 0) - (Number(s?.currentChap) || 0));
const idleDays = (s) => {
  const t = activity(s);
  return t ? (Date.now() - t) / DAY_MS : 0;
};

// Keys used by the 3-state filter: "genre:<lowercase name>" and "tag:<tag id>".
export const genreKey = (name) => `genre:${String(name).toLowerCase()}`;
export const tagKey = (id) => `tag:${id}`;

function storyFilterKeys(s) {
  return new Set([...storyGenres(s).map(genreKey), ...storyTags(s).map(tagKey)]);
}

export const EMPTY_FILTERS = {
  formats: [],
  states: {}, // key -> 'include' | 'exclude'
  mode: 'and',
  progress: 'all',
};

export function countActiveFilters(f) {
  return (
    (f.formats?.length || 0) +
    Object.values(f.states || {}).filter(Boolean).length +
    (f.progress && f.progress !== 'all' ? 1 : 0)
  );
}

export function filterAndSort(
  stories,
  { searchQuery = '', selectedStatus = 'All', filters = EMPTY_FILTERS, sortBy = 'recent' },
) {
  const q = String(searchQuery ?? '')
    .trim()
    .toLowerCase();
  const formats = Array.isArray(filters.formats) ? filters.formats : [];
  const allowedFormats = new Set(FORMAT_FILTERS.filter((f) => formats.includes(f.key)).flatMap((f) => f.match));
  const states = filters.states || {};
  const include = Object.keys(states).filter((k) => states[k] === 'include');
  const exclude = Object.keys(states).filter((k) => states[k] === 'exclude');

  const list = (Array.isArray(stories) ? stories : []).filter((s) => {
    if (!s) return false;
    if (q) {
      const hay = `${s.title ?? ''}\n${storyAuthor(s)}\n${s.recapNote ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (selectedStatus !== 'All' && s.status !== selectedStatus) return false;
    if (allowedFormats.size && !allowedFormats.has(String(s.format ?? ''))) return false;

    if (include.length || exclude.length) {
      const keys = storyFilterKeys(s);
      if (exclude.some((k) => keys.has(k))) return false;
      if (include.length) {
        const ok = filters.mode === 'or' ? include.some((k) => keys.has(k)) : include.every((k) => keys.has(k));
        if (!ok) return false;
      }
    }

    switch (filters.progress) {
      case 'unread':
        return s.status !== 'Plan to Read' && unread(s) > 0;
      case 'neglect14':
        return idleDays(s) > 14;
      case 'neglect30':
        return idleDays(s) > 30;
      case 'nosource':
        return !String(s.sourceUrl ?? '').trim();
      default:
        return true;
    }
  });

  const byText = (get) => (a, b) => {
    const x = get(a).trim();
    const y = get(b).trim();
    if (!x !== !y) return x ? -1 : 1; // empty values last
    return x.localeCompare(y, undefined, { sensitivity: 'base' });
  };
  const sorters = {
    recent: (a, b) => activity(b) - activity(a),
    neglected: (a, b) => activity(a) - activity(b),
    title: byText((s) => String(s.title ?? '')),
    author: (a, b) => byText(storyAuthor)(a, b) || byText((s) => String(s.title ?? ''))(a, b),
    newchaps: (a, b) => unread(b) - unread(a) || activity(a) - activity(b),
    rating: (a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || activity(b) - activity(a),
  };
  return list.sort(sorters[sortBy] || sorters.recent);
}

// Genre chips offered in the filter panel: the standard set plus anything in the library.
export function collectGenres(stories) {
  const all = [...STANDARD_GENRES];
  (Array.isArray(stories) ? stories : []).forEach((s) =>
    storyGenres(s).forEach((g) => {
      const n = normalizeGenre(g);
      if (n && !all.some((x) => x.toLowerCase() === n.toLowerCase())) all.push(n);
    }),
  );
  return all.sort((a, b) => a.localeCompare(b));
}
