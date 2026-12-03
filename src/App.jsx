import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { SEARCH_FILTERS, SOURCE_LABELS, multiSearch } from './search.js';
import FilterPanel from './FilterPanel.jsx';
import {
  EMPTY_FILTERS,
  FORMATS,
  collectGenres,
  countActiveFilters,
  filterAndSort,
  kindToFormat,
  normalizeGenres,
  storyAuthor,
  tagKey,
} from './filters.js';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  Cloud,
  CloudOff,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Moon,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Supabase (optional — the app works fully offline without it)        */
/* ------------------------------------------------------------------ */

// Vite inlines these at BUILD time — after changing them in Vercel, redeploy.
const cleanEnv = (v) => {
  const s = String(v || '')
    .trim()
    .replace(/^['"]|['"]$/g, '');
  const md = s.match(/\]\((https?:\/\/[^)\s]+)\)/);
  return md ? md[1] : s;
};
const SUPABASE_URL = cleanEnv(import.meta.env.VITE_SUPABASE_URL);
const SUPABASE_ANON_KEY = cleanEnv(import.meta.env.VITE_SUPABASE_ANON_KEY);

let supabase = null;
try {
  supabase =
    SUPABASE_URL && SUPABASE_ANON_KEY
      ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        })
      : null;
} catch (err) {
  console.error('[Napchote] Supabase client failed to initialise:', err);
  supabase = null;
}
if (!supabase) {
  console.warn(
    '[Napchote] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY were empty when this build was made — accounts are disabled. Set them in Vercel and redeploy.',
  );
}

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const CLOUD_TABLE = 'user_shelves';
const STORAGE_KEY = 'napchote.v2';
const LEGACY_STORAGE_KEY = 'reading-tracker.v1';
const CATEGORIES = ['Comic', 'Novel', 'Other'];
const STATUSES = ['Reading', 'Plan to Read', 'Waiting', 'On Hold', 'Completed'];
const DAY_MS = 86400000;

const TAG_CHIP_COLORS = {
  red: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  orange: 'bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300',
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  cyan: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300',
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  pink: 'bg-pink-50 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300',
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-700/50 dark:text-slate-300',
};

const TAG_DOT_COLORS = {
  red: 'bg-red-500',
  orange: 'bg-orange-500',
  amber: 'bg-amber-500',
  emerald: 'bg-emerald-500',
  cyan: 'bg-cyan-500',
  blue: 'bg-blue-500',
  violet: 'bg-violet-500',
  pink: 'bg-pink-500',
  slate: 'bg-slate-500',
};

const STATUS_COLORS = {
  Reading: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  'Plan to Read': 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  Waiting: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  'On Hold': 'bg-slate-100 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300',
  Completed: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
};

const DEFAULT_TAGS = [
  { id: 't-action', name: 'Action', color: 'red' },
  { id: 't-romance', name: 'Romance', color: 'pink' },
  { id: 't-xianxia', name: 'Xianxia', color: 'amber' },
  { id: 't-system', name: 'System', color: 'violet' },
  { id: 't-scifi', name: 'Sci-Fi', color: 'cyan' },
  { id: 't-fantasy', name: 'Fantasy', color: 'emerald' },
  { id: 't-mystery', name: 'Mystery', color: 'blue' },
];

// Demo stories shipped by the old v1 app — dropped when migrating old data.
const LEGACY_DEMO_STORIES = [
  ["Omniscient Reader's Viewpoint", 'Dokja and the party'],
  ['Lord of the Mysteries', 'Klein has left Tingen'],
  ['Shadow Slave', 'Caught up. Sunny'],
  ['Blue Lock', 'Neo Egoist League'],
  ["Frieren: Beyond Journey's End", 'Recommended by a friend after the anime'],
  ['Reverend Insanity', 'Seen on r/noveltranslations'],
];

const isLegacyDemo = (s) =>
  LEGACY_DEMO_STORIES.some(([title, note]) => s && s.title === title && String(s.recapNote || '').startsWith(note));

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const nowIso = () => new Date().toISOString();

const toTime = (v) => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
};

const daysSince = (v) => {
  const t = toTime(v);
  return t ? Math.max(0, Math.floor((Date.now() - t) / DAY_MS)) : null;
};

const toChapter = (v, fallback = 0) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const fmtChap = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const newChapters = (s) => Math.max(0, (s.latestChap || 0) - (s.currentChap || 0));
const activityTime = (s) => toTime(s.lastReadAt) || toTime(s.addedAt);

const hueFromString = (str = '') => {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
  return h;
};

const isValidEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim());

const fmtClock = (v) => {
  const t = toTime(v);
  return t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
};

// Only plain http(s) links are stored — blocks javascript: URLs and bulky data: images.
const safeUrl = (v) => {
  const s = String(v || '').trim();
  return /^https?:\/\//i.test(s) && s.length <= 2048 ? s : '';
};

const TOMBSTONE_TTL_MS = 90 * DAY_MS;

// Source links may contain {chap}; it becomes the chapter to read next.
const chapterLink = (story) => {
  const url = safeUrl(story && story.sourceUrl);
  if (!url) return '';
  const cur = Math.floor(story.currentChap || 0);
  const next = !story.latestChap || story.latestChap > story.currentChap ? cur + 1 : cur;
  return url.replace(/\{chap\}/gi, String(Math.max(next, 1)));
};
const SNAPSHOT_KEY = 'napchote_snapshots';
const MAX_SNAPSHOTS = 3;

const normalizeStory = (s = {}) => {
  const addedAt = s.addedAt || s.lastReadAt || nowIso();
  return {
    id: s.id ? String(s.id) : uid(),
    title:
      String(s.title || 'Untitled')
        .trim()
        .slice(0, 300) || 'Untitled',
    coverUrl: safeUrl(s.coverUrl),
    category: CATEGORIES.includes(s.category) ? s.category : 'Other',
    status: STATUSES.includes(s.status) ? s.status : 'Plan to Read',
    currentChap: toChapter(s.currentChap),
    latestChap: Math.max(toChapter(s.latestChap), toChapter(s.currentChap)),
    lastReadAt: s.lastReadAt || null,
    addedAt,
    updatedAt: s.updatedAt || s.lastReadAt || addedAt,
    sourceUrl: safeUrl(s.sourceUrl),
    tags: Array.isArray(s.tags) ? [...new Set(s.tags.map(String))] : [],
    recapNote: String(s.recapNote || ''),
    author: String(s.author ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200),
    genres: normalizeGenres(s.genres),
    format: FORMATS.includes(s.format) ? s.format : '',
    rating: Math.min(10, Math.max(0, Math.round((Number(s.rating) || 0) * 10) / 10)),
    deletedAt: s.deletedAt || null,
  };
};

const normalizeTag = (t) => ({
  id: String(t.id),
  name: String(t.name).trim().slice(0, 40),
  color: TAG_DOT_COLORS[t.color] ? t.color : 'slate',
  updatedAt: t.updatedAt || null,
  deletedAt: t.deletedAt || null,
});

const isLive = (x) => !x.deletedAt;

const normalizeStories = (list) =>
  Array.isArray(list) ? list.filter((s) => s && typeof s === 'object').map(normalizeStory) : [];

const normalizeTags = (list) => (Array.isArray(list) ? list.filter((t) => t && t.id && t.name).map(normalizeTag) : []);

// Merge two lists by id, keeping the item with the higher score (default: newest updatedAt).
const mergeById = (a, b, score = (x) => toTime(x.updatedAt)) => {
  const map = new Map();
  [...a, ...b].forEach((item) => {
    const prev = map.get(item.id);
    if (!prev || score(item) > score(prev)) map.set(item.id, item);
  });
  return [...map.values()];
};

// Soft-deleted records are kept for a while so deletions sync to other devices.
const pruneTombstones = (list) => {
  const cutoff = Date.now() - TOMBSTONE_TTL_MS;
  return list.filter((x) => !x.deletedAt || toTime(x.deletedAt) > cutoff);
};

// Per-record merge: newest updatedAt wins for stories and tags.
const mergeStories = (a, b) => pruneTombstones(mergeById(a, b));
const mergeTags = (a, b) => pruneTombstones(mergeById(a, b, (t) => toTime(t.updatedAt)));

const shelfSignature = (stories, tags) =>
  stories
    .map((s) => `${s.id}:${s.updatedAt}:${s.deletedAt || ''}`)
    .sort()
    .join('|') +
  '#' +
  tags
    .map((t) => `${t.id}:${t.updatedAt || ''}:${t.name}:${t.color}:${t.deletedAt || ''}`)
    .sort()
    .join('|');

const readStorage = (key) => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeStorage = (data) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* storage full or blocked — ignore */
  }
};

/* 3-slot rolling backup of the shelf, taken before every cloud merge and import. */
const readSnapshots = () => {
  const list = readStorage(SNAPSHOT_KEY);
  return Array.isArray(list) ? list.filter((x) => x && Array.isArray(x.stories) && Array.isArray(x.tags)) : [];
};

const pushSnapshot = (stories, tags, reason) => {
  const list = readSnapshots();
  if (!stories.some(isLive)) return list; // an empty shelf is not worth a slot
  const sig = shelfSignature(stories, tags);
  if (list[0] && list[0].sig === sig) return list;
  const next = [{ at: nowIso(), reason, sig, stories, tags }, ...list].slice(0, MAX_SNAPSHOTS);
  for (let n = next.length; n > 0; n--) {
    try {
      window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next.slice(0, n)));
      return next.slice(0, n);
    } catch {
      /* quota exceeded — keep fewer slots */
    }
  }
  return list;
};

