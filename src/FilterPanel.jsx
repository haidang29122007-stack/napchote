import React from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { FORMAT_FILTERS, PROGRESS_FILTERS, SORT_OPTIONS, genreKey, tagKey } from './filters.js';

const TAG_DOTS = {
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

const NEXT_STATE = { undefined: 'include', include: 'exclude', exclude: undefined };

const triClass = (state) =>
  state === 'include'
    ? 'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:border-emerald-500'
    : state === 'exclude'
      ? 'bg-red-600 text-white border-red-600 line-through decoration-white/70 dark:bg-red-500 dark:border-red-500'
      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700 dark:hover:border-slate-500 dark:hover:text-white';

function Row({ label, children }) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-xs text-slate-400 shrink-0 w-16 pt-2">{label}</span>
      <div className="flex-1 min-w-0 flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

export default function FilterPanel({
  filters,
  setFilters,
  genres,
  tags,
  sortBy,
  setSortBy,
  onClearAll,
  canClear,
  pill,
  selectClass,
}) {
  const states = filters.states || {};

  const toggleFormat = (key) =>
    setFilters((f) => ({
      ...f,
      formats: f.formats.includes(key) ? f.formats.filter((k) => k !== key) : [...f.formats, key],
    }));

  const cycle = (key) =>
    setFilters((f) => {
      const next = { ...(f.states || {}) };
      const state = NEXT_STATE[next[key]];
      if (state) next[key] = state;
      else delete next[key];
      return { ...f, states: next };
    });

  const triChip = (key, label, dot) => {
    const state = states[key];
    return (
      <button
        key={key}
        type="button"
        onClick={() => cycle(key)}
        aria-label={`${label}: ${state || 'any'}`}
        title="Click to cycle: any → include → exclude"
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 h-8 text-xs font-medium border transition-colors ${triClass(state)}`}
      >
        {state === 'include' ? <Check size={12} /> : state === 'exclude' ? <X size={12} /> : dot}
        {label}
      </button>
    );
  };

  return (
    <div className="mt-3 space-y-3">
      <Row label="Format">
        {FORMAT_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={pill(filters.formats.includes(f.key))}
            aria-pressed={filters.formats.includes(f.key)}
            onClick={() => toggleFormat(f.key)}
          >
            {f.label}
          </button>
        ))}
      </Row>

      <Row label="Genres">
        <div className="w-full flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 mr-1">Match</span>
          <button
            type="button"
            className={pill(filters.mode !== 'or')}
            onClick={() => setFilters((f) => ({ ...f, mode: 'and' }))}
          >
            All (AND)
          </button>
          <button
            type="button"
            className={pill(filters.mode === 'or')}
            onClick={() => setFilters((f) => ({ ...f, mode: 'or' }))}
          >
            Any (OR)
          </button>
          <span className="text-[11px] text-slate-400 ml-1">Click: include ✓ → exclude ✕ → any</span>
        </div>
        <div className="w-full max-h-40 overflow-y-auto flex flex-wrap gap-1.5">
          {genres.map((g) => triChip(genreKey(g), g, null))}
        </div>
      </Row>

      {tags.length > 0 && (
        <Row label="Tags">
          {tags.map((t) =>
            triChip(
              tagKey(t.id),
              t.name,
              <span className={`h-2 w-2 rounded-full ${TAG_DOTS[t.color] || TAG_DOTS.slate}`} />,
            ),
          )}
        </Row>
      )}

      <Row label="Progress">
        {PROGRESS_FILTERS.map((p) => (
          <button
            key={p.key}
            type="button"
            className={pill(filters.progress === p.key)}
            aria-pressed={filters.progress === p.key}
            onClick={() => setFilters((f) => ({ ...f, progress: p.key }))}
          >
            {p.label}
          </button>
        ))}
      </Row>

      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-400 shrink-0 w-16">Sort</span>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          aria-label="Sort stories"
          className={selectClass}
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onClearAll}
          disabled={!canClear}
          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline disabled:opacity-40 disabled:no-underline dark:text-indigo-400"
        >
          <RotateCcw size={12} /> Clear all filters
        </button>
      </div>
    </div>
  );
}
