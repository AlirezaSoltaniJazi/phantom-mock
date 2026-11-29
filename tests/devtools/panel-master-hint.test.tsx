import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultAppState } from '@/shared/default-state';
import { DEFAULT_UI_PREFERENCES } from '@/shared/types';
import type { AppState } from '@/shared/types';

// The panel's data hooks talk to the service worker and DevTools; stub them so
// this test exercises only what panel.tsx renders for the master switch.
const mutate = vi.fn().mockResolvedValue(undefined);
let currentState: AppState = defaultAppState();

vi.mock('@/devtools/state-hook', () => ({
  useAppState: () => ({ state: currentState, error: null, refresh: vi.fn(), mutate }),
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

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(chrome.storage, {
    session: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined) },
  });
});

afterEach(() => {
  mutate.mockClear();
  document.body.innerHTML = '';
});

/** Mount a fresh panel (it renders itself into #root on import). */
async function mountPanel(state: AppState): Promise<void> {
  currentState = state;
  document.body.innerHTML = '<div id="root"></div>';
  vi.resetModules();
  await act(async () => {
    await import('@/devtools/panel');
  });
}

function banner(): HTMLElement | null {
  return document.querySelector('.pm-off-banner');
}

describe('master switch hint', () => {
  it('explains that nothing is applied while Phantom Mock is off', async () => {
    await mountPanel({ ...defaultAppState(), masterEnabled: false });
    expect(banner()?.textContent).toContain('Phantom Mock is off');
    expect(banner()?.getAttribute('role')).toBe('status');
  });

  it('Turn on switches Phantom Mock back on', async () => {
    await mountPanel({ ...defaultAppState(), masterEnabled: false });
    const turnOn = [...(banner()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Turn on'
    );
    if (!turnOn) throw new Error('Turn on button missing');
    act(() => {
      turnOn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(mutate).toHaveBeenCalledWith({ kind: 'setMasterEnabled', enabled: true });
  });

  it('shows no hint while Phantom Mock is on', async () => {
    await mountPanel({ ...defaultAppState(), masterEnabled: true });
    expect(document.querySelector('.pm-tabs')).not.toBeNull();
    expect(banner()).toBeNull();
  });
});
