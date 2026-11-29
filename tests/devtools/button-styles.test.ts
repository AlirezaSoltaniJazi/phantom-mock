import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

// Loads the real panel stylesheet and checks the cascade for selected buttons.
// Regression: `.pm-btn.secondary.is-active` once set the text to the accent
// colour on top of `.pm-btn.is-active`'s accent background, hiding the label.

beforeAll(() => {
  const css = readFileSync(resolve(import.meta.dirname, '../../src/devtools/styles.css'), 'utf8');
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
});

function computed(className: string): CSSStyleDeclaration {
  const btn = document.createElement('button');
  btn.className = className;
  document.body.appendChild(btn);
  return getComputedStyle(btn);
}

describe('selected button styles', () => {
  it('a selected option button (Rule kind, Edit/Tree, Font size) is filled with readable text', () => {
    const s = computed('pm-btn secondary is-active');
    expect(s.backgroundColor).not.toBe('transparent');
    expect(s.color).not.toBe(s.backgroundColor);
  });

  it('an open Filters/Export toggle is outlined, not filled', () => {
    const s = computed('pm-btn secondary pm-panel-toggle is-active');
    expect(s.backgroundColor).toBe('transparent');
    expect(s.color).not.toBe(s.backgroundColor);
  });
});
