import { FEATURES, PANEL_TABS } from '@/shared/panel-tabs';
import type { PanelTabKey } from '@/shared/panel-tabs';

/** Where a search result (or a Guide "Open" button) takes the user. */
export interface NavTarget {
  readonly tab: PanelTabKey;
  /** DOM id inside that tab to scroll to and highlight, if any. */
  readonly anchor?: string;
}

export interface SearchEntry {
  /** Stable, unique key (e.g. `tab:rules`, `feature:rule-delay`). */
  readonly id: string;
  readonly target: NavTarget;
  readonly title: string;
  /** Where it lives, shown as a badge: "Tab" or the owning tab's label. */
  readonly context: string;
  /** One-line description shown under the title. */
  readonly description: string;
  /** Extra lowercase text that matches but isn't shown (guide bullets, synonyms). */
  readonly keywords: string;
}

function tabLabel(key: PanelTabKey): string {
  return PANEL_TABS.find((t) => t.key === key)?.label ?? key;
}

/**
 * Every searchable thing in the panel: each tab (its Guide bullets and synonyms
 * are keywords) plus each feature. Built from the same registry the nav and the
 * Guide render from, so a tab or feature added there is searchable for free.
 * The Search tab itself is left out because the user is already on it.
 */
export function buildSearchIndex(): SearchEntry[] {
  const tabs: SearchEntry[] = PANEL_TABS.filter((t) => t.key !== 'search').map((t) => ({
    id: `tab:${t.key}`,
    target: { tab: t.key },
    title: t.label,
    context: 'Tab',
    description: t.summary,
    keywords: `tab ${t.items.join(' ')} ${t.keywords.join(' ')}`.toLowerCase(),
  }));
  const features: SearchEntry[] = FEATURES.map((f) => ({
    id: `feature:${f.id}`,
    target: f.anchor ? { tab: f.tab, anchor: f.anchor } : { tab: f.tab },
    title: f.title,
    context: tabLabel(f.tab),
    description: f.description,
    keywords: f.keywords.join(' ').toLowerCase(),
  }));
  return [...tabs, ...features];
}

function tokenize(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/**
 * Relevance of `entry` for an already-tokenized query; 0 means no match.
 * Every token must appear somewhere (title, context, description or keywords).
 * The score then favours title hits: exact title > title prefix > a title word
 * starting with a token > title substring > description > keyword-only.
 */
export function scoreEntry(entry: SearchEntry, tokens: readonly string[]): number {
  if (tokens.length === 0) return 0;
  const title = entry.title.toLowerCase();
  const description = entry.description.toLowerCase();
  const haystack = `${title} ${entry.context.toLowerCase()} ${description} ${entry.keywords}`;
  if (!tokens.every((t) => haystack.includes(t))) return 0;

  const phrase = tokens.join(' ');
  if (title === phrase) return 1000;
  let score = title.startsWith(phrase) ? 500 : 0;
  const titleWords = title.split(/[^a-z0-9]+/).filter(Boolean);
  for (const t of tokens) {
    if (titleWords.some((w) => w.startsWith(t))) score += 100;
    else if (title.includes(t)) score += 50;
    else if (description.includes(t)) score += 5;
    else score += 1;
  }
  return score;
}

const DEFAULT_INDEX = buildSearchIndex();

/**
 * Rank the index against `query`. A blank query returns nothing (the Search tab
 * shows its own hint instead). Ties keep index order: tabs first, then features.
 */
export function searchPanel(
  query: string,
  index: readonly SearchEntry[] = DEFAULT_INDEX,
  limit = 50
): SearchEntry[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  return index
    .map((entry, order) => ({ entry, order, score: scoreEntry(entry, tokens) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((r) => r.entry);
}
