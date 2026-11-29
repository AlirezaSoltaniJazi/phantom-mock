import { act } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultAppState } from '@/shared/default-state';
import { DEFAULT_UI_PREFERENCES } from '@/shared/types';
import { PANEL_TABS, SETTINGS_ANCHORS } from '@/shared/panel-tabs';

// The panel's data hooks talk to the service worker and DevTools; stub them so
// this test exercises only the navigation wiring in panel.tsx.
vi.mock('@/devtools/state-hook', () => ({
  useAppState: () => ({
    state: defaultAppState(),
    error: null,
    refresh: vi.fn(),
    mutate: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock('@/shared/use-prefs', () => ({
  usePrefs: () => ({
    prefs: { ...DEFAULT_UI_PREFERENCES },
    setPrefs: vi.fn().mockResolvedValue(undefined),
    fontSizePx: 14,
  }),
  applyFontSizeVar: vi.fn(),
}));
vi.mock('@/devtools/capture/use-capture', () => ({
  useCapture: () => ({
    entries: [],
    totalCaptured: 0,
    clear: vi.fn(),
    importFromNetworkLog: vi.fn(),
    reloadInspectedPage: vi.fn(),
  }),
}));

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const scrollIntoView = vi.fn();

beforeAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(chrome.storage, {
    session: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined) },
  });
  Element.prototype.scrollIntoView = scrollIntoView;
  document.body.innerHTML = '<div id="root"></div>';
  await act(async () => {
    await import('@/devtools/panel');
  });
});

function activeTab(): string | null | undefined {
  return document.querySelector('.pm-tab.is-active')?.textContent;
}

function navButton(label: string): HTMLButtonElement {
  const btn = [...document.querySelectorAll<HTMLButtonElement>('.pm-tab')].find(
    (b) => b.textContent === label
  );
  if (!btn) throw new Error(`no nav button "${label}"`);
  return btn;
}

function click(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function searchBox(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[type="search"]');
  if (!input) throw new Error('search box not rendered');
  return input;
}

function typeInto(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function keydown(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe('panel navigation', () => {
  it('renders one nav button per registry tab, starting on Rules', () => {
    const labels = [...document.querySelectorAll('.pm-tab')].map((b) => b.textContent);
    expect(labels).toEqual(PANEL_TABS.map((t) => t.label));
    expect(activeTab()).toBe('Rules');
  });

  it('Ctrl/⌘ + K opens Search from any tab and focuses the box', () => {
    const event = keydown(window, { key: 'k', metaKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(activeTab()).toBe('Search');
    expect(document.activeElement).toBe(searchBox());
  });

  it('a plain K does not switch tabs', () => {
    click(navButton('Rules'));
    keydown(window, { key: 'k' });
    expect(activeTab()).toBe('Rules');
  });

  it('a search result for a setting opens Settings and highlights that section', () => {
    click(navButton('Search'));
    typeInto(searchBox(), 'reset all data');
    scrollIntoView.mockClear();
    keydown(searchBox(), { key: 'Enter' });

    expect(activeTab()).toBe('Settings');
    const section = document.getElementById(SETTINGS_ANCHORS.danger);
    expect(section?.classList.contains('pm-flash')).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(section);
  });

  it('a search result for a tab just opens it', () => {
    click(navButton('Search'));
    typeInto(searchBox(), 'capture');
    keydown(searchBox(), { key: 'Enter' });
    expect(activeTab()).toBe('Capture');
  });

  it('the Guide’s Open buttons navigate too', () => {
    click(navButton('Guide'));
    const tabsChip = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Tabs & features'
    );
    if (!tabsChip) throw new Error('Guide section chip missing');
    click(tabsChip);
    const open = document.querySelector('[aria-label="Open Hit Log"]');
    if (!open) throw new Error('Open Hit Log button missing');
    click(open);
    expect(activeTab()).toBe('Hit Log');
  });

  it('opening the Editor from Search starts a new, empty rule', () => {
    click(navButton('Search'));
    typeInto(searchBox(), 'editor');
    keydown(searchBox(), { key: 'Enter' });
    expect(activeTab()).toBe('Editor');
    expect(document.body.textContent).not.toContain('Delete');
  });
});
