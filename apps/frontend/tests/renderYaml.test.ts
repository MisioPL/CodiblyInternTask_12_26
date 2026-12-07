import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The tests run from apps/frontend.
const yaml = readFileSync(resolve(process.cwd(), '../../render.yaml'), 'utf8');

// The static site's section of the blueprint, and the header it sends as its policy.
const staticSite = yaml.slice(yaml.indexOf('name: ev-charging-web'));
const policy = /name: Content-Security-Policy\s+value: "([^"]+)"/.exec(staticSite)?.[1] ?? '';
const directives = new Map(
  policy
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .filter(([name]) => name)
    .map(([name, ...sources]) => [name!, sources] as const),
);

describe('the Content-Security-Policy of the static site (render.yaml)', () => {
  it('is sent for every page', () => {
    expect(policy).not.toBe('');
    expect(staticSite).toMatch(/- path: \/\*\s+name: Content-Security-Policy/);
  });

  it('allows nothing by default', () => {
    expect(directives.get('default-src')).toEqual(["'none'"]);
  });

  it('lets only its own scripts run, with no inline or eval', () => {
    expect(directives.get('script-src')).toEqual(["'self'"]);
  });

  it('lets the page talk to itself and to one API address, not to any host', () => {
    const sources = directives.get('connect-src') ?? [];
    expect(sources).toContain("'self'");
    const api = sources.filter((source) => source !== "'self'");
    expect(api).toHaveLength(1);
    expect(api[0]).toMatch(/^https:\/\/[a-z0-9-]+\.onrender\.com$/);
  });

  it('names the same API address as VITE_API_URL of the build', () => {
    const built = /key: VITE_API_URL\s+value: (\S+)/.exec(staticSite)?.[1];

    expect(built).toBeDefined();
    expect(directives.get('connect-src')).toContain(built);
  });

  it('keeps the page out of frames, plugins and other sites’ forms', () => {
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('form-action')).toEqual(["'self'"]);
    expect(directives.get('base-uri')).toEqual(["'self'"]);
  });

  it('allows inline styles and embedded fonts for the calendar, and nothing wider', () => {
    expect(directives.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(directives.get('font-src')).toEqual(["'self'", 'data:']);
    expect(directives.get('img-src')).toEqual(["'self'", 'data:']);
  });

  it('never allows a wildcard anywhere', () => {
    expect(policy).not.toMatch(/\*/);
    expect(policy).not.toMatch(/unsafe-eval/);
  });
});
