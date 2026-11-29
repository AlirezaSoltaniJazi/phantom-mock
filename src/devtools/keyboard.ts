/** The key fields the panel's shortcut checks read. */
export type ShortcutKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
>;

/**
 * Ctrl + K (Windows/Linux) or ⌘ + K (macOS) opens Search from any tab.
 * Shift or Alt variants are left alone so other shortcuts keep working.
 */
export function isSearchShortcut(e: ShortcutKeyEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
}
