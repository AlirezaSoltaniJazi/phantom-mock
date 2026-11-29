import { useEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react';
import { searchPanel } from '@/shared/search';
import type { NavTarget } from '@/shared/search';

interface Props {
  /** Open what a result points at (switch tab, optionally scroll to a section). */
  onNavigate: (target: NavTarget) => void;
  /** Bumped by Ctrl/⌘ + K while Search is already open, to refocus the box. */
  focusSignal?: number;
}

const EXAMPLES = ['delay', 'regex', 'status', 'cookie', 'export', 'promote'];

/** Search every tab and feature; Enter or a click jumps there. */
export function SearchTab({ onNavigate, focusSignal = 0 }: Props): JSX.Element {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const results = searchPanel(query);

  // Opening the tab (nav or Ctrl/⌘ + K) puts the caret in the box.
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusSignal]);

  // Keep the ↑/↓-highlighted row in view as it moves.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('.pm-search-row.is-active')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  function changeQuery(next: string): void {
    setQuery(next);
    setActive(0);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      const hit = results[active];
      if (hit) {
        e.preventDefault();
        onNavigate(hit.target);
      }
    } else if (e.key === 'Escape' && query !== '') {
      e.preventDefault();
      changeQuery('');
    }
  }

  return (
    <div className="pm-search">
      <input
        ref={inputRef}
        className="pm-search-input"
        type="search"
        placeholder="Search tabs and features…"
        aria-label="Search tabs and features"
        aria-controls="pm-search-results"
        value={query}
        onChange={(e) => changeQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />

      {query.trim() === '' ? (
        <>
          <p className="pm-hint">
            Find any tab or feature and jump straight to it. Use <kbd>↑</kbd> <kbd>↓</kbd> and{' '}
            <kbd>Enter</kbd>, or click a result. Open Search from any tab with <kbd>Ctrl</kbd>/
            <kbd>⌘</kbd> + <kbd>K</kbd>.
          </p>
          <div className="pm-chip-row">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" className="pm-chip" onClick={() => changeQuery(ex)}>
                {ex}
              </button>
            ))}
          </div>
        </>
      ) : results.length === 0 ? (
        <p className="pm-hint">Nothing matches “{query.trim()}”.</p>
      ) : (
        <>
          <p className="pm-hint" aria-live="polite">
            {results.length} result{results.length === 1 ? '' : 's'}
          </p>
          <ul className="pm-search-results" id="pm-search-results" ref={listRef}>
            {results.map((r, i) => (
              <li key={r.id}>
                <button
                  type="button"
                  className={`pm-search-row${i === active ? ' is-active' : ''}`}
                  onClick={() => onNavigate(r.target)}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="pm-search-title">
                    {r.title}
                    <span className="pm-search-context">{r.context}</span>
                  </span>
                  <span className="pm-search-desc">{r.description}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
