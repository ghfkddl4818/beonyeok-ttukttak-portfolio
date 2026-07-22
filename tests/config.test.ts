import {describe, expect, it} from 'vitest';

import {homeAvailability} from '../src/data/home-availability';
import {withBase} from '../src/lib/paths';

describe('homeAvailability', () => {
  it('defines the approved availability copy in display order', () => {
    expect(homeAvailability.ariaLabel).toBe('이번 주 작업 접수 현황');
    expect(homeAvailability.items).toEqual([
      {value: '접수 중', label: '이번 주 신규 의뢰', emphasized: false},
      {value: '2자리', label: '이번 주 남은 작업 일정', emphasized: true},
      {value: '당일 안내', label: '상품 링크 확인 후', emphasized: false},
    ]);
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
