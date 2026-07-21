import {describe, expect, it} from 'vitest';

import {withBase} from '../src/lib/paths';

describe('withBase', () => {
  it('prefixes root, work, and asset paths exactly once', () => {
    expect(withBase('/')).toBe('/beonyeok-ttukttak-portfolio/');
    expect(withBase('/work/')).toBe('/beonyeok-ttukttak-portfolio/work/');
    expect(withBase('/assets/example.webp')).toBe(
      '/beonyeok-ttukttak-portfolio/assets/example.webp',
    );
  });
});
