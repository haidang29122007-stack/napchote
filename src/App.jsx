import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  BookOpen, Plus, Search, Sun, Moon, Tag, X, Trash2, ExternalLink, Bell, Play,
  Upload, Copy, SlidersHorizontal, Loader2, Check, RotateCcw, Database, ChevronDown, AlertTriangle,
} from 'lucide-react';

/* ============================================================
   Constants & pure helpers
   ============================================================ */
const STORAGE_KEY = 'reading-tracker.v1';
const CATEGORIES = ['Comic', 'Novel', 'Other'];
const STATUSES = ['Reading', 'Plan to Read', 'Waiting', 'On Hold', 'Completed'];
const DAY = 86400000;

const TAG_COLORS = {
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
const TAG_DOTS = {
  red: 'bg-red-500', orange: 'bg-orange-500', amber: 'bg-amber-500', emerald: 'bg-emerald-500',
  cyan: 'bg-cyan-500', blue: 'bg-blue-500', violet: 'bg-violet-500', pink: 'bg-pink-500', slate: 'bg-slate-500',
};
const STATUS_STYLES = {
  Reading: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  'Plan to Read': 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  Waiting: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  'On Hold': 'bg-slate-100 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300',
  Completed: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
};

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const nowISO = () => new Date().toISOString();
const daysAgoISO = (d) => new Date(Date.now() - d * DAY).toISOString();
const toTime = (iso) => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
};
const daysSince = (iso) => {
  const t = toTime(iso);
  return t ? Math.max(0, Math.floor((Date.now() - t) / DAY)) : null;
};
const toNum = (v, fallback = 0) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const fmtChap = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const newChaps = (s) => Math.max(0, (s.latestChap || 0) - (s.currentChap || 0));
const refTime = (s) => toTime(s.lastReadAt) || toTime(s.addedAt);
const hashHue = (str = '') => {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
  return h;
};

const readStore = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};
const writeStore = (data) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* storage unavailable: app keeps working in memory */
  }
};

const normalizeStory = (s = {}) => ({
  id: s.id ? String(s.id) : uid(),
  title: String(s.title || 'Untitled').trim() || 'Untitled',
  coverUrl: String(s.coverUrl || ''),
  category: CATEGORIES.includes(s.category) ? s.category : 'Other',
  status: STATUSES.includes(s.status) ? s.status : 'Plan to Read',
  currentChap: toNum(s.currentChap),
  latestChap: Math.max(toNum(s.latestChap), toNum(s.currentChap)),
  lastReadAt: s.lastReadAt || null,
  addedAt: s.addedAt || s.lastReadAt || nowISO(),
  sourceUrl: String(s.sourceUrl || ''),
  tags: Array.isArray(s.tags) ? [...new Set(s.tags.map(String))] : [],
  recapNote: String(s.recapNote || ''),
});
const normalizeTag = (t) => ({ id: String(t.id), name: String(t.name).trim(), color: TAG_DOTS[t.color] ? t.color : 'slate' });

/* ============================================================
   Seed data
   ============================================================ */
const DEFAULT_TAGS = [
  { id: 't-action', name: 'Action', color: 'red' },
  { id: 't-romance', name: 'Romance', color: 'pink' },
  { id: 't-xianxia', name: 'Xianxia', color: 'amber' },
  { id: 't-system', name: 'System', color: 'violet' },
  { id: 't-scifi', name: 'Sci-Fi', color: 'cyan' },
  { id: 't-fantasy', name: 'Fantasy', color: 'emerald' },
  { id: 't-mystery', name: 'Mystery', color: 'blue' },
];

const makeSeed = () => [
  {
    title: "Omniscient Reader's Viewpoint", category: 'Comic', status: 'Reading',
    currentChap: 212, latestChap: 218, lastReadAt: daysAgoISO(3), addedAt: daysAgoISO(120),
    sourceUrl: 'https://www.webtoons.com', tags: ['t-action', 't-fantasy', 't-system'],
    recapNote: 'Dokja and the party just cleared the Demon Realm scenario. Yoo Joonghyuk is starting to suspect what Dokja knows about the ending.',
  },
  {
    title: 'Lord of the Mysteries', category: 'Novel', status: 'Reading',
    currentChap: 640, latestChap: 1432, lastReadAt: daysAgoISO(18), addedAt: daysAgoISO(200),
    sourceUrl: 'https://www.webnovel.com', tags: ['t-mystery', 't-fantasy'],
    recapNote: 'Klein has left Tingen and lives as Sherlock Moriarty in Backlund. The Tarot Club just met to trade potion formulas.',
  },
  {
    title: 'Shadow Slave', category: 'Novel', status: 'Waiting',
    currentChap: 1980, latestChap: 1980, lastReadAt: daysAgoISO(9), addedAt: daysAgoISO(300),
    sourceUrl: 'https://www.webnovel.com', tags: ['t-action', 't-system', 't-fantasy'],
    recapNote: 'Caught up. Sunny is in the middle of the Godgrave arc — waiting on daily releases.',
  },
  {
    title: 'Blue Lock', category: 'Comic', status: 'Waiting',
    currentChap: 280, latestChap: 284, lastReadAt: daysAgoISO(41), addedAt: daysAgoISO(400),
    sourceUrl: 'https://mangadex.org', tags: ['t-action'],
    recapNote: 'Neo Egoist League — Isagi is fighting for a starting spot on Bastard München.',
  },
  {
    title: "Frieren: Beyond Journey's End", category: 'Comic', status: 'Plan to Read',
    currentChap: 0, latestChap: 140, lastReadAt: null, addedAt: daysAgoISO(6),
    sourceUrl: 'https://mangadex.org', tags: ['t-fantasy'],
    recapNote: 'Recommended by a friend after the anime — quiet, melancholic fantasy about time and memory.',
  },
  {
    title: 'Reverend Insanity', category: 'Novel', status: 'Plan to Read',
    currentChap: 0, latestChap: 2334, lastReadAt: null, addedAt: daysAgoISO(25),
    sourceUrl: 'https://www.novelupdates.com', tags: ['t-xianxia'],
    recapNote: 'Seen on r/noveltranslations as the best villain-MC xianxia. Want a ruthless protagonist for a change.',
  },
].map(normalizeStory);

