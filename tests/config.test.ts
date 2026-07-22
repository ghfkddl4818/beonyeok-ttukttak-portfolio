import {describe, expect, it} from 'vitest';

import {homeAvailability} from '../src/data/home-availability';
import {withBase} from '../src/lib/paths';

describe('homeAvailability', () => {
  it('defines the stable availability structure in display order', () => {
    expect(homeAvailability.ariaLabel).toBe('이번 주 작업 접수 현황');
    expect(Array.isArray(homeAvailability.items)).toBe(true);
    expect(homeAvailability.items).toHaveLength(3);
    for (const item of homeAvailability.items) {
      expect(item.value.trim()).not.toBe('');
      expect(item.label.trim()).not.toBe('');
      expect(typeof item.emphasized).toBe('boolean');
    }
    expect(homeAvailability.items.map(({emphasized}) => emphasized)).toEqual([false, true, false]);
  });
});

describe('withBase', () => {
  it('prefixes root, work, and asset paths exactly once', () => {
    expect(withBase('/')).toBe('/beonyeok-ttukttak-portfolio/');
    expect(withBase('/work/')).toBe('/beonyeok-ttukttak-portfolio/work/');
    expect(withBase('/assets/example.webp')).toBe(
      '/beonyeok-ttukttak-portfolio/assets/example.webp',
    );
  });
});
