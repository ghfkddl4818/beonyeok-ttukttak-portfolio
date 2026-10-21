import {describe, expect, it} from 'vitest';

import {homeAvailability} from '../src/data/home-availability';
import {withBase} from '../src/lib/paths';

describe('homeAvailability', () => {
  it('defines the stable availability structure in display order', () => {
    expect(homeAvailability.ariaLabel).toBe('작업 문의 안내');
    expect(homeAvailability.items).toEqual([
      {value: '현재 접수 중', label: '상세페이지 번역 의뢰', emphasized: false},
      {value: '링크 + 결과 언어', label: '카카오톡으로 보내주세요', emphasized: true},
      {value: '당일 안내', label: '확인 후 금액·일정 안내', emphasized: false},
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