/* ============================================================
   Filtering (pure, easy to verify)
   ============================================================ */
function filterStories(stories, { searchQuery, selectedCategory, selectedStatus, selectedTags, sortBy }) {
  const q = searchQuery.trim().toLowerCase();
  const result = stories.filter((story) => {
    if (q) {
      const inTitle = story.title.toLowerCase().includes(q);
      const inNote = story.recapNote.toLowerCase().includes(q);
      if (!inTitle && !inNote) return false;
    }
    if (selectedCategory !== 'All' && story.category !== selectedCategory) return false;
    if (selectedStatus !== 'All' && story.status !== selectedStatus) return false;
    if (selectedTags.length > 0 && !selectedTags.every((t) => story.tags.includes(t))) return false;
    return true;
  });
  const sorters = {
    neglected: (a, b) => refTime(a) - refTime(b),
    recent: (a, b) => refTime(b) - refTime(a),
    newchaps: (a, b) => newChaps(b) - newChaps(a) || refTime(a) - refTime(b),
    title: (a, b) => a.title.localeCompare(b.title),
  };
  return result.sort(sorters[sortBy] || sorters.recent);
}

/* ============================================================
   MangaDex (optional, fully guarded)
   ============================================================ */
async function searchMangaDex(query) {
  const url = 'https://api.mangadex.org/manga?limit=8&includes[]=cover_art'
    + '&contentRating[]=safe&contentRating[]=suggestive&order[relevance]=desc'
    + `&title=${encodeURIComponent(query)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`MangaDex responded with ${res.status}`);
  const json = await res.json();
  const list = Array.isArray(json && json.data) ? json.data : [];
  return list.map((m) => {
    const a = (m && m.attributes) || {};
    const titles = a.title || {};
    const title = titles.en || Object.values(titles)[0] || 'Untitled';
    const cover = (m.relationships || []).find((r) => r && r.type === 'cover_art');
    const file = cover && cover.attributes && cover.attributes.fileName;
    return {
      id: String(m.id),
      title: String(title),
      year: a.year || '',
      lastChapter: toNum(a.lastChapter, 0),
      coverUrl: file ? `https://uploads.mangadex.org/covers/${m.id}/${file}.256.jpg` : '',
    };
  });
}

/* ============================================================
   Shared styles
   ============================================================ */
const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed';
const BTN_PRIMARY = `${BTN} h-10 px-3.5 bg-indigo-600 text-white hover:bg-indigo-500 active:bg-indigo-700`;
const BTN_SOFT = `${BTN} h-10 px-3 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700`;
const BTN_GHOST = `${BTN} h-10 px-3 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`;
const BTN_ICON = `${BTN} h-10 w-10 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`;
const FIELD = 'h-10 rounded-lg border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 placeholder-slate-400 '
  + 'focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent '
  + 'dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100 dark:placeholder-slate-500';
const INPUT = `${FIELD} w-full`;
const LABEL = 'block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5';
const pillCls = (on) => `inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 h-8 text-xs font-medium border transition-colors ${on
  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-500 dark:hover:text-white'}`;

/* ============================================================
   Small components
   ============================================================ */
function Cover({ url, title, className = 'w-20 h-28' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [url]);
  if (!url || failed) {
    const h = hashHue(title);
    return (
      <div
        className={`${className} rounded-lg shrink-0 flex items-center justify-center text-white text-2xl font-bold select-none`}
        style={{ background: `linear-gradient(145deg, hsl(${h} 50% 52%), hsl(${(h + 45) % 360} 55% 32%))` }}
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
      onError={() => setFailed(true)}
      className={`${className} rounded-lg shrink-0 object-cover bg-slate-200 dark:bg-slate-800`}
    />
  );
}

function TagChip({ tag }) {
  if (!tag) return null;
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${TAG_COLORS[tag.color] || TAG_COLORS.slate}`}>
      {tag.name}
    </span>
  );
}

function StatusPill({ status }) {
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${STATUS_STYLES[status] || STATUS_STYLES['On Hold']}`}>
      {status}
    </span>
  );
}

