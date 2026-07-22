export const homeAvailability = {
  ariaLabel: '이번 주 작업 접수 현황',
  items: [
    {value: '접수 중', label: '이번 주 신규 의뢰', emphasized: false},
    {value: '2자리', label: '이번 주 남은 작업 일정', emphasized: true},
    {value: '당일 안내', label: '상품 링크 확인 후', emphasized: false},
  ],
} as const;
