import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TOOLTIP_STYLES } from '../src/lib/chartTooltip';

// Read as a file: the test runner turns imported CSS into an empty string. Tests run from the app folder.
const css = ['base', 'theme']
  .map((name) => readFileSync(resolve(process.cwd(), `src/styles/${name}.css`), 'utf8'))
  .join('\n');

// Pulls the names out of "var(--name)".
const variableOf = (value: unknown) => /^var\((--[a-z-]+)\)$/.exec(String(value))?.[1];

describe('chart tooltip styles', () => {
  it('take the box and the text from the page colours, so they follow the theme', () => {
    expect(variableOf(TOOLTIP_STYLES.contentStyle.background)).toBe('--surface');
    expect(variableOf(TOOLTIP_STYLES.contentStyle.color)).toBe('--text');
    expect(variableOf(TOOLTIP_STYLES.labelStyle.color)).toBe('--text');
    expect(variableOf(TOOLTIP_STYLES.itemStyle.color)).toBe('--text');
  });

  it('use colours that both themes define, and that differ between them', () => {
    const light = /:root\s*\{([^}]*)\}/.exec(css)![1]!;
    const dark = /:root\[data-theme='dark'\]\s*\{([^}]*)\}/.exec(css)![1]!;
    const valueIn = (block: string, name: string) =>
      block
        .split(';')
        .map((line) => line.trim())
        .find((line) => line.startsWith(`${name}:`))
        ?.slice(name.length + 1)
        .trim();

    for (const name of ['--surface', '--text', '--border']) {
      expect(valueIn(light, name), `${name} in light`).toBeDefined();
      expect(valueIn(dark, name), `${name} in dark`).toBeDefined();
    }
    // Dark theme: a dark box with light text.
    expect(valueIn(dark, '--surface')).not.toBe(valueIn(light, '--surface'));
    expect(valueIn(dark, '--text')).not.toBe(valueIn(light, '--text'));
  });
});