function Modal({ title, onClose, children, footer, wide = false }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'} max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-800`}>
        <div className="flex items-center justify-between gap-3 pl-5 pr-3 h-14 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-semibold truncate">{title}</h2>
          <button type="button" className={BTN_ICON} onClick={onClose} aria-label="Close"><X size={18} /></button>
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

/* ============================================================
   Story card
   ============================================================ */
function StoryCard({ story, tagMap, onOpen, onPlusOne, onStart }) {
  const days = daysSince(story.lastReadAt || story.addedAt);
  const isPlan = story.status === 'Plan to Read';
  const fresh = !isPlan ? newChaps(story) : 0;
  const ageTone = isPlan || days === null
    ? 'text-slate-400 dark:text-slate-500'
    : days > 30 ? 'text-red-600 dark:text-red-400 font-medium'
      : days > 14 ? 'text-amber-600 dark:text-amber-400 font-medium'
        : 'text-slate-400 dark:text-slate-500';
  const ageText = days === null ? 'Never read'
    : `${isPlan && !story.lastReadAt ? 'Added' : 'Updated'} ${days === 0 ? 'today' : `${days}d ago`}`;

  const open = () => onOpen(story);
  const onKey = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
  };
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`Open details for ${story.title}`}
      onClick={open}
      onKeyDown={onKey}
      className="group cursor-pointer rounded-xl border border-slate-200 bg-white p-3 transition hover:border-slate-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
    >
      <div className="flex gap-3">
        <Cover url={story.coverUrl} title={story.title} className="w-20 h-28" />
        <div className="flex-1 min-w-0 flex flex-col">
          <h3 className="font-semibold leading-snug truncate" title={story.title}>{story.title}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{story.category}</span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <StatusPill status={story.status} />
            {fresh > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-semibold bg-rose-500 text-white">
                <Bell size={10} /> {fmtChap(fresh)} new
              </span>
            )}
          </div>
          {story.tags.length > 0 && (
            <div className="mt-1.5 flex gap-1 overflow-hidden">
              {story.tags.slice(0, 4).map((id) => <TagChip key={id} tag={tagMap[id]} />)}
              {story.tags.length > 4 && <span className="text-[11px] text-slate-400 self-center">+{story.tags.length - 4}</span>}
            </div>
          )}
          <div className="mt-auto pt-2 flex items-center justify-between gap-2">
            <div className="text-sm tabular-nums whitespace-nowrap">
              <span className="text-slate-500 dark:text-slate-400">Chap </span>
              <span className="font-semibold">{fmtChap(story.currentChap)}</span>
              <span className="text-slate-400"> / {story.latestChap ? fmtChap(story.latestChap) : '?'}</span>
            </div>
            {isPlan ? (
              <button type="button" onClick={stop(() => onStart(story.id))} className={`${BTN} h-9 px-3 bg-indigo-600 text-white hover:bg-indigo-500`}>
                <Play size={14} /> Start
              </button>
            ) : (
              <button
                type="button"
                onClick={stop(() => onPlusOne(story.id))}
                className={`${BTN} h-9 min-w-[56px] px-3 bg-indigo-600 text-white hover:bg-indigo-500 active:scale-95 font-semibold`}
                aria-label={`Mark chapter ${fmtChap(Math.floor(story.currentChap) + 1)} read`}
              >
                <Plus size={15} /> 1
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 text-xs min-w-0">
        <span className={`shrink-0 whitespace-nowrap ${ageTone}`}>{ageText}</span>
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

/* ============================================================
   Detail / Edit / Add modal
   ============================================================ */
function StoryModal({ story, defaultStatus, tags, onClose, onSave, onDelete }) {
  const isNew = !story;
  const [form, setForm] = useState(() => (story
    ? { ...story, currentChap: String(story.currentChap), latestChap: story.latestChap ? String(story.latestChap) : '' }
    : {
      title: '', coverUrl: '', category: 'Comic', status: defaultStatus || 'Reading',
      currentChap: defaultStatus === 'Plan to Read' ? '0' : '1', latestChap: '', sourceUrl: '', tags: [], recapNote: '',
    }));
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [mdQuery, setMdQuery] = useState('');
  const [mdResults, setMdResults] = useState([]);
  const [mdState, setMdState] = useState({ loading: false, message: '' });
  const [mdOpen, setMdOpen] = useState(isNew);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const toggleTag = (id) => setForm((f) => ({ ...f, tags: f.tags.includes(id) ? f.tags.filter((t) => t !== id) : [...f.tags, id] }));

  const runSearch = async () => {
    const q = mdQuery.trim();
    if (!q || mdState.loading) return;
    setMdState({ loading: true, message: '' });
    setMdResults([]);
    try {
      const results = await searchMangaDex(q);
      if (!mounted.current) return;
      setMdResults(results);
      setMdState({ loading: false, message: results.length ? '' : 'No results found. Fill in the fields manually.' });
    } catch {
      if (!mounted.current) return;
      setMdState({ loading: false, message: 'Could not reach MangaDex right now. You can still fill in everything manually below.' });
    }
  };

  const pick = (m) => {
    set({
      title: m.title,
      coverUrl: m.coverUrl,
      category: 'Comic',
      sourceUrl: `https://mangadex.org/title/${m.id}`,
      ...(m.lastChapter ? { latestChap: String(m.lastChapter) } : {}),
    });
    setMdResults([]);
    setMdState({ loading: false, message: `Filled from MangaDex: ${m.title}` });
    setError('');
  };

  const submit = (e) => {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) { setError('Title is required.'); return; }
    onSave({ ...form, title });
  };

  const noteLabel = form.status === 'Plan to Read' ? 'Why I want to read / where I heard about it' : 'Plot recap so far';

  return (
    <Modal
      title={isNew ? 'Add story' : 'Story details'}
      onClose={onClose}
      wide
      footer={(
        <>
          {!isNew && (confirmDelete ? (
            <button type="button" className={`${BTN} h-10 px-3 bg-red-600 text-white hover:bg-red-500 mr-auto`} onClick={() => onDelete(story.id)}>
              <Trash2 size={15} /> Confirm delete
            </button>
          ) : (
            <button type="button" className={`${BTN_GHOST} mr-auto text-red-600 dark:text-red-400`} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={15} /> Delete
            </button>
          ))}
          <button type="button" className={BTN_GHOST} onClick={onClose}>Cancel</button>
          <button type="submit" form="story-form" className={BTN_PRIMARY}><Check size={15} /> {isNew ? 'Add story' : 'Save'}</button>
        </>
      )}
    >
      {/* Optional MangaDex quick fill */}
      <div className="mb-5 rounded-xl border border-slate-200 dark:border-slate-800">
        <button type="button" onClick={() => setMdOpen((o) => !o)} className="w-full flex items-center justify-between px-3.5 h-11 text-sm font-medium">
          <span className="flex items-center gap-2"><Search size={15} className="text-slate-400" /> Quick fill from MangaDex <span className="text-xs font-normal text-slate-400">(optional)</span></span>
          <ChevronDown size={16} className={`text-slate-400 transition-transform ${mdOpen ? 'rotate-180' : ''}`} />
        </button>
        {mdOpen && (
          <div className="px-3.5 pb-3.5">
            <div className="flex gap-2">
              <input
                className={INPUT}
                placeholder="Search a comic title"
                value={mdQuery}
                onChange={(e) => setMdQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } }}
              />
              <button type="button" className={`${BTN_SOFT} shrink-0`} onClick={runSearch} disabled={mdState.loading || !mdQuery.trim()}>
                {mdState.loading ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />} Search
              </button>
            </div>
            {mdState.message && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{mdState.message}</p>}
            {mdResults.length > 0 && (
              <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto">
                {mdResults.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => pick(m)} className="w-full text-left flex items-center gap-2.5 rounded-lg p-2 border border-slate-200 hover:border-indigo-400 dark:border-slate-700 dark:hover:border-indigo-500">
                      <Cover url={m.coverUrl} title={m.title} className="w-9 h-12" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium truncate">{m.title}</span>
                        <span className="block text-[11px] text-slate-500">{m.year || 'Unknown year'}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <form id="story-form" onSubmit={submit} className="space-y-4">
        <div className="flex gap-4">
          <Cover url={form.coverUrl} title={form.title} className="w-20 h-28" />
          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <label className={LABEL} htmlFor="f-title">Title</label>
              <input id="f-title" className={INPUT} value={form.title} placeholder="Story title"
                onChange={(e) => { set({ title: e.target.value }); setError(''); }} />
              {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
            </div>
            <div>
              <label className={LABEL} htmlFor="f-cover">Cover image URL</label>
              <input id="f-cover" className={INPUT} value={form.coverUrl} placeholder="https://…" onChange={(e) => set({ coverUrl: e.target.value })} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL} htmlFor="f-cat">Category</label>
            <select id="f-cat" className={INPUT} value={form.category} onChange={(e) => set({ category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL} htmlFor="f-status">Status</label>
            <select id="f-status" className={INPUT} value={form.status} onChange={(e) => set({ status: e.target.value })}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL} htmlFor="f-cur">Current chapter</label>
            <input id="f-cur" type="number" min="0" step="any" inputMode="decimal" className={INPUT}
              value={form.currentChap} onChange={(e) => set({ currentChap: e.target.value })} />
          </div>
          <div>
            <label className={LABEL} htmlFor="f-lat">Latest released</label>
            <input id="f-lat" type="number" min="0" step="any" inputMode="decimal" className={INPUT} placeholder="Optional"
              value={form.latestChap} onChange={(e) => set({ latestChap: e.target.value })} />
          </div>
        </div>

        <div>
          <label className={LABEL} htmlFor="f-src">Source link</label>
          <div className="flex gap-2">
            <input id="f-src" className={INPUT} value={form.sourceUrl} placeholder="Where you read it" onChange={(e) => set({ sourceUrl: e.target.value })} />
            {/^https?:\/\//i.test(form.sourceUrl) && (
              <a href={form.sourceUrl} target="_blank" rel="noopener noreferrer" className={`${BTN_SOFT} shrink-0`} aria-label="Open source link">
                <ExternalLink size={15} />
              </a>
            )}
          </div>
        </div>

        <div>
          <span className={LABEL}>Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {tags.length === 0 && <span className="text-xs text-slate-500">No tags yet — create some with “Tags” in the toolbar.</span>}
            {tags.map((t) => {
              const on = form.tags.includes(t.id);
              return (
                <button key={t.id} type="button" aria-pressed={on} onClick={() => toggleTag(t.id)} className={pillCls(on)}>
                  {on ? <Check size={12} /> : <span className={`h-2 w-2 rounded-full ${TAG_DOTS[t.color]}`} />}
                  {t.name}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className={LABEL} htmlFor="f-note">{noteLabel}</label>
          <textarea id="f-note" rows={6} className={`${INPUT} h-auto py-2.5 leading-relaxed resize-y`} value={form.recapNote}
            placeholder={form.status === 'Plan to Read' ? 'e.g. Recommended by a friend, praised for its art' : 'Where the story is, so you can jump back in'}
            onChange={(e) => set({ recapNote: e.target.value })} />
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

/* ============================================================
   Tag manager
   ============================================================ */
function TagManager({ tags, usage, onClose, onAdd, onUpdate, onDelete }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('violet');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState({ id: null, name: '' });
  const [pendingDelete, setPendingDelete] = useState(null);

  const taken = (n, exceptId) => tags.some((t) => t.id !== exceptId && t.name.toLowerCase() === n.toLowerCase());

  const add = (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    if (taken(n)) { setError('That tag already exists.'); return; }
    onAdd({ id: `t-${uid()}`, name: n, color });
    setName('');
    setError('');
  };
  const saveRename = (e) => {
    e.preventDefault();
    const n = editing.name.trim();
    if (!n) return;
    if (taken(n, editing.id)) { setError('That tag already exists.'); return; }
    onUpdate(editing.id, { name: n });
    setEditing({ id: null, name: '' });
    setError('');
  };

  return (
    <Modal title="Manage tags" onClose={onClose} footer={<button type="button" className={BTN_PRIMARY} onClick={onClose}>Done</button>}>
      <form onSubmit={add} className="mb-5">
        <label className={LABEL} htmlFor="new-tag">New tag</label>
        <div className="flex gap-2">
          <input id="new-tag" className={INPUT} maxLength={24} placeholder="e.g. Isekai" value={name}
            onChange={(e) => { setName(e.target.value); setError(''); }} />
          <button type="submit" className={`${BTN_PRIMARY} shrink-0`} disabled={!name.trim()}><Plus size={15} /> Add</button>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          {Object.keys(TAG_DOTS).map((c) => (
            <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Colour ${c}`} aria-pressed={color === c}
              className={`h-7 w-7 rounded-full ${TAG_DOTS[c]} ring-offset-2 ring-offset-white dark:ring-offset-slate-900 ${color === c ? 'ring-2 ring-slate-900 dark:ring-white' : ''}`} />
          ))}
        </div>
        {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
      </form>

      <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
        {tags.length === 0 && <li className="py-6 text-center text-sm text-slate-500">No tags yet.</li>}
        {tags.map((t) => (
          <li key={t.id} className="py-3">
            {editing.id === t.id ? (
              <form onSubmit={saveRename} className="flex gap-2">
                <input className={INPUT} maxLength={24} autoFocus value={editing.name} onChange={(e) => setEditing({ id: t.id, name: e.target.value })} />
                <button type="submit" className={`${BTN_SOFT} shrink-0`} aria-label="Save name"><Check size={15} /></button>
                <button type="button" className={`${BTN_GHOST} shrink-0`} onClick={() => setEditing({ id: null, name: '' })} aria-label="Cancel rename"><X size={15} /></button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <button type="button" className="flex-1 min-w-0 flex items-center gap-2 text-left" onClick={() => setEditing({ id: t.id, name: t.name })} title="Rename">
                  <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${TAG_DOTS[t.color]}`} />
                  <span className="text-sm font-medium truncate">{t.name}</span>
                  <span className="text-xs text-slate-400 shrink-0">{usage[t.id] || 0}</span>
                </button>
                <div className="flex gap-1">
                  {Object.keys(TAG_DOTS).map((c) => (
                    <button key={c} type="button" onClick={() => onUpdate(t.id, { color: c })} aria-label={`Set ${t.name} to ${c}`}
                      className={`hidden sm:block h-4 w-4 rounded-full ${TAG_DOTS[c]} ${t.color === c ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white ring-offset-white dark:ring-offset-slate-900' : 'opacity-40 hover:opacity-100'}`} />
                  ))}
                </div>
                {pendingDelete === t.id ? (
                  <button type="button" className={`${BTN} h-8 px-2.5 text-xs bg-red-600 text-white`} onClick={() => { onDelete(t.id); setPendingDelete(null); }}>Confirm</button>
                ) : (
                  <button type="button" className={`${BTN} h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10`} onClick={() => setPendingDelete(t.id)} aria-label={`Delete ${t.name}`}>
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-slate-400">Tap a tag name to rename it. Deleting a tag removes it from every story.</p>
    </Modal>
  );
}

/* ============================================================
   Backup (export / import) — no network, no downloads needed
   ============================================================ */
function BackupModal({ stories, tags, onClose, onImport }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('merge');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const fileRef = useRef(null);
  const exportText = useMemo(
    () => JSON.stringify({ app: 'napchote', version: 1, exportedAt: nowISO(), stories, tags }, null, 2),
    [stories, tags],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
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
    reader.onload = () => setText(String(reader.result || ''));
    reader.onerror = () => setMessage('Could not read that file.');
    reader.readAsText(file);
  };

  const doImport = () => {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed && parsed.stories;
      if (!Array.isArray(list)) throw new Error('No "stories" list found in this JSON.');
      const tagList = parsed && Array.isArray(parsed.tags) ? parsed.tags : [];
      const count = onImport(list, tagList, mode);
      setMessage(`Imported ${count} ${count === 1 ? 'story' : 'stories'} (${mode === 'merge' ? 'merged' : 'replaced'}).`);
      setText('');
    } catch (err) {
      setMessage(`Import failed: ${err && err.message ? err.message : 'invalid JSON'}`);
    }
  };

  return (
    <Modal title="Backup" onClose={onClose} wide>
      <section>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-semibold">Export</h3>
          <button type="button" className={BTN_SOFT} onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy JSON'}</button>
        </div>
        <textarea readOnly rows={6} value={exportText} onFocus={(e) => e.target.select()} className={`${INPUT} h-auto py-2 font-mono text-xs`} />
      </section>
      <section className="mt-6">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-semibold">Import</h3>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
          <button type="button" className={BTN_SOFT} onClick={() => fileRef.current && fileRef.current.click()}><Upload size={15} /> Choose file</button>
        </div>
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="…or paste exported JSON here" className={`${INPUT} h-auto py-2 font-mono text-xs`} />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1.5">
            <button type="button" className={pillCls(mode === 'merge')} onClick={() => setMode('merge')}>Merge with current</button>
            <button type="button" className={pillCls(mode === 'replace')} onClick={() => setMode('replace')}>Replace everything</button>
          </div>
          <button type="button" className={mode === 'replace' ? `${BTN} h-10 px-3.5 bg-red-600 text-white hover:bg-red-500` : BTN_PRIMARY} disabled={!text.trim()} onClick={doImport}>
            <Upload size={15} /> Import
          </button>
        </div>
      </section>
      {message && <p className="mt-4 text-sm rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-2">{message}</p>}
    </Modal>
  );
}

/* ============================================================
   Error boundary — a render error never leaves a blank screen
   ============================================================ */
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
            <button type="button" className={BTN_PRIMARY} onClick={() => this.setState({ error: null })}>Try again</button>
            <button
              type="button"
              className={BTN_SOFT}
              onClick={() => { try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ } this.setState({ error: null }); window.location.reload(); }}
            >
              Reset data
            </button>
          </div>
        </div>
      </div>
    );
  }
}

/* ============================================================
   Main app
   ============================================================ */
function loadInitial() {
  const saved = readStore();
  if (saved && Array.isArray(saved.stories)) {
    const tags = Array.isArray(saved.tags) ? saved.tags.filter((t) => t && t.id && t.name).map(normalizeTag) : DEFAULT_TAGS;
    return {
      stories: saved.stories.filter(Boolean).map(normalizeStory),
      tags,
      dark: typeof saved.dark === 'boolean' ? saved.dark : true,
    };
  }
  let dark = true;
  try { dark = window.matchMedia('(prefers-color-scheme: dark)').matches; } catch { /* keep dark */ }
  return { stories: makeSeed(), tags: DEFAULT_TAGS, dark };
}

function Tracker() {
  const [initial] = useState(loadInitial);
  const [stories, setStories] = useState(initial.stories);
  const [tags, setTags] = useState(initial.tags);
  const [dark, setDark] = useState(initial.dark);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedTags, setSelectedTags] = useState([]);
  const [sortBy, setSortBy] = useState('recent');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [editor, setEditor] = useState(null); // { story: Story|null, defaultStatus }
  const [showTags, setShowTags] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => { writeStore({ stories, tags, dark }); }, [stories, tags, dark]);
  useEffect(() => {
    // Mirror the theme on <html> so the page background and native controls match.
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
  }, [dark]);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const tagMap = useMemo(() => Object.fromEntries(tags.map((t) => [t.id, t])), [tags]);
  const tagUsage = useMemo(() => {
    const usage = {};
    stories.forEach((s) => s.tags.forEach((id) => { usage[id] = (usage[id] || 0) + 1; }));
    return usage;
  }, [stories]);
  const statusCounts = useMemo(() => {
    const c = { All: stories.length };
    STATUSES.forEach((s) => { c[s] = 0; });
    stories.forEach((s) => { c[s.status] = (c[s.status] || 0) + 1; });
    return c;
  }, [stories]);

  const visible = useMemo(
    () => filterStories(stories, { searchQuery, selectedCategory, selectedStatus, selectedTags, sortBy }),
    [stories, searchQuery, selectedCategory, selectedStatus, selectedTags, sortBy],
  );

  const extraFilterCount = (selectedCategory !== 'All' ? 1 : 0) + selectedTags.length;
  const anyFilter = searchQuery.trim() !== '' || selectedCategory !== 'All' || selectedStatus !== 'All' || selectedTags.length > 0;
  const freshCount = stories.filter((s) => s.status !== 'Plan to Read' && newChaps(s) > 0).length;

  const notify = useCallback((msg) => setToast({ msg, key: Date.now() }), []);

  const resetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedCategory('All');
    setSelectedStatus('All');
    setSelectedTags([]);
  }, []);

  const toggleFilterTag = useCallback((id) => {
    setSelectedTags((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));
  }, []);

  /* ---- story actions ---- */
  const plusOne = useCallback((id) => {
    setStories((list) => list.map((s) => {
      if (s.id !== id) return s;
      const next = Math.floor(s.currentChap) + 1;
      return { ...s, currentChap: next, latestChap: Math.max(s.latestChap, next), lastReadAt: nowISO() };
    }));
  }, []);

  const startReading = useCallback((id) => {
    setStories((list) => list.map((s) => (s.id === id ? { ...s, status: 'Reading', currentChap: 1, latestChap: Math.max(s.latestChap, 1), lastReadAt: nowISO() } : s)));
    notify('Moved to Reading at chapter 1.');
  }, [notify]);

  const saveStory = useCallback((form) => {
    const existing = editor && editor.story;
    const cur = toNum(form.currentChap);
    const base = { ...form, currentChap: cur, latestChap: Math.max(toNum(form.latestChap), cur) };
    if (existing) {
      setStories((list) => list.map((s) => {
        if (s.id !== existing.id) return s;
        const progressed = cur !== s.currentChap;
        const started = s.status === 'Plan to Read' && base.status !== 'Plan to Read';
        return normalizeStory({ ...s, ...base, id: s.id, addedAt: s.addedAt, lastReadAt: progressed || started ? nowISO() : s.lastReadAt });
      }));
      notify('Saved.');
    } else {
      const created = normalizeStory({ ...base, id: uid(), addedAt: nowISO(), lastReadAt: base.status === 'Plan to Read' ? null : nowISO() });
      setStories((list) => [created, ...list]);
      notify(`Added “${created.title}”.`);
    }
    setEditor(null);
  }, [editor, notify]);

  const deleteStory = useCallback((id) => {
    setStories((list) => list.filter((s) => s.id !== id));
    setEditor(null);
    notify('Story deleted.');
  }, [notify]);

  /* ---- tag actions ---- */
  const addTag = useCallback((tag) => setTags((list) => [...list, normalizeTag(tag)]), []);
  const updateTag = useCallback((id, patch) => setTags((list) => list.map((t) => (t.id === id ? normalizeTag({ ...t, ...patch }) : t))), []);
  const deleteTag = useCallback((id) => {
    setTags((list) => list.filter((t) => t.id !== id));
    setStories((list) => list.map((s) => (s.tags.includes(id) ? { ...s, tags: s.tags.filter((t) => t !== id) } : s)));
    setSelectedTags((list) => list.filter((t) => t !== id));
  }, []);

  /* ---- import ---- */
  const importData = useCallback((rawStories, rawTags, mode) => {
    const cleanStories = rawStories.filter((s) => s && typeof s === 'object').map(normalizeStory);
    const cleanTags = rawTags.filter((t) => t && t.id && t.name).map(normalizeTag);
    if (mode === 'replace') {
      setStories(cleanStories);
      if (cleanTags.length) setTags(cleanTags);
    } else {
      setStories((list) => {
        const ids = new Set(list.map((s) => s.id));
        return [...list, ...cleanStories.map((s) => (ids.has(s.id) ? { ...s, id: uid() } : s))];
      });
      setTags((list) => {
        const ids = new Set(list.map((t) => t.id));
        return [...list, ...cleanTags.filter((t) => !ids.has(t.id))];
      });
    }
    resetFilters();
    return cleanStories.length;
  }, [resetFilters]);

  const openAdd = () => setEditor({ story: null, defaultStatus: selectedStatus !== 'All' ? selectedStatus : 'Reading' });
  const closeEditor = useCallback(() => setEditor(null), []);
  const closeTags = useCallback(() => setShowTags(false), []);
  const closeBackup = useCallback(() => setShowBackup(false), []);

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors duration-200">
        {/* ---------- Header ---------- */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
          <div className="mx-auto max-w-5xl px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-2.5">
            <div className="mr-auto sm:mr-0">
              <div className="flex items-center gap-2.5 select-none">
                <svg width="36" height="36" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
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
                  {/* Outer Aura Glow */}
                  <circle cx="18" cy="18" r="17" fill="url(#napchote-aura)" />
                  <circle cx="18" cy="18" r="13" stroke="#818CF8" strokeWidth="0.75" strokeDasharray="2 2" strokeOpacity="0.6" />
                  {/* Bookmark Ribbon */}
                  <path d="M12 9.5C12 8.39543 12.8954 7.5 14 7.5H22C23.1046 7.5 24 8.39543 24 9.5V27.5L18 23.2L12 27.5V9.5Z" fill="url(#bookmark-grad)" stroke="#E0E7FF" strokeWidth="1.2" strokeLinejoin="round" />
                  {/* Inner Spark / Aura Core */}
                  <path d="M18 12.5L19.1 15.4L22 16.5L19.1 17.6L18 20.5L16.9 17.6L14 16.5L16.9 15.4L18 12.5Z" fill="#FDE047" />
                  {/* Floating Aura Particles */}
                  <circle cx="9.5" cy="12" r="1" fill="#A5B4FC" />
                  <circle cx="26.5" cy="21" r="1.2" fill="#C084FC" />
                  <circle cx="25.5" cy="10.5" r="0.8" fill="#FDE047" />
                </svg>
                <span className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 bg-clip-text text-transparent">
                  Napchote
                </span>
              </div>
            </div>

            <div className="relative order-last w-full sm:order-none sm:w-auto sm:flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search titles and notes…"
                aria-label="Search stories"
                className={`${INPUT} pl-9 pr-9 bg-slate-100 border-transparent dark:bg-slate-900 dark:border-slate-800`}
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 dark:hover:text-slate-200">
                  <X size={15} />
                </button>
              )}
            </div>

            <button type="button" className={BTN_ICON} onClick={() => setDark((d) => !d)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button type="button" className={BTN_PRIMARY} onClick={openAdd}>
              <Plus size={16} /> <span>Add Story</span>
            </button>
          </div>

          {/* ---------- Filter pill bar ---------- */}
          <div className="mx-auto max-w-5xl px-4 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                {['All', ...STATUSES].map((s) => (
                  <button key={s} type="button" className={pillCls(selectedStatus === s)} onClick={() => setSelectedStatus(s)} aria-pressed={selectedStatus === s}>
                    {s}
                    <span className={`tabular-nums ${selectedStatus === s ? 'opacity-70' : 'text-slate-400'}`}>{statusCounts[s] || 0}</span>
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen}
                className={`${pillCls(filtersOpen || extraFilterCount > 0)} shrink-0`}>
                <SlidersHorizontal size={13} />
                <span>Filters</span>
                {extraFilterCount > 0 && <span className="tabular-nums">{extraFilterCount}</span>}
              </button>
            </div>

            {filtersOpen && (
              <div className="mt-3 space-y-3">
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                  <span className="text-xs text-slate-400 shrink-0 w-16">Category</span>
                  {['All', ...CATEGORIES].map((c) => (
                    <button key={c} type="button" className={pillCls(selectedCategory === c)} onClick={() => setSelectedCategory(c)} aria-pressed={selectedCategory === c}>{c}</button>
                  ))}
                </div>
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                  <span className="text-xs text-slate-400 shrink-0 w-16">Tags</span>
                  {tags.length === 0 && <span className="text-xs text-slate-400">None yet</span>}
                  {tags.map((t) => {
                    const on = selectedTags.includes(t.id);
                    return (
                      <button key={t.id} type="button" className={pillCls(on)} onClick={() => toggleFilterTag(t.id)} aria-pressed={on}>
                        {on ? <Check size={12} /> : <span className={`h-2 w-2 rounded-full ${TAG_DOTS[t.color]}`} />}
                        {t.name}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 shrink-0 w-16">Sort</span>
                  <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort stories" className={`${FIELD} h-8 text-xs sm:text-xs w-auto py-0`}>
                    <option value="recent">Recently updated</option>
                    <option value="neglected">Longest neglected</option>
                    <option value="newchaps">Most new chapters</option>
                    <option value="title">Title A–Z</option>
                  </select>
                  {anyFilter && (
                    <button type="button" onClick={resetFilters} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                      <RotateCcw size={12} /> Reset filters
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* ---------- Content ---------- */}
        <main className="mx-auto max-w-5xl px-4 py-5 pb-24">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {visible.length} of {stories.length} {stories.length === 1 ? 'story' : 'stories'}
              {freshCount > 0 && <span className="text-rose-600 dark:text-rose-400"> · {freshCount} with new chapters</span>}
            </p>
            <div className="flex items-center gap-1">
              <button type="button" className={`${BTN_GHOST} h-8 px-2.5 text-xs`} onClick={() => setShowTags(true)}><Tag size={14} /> Tags</button>
              <button type="button" className={`${BTN_GHOST} h-8 px-2.5 text-xs`} onClick={() => setShowBackup(true)}><Database size={14} /> Backup</button>
            </div>
          </div>

          {visible.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visible.map((s) => (
                <StoryCard key={s.id} story={s} tagMap={tagMap} onOpen={(st) => setEditor({ story: st })} onPlusOne={plusOne} onStart={startReading} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-16 px-6">
              <div className="h-11 w-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3">
                {stories.length === 0 ? <BookOpen size={20} className="text-slate-500" /> : <Search size={20} className="text-slate-500" />}
              </div>
              {stories.length === 0 ? (
                <>
                  <p className="font-semibold">Your shelf is empty</p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Add the first story you are reading or want to read.</p>
                  <button type="button" className={`${BTN_PRIMARY} mt-4`} onClick={openAdd}><Plus size={15} /> Add Story</button>
                </>
              ) : (
                <>
                  <p className="font-semibold">No stories match</p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Nothing fits the current search and filters.</p>
                  <button type="button" className={`${BTN_PRIMARY} mt-4`} onClick={resetFilters}><RotateCcw size={15} /> Reset Filters</button>
                </>
              )}
            </div>
          )}
        </main>

        {/* ---------- Toast ---------- */}
        {toast && (
          <div key={toast.key} className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-sm">
            <div className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-white dark:text-slate-900">
              <Check size={16} className="shrink-0" />
              <span className="flex-1">{toast.msg}</span>
              <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="opacity-60 hover:opacity-100"><X size={15} /></button>
            </div>
          </div>
        )}

        {/* ---------- Modals ---------- */}
        {editor && (
          <StoryModal
            key={editor.story ? editor.story.id : 'new'}
            story={editor.story}
            defaultStatus={editor.defaultStatus}
            tags={tags}
            onClose={closeEditor}
            onSave={saveStory}
            onDelete={deleteStory}
          />
        )}
        {showTags && (
          <TagManager tags={tags} usage={tagUsage} onClose={closeTags} onAdd={addTag} onUpdate={updateTag} onDelete={deleteTag} />
        )}
        {showBackup && (
          <BackupModal stories={stories} tags={tags} onClose={closeBackup} onImport={importData} />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Tracker />
    </ErrorBoundary>
  );
}