/* Strict validation for imported backup files. */
function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This is not valid JSON.');
  }
  const rawStories = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? parsed.stories : null;
  if (!Array.isArray(rawStories)) throw new Error('No "stories" list found in this JSON.');
  if (rawStories.length > 10000) throw new Error('Too many stories in this file (max 10,000).');

  const isText = (v) => v == null || typeof v === 'string' || typeof v === 'number';
  rawStories.forEach((s, i) => {
    const at = `Story #${i + 1}`;
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error(`${at} is not an object.`);
    if (typeof s.title !== 'string' || !s.title.trim()) throw new Error(`${at} has no title.`);
    [
      'id',
      'coverUrl',
      'sourceUrl',
      'recapNote',
      'category',
      'status',
      'addedAt',
      'lastReadAt',
      'updatedAt',
      'author',
      'format',
    ].forEach((k) => {
      if (!isText(s[k])) throw new Error(`${at}: "${k}" has the wrong type.`);
    });
    ['currentChap', 'latestChap', 'rating'].forEach((k) => {
      if (s[k] != null && s[k] !== '' && !Number.isFinite(Number(s[k])))
        throw new Error(`${at}: "${k}" is not a number.`);
    });
    if (s.tags != null && (!Array.isArray(s.tags) || !s.tags.every(isText)))
      throw new Error(`${at}: "tags" must be a list.`);
    if (s.genres != null && (!Array.isArray(s.genres) || !s.genres.every(isText)))
      throw new Error(`${at}: "genres" must be a list.`);
  });

  const rawTags = !Array.isArray(parsed) && parsed.tags != null ? parsed.tags : [];
  if (!Array.isArray(rawTags)) throw new Error('"tags" must be a list.');
  rawTags.forEach((t, i) => {
    if (!t || typeof t !== 'object' || typeof t.name !== 'string' || !t.name.trim() || !isText(t.id) || t.id === '') {
      throw new Error(`Tag #${i + 1} is invalid.`);
    }
  });

  return { stories: normalizeStories(rawStories).filter(isLive), tags: normalizeTags(rawTags).filter(isLive) };
}

function loadInitialState() {
  let saved = readStorage(STORAGE_KEY);
  if (!saved) {
    const legacy = readStorage(LEGACY_STORAGE_KEY);
    if (legacy && Array.isArray(legacy.stories)) {
      saved = { ...legacy, stories: legacy.stories.filter((s) => !isLegacyDemo(s)), owner: null };
    }
  }

  let prefersDark = true;
  try {
    prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    /* ignore */
  }

  if (saved && Array.isArray(saved.stories)) {
    const tags = normalizeTags(saved.tags);
    return {
      stories: pruneTombstones(normalizeStories(saved.stories)),
      tags: Array.isArray(saved.tags) ? tags : DEFAULT_TAGS,
      dark: typeof saved.dark === 'boolean' ? saved.dark : prefersDark,
      owner: saved.owner ? String(saved.owner) : null,
    };
  }
  return { stories: [], tags: DEFAULT_TAGS, dark: prefersDark, owner: null };
}

// Library filtering & sorting: see ./filters.js

/* ------------------------------------------------------------------ */
/* Metadata search: see ./search.js (AniList, MangaUpdates, Kitsu…)    */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Latest chapter lookup (MangaDex, via /api/latest-chapter)           */
/* ------------------------------------------------------------------ */

