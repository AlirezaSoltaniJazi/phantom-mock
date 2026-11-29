import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchTab } from '@/devtools/components/SearchTab';
import { GuideTab } from '@/devtools/components/GuideTab';
import { Settings } from '@/devtools/components/Settings';
import { defaultAppState } from '@/shared/default-state';
import { FEATURES, PANEL_TABS, SETTINGS_ANCHORS } from '@/shared/panel-tabs';
import { DEFAULT_UI_PREFERENCES } from '@/shared/types';
import type { NavTarget } from '@/shared/search';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(ui: React.ReactNode): void {
  act(() => root.render(ui));
}

/** Type into a React-controlled input (sets the value the way React tracks it). */
function typeInto(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function press(el: Element, key: string): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

function buttons(text: string): HTMLButtonElement[] {
  return [...container.querySelectorAll('button')].filter((b) => b.textContent?.includes(text));
}

function click(el: Element | undefined): void {
  if (!el) throw new Error('element not found');
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

describe('SearchTab', () => {
  function searchBox(): HTMLInputElement {
    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    if (!input) throw new Error('search box not rendered');
    return input;
  }

  it('focuses the box and shows example chips before typing', () => {
    render(<SearchTab onNavigate={vi.fn()} />);
    expect(document.activeElement).toBe(searchBox());
    expect(buttons('delay')).toHaveLength(1);
    expect(container.textContent).toContain('Ctrl');
  });

  it('a chip fills the query and shows results', () => {
    render(<SearchTab onNavigate={vi.fn()} />);
    click(buttons('promote')[0]);
    expect(searchBox().value).toBe('promote');
    expect(container.querySelectorAll('.pm-search-row').length).toBeGreaterThan(0);
  });

  it('Enter opens the top result, and ↓ moves to the next one', () => {
    const onNavigate = vi.fn<(t: NavTarget) => void>();
    render(<SearchTab onNavigate={onNavigate} />);
    typeInto(searchBox(), 'export');
    const rows = container.querySelectorAll('.pm-search-row');
    expect(rows.length).toBeGreaterThan(1);
    expect(rows[0]?.classList.contains('is-active')).toBe(true);

    press(searchBox(), 'ArrowDown');
    expect(container.querySelectorAll('.pm-search-row')[1]?.classList.contains('is-active')).toBe(
      true
    );
    press(searchBox(), 'ArrowUp');
    press(searchBox(), 'Enter');
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate.mock.calls[0]?.[0].tab).toBeDefined();
  });

  it('clicking a result navigates to it, including the section anchor', () => {
    const onNavigate = vi.fn<(t: NavTarget) => void>();
    render(<SearchTab onNavigate={onNavigate} />);
    typeInto(searchBox(), 'import rules');
    click(container.querySelector('.pm-search-row') ?? undefined);
    expect(onNavigate).toHaveBeenCalledWith({ tab: 'settings', anchor: SETTINGS_ANCHORS.import });
  });

  it('says so when nothing matches, and Escape clears the query', () => {
    render(<SearchTab onNavigate={vi.fn()} />);
    typeInto(searchBox(), 'zzzz-nothing');
    expect(container.textContent).toContain('Nothing matches');
    press(searchBox(), 'Escape');
    expect(searchBox().value).toBe('');
  });

  it('Enter with no results does nothing', () => {
    const onNavigate = vi.fn();
    render(<SearchTab onNavigate={onNavigate} />);
    typeInto(searchBox(), 'zzzz-nothing');
    press(searchBox(), 'Enter');
    expect(onNavigate).not.toHaveBeenCalled();
  });
});

describe('GuideTab', () => {
  it('opens on How it works and switches sections', () => {
    render(<GuideTab onNavigate={vi.fn()} />);
    expect(container.textContent).toContain('Mock rules: answer a request yourself');
    click(buttons('Limits & tips')[0]);
    expect(container.textContent).toContain('What mock rules can’t reach');
    click(buttons('Quick start')[0]);
    expect(container.querySelector('.pm-guide-steps')).not.toBeNull();
  });

  it('lists every tab except the Guide itself, with its features', () => {
    render(<GuideTab onNavigate={vi.fn()} />);
    click(buttons('Tabs & features')[0]);
    const summaries = [...container.querySelectorAll('details > summary strong')].map(
      (s) => s.textContent
    );
    expect(summaries).toEqual(PANEL_TABS.filter((t) => t.key !== 'guide').map((t) => t.label));
    for (const f of FEATURES) expect(container.textContent).toContain(f.title);
  });

  it('Open buttons navigate to the tab or the feature’s section', () => {
    const onNavigate = vi.fn<(t: NavTarget) => void>();
    render(<GuideTab onNavigate={onNavigate} />);
    click(buttons('Tabs & features')[0]);
    click(container.querySelector('[aria-label="Open Capture"]') ?? undefined);
    expect(onNavigate).toHaveBeenLastCalledWith({ tab: 'capture' });
    click(container.querySelector('[aria-label="Open Reset all data"]') ?? undefined);
    expect(onNavigate).toHaveBeenLastCalledWith({
      tab: 'settings',
      anchor: SETTINGS_ANCHORS.danger,
    });
  });
});

describe('Settings anchors', () => {
  it('renders a section for every anchor Search and the Guide can jump to', () => {
    render(
      <Settings
        state={defaultAppState()}
        mutate={vi.fn().mockResolvedValue(undefined)}
        prefs={{ ...DEFAULT_UI_PREFERENCES }}
        setPrefs={vi.fn().mockResolvedValue(undefined)}
      />
    );
    for (const id of Object.values(SETTINGS_ANCHORS)) {
      expect(container.querySelector(`#${id}`), id).not.toBeNull();
    }
  });
});
