import { describe, expect, it } from 'vitest';
import { isSearchShortcut } from '@/devtools/keyboard';
import type { ShortcutKeyEvent } from '@/devtools/keyboard';

function key(overrides: Partial<ShortcutKeyEvent>): ShortcutKeyEvent {
  return { key: 'k', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...overrides };
}

describe('isSearchShortcut', () => {
  it('accepts Ctrl+K and ⌘+K, in either case', () => {
    expect(isSearchShortcut(key({ ctrlKey: true }))).toBe(true);
    expect(isSearchShortcut(key({ metaKey: true }))).toBe(true);
    expect(isSearchShortcut(key({ ctrlKey: true, key: 'K' }))).toBe(true);
  });

  it('ignores a bare K, other keys, and Shift/Alt variants', () => {
    expect(isSearchShortcut(key({}))).toBe(false);
    expect(isSearchShortcut(key({ ctrlKey: true, key: 'j' }))).toBe(false);
    expect(isSearchShortcut(key({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isSearchShortcut(key({ metaKey: true, altKey: true }))).toBe(false);
  });
});
