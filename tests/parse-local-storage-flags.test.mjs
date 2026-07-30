import { describe, test, expect } from 'bun:test';
import { parseLocalStorageFlags } from '../cli/engine/cli/main.mjs';

// parseLocalStorageFlags drives the --local-storage KEY=VALUE flag (issue
// #451): it strips matching flags out of `args` in place and returns the
// localStorage passes to run, fanning repeated keys out into separate passes.

describe('parseLocalStorageFlags', () => {
  test('returns [] and leaves args untouched when the flag is absent', () => {
    const args = ['https://example.com', '--json'];
    const passes = parseLocalStorageFlags(args);
    expect(passes).toEqual([]);
    expect(args).toEqual(['https://example.com', '--json']);
  });

  test('reads a space-separated KEY=VALUE into a single pass', () => {
    const args = ['--local-storage', 'theme=dark', 'https://example.com'];
    const passes = parseLocalStorageFlags(args);
    expect(passes).toEqual([{ theme: 'dark' }]);
    expect(args).toEqual(['https://example.com']);
  });

  test('reads an inline --local-storage=KEY=VALUE form', () => {
    const args = ['--local-storage=theme=dark', 'https://example.com'];
    const passes = parseLocalStorageFlags(args);
    expect(passes).toEqual([{ theme: 'dark' }]);
  });

  test('keeps a value containing "=" intact (only the first "=" splits key/value)', () => {
    const args = ['--local-storage', 'token=a=b=c'];
    const passes = parseLocalStorageFlags(args);
    expect(passes).toEqual([{ token: 'a=b=c' }]);
  });

  test('fans repeated keys out into one pass per value', () => {
    const args = ['--local-storage', 'theme=dark', '--local-storage', 'theme=light'];
    const passes = parseLocalStorageFlags(args);
    expect(passes).toEqual([{ theme: 'dark' }, { theme: 'light' }]);
  });

  test('cartesian-products distinct keys with repeated values', () => {
    const args = [
      '--local-storage', 'theme=dark',
      '--local-storage', 'theme=light',
      '--local-storage', 'locale=en',
    ];
    const passes = parseLocalStorageFlags(args);
    expect(passes).toEqual([
      { theme: 'dark', locale: 'en' },
      { theme: 'light', locale: 'en' },
    ]);
  });

  test('a lone key=value with no "--" prefix still combines with a following flag correctly', () => {
    const args = ['--local-storage', 'theme=dark', '--quiet'];
    const passes = parseLocalStorageFlags(args);
    expect(passes).toEqual([{ theme: 'dark' }]);
    expect(args).toEqual(['--quiet']);
  });
});
