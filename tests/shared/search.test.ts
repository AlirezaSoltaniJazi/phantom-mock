import { describe, expect, it } from 'vitest';
import { buildSearchIndex, scoreEntry, searchPanel } from '@/shared/search';
import type { SearchEntry } from '@/shared/search';
import { FEATURES, PANEL_TABS, SETTINGS_ANCHORS, findPanelTab } from '@/shared/panel-tabs';

function makeEntry(overrides: Partial<SearchEntry> = {}): SearchEntry {
  return {
    id: 'feature:test',
    target: { tab: 'editor' },
    title: 'Mock a status code',
    context: 'Editor',
    description: 'Return any status from 100 to 599.',
    keywords: 'error 404',
    ...overrides,
  };
}

describe('panel registry', () => {
  it('has unique tab keys and non-empty copy for every tab', () => {
    const keys = PANEL_TABS.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const t of PANEL_TABS) {
      expect(t.label.trim()).not.toBe('');
      expect(t.summary.trim()).not.toBe('');
      expect(t.items.length).toBeGreaterThan(0);
    }
  });

  it('keeps every existing panel tab, plus Search and Guide', () => {
    expect(PANEL_TABS.map((t) => t.key)).toEqual([
      'rules',
      'groups',
      'editor',
      'storage',
      'storage-editor',
      'cookies',
      'cookies-editor',
      'hits',
      'debug',
      'capture',
      'settings',
      'search',
      'guide',
    ]);
  });

  it('has unique feature ids that point at real tabs', () => {
    const ids = FEATURES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const tabKeys = new Set(PANEL_TABS.map((t) => t.key));
    for (const f of FEATURES) expect(tabKeys.has(f.tab)).toBe(true);
  });

  it('only anchors features to Settings sections that exist', () => {
    const anchors = new Set<string>(Object.values(SETTINGS_ANCHORS));
    for (const f of FEATURES.filter((x) => x.anchor !== undefined)) {
      expect(f.tab).toBe('settings');
      expect(anchors.has(f.anchor as string)).toBe(true);
    }
  });

  it('findPanelTab returns the descriptor for a key', () => {
    expect(findPanelTab('capture').label).toBe('Capture');
  });
});

describe('buildSearchIndex', () => {
  it('indexes every tab except Search, and every feature', () => {
    const index = buildSearchIndex();
    expect(index.filter((e) => e.id.startsWith('tab:'))).toHaveLength(PANEL_TABS.length - 1);
    expect(index.some((e) => e.id === 'tab:search')).toBe(false);
    expect(index.filter((e) => e.id.startsWith('feature:'))).toHaveLength(FEATURES.length);
    const ids = index.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('labels a feature with the tab it lives in and carries its anchor', () => {
    const exportRules = buildSearchIndex().find((e) => e.id === 'feature:export-rules');
    expect(exportRules?.context).toBe('Settings');
    expect(exportRules?.target).toEqual({ tab: 'settings', anchor: SETTINGS_ANCHORS.export });
  });

  it('omits the anchor key entirely for features without one', () => {
    const delay = buildSearchIndex().find((e) => e.id === 'feature:delay');
    expect(delay?.target).toEqual({ tab: 'editor' });
    expect(delay && 'anchor' in delay.target).toBe(false);
  });
});

describe('scoreEntry', () => {
  it('returns 0 when any token is missing', () => {
    expect(scoreEntry(makeEntry(), ['status', 'cookie'])).toBe(0);
    expect(scoreEntry(makeEntry(), [])).toBe(0);
  });

  it('ranks an exact title above a prefix, a title word, and a description hit', () => {
    const exact = scoreEntry(makeEntry({ title: 'delay' }), ['delay']);
    const prefix = scoreEntry(makeEntry({ title: 'delay the response' }), ['delay']);
    const word = scoreEntry(makeEntry({ title: 'simulate a delay' }), ['delay']);
    const desc = scoreEntry(makeEntry({ title: 'slow', description: 'adds a delay' }), ['delay']);
    const keyword = scoreEntry(makeEntry({ title: 'slow', keywords: 'delay' }), ['delay']);
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(desc);
    expect(desc).toBeGreaterThan(keyword);
    expect(keyword).toBeGreaterThan(0);
  });

  it('matches hidden keywords', () => {
    expect(scoreEntry(makeEntry(), ['404'])).toBeGreaterThan(0);
  });
});

describe('searchPanel', () => {
  it('returns nothing for a blank query', () => {
    expect(searchPanel('')).toEqual([]);
    expect(searchPanel('   ')).toEqual([]);
  });

  it('returns nothing when nothing matches', () => {
    expect(searchPanel('zzzz-no-such-thing')).toEqual([]);
  });

  it('is case-insensitive and needs every word to match', () => {
    expect(searchPanel('COOKIES')[0]?.id).toBe('tab:cookies');
    const both = searchPanel('reload page');
    expect(both.length).toBeGreaterThan(0);
    expect(searchPanel('reload zzzz')).toEqual([]);
  });

  it('finds features by what the user wants to do', () => {
    expect(searchPanel('delay')[0]?.id).toBe('feature:delay');
    expect(searchPanel('latency')[0]?.id).toBe('feature:delay');
    expect(searchPanel('regex').map((r) => r.id)).toContain('feature:url-match');
    expect(searchPanel('404')[0]?.id).toBe('feature:status-code');
    expect(searchPanel('promote')[0]?.id).toBe('feature:promote');
    expect(searchPanel('backup').map((r) => r.id)).toContain('feature:export-rules');
  });

  it('puts the tab first when its name is typed exactly', () => {
    expect(searchPanel('capture')[0]?.id).toBe('tab:capture');
    expect(searchPanel('hit log')[0]?.id).toBe('tab:hits');
  });

  it('respects the limit', () => {
    expect(searchPanel('a', undefined, 3)).toHaveLength(3);
  });
});