// MangaDex blocks direct browser calls from other sites, so the query runs in the
// Vercel function api/latest-chapter.js (title search → lastChapter → aggregate max).
async function fetchLatestChapter(title) {
  const q = String(title || '').trim();
  if (!q) return null;
  const res = await fetch(`/api/latest-chapter?title=${encodeURIComponent(q)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error('LOOKUP_FAILED');
  let json = null;
  try {
    json = await res.json();
  } catch {
    throw new Error('LOOKUP_FAILED');
  }
  const n = parseFloat(json && json.latest);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/* ------------------------------------------------------------------ */
/* Shared styles                                                       */
/* ------------------------------------------------------------------ */

const btnBase =
  'inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed';
const btnPrimary = `${btnBase} h-10 px-3.5 bg-indigo-600 text-white hover:bg-indigo-500 active:bg-indigo-700`;
const btnSecondary = `${btnBase} h-10 px-3 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700`;
const btnGhost = `${btnBase} h-10 px-3 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`;
const btnIcon = `${btnBase} h-10 w-10 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`;
const inputBase =
  'h-10 rounded-lg border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100 dark:placeholder-slate-500';
const inputFull = `${inputBase} w-full`;
const labelCls = 'block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5';
const pill = (active) =>
  `inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 h-8 text-xs font-medium border transition-colors ${
    active
      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-500 dark:hover:text-white'
  }`;

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */

function Logo() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width="36"
        height="36"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <defs>
          <radialGradient id="napchote-aura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#818CF8" stopOpacity="0.65" />
            <stop offset="65%" stopColor="#6366F1" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#4F46E5" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="bookmark-grad" x1="11" y1="7" x2="25" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#A855F7" />
          </linearGradient>
        </defs>
        <circle cx="18" cy="18" r="17" fill="url(#napchote-aura)" />
        <circle cx="18" cy="18" r="13" stroke="#818CF8" strokeWidth="0.75" strokeDasharray="2 2" strokeOpacity="0.6" />
        <path
          d="M12 9.5C12 8.39543 12.8954 7.5 14 7.5H22C23.1046 7.5 24 8.39543 24 9.5V27.5L18 23.2L12 27.5V9.5Z"
          fill="url(#bookmark-grad)"
          stroke="#E0E7FF"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M18 12.5L19.1 15.4L22 16.5L19.1 17.6L18 20.5L16.9 17.6L14 16.5L16.9 15.4L18 12.5Z" fill="#FDE047" />
        <circle cx="9.5" cy="12" r="1" fill="#A5B4FC" />
        <circle cx="26.5" cy="21" r="1.2" fill="#C084FC" />
        <circle cx="25.5" cy="10.5" r="0.8" fill="#FDE047" />
      </svg>
      <span className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 bg-clip-text text-transparent">
        Napchote
      </span>
    </div>
  );
}

function Cover({ url, title, className = 'w-20 h-28' }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [url]);

  if (!url || broken) {
    const hue = hueFromString(title);
    return (
      <div
        className={`${className} rounded-lg shrink-0 flex items-center justify-center text-white text-2xl font-bold select-none`}
        style={{ background: `linear-gradient(145deg, hsl(${hue} 50% 52%), hsl(${(hue + 45) % 360} 55% 32%))` }}
        aria-hidden="true"
      >
        {(title || '?').trim().charAt(0).toUpperCase() || '?'}
      </div>
    );
  }
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`${className} rounded-lg shrink-0 object-cover bg-slate-200 dark:bg-slate-800`}
    />
  );
}

function TagChip({ tag }) {
  if (!tag) return null;
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${
        TAG_CHIP_COLORS[tag.color] || TAG_CHIP_COLORS.slate
      }`}
    >
      {tag.name}
    </span>
  );
}

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        STATUS_COLORS[status] || STATUS_COLORS['On Hold']
      }`}
    >
      {status}
    </span>
  );
}

function Notice({ tone = 'info', children }) {
  const tones = {
    info: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
    ok: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300',
    error: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
  };
  return <p className={`text-sm rounded-lg px-3 py-2 ${tones[tone]}`}>{children}</p>;
}

function Modal({ title, onClose, children, footer, wide = false }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={`relative w-full ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md'
        } max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-800`}
      >
        <div className="flex items-center justify-between gap-3 pl-5 pr-3 h-14 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-semibold truncate">{title}</h2>
          <button type="button" className={btnIcon} onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Story card                                                          */
/* ------------------------------------------------------------------ */

function StoryCard({ story, tagMap, onOpen, onPlusOne, onStart, onRefresh, refreshing, onAuthor }) {
  const days = daysSince(story.lastReadAt || story.addedAt);
  const isPlan = story.status === 'Plan to Read';
  const fresh = isPlan ? 0 : newChapters(story);
  const link = chapterLink(story);
  const author = storyAuthor(story);
  const rating = Number(story?.rating) || 0;

  const ageClass =
    isPlan || days === null
      ? 'text-slate-400 dark:text-slate-500'
      : days > 30
        ? 'text-red-600 dark:text-red-400 font-medium'
        : days > 14
          ? 'text-amber-600 dark:text-amber-400 font-medium'
          : 'text-slate-400 dark:text-slate-500';

  const ageLabel =
    days === null
      ? 'Never read'
      : `${isPlan && !story.lastReadAt ? 'Added' : 'Updated'} ${days === 0 ? 'today' : `${days}d ago`}`;

  const open = () => onOpen(story);
  const onKeyDown = (e) => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      open();
    }
  };
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn();
  };

  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`Open details for ${story.title}`}
      onClick={open}
      onKeyDown={onKeyDown}
      className="group cursor-pointer rounded-xl border border-slate-200 bg-white p-3 transition hover:border-slate-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
    >
      <div className="flex gap-3">
        <Cover url={story.coverUrl} title={story.title} className="w-20 h-28" />
        <div className="flex-1 min-w-0 flex flex-col">
          <h3 className="font-semibold leading-snug truncate" title={story.title}>
            {story.title}
          </h3>
          {author && (
            <button
              type="button"
              onClick={stop(() => onAuthor(author))}
              title={`Show stories by ${author}`}
              className="self-start max-w-full truncate text-left text-xs text-slate-500 hover:text-indigo-600 hover:underline dark:text-slate-400 dark:hover:text-indigo-400"
            >
              {author}
            </button>
          )}

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {story.format || story.category}
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <StatusBadge status={story.status} />
            {rating > 0 && (
              <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">★ {fmtChap(rating)}</span>
            )}
            {fresh > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-semibold bg-rose-500 text-white">
                <Bell size={10} /> {fmtChap(fresh)} new
              </span>
            )}
          </div>

          {story.tags.length > 0 && (
            <div className="mt-1.5 flex gap-1 overflow-hidden">
              {story.tags.slice(0, 4).map((id) => (
                <TagChip key={id} tag={tagMap[id]} />
              ))}
              {story.tags.length > 4 && (
                <span className="text-[11px] text-slate-400 self-center">+{story.tags.length - 4}</span>
              )}
            </div>
          )}

          <div className="mt-auto pt-2 flex items-center justify-between gap-2">
            <div className="text-sm tabular-nums whitespace-nowrap">
              <span className="text-slate-500 dark:text-slate-400">Chap </span>
              <span className="font-semibold">{fmtChap(story.currentChap)}</span>
              <span className="text-slate-400"> / {story.latestChap ? fmtChap(story.latestChap) : '?'}</span>
              {story.category !== 'Novel' && (
                <button
                  type="button"
                  onClick={stop(() => onRefresh(story))}
                  disabled={refreshing}
                  title="Check for the latest chapter"
                  aria-label={`Check latest chapter for ${story.title}`}
                  className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-md align-middle text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-60 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                </button>
              )}
              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title="Open the next chapter"
                  aria-label={`Read ${story.title}`}
                  className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-md align-middle text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                >
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
            {isPlan ? (
              <button
                type="button"
                onClick={stop(() => onStart(story.id))}
                className={`${btnBase} h-9 px-3 bg-indigo-600 text-white hover:bg-indigo-500`}
              >
                <Play size={14} /> Start
              </button>
            ) : (
              <button
                type="button"
                onClick={stop(() => onPlusOne(story.id))}
                className={`${btnBase} h-9 min-w-[56px] px-3 bg-indigo-600 text-white hover:bg-indigo-500 active:scale-95 font-semibold`}
                aria-label={`Mark chapter ${fmtChap(Math.floor(story.currentChap) + 1)} read`}
              >
                <Plus size={15} /> 1
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs min-w-0">
        <span className={`shrink-0 whitespace-nowrap ${ageClass}`}>{ageLabel}</span>
        {story.recapNote && (
          <>
            <span className="text-slate-300 dark:text-slate-700 shrink-0">|</span>
            <span className="truncate text-slate-500 dark:text-slate-400">{story.recapNote}</span>
          </>
        )}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Add / edit story                                                    */
/* ------------------------------------------------------------------ */

function StoryModal({ story, defaultStatus, tags, onClose, onSave, onDelete }) {
  const isNew = !story;
  const [form, setForm] = useState(() =>
    story
      ? {
          ...story,
          currentChap: String(story.currentChap),
          latestChap: story.latestChap ? String(story.latestChap) : '',
          author: storyAuthor(story),
          genresText: (Array.isArray(story.genres) ? story.genres : []).join(', '),
          format: story.format || '',
          rating: story.rating ? String(story.rating) : '',
        }
      : {
          title: '',
          coverUrl: '',
          category: 'Comic',
          status: defaultStatus || 'Reading',
          currentChap: defaultStatus === 'Plan to Read' ? '0' : '1',
          latestChap: '',
          sourceUrl: '',
          tags: [],
          recapNote: '',
          author: '',
          genresText: '',
          format: '',
          rating: '',
        },
  );
  const [titleError, setTitleError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [query, setQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState('all');
  const [searchMode, setSearchMode] = useState('title'); // 'title' | 'author'
  const [searchNonce, setSearchNonce] = useState(0);
  const [results, setResults] = useState([]);
  const [lookup, setLookup] = useState({ loading: false, message: '', failed: [] });
  const [quickOpen, setQuickOpen] = useState(isNew);
  const mounted = useRef(true);
  const searchNow = useRef(false);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const patch = (p) => setForm((f) => ({ ...f, ...p }));
  const toggleTag = (id) =>
    setForm((f) => ({ ...f, tags: f.tags.includes(id) ? f.tags.filter((t) => t !== id) : [...f.tags, id] }));

  // Debounced (450 ms) multi-source search; a newer query aborts the older one.
  useEffect(() => {
    const q = query.trim();
    if (!quickOpen || q.length < 2) {
      setResults([]);
      setLookup({ loading: false, message: '', failed: [] });
      return undefined;
    }
    const ctrl = new AbortController();
    const delay = searchNow.current ? 0 : 450;
    searchNow.current = false;
    const timer = setTimeout(() => {
      setLookup((l) => ({ ...l, loading: true, message: '' }));
      multiSearch(
        q,
        searchFilter,
        ctrl.signal,
        ({ items, done, failed }) => {
          if (!mounted.current || ctrl.signal.aborted) return;
          setResults(items);
          setLookup({
            loading: !done,
            failed,
            message: done && !items.length ? 'No matches found — add it as a custom entry below.' : '',
          });
        },
        searchMode,
      );
    }, delay);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, searchFilter, searchMode, quickOpen, searchNonce]);

  const applyResult = async (r) => {
    const from = (r.sources || [r.source]).map((s) => SOURCE_LABELS[s] || s).join(' + ');
    const genres = new Set(r.genres.map((g) => g.toLowerCase()));
    const matchedTags = tags.filter((t) => genres.has(t.name.toLowerCase())).map((t) => t.id);
    setForm((f) => ({
      ...f,
      title: r.title,
      coverUrl: r.coverUrl || f.coverUrl,
      category: r.category,
      format: kindToFormat(r.kind) || f.format,
      author: r.author || f.author,
      genresText: normalizeGenres([
        ...String(f.genresText || '').split(','),
        ...(Array.isArray(r.genres) ? r.genres : []),
      ]).join(', '),
      sourceUrl: f.sourceUrl || r.siteUrl,
      latestChap: r.chapters ? String(r.chapters) : f.latestChap,
      tags: [...new Set([...f.tags, ...matchedTags])],
    }));
    setResults([]);
    setTitleError('');

    if (r.chapters || r.category !== 'Comic') {
      setLookup({
        loading: false,
        failed: [],
        message: `Filled from ${from}: ${r.title}.${r.chapters ? '' : ' Enter the latest chapter yourself.'}`,
      });
      return;
    }

    // Ongoing comic with no chapter count anywhere: ask MangaDex for the latest chapter.
    setLookup({
      loading: true,
      failed: [],
      message: `Filled from ${from}: ${r.title}. Looking up the latest chapter…`,
    });
    let latest = null;
    for (const name of [r.title, r.altTitle].filter(Boolean)) {
      try {
        latest = await fetchLatestChapter(name);
      } catch {
        latest = null;
      }
      if (latest || !mounted.current) break;
    }
    if (!mounted.current) return;
    if (latest) {
      setForm((f) => ({ ...f, latestChap: String(latest) }));
      setLookup({
        loading: false,
        failed: [],
        message: `Filled from ${from}: ${r.title}. Latest chapter ${fmtChap(latest)} (MangaDex).`,
      });
    } else {
      setLookup({
        loading: false,
        failed: [],
        message: `Filled from ${from}: ${r.title}. Couldn’t find the latest chapter — enter it yourself.`,
      });
    }
  };

  // One-click entry for titles no database knows (e.g. Vietnamese web novels).
  const createCustom = () => {
    const title = query.trim();
    if (!title) return;
    setForm((f) => ({
      ...f,
      title,
      category: searchFilter === 'novels' ? 'Novel' : searchFilter === 'comics' ? 'Comic' : f.category,
      format: searchFilter === 'novels' ? 'Web Novel' : f.format,
    }));
    setResults([]);
    setTitleError('');
    setLookup({ loading: false, failed: [], message: `Custom entry “${title}” — fill in the rest below.` });
  };

  const submit = (e) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) {
      setTitleError('Title is required.');
      return;
    }
    const { genresText, ...rest } = form;
    onSave({
      ...rest,
      title,
      author: String(form.author ?? '').trim(),
      genres: normalizeGenres(String(genresText ?? '').split(',')),
      rating: form.rating === '' ? 0 : Number(form.rating) || 0,
    });
  };

  const noteLabel =
    form.status === 'Plan to Read' ? 'Why I want to read / where I heard about it' : 'Plot recap so far';

  return (
    <Modal
      title={isNew ? 'Add story' : 'Story details'}
      onClose={onClose}
      wide
      footer={
        <>
          {!isNew &&
            (confirmDelete ? (
              <button
                type="button"
                className={`${btnBase} h-10 px-3 bg-red-600 text-white hover:bg-red-500 mr-auto`}
                onClick={() => onDelete(story.id)}
              >
                <Trash2 size={15} /> Confirm delete
              </button>
            ) : (
              <button
                type="button"
                className={`${btnGhost} mr-auto text-red-600 dark:text-red-400`}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} /> Delete
              </button>
            ))}
          <button type="button" className={btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="story-form" className={btnPrimary}>
            <Check size={15} /> {isNew ? 'Add story' : 'Save'}
          </button>
        </>
      }
    >
      {/* Quick fill from online databases */}
      <div className="mb-5 rounded-xl border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setQuickOpen((v) => !v)}
          className="w-full flex items-center justify-between px-3.5 h-11 text-sm font-medium"
        >
          <span className="flex items-center gap-2">
            <Search size={15} className="text-slate-400" /> Quick fill{' '}
            <span className="text-xs font-normal text-slate-400">(comics &amp; novels, optional)</span>
          </span>
          <ChevronDown size={16} className={`text-slate-400 transition-transform ${quickOpen ? 'rotate-180' : ''}`} />
        </button>

        {quickOpen && (
          <div className="px-3.5 pb-3.5">
            <div className="mb-2 flex gap-1.5">
              {SEARCH_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={searchFilter === f.key}
                  onClick={() => setSearchFilter(f.key)}
                  className={pill(searchFilter === f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <div
                role="group"
                aria-label="Search by"
                className="inline-flex shrink-0 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
              >
                {[
                  ['title', 'Title'],
                  ['author', 'Author'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={searchMode === key}
                    onClick={() => setSearchMode(key)}
                    className={`h-8 rounded-md px-2.5 text-xs font-medium ${
                      searchMode === key ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 min-w-0">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  className={`${inputFull} pl-9 pr-9`}
                  placeholder={
                    searchMode === 'author' ? 'Author name, e.g. Chugong' : 'Search a title, e.g. Solo Leveling'
                  }
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      searchNow.current = true;
                      setSearchNonce((n) => n + 1);
                    }
                  }}
                />
                {lookup.loading && (
                  <Loader2
                    size={15}
                    className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400"
                  />
                )}
              </div>
            </div>

            {lookup.message && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{lookup.message}</p>}

            {query.trim() && (
              <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto">
                {results.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => applyResult(r)}
                      className="w-full text-left flex items-center gap-2.5 rounded-lg p-2 border border-slate-200 hover:border-indigo-400 dark:border-slate-700 dark:hover:border-indigo-500"
                    >
                      <Cover url={r.coverUrl} title={r.title} className="w-9 h-12" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium truncate">{r.title}</span>
                        <span className="block text-[11px] text-slate-500 truncate">
                          {[r.author, r.year, r.statusLabel, r.chapters ? `${fmtChap(r.chapters)} ch` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <span className="mt-0.5 block max-w-full truncate text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                          {r.kind} · {r.sources.map((s) => SOURCE_LABELS[s] || s).join(' + ')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
                <li className="sm:col-span-2">
                  <button
                    type="button"
                    onClick={createCustom}
                    className="w-full text-left flex items-center gap-2 rounded-lg p-2.5 border border-dashed border-slate-300 text-sm text-indigo-600 hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
                  >
                    <Plus size={15} className="shrink-0" />
                    <span className="truncate">Create custom entry for “{query.trim()}”</span>
                  </button>
                </li>
              </ul>
            )}
            <p className="mt-2 text-[11px] text-slate-400">
              Sources: AniList · MangaUpdates · Kitsu · Jikan (MyAnimeList) · Google Books
              {lookup.failed.length > 0 &&
                ` — unavailable right now: ${lookup.failed.map((s) => SOURCE_LABELS[s] || s).join(', ')}`}
            </p>
          </div>
        )}
      </div>

      <form id="story-form" onSubmit={submit} className="space-y-4">
        <div className="flex gap-4">
          <Cover url={safeUrl(form.coverUrl)} title={form.title} className="w-20 h-28" />
          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <label className={labelCls} htmlFor="f-title">
                Title
              </label>
              <input
                id="f-title"
                className={inputFull}
                value={form.title}
                placeholder="Story title"
                onChange={(e) => {
                  patch({ title: e.target.value });
                  setTitleError('');
                }}
              />
              {titleError && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{titleError}</p>}
            </div>
            <div>
              <label className={labelCls} htmlFor="f-cover">
                Cover image URL
              </label>
              <input
                id="f-cover"
                className={inputFull}
                value={form.coverUrl}
                placeholder="https://…"
                onChange={(e) => patch({ coverUrl: e.target.value })}
              />
              {form.coverUrl.trim() && !safeUrl(form.coverUrl) && (
                <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                  Only http(s) image links are kept — this one will be dropped.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="f-cat">
              Category
            </label>
            <select
              id="f-cat"
              className={inputFull}
              value={form.category}
              onChange={(e) => patch({ category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="f-status">
              Status
            </label>
            <select
              id="f-status"
              className={inputFull}
              value={form.status}
              onChange={(e) => patch({ status: e.target.value })}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="f-cur">
              Current chapter
            </label>
            <input
              id="f-cur"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              className={inputFull}
              value={form.currentChap}
              onChange={(e) => patch({ currentChap: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="f-lat">
              Latest released
            </label>
            <input
              id="f-lat"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              className={inputFull}
              placeholder="Optional"
              value={form.latestChap}
              onChange={(e) => patch({ latestChap: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className={labelCls} htmlFor="f-author">
              Author
            </label>
            <input
              id="f-author"
              className={inputFull}
              value={form.author}
              placeholder="Writer / artist"
              onChange={(e) => patch({ author: e.target.value })}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="f-format">
              Format
            </label>
            <select
              id="f-format"
              className={inputFull}
              value={form.format}
              onChange={(e) => patch({ format: e.target.value })}
            >
              <option value="">—</option>
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="f-rating">
              My rating (0–10)
            </label>
            <input
              id="f-rating"
              type="number"
              min="0"
              max="10"
              step="0.5"
              inputMode="decimal"
              className={inputFull}
              placeholder="Optional"
              value={form.rating}
              onChange={(e) => patch({ rating: e.target.value })}
            />
          </div>
          <div className="col-span-2">
            <label className={labelCls} htmlFor="f-genres">
              Genres
            </label>
            <input
              id="f-genres"
              className={inputFull}
              value={form.genresText}
              placeholder="Action, Fantasy, Isekai"
              onChange={(e) => patch({ genresText: e.target.value })}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Separate with commas. Filled automatically from search results.
            </p>
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="f-src">
            Source link
          </label>
          <div className="flex gap-2">
            <input
              id="f-src"
              className={inputFull}
              value={form.sourceUrl}
              placeholder="Where you read it — use {chap} for the chapter number"
              onChange={(e) => patch({ sourceUrl: e.target.value })}
            />
            {/^https?:\/\//i.test(form.sourceUrl) && (
              <a
                href={form.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${btnSecondary} shrink-0`}
                aria-label="Open source link"
              >
                <ExternalLink size={15} />
              </a>
            )}
          </div>
          {form.sourceUrl.trim() && !safeUrl(form.sourceUrl) && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
              Only http(s) links are kept — this one will be dropped.
            </p>
          )}
        </div>

        <div>
          <span className={labelCls}>Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {tags.length === 0 && (
              <span className="text-xs text-slate-500">No tags yet — create some with “Tags” in the toolbar.</span>
            )}
            {tags.map((t) => {
              const on = form.tags.includes(t.id);
              return (
                <button key={t.id} type="button" aria-pressed={on} onClick={() => toggleTag(t.id)} className={pill(on)}>
                  {on ? <Check size={12} /> : <span className={`h-2 w-2 rounded-full ${TAG_DOT_COLORS[t.color]}`} />}
                  {t.name}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="f-note">
            {noteLabel}
          </label>
          <textarea
            id="f-note"
            rows={6}
            className={`${inputFull} h-auto py-2.5 leading-relaxed resize-y`}
            value={form.recapNote}
            placeholder={
              form.status === 'Plan to Read'
                ? 'e.g. Recommended by a friend, praised for its art'
                : 'Where the story is, so you can jump back in'
            }
            onChange={(e) => patch({ recapNote: e.target.value })}
          />
        </div>

        {!isNew && (
          <p className="text-xs text-slate-400">
            Added {daysSince(story.addedAt) ?? 0}d ago
            {story.lastReadAt ? ` · last read ${daysSince(story.lastReadAt)}d ago` : ''}
          </p>
        )}
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Tag manager                                                         */
/* ------------------------------------------------------------------ */

function TagManager({ tags, usage, onClose, onAdd, onUpdate, onDelete }) {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('violet');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState({ id: null, name: '' });
  const [confirmId, setConfirmId] = useState(null);

  const nameTaken = (name, exceptId) =>
    tags.some((t) => t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase());

  const add = (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (nameTaken(name)) {
      setError('That tag already exists.');
      return;
    }
    onAdd({ id: `t-${uid()}`, name, color: newColor });
    setNewName('');
    setError('');
  };

  const rename = (e) => {
    e.preventDefault();
    const name = editing.name.trim();
    if (!name) return;
    if (nameTaken(name, editing.id)) {
      setError('That tag already exists.');
      return;
    }
    onUpdate(editing.id, { name });
    setEditing({ id: null, name: '' });
    setError('');
  };

  return (
    <Modal
      title="Manage tags"
      onClose={onClose}
      footer={
        <button type="button" className={btnPrimary} onClick={onClose}>
          Done
        </button>
      }
    >
      <form onSubmit={add} className="mb-5">
        <label className={labelCls} htmlFor="new-tag">
          New tag
        </label>
        <div className="flex gap-2">
          <input
            id="new-tag"
            className={inputFull}
            maxLength={24}
            placeholder="e.g. Isekai"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              setError('');
            }}
          />
          <button type="submit" className={`${btnPrimary} shrink-0`} disabled={!newName.trim()}>
            <Plus size={15} /> Add
          </button>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          {Object.keys(TAG_DOT_COLORS).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setNewColor(c)}
              aria-label={`Colour ${c}`}
              aria-pressed={newColor === c}
              className={`h-7 w-7 rounded-full ${TAG_DOT_COLORS[c]} ring-offset-2 ring-offset-white dark:ring-offset-slate-900 ${
                newColor === c ? 'ring-2 ring-slate-900 dark:ring-white' : ''
              }`}
            />
          ))}
        </div>
        {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
      </form>

      <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
        {tags.length === 0 && <li className="py-6 text-center text-sm text-slate-500">No tags yet.</li>}
        {tags.map((t) => (
          <li key={t.id} className="py-3">
            {editing.id === t.id ? (
              <form onSubmit={rename} className="flex gap-2">
                <input
                  className={inputFull}
                  maxLength={24}
                  autoFocus
                  value={editing.name}
                  onChange={(e) => setEditing({ id: t.id, name: e.target.value })}
                />
                <button type="submit" className={`${btnSecondary} shrink-0`} aria-label="Save name">
                  <Check size={15} />
                </button>
                <button
                  type="button"
                  className={`${btnGhost} shrink-0`}
                  onClick={() => setEditing({ id: null, name: '' })}
                  aria-label="Cancel rename"
                >
                  <X size={15} />
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="flex-1 min-w-0 flex items-center gap-2 text-left"
                  onClick={() => setEditing({ id: t.id, name: t.name })}
                  title="Rename"
                >
                  <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${TAG_DOT_COLORS[t.color]}`} />
                  <span className="text-sm font-medium truncate">{t.name}</span>
                  <span className="text-xs text-slate-400 shrink-0">{usage[t.id] || 0}</span>
                </button>
                <div className="flex gap-1">
                  {Object.keys(TAG_DOT_COLORS).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onUpdate(t.id, { color: c })}
                      aria-label={`Set ${t.name} to ${c}`}
                      className={`hidden sm:block h-4 w-4 rounded-full ${TAG_DOT_COLORS[c]} ${
                        t.color === c
                          ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white ring-offset-white dark:ring-offset-slate-900'
                          : 'opacity-40 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
                {confirmId === t.id ? (
                  <button
                    type="button"
                    className={`${btnBase} h-8 px-2.5 text-xs bg-red-600 text-white`}
                    onClick={() => {
                      onDelete(t.id);
                      setConfirmId(null);
                    }}
                  >
                    Confirm
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`${btnBase} h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10`}
                    onClick={() => setConfirmId(t.id)}
                    aria-label={`Delete ${t.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-slate-400">
        Tap a tag name to rename it. Deleting a tag removes it from every story.
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Backup (export / import JSON)                                       */
/* ------------------------------------------------------------------ */

function BackupModal({ stories, tags, snapshots, onClose, onImport, onRestore }) {
  const [importText, setImportText] = useState('');
  const [mode, setMode] = useState('merge');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmAt, setConfirmAt] = useState(null);
  const fileRef = useRef(null);

  const exportJson = useMemo(
    () => JSON.stringify({ app: 'napchote', version: 2, exportedAt: nowIso(), stories, tags }, null, 2),
    [stories, tags],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exportJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setMessage('Copy was blocked. Click inside the box, select all, and copy manually.');
    }
  };

  const onFile = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImportText(String(reader.result || ''));
    reader.onerror = () => setMessage('Could not read that file.');
    reader.readAsText(file);
  };

  const runImport = () => {
    try {
      const data = parseBackup(importText); // throws on any malformed field
      const count = onImport(data, mode);
      setMessage(
        `Imported ${count} ${count === 1 ? 'story' : 'stories'} (${mode === 'merge' ? 'merged' : 'replaced'}).`,
      );
      setImportText('');
    } catch (err) {
      setMessage(`Import failed: ${err && err.message ? err.message : 'invalid JSON'}`);
    }
  };

  return (
    <Modal title="Backup" onClose={onClose} wide>
      <section>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-semibold">Export</h3>
          <button type="button" className={btnSecondary} onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy JSON'}
          </button>
        </div>
        <textarea
          readOnly
          rows={6}
          value={exportJson}
          onFocus={(e) => e.target.select()}
          className={`${inputFull} h-auto py-2 font-mono text-xs`}
        />
      </section>

      <section className="mt-6">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-semibold">Import</h3>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
          <button type="button" className={btnSecondary} onClick={() => fileRef.current && fileRef.current.click()}>
            <Upload size={15} /> Choose file
          </button>
        </div>
        <textarea
          rows={5}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder="…or paste exported JSON here"
          className={`${inputFull} h-auto py-2 font-mono text-xs`}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1.5">
            <button type="button" className={pill(mode === 'merge')} onClick={() => setMode('merge')}>
              Merge with current
            </button>
            <button type="button" className={pill(mode === 'replace')} onClick={() => setMode('replace')}>
              Replace everything
            </button>
          </div>
          <button
            type="button"
            className={
              mode === 'replace' ? `${btnBase} h-10 px-3.5 bg-red-600 text-white hover:bg-red-500` : btnPrimary
            }
            disabled={!importText.trim()}
            onClick={runImport}
          >
            <Upload size={15} /> Import
          </button>
        </div>
      </section>

      <section className="mt-6">
        <h3 className="text-sm font-semibold mb-1">Snapshots</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
          The last {MAX_SNAPSHOTS} versions of your shelf, saved automatically before each cloud merge or import.
        </p>
        {snapshots.length === 0 ? (
          <p className="text-xs text-slate-400">No snapshots yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {snapshots.map((snap) => {
              const count = snap.stories.filter(isLive).length;
              return (
                <li key={snap.at} className="flex items-center gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{new Date(snap.at).toLocaleString()}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {count} {count === 1 ? 'story' : 'stories'} · before {snap.reason}
                    </p>
                  </div>
                  {confirmAt === snap.at ? (
                    <button
                      type="button"
                      className={`${btnBase} h-8 px-2.5 text-xs bg-red-600 text-white hover:bg-red-500`}
                      onClick={() => {
                        const n = onRestore(snap);
                        setConfirmAt(null);
                        setMessage(`Restored ${n} ${n === 1 ? 'story' : 'stories'} from the snapshot.`);
                      }}
                    >
                      Confirm restore
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`${btnSecondary} h-8 px-2.5 text-xs`}
                      onClick={() => setConfirmAt(snap.at)}
                    >
                      <RotateCcw size={13} /> Restore
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {message && (
        <div className="mt-4">
          <Notice>{message}</Notice>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Account (Supabase auth + cloud sync)                                */
/* ------------------------------------------------------------------ */

const friendlyAuthError = (err) => {
  const m = (err && err.message) || '';
  if (/invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/email not confirmed/i.test(m)) return 'Please confirm your email first — check your inbox for the link.';
  if (/already registered|already exists/i.test(m))
    return 'An account with this email already exists. Sign in instead.';
  if (/rate limit|too many/i.test(m)) return 'Too many attempts. Please wait a minute and try again.';
  if (/failed to fetch|network/i.test(m))
    return 'Could not reach the account server. Check your connection and try again.';
  return m || 'Something went wrong. Please try again.';
};

function AccountModal({ user, initialView, cloud, onClose, onSyncNow, onSignOut }) {
  const [view, setView] = useState(initialView || (user ? 'account' : 'signin'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  useEffect(() => {
    if (user && (view === 'signin' || view === 'signup')) setView('account');
  }, [user, view]);

  const go = (v) => {
    setView(v);
    setNotice(null);
    setPassword('');
  };

  const run = async (fn) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      if (mounted.current) setNotice({ tone: 'error', text: friendlyAuthError(err) });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const validate = (needPassword = true) => {
    if (!isValidEmail(email)) {
      setNotice({ tone: 'error', text: 'Enter a valid email address.' });
      return false;
    }
    if (needPassword && password.length < 6) {
      setNotice({ tone: 'error', text: 'Password must be at least 6 characters.' });
      return false;
    }
    return true;
  };

  const redirectUrl = () => window.location.origin + window.location.pathname;

  const signIn = (e) => {
    e.preventDefault();
    if (!validate()) return;
    run(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
    });
  };

  const signUp = (e) => {
    e.preventDefault();
    if (!validate()) return;
    run(async () => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: redirectUrl() },
      });
      if (error) throw error;
      if (!data.session && mounted.current) {
        setNotice({
          tone: 'ok',
          text: 'Account created! Check your email and click the confirmation link, then sign in here.',
        });
        setView('signin');
        setPassword('');
      }
    });
  };

  const sendReset = (e) => {
    e.preventDefault();
    if (!validate(false)) return;
    run(async () => {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectUrl() });
      if (error) throw error;
      if (mounted.current) setNotice({ tone: 'ok', text: 'If that email has an account, a reset link is on its way.' });
    });
  };

  const updatePassword = (e) => {
    e.preventDefault();
    if (password.length < 6) {
      setNotice({ tone: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }
    run(async () => {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      if (mounted.current) {
        setNotice({ tone: 'ok', text: 'Password updated. You are signed in.' });
        setView('account');
        setPassword('');
      }
    });
  };

  if (!supabase) {
    return (
      <Modal
        title="Account"
        onClose={onClose}
        footer={
          <button type="button" className={btnPrimary} onClick={onClose}>
            OK
          </button>
        }
      >
        <div className="flex flex-col items-center text-center">
          <div className="h-12 w-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3">
            <CloudOff size={22} className="text-slate-500" />
          </div>
          <p className="font-semibold">Accounts aren’t switched on here yet</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Your shelf is saved in this browser and stays after you close the tab. Use Backup to move it to another
            device.
          </p>
          <p className="mt-3 text-xs text-slate-400">
            Site owner: this build was made without VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Add them in Vercel
            (Production) and redeploy.
          </p>
        </div>
      </Modal>
    );
  }

  const emailField = (
    <div>
      <label className={labelCls} htmlFor="acc-email">
        Email
      </label>
      <div className="relative">
        <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          id="acc-email"
          type="email"
          autoComplete="email"
          className={`${inputFull} pl-9`}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setNotice(null);
          }}
          placeholder="you@example.com"
        />
      </div>
    </div>
  );

  const passwordField = (autoComplete, label = 'Password') => (
    <div>
      <label className={labelCls} htmlFor="acc-pass">
        {label}
      </label>
      <div className="relative">
        <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          id="acc-pass"
          type="password"
          autoComplete={autoComplete}
          className={`${inputFull} pl-9`}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setNotice(null);
          }}
          placeholder="At least 6 characters"
        />
      </div>
    </div>
  );

  if (view === 'account' && user) {
    const syncing = cloud.status === 'loading' || cloud.status === 'saving';
    const statusText =
      {
        loading: 'Loading your shelf…',
        saving: 'Saving…',
        ready: cloud.at ? `All changes saved · ${fmtClock(cloud.at)}` : 'All changes saved',
        error: cloud.message || 'Sync problem',
        off: 'Not syncing',
      }[cloud.status] || '';

    return (
      <Modal title="Account" onClose={onClose}>
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 text-white flex items-center justify-center text-lg font-bold">
            {(user.email || '?').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{user.email}</p>
            <p
              className={`text-xs flex items-center gap-1 ${
                cloud.status === 'error' ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {cloud.status === 'error' ? <CloudOff size={12} /> : <Cloud size={12} />} {statusText}
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
          Your shelf syncs to your account automatically. Sign in with the same email on any device to see it.
        </p>

        {notice && (
          <div className="mt-4">
            <Notice tone={notice.tone}>{notice.text}</Notice>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className={btnSecondary} onClick={onSyncNow} disabled={syncing}>
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} /> Sync now
          </button>
          <button
            type="button"
            className={`${btnGhost} text-red-600 dark:text-red-400`}
            disabled={busy}
            onClick={() =>
              run(async () => {
                await onSignOut();
                if (mounted.current) onClose();
              })
            }
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          Signing out removes the shelf from this browser. It stays safe in your account.
        </p>
      </Modal>
    );
  }

  if (view === 'reset') {
    return (
      <Modal title="Set a new password" onClose={onClose}>
        <form noValidate onSubmit={updatePassword} className="space-y-4">
          {passwordField('new-password', 'New password')}
          {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
          <button type="submit" className={`${btnPrimary} w-full`} disabled={busy}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} Update password
          </button>
        </form>
      </Modal>
    );
  }

  if (view === 'forgot') {
    return (
      <Modal title="Reset password" onClose={onClose}>
        <form noValidate onSubmit={sendReset} className="space-y-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Enter your email and we’ll send you a link to set a new password.
          </p>
          {emailField}
          {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
          <button type="submit" className={`${btnPrimary} w-full`} disabled={busy}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} Send reset link
          </button>
          <button
            type="button"
            className="w-full text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
            onClick={() => go('signin')}
          >
            Back to sign in
          </button>
        </form>
      </Modal>
    );
  }

  const isSignUp = view === 'signup';

  return (
    <Modal title={isSignUp ? 'Create your account' : 'Sign in'} onClose={onClose}>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 mb-5">
        <button
          type="button"
          onClick={() => go('signin')}
          className={`h-9 rounded-md text-sm font-medium ${
            isSignUp ? 'text-slate-500' : 'bg-white dark:bg-slate-900 shadow-sm'
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => go('signup')}
          className={`h-9 rounded-md text-sm font-medium ${
            isSignUp ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'
          }`}
        >
          Sign up
        </button>
      </div>

      <form noValidate onSubmit={isSignUp ? signUp : signIn} className="space-y-4">
        {emailField}
        {passwordField(isSignUp ? 'new-password' : 'current-password')}
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        <button type="submit" className={`${btnPrimary} w-full`} disabled={busy}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />}{' '}
          {isSignUp ? 'Create account' : 'Sign in'}
        </button>
        {!isSignUp && (
          <button
            type="button"
            className="w-full text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
            onClick={() => go('forgot')}
          >
            Forgot password?
          </button>
        )}
      </form>

      <p className="mt-5 text-xs text-slate-400 text-center">
        {isSignUp
          ? 'Stories already in this browser will be added to your new account.'
          : 'Signing in syncs your shelf across all your devices.'}
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Error boundary                                                      */
/* ------------------------------------------------------------------ */

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 text-slate-900">
        <div className="max-w-sm text-center">
          <AlertTriangle className="mx-auto text-amber-500" size={32} />
          <h1 className="mt-3 text-lg font-semibold">Something went wrong</h1>
          <p className="mt-1 text-sm text-slate-500">Your saved data is untouched. Try reloading the view.</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" className={btnPrimary} onClick={() => this.setState({ error: null })}>
              Try again
            </button>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                try {
                  window.localStorage.removeItem(STORAGE_KEY);
                } catch {
                  /* ignore */
                }
                this.setState({ error: null });
                window.location.reload();
              }}
            >
              Reset this browser
            </button>
          </div>
        </div>
      </div>
    );
  }
}

/* ------------------------------------------------------------------ */
/* Main app                                                            */
/* ------------------------------------------------------------------ */

function Napchote() {
  const [initial] = useState(loadInitialState);
  const [stories, setStories] = useState(initial.stories);
  const [tags, setTags] = useState(initial.tags);
  const [dark, setDark] = useState(initial.dark);
  const [owner, setOwner] = useState(initial.owner);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sortBy, setSortBy] = useState('recent');
  const [showFilters, setShowFilters] = useState(false);

  const [editing, setEditing] = useState(null); // { story, defaultStatus } | null
  const [showTags, setShowTags] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [accountModal, setAccountModal] = useState(null); // { view } | null
  const [toast, setToast] = useState(null);

  const [user, setUser] = useState(null);
  const [cloud, setCloud] = useState({ status: 'off', message: '', at: null });
  const [snapshots, setSnapshots] = useState(readSnapshots);
  const [refreshingId, setRefreshingId] = useState(null);
  const userId = user ? user.id : null;

  const cloudLoaded = useRef(false);
  const syncState = useRef({ running: false, pending: false });
  const latest = useRef({ stories, tags, owner });
  latest.current = { stories, tags, owner };

  const showToast = useCallback((msg) => setToast({ msg, key: Date.now() }), []);

  // Persist locally.
  useEffect(() => {
    writeStorage({ stories, tags, dark, owner });
  }, [stories, tags, dark, owner]);

  // Theme.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
  }, [dark]);

  // Auto-hide toast.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Auth session.
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setUser((data && data.session && data.session.user) || null);
      })
      .catch(() => {});
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      setUser((session && session.user) || null);
      if (event === 'PASSWORD_RECOVERY') setAccountModal({ view: 'reset' });
    });
    return () => {
      active = false;
      if (sub && sub.subscription) sub.subscription.unsubscribe();
    };
  }, []);

  /*
   * Two-way sync with public.user_shelves: read the cloud row, merge per story / per tag
   * (newest updatedAt wins, soft-deletes included), apply the result locally and write it
   * back only if the cloud copy differs. Other devices' changes are never overwritten.
   */
  const syncCloud = useCallback(async (uidArg, { initial = false } = {}) => {
    if (!supabase || !uidArg) return false;
    if (initial) {
      cloudLoaded.current = false;
      setCloud({ status: 'loading', message: '', at: null });
    } else {
      setCloud((c) => (c.status === 'saving' ? c : { ...c, status: 'saving' }));
    }
    try {
      const { data, error } = await supabase
        .from(CLOUD_TABLE)
        .select('stories, tags, updated_at')
        .eq('user_id', uidArg)
        .maybeSingle();
      if (error) throw error;

      const local = latest.current;
      const remoteStories = data ? normalizeStories(data.stories) : [];
      const remoteTags = data ? normalizeTags(data.tags) : [];

      // Guard: an empty browser (fresh device, just signed in) must never wipe the cloud shelf.
      const nextStories =
        local.stories.length === 0 ? pruneTombstones(remoteStories) : mergeStories(remoteStories, local.stories);
      const nextTags = mergeTags(remoteTags, local.tags);

      const localSig = shelfSignature(local.stories, local.tags);
      const nextSig = shelfSignature(nextStories, nextTags);
      const remoteSig = data ? shelfSignature(remoteStories, remoteTags) : null;

      if (nextSig !== localSig) {
        // The cloud brought changes: keep a snapshot of this browser's shelf first.
        setSnapshots(pushSnapshot(local.stories, local.tags, initial ? 'signing in' : 'a cloud merge'));
        // Merge again with whatever was edited while the request was in flight.
        setStories((cur) => mergeStories(nextStories, cur));
        setTags((cur) => mergeTags(nextTags, cur));
      }

      if (nextSig !== remoteSig) {
        const { error: upsertError } = await supabase
          .from(CLOUD_TABLE)
          .upsert(
            { user_id: uidArg, stories: nextStories, tags: nextTags, updated_at: nowIso() },
            { onConflict: 'user_id' },
          );
        if (upsertError) throw upsertError;
      }

      cloudLoaded.current = true;
      setOwner(uidArg);
      setCloud({ status: 'ready', message: '', at: nowIso() });
      return true;
    } catch (err) {
      setCloud({
        status: 'error',
        message: `Couldn’t sync with your account (${
          (err && err.message) || 'network error'
        }). Changes are kept in this browser.`,
        at: null,
      });
      return false;
    }
  }, []);

  // One sync at a time; changes made during a sync trigger exactly one follow-up run.
  const requestSync = useCallback(
    (uidArg, opts = {}) => {
      const run = async (o) => {
        if (syncState.current.running) {
          syncState.current.pending = true;
          return;
        }
        syncState.current.running = true;
        try {
          await syncCloud(uidArg, o);
        } finally {
          syncState.current.running = false;
        }
        if (syncState.current.pending) {
          syncState.current.pending = false;
          await run({});
        }
      };
      return run(opts);
    },
    [syncCloud],
  );

  // Load + merge from the cloud whenever the signed-in user changes.
  useEffect(() => {
    if (!supabase || !userId) {
      cloudLoaded.current = false;
      setCloud({ status: 'off', message: '', at: null });
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      if (!cancelled) requestSync(userId, { initial: true });
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [userId, requestSync]);

  // Debounced auto-sync after local changes.
  useEffect(() => {
    if (!supabase || !userId || !cloudLoaded.current) return;
    setCloud((c) => (c.status === 'saving' ? c : { ...c, status: 'saving' }));
    const t = setTimeout(() => {
      requestSync(userId);
    }, 800);
    return () => clearTimeout(t);
  }, [stories, tags, userId, requestSync]);

  // Pull other devices' changes when the tab becomes visible again.
  useEffect(() => {
    if (!supabase || !userId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && cloudLoaded.current) requestSync(userId);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [userId, requestSync]);

  const syncNow = useCallback(() => {
    if (!userId) return;
    requestSync(userId, { initial: !cloudLoaded.current });
  }, [userId, requestSync]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    if (userId && cloudLoaded.current) await requestSync(userId);
    cloudLoaded.current = false;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setUser(null);
    setStories([]);
    setTags(DEFAULT_TAGS);
    setOwner(null);
    showToast('Signed out. Your shelf is safe in your account.');
  }, [userId, requestSync, showToast]);

  const liveStories = useMemo(() => stories.filter(isLive), [stories]);
  const liveTags = useMemo(() => tags.filter(isLive), [tags]);

  const tagMap = useMemo(() => Object.fromEntries(tags.map((t) => [t.id, t])), [tags]);

  const tagUsage = useMemo(() => {
    const u = {};
    liveStories.forEach((s) => s.tags.forEach((t) => (u[t] = (u[t] || 0) + 1)));
    return u;
  }, [liveStories]);

  const statusCounts = useMemo(() => {
    const c = { All: liveStories.length };
    STATUSES.forEach((s) => (c[s] = 0));
    liveStories.forEach((s) => (c[s.status] = (c[s.status] || 0) + 1));
    return c;
  }, [liveStories]);

  const visible = useMemo(
    () => filterAndSort(liveStories, { searchQuery, selectedStatus, filters, sortBy }),
    [liveStories, searchQuery, selectedStatus, filters, sortBy],
  );

  const activeFilterCount = countActiveFilters(filters);
  const hasAnyFilter = searchQuery.trim() !== '' || selectedStatus !== 'All' || activeFilterCount > 0;
  const genreOptions = useMemo(() => collectGenres(liveStories), [liveStories]);
  const withNewChapters = liveStories.filter((s) => s.status !== 'Plan to Read' && newChapters(s) > 0).length;

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedStatus('All');
    setFilters(EMPTY_FILTERS);
  }, []);

  // Clicking an author on a card narrows the library to that author.
  const showAuthor = useCallback((name) => {
    setSearchQuery(name);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const plusOne = useCallback((id) => {
    setStories((list) =>
      list.map((s) => {
        if (s.id !== id) return s;
        const next = Math.floor(s.currentChap) + 1;
        const ts = nowIso();
        return { ...s, currentChap: next, latestChap: Math.max(s.latestChap, next), lastReadAt: ts, updatedAt: ts };
      }),
    );
  }, []);

  const startReading = useCallback(
    (id) => {
      const ts = nowIso();
      setStories((list) =>
        list.map((s) =>
          s.id === id
            ? {
                ...s,
                status: 'Reading',
                currentChap: 1,
                latestChap: Math.max(s.latestChap, 1),
                lastReadAt: ts,
                updatedAt: ts,
              }
            : s,
        ),
      );
      showToast('Moved to Reading at chapter 1.');
    },
    [showToast],
  );

  const saveStory = useCallback(
    (form) => {
      const existing = editing && editing.story;
      const cur = toChapter(form.currentChap);
      const ts = nowIso();
      const data = { ...form, currentChap: cur, latestChap: Math.max(toChapter(form.latestChap), cur), updatedAt: ts };

      if (existing) {
        setStories((list) =>
          list.map((s) => {
            if (s.id !== existing.id) return s;
            const chapterChanged = cur !== s.currentChap;
            const startedReading = s.status === 'Plan to Read' && data.status !== 'Plan to Read';
            return normalizeStory({
              ...s,
              ...data,
              id: s.id,
              addedAt: s.addedAt,
              lastReadAt: chapterChanged || startedReading ? ts : s.lastReadAt,
            });
          }),
        );
        showToast('Saved.');
      } else {
        const created = normalizeStory({
          ...data,
          id: uid(),
          addedAt: ts,
          lastReadAt: data.status === 'Plan to Read' ? null : ts,
        });
        setStories((list) => [created, ...list]);
        showToast(`Added “${created.title}”.`);
      }
      setEditing(null);
    },
    [editing, showToast],
  );

  // Soft delete: the tombstone syncs so the story disappears on every device.
  const deleteStory = useCallback(
    (id) => {
      const ts = nowIso();
      setStories((list) => list.map((s) => (s.id === id ? { ...s, deletedAt: ts, updatedAt: ts } : s)));
      setEditing(null);
      showToast('Story deleted.');
    },
    [showToast],
  );

  const refreshLatest = useCallback(
    async (story) => {
      setRefreshingId(story.id);
      try {
        const n = await fetchLatestChapter(story.title);
        if (!n) {
          showToast(`Couldn’t find chapters for “${story.title}”.`);
          return;
        }
        const ts = nowIso();
        setStories((list) =>
          list.map((s) => (s.id === story.id ? { ...s, latestChap: Math.max(n, s.currentChap), updatedAt: ts } : s)),
        );
        showToast(`“${story.title}”: latest chapter ${fmtChap(n)}.`);
      } catch {
        showToast('Chapter lookup is unavailable right now. Try again later.');
      } finally {
        setRefreshingId(null);
      }
    },
    [showToast],
  );

  const addTag = useCallback((t) => setTags((list) => [...list, normalizeTag({ ...t, updatedAt: nowIso() })]), []);
  const updateTag = useCallback(
    (id, p) =>
      setTags((list) => list.map((t) => (t.id === id ? normalizeTag({ ...t, ...p, updatedAt: nowIso() }) : t))),
    [],
  );
  const deleteTag = useCallback((id) => {
    const ts = nowIso();
    setTags((list) => list.map((t) => (t.id === id ? { ...t, deletedAt: ts, updatedAt: ts } : t)));
    setStories((list) =>
      list.map((s) =>
        isLive(s) && s.tags.includes(id) ? { ...s, tags: s.tags.filter((t) => t !== id), updatedAt: ts } : s,
      ),
    );
    setFilters((f) => {
      const states = { ...(f.states || {}) };
      delete states[tagKey(id)];
      return { ...f, states };
    });
  }, []);

  // Replace the live shelf with `incoming` (used by import-replace and snapshot restore).
  // Restored records get a fresh updatedAt so they win the next cloud merge.
  const replaceShelf = useCallback((incoming, incomingTags) => {
    const ts = nowIso();
    const ids = new Set(incoming.map((s) => s.id));
    setStories((list) => [
      ...incoming.map((s) => ({ ...s, deletedAt: null, updatedAt: ts })),
      ...list.filter((s) => !ids.has(s.id)).map((s) => (isLive(s) ? { ...s, deletedAt: ts, updatedAt: ts } : s)),
    ]);
    if (incomingTags.length) {
      const tagIds = new Set(incomingTags.map((t) => t.id));
      setTags((list) => [
        ...incomingTags.map((t) => ({ ...t, deletedAt: null, updatedAt: ts })),
        ...list.filter((t) => !tagIds.has(t.id)).map((t) => (isLive(t) ? { ...t, deletedAt: ts, updatedAt: ts } : t)),
      ]);
    }
  }, []);

  const importData = useCallback(
    ({ stories: incoming, tags: incomingTags }, mode) => {
      setSnapshots(pushSnapshot(latest.current.stories, latest.current.tags, 'an import'));
      if (mode === 'replace') {
        replaceShelf(incoming, incomingTags);
      } else {
        const ts = nowIso();
        setStories((list) => {
          const ids = new Set(list.map((s) => s.id));
          return [...list, ...incoming.map((s) => ({ ...s, id: ids.has(s.id) ? uid() : s.id, updatedAt: ts }))];
        });
        setTags((list) => {
          const ids = new Set(list.filter(isLive).map((t) => t.id));
          return mergeTags(
            list,
            incomingTags.filter((t) => !ids.has(t.id)).map((t) => ({ ...t, updatedAt: ts })),
          );
        });
      }
      resetFilters();
      return incoming.length;
    },
    [replaceShelf, resetFilters],
  );

  const restoreSnapshot = useCallback(
    (snap) => {
      const restored = normalizeStories(snap.stories).filter(isLive);
      const restoredTags = normalizeTags(snap.tags).filter(isLive);
      setSnapshots(pushSnapshot(latest.current.stories, latest.current.tags, 'a restore'));
      replaceShelf(restored, restoredTags);
      resetFilters();
      return restored.length;
    },
    [replaceShelf, resetFilters],
  );

  const openAdd = () =>
    setEditing({ story: null, defaultStatus: selectedStatus !== 'All' ? selectedStatus : 'Reading' });
  const closeEditor = useCallback(() => setEditing(null), []);
  const closeTags = useCallback(() => setShowTags(false), []);
  const closeBackup = useCallback(() => setShowBackup(false), []);
  const closeAccount = useCallback(() => setAccountModal(null), []);

  const syncBadge =
    supabase && userId ? (
      <span
        className={`inline-flex items-center gap-1 ${
          cloud.status === 'error' ? 'text-red-600 dark:text-red-400' : 'text-slate-400'
        }`}
      >
        {cloud.status === 'error' ? (
          <CloudOff size={12} />
        ) : cloud.status === 'loading' || cloud.status === 'saving' ? (
          <Loader2 size={12} className="animate-spin" />
        ) : (
          <Cloud size={12} />
        )}
        {cloud.status === 'error'
          ? 'Sync error'
          : cloud.status === 'loading'
            ? 'Loading'
            : cloud.status === 'saving'
              ? 'Saving'
              : 'Synced'}
      </span>
    ) : null;

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors duration-200">
        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
          <div className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-2.5">
            <div className="mr-auto sm:mr-0">
              <Logo />
            </div>

            <div className="relative order-last w-full sm:order-none sm:w-auto sm:flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search titles, authors and notes…"
                aria-label="Search stories"
                className={`${inputFull} pl-9 pr-9 bg-slate-100 border-transparent dark:bg-slate-900 dark:border-slate-800`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <button
              type="button"
              className={btnIcon}
              onClick={() => setDark((v) => !v)}
              aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => setAccountModal({ view: 'account' })}
                aria-label="Account"
                className="relative h-10 w-10 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 text-white flex items-center justify-center text-sm font-bold">
                  {(user.email || '?').charAt(0).toUpperCase()}
                </span>
                {cloud.status === 'error' && (
                  <span className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white dark:ring-slate-950" />
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAccountModal({ view: 'signin' })}
                className={`${btnGhost} px-2.5`}
                aria-label="Sign in"
              >
                <LogIn size={17} /> <span className="hidden sm:inline">Sign in</span>
              </button>
            )}

            <button type="button" className={btnPrimary} onClick={openAdd}>
              <Plus size={16} /> <span className="hidden sm:inline">Add Story</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>

          {/* Status tabs + filters */}
          <div className="mx-auto max-w-5xl px-4 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                {['All', ...STATUSES].map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={pill(selectedStatus === s)}
                    onClick={() => setSelectedStatus(s)}
                    aria-pressed={selectedStatus === s}
                  >
                    {s}
                    <span className={`tabular-nums ${selectedStatus === s ? 'opacity-70' : 'text-slate-400'}`}>
                      {statusCounts[s] || 0}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                aria-expanded={showFilters}
                className={`${pill(showFilters || activeFilterCount > 0)} shrink-0`}
              >
                <SlidersHorizontal size={13} />
                <span>Filters</span>
                {activeFilterCount > 0 && <span className="tabular-nums">{activeFilterCount}</span>}
              </button>
            </div>

            {showFilters && (
              <FilterPanel
                filters={filters}
                setFilters={setFilters}
                genres={genreOptions}
                tags={liveTags}
                sortBy={sortBy}
                setSortBy={setSortBy}
                onClearAll={resetFilters}
                canClear={hasAnyFilter}
                pill={pill}
                selectClass={`${inputBase} h-8 text-xs sm:text-xs w-auto py-0`}
              />
            )}
          </div>
        </header>

        {/* Main */}
        <main className="mx-auto max-w-5xl px-4 py-5 pb-24">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
              <span>
                {visible.length} of {liveStories.length} {liveStories.length === 1 ? 'story' : 'stories'}
              </span>
              {withNewChapters > 0 && (
                <span className="text-rose-600 dark:text-rose-400">· {withNewChapters} with new chapters</span>
              )}
              {syncBadge && <span className="text-xs">· {syncBadge}</span>}
            </p>
            <div className="flex items-center gap-1">
              <button type="button" className={`${btnGhost} h-8 px-2.5 text-xs`} onClick={() => setShowTags(true)}>
                <Tags size={14} /> Tags
              </button>
              <button type="button" className={`${btnGhost} h-8 px-2.5 text-xs`} onClick={() => setShowBackup(true)}>
                <Database size={14} /> Backup
              </button>
            </div>
          </div>

          {visible.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visible.map((s) => (
                <StoryCard
                  key={s.id}
                  story={s}
                  tagMap={tagMap}
                  onOpen={(story) => setEditing({ story })}
                  onPlusOne={plusOne}
                  onStart={startReading}
                  onAuthor={showAuthor}
                  onRefresh={refreshLatest}
                  refreshing={refreshingId === s.id}
                />
              ))}
            </div>
          ) : liveStories.length === 0 ? (
            <div className="flex flex-col items-center text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 py-16 px-6">
              <div className="h-12 w-12 rounded-full bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center mb-3">
                <BookOpen size={22} className="text-indigo-500" />
              </div>
              {userId && cloud.status === 'loading' ? (
                <p className="font-semibold inline-flex items-center gap-2">
                  <Loader2 size={16} className="animate-spin" /> Loading your shelf…
                </p>
              ) : (
                <>
                  <p className="text-lg font-semibold">Your shelf is empty</p>
                  <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                    Add the comics and novels you’re reading, waiting on, or planning to read. Quick fill finds covers
                    and details for you.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button type="button" className={btnPrimary} onClick={openAdd}>
                      <Plus size={15} /> Add your first story
                    </button>
                    {supabase && !userId && (
                      <button
                        type="button"
                        className={btnSecondary}
                        onClick={() => setAccountModal({ view: 'signin' })}
                      >
                        <LogIn size={15} /> Sign in to load your shelf
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 py-16 px-6">
              <div className="h-11 w-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3">
                <Search size={20} className="text-slate-500" />
              </div>
              <p className="font-semibold">No stories match</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Nothing fits the current search and filters.
              </p>
              {hasAnyFilter && (
                <button type="button" className={`${btnPrimary} mt-4`} onClick={resetFilters}>
                  <RotateCcw size={15} /> Reset Filters
                </button>
              )}
            </div>
          )}
        </main>

        {/* Toast */}
        {toast && (
          <div key={toast.key} className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-sm">
            <div className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-white dark:text-slate-900">
              <Check size={16} className="shrink-0" />
              <span className="flex-1">{toast.msg}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss"
                className="opacity-60 hover:opacity-100"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {editing && (
          <StoryModal
            key={editing.story ? editing.story.id : 'new'}
            story={editing.story}
            defaultStatus={editing.defaultStatus}
            tags={liveTags}
            onClose={closeEditor}
            onSave={saveStory}
            onDelete={deleteStory}
          />
        )}
        {showTags && (
          <TagManager
            tags={liveTags}
            usage={tagUsage}
            onClose={closeTags}
            onAdd={addTag}
            onUpdate={updateTag}
            onDelete={deleteTag}
          />
        )}
        {showBackup && (
          <BackupModal
            stories={liveStories}
            tags={liveTags}
            snapshots={snapshots}
            onClose={closeBackup}
            onImport={importData}
            onRestore={restoreSnapshot}
          />
        )}
        {accountModal && (
          <AccountModal
            key={accountModal.view}
            user={user}
            initialView={accountModal.view}
            cloud={cloud}
            onClose={closeAccount}
            onSyncNow={syncNow}
            onSignOut={signOut}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Napchote />
    </ErrorBoundary>
  );
}
