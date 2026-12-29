# DETAILER · 디테일러

첫 화면에는 영상 23편(인터뷰 본편과 쇼츠를 묶어 전체 목록은 22건)과 쇼릴을 표시합니다. 영상별 링크는 `#play-tang`처럼 영상 키를 사용합니다. 상세페이지는 `#detail`, 번역 서비스 소개는 `translation/`, 전체 사례는 `work/`에서 확인합니다.

영상 목록과 발췌 표시는 `src/data/video.json`에서 관리합니다. 공개용 MP4와 WebP는 `public/media/`에 있으며, 검토한 파일별 SHA-256은 `scripts/video-assets.mjs`에 기록합니다. 원본 파일, 지원용 문서, 메일 서명은 포함하지 않습니다. 게임 영상 두 편의 출처와 이용 조건은 `public/media/credits.txt`에 있습니다.

## 번역뚝딱

스마트스토어·쿠팡 셀러를 위한 중국 상세페이지 번역 및 판매용 카피 정리 포트폴리오입니다. 원본과 한글 완성본을 연결해 볼 수 있는 사례 28개와 한글 완성본 사례 31개를 정적 사이트로 제공합니다.

- 공개 포트폴리오: [https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/](https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/)
- 작업 문의: [https://www.instagram.com/beonyeok.ttukttak/](https://www.instagram.com/beonyeok.ttukttak/)

## 로컬 확인

```powershell
npm ci
npx playwright install chromium
npm test
npm run check
npm run build
npm run verify:security
npm run test:e2e
```

Maintenance: edit the home availability band in `src/data/home-availability.ts`. Verify the change with `npm test`, `npm run check`, `npm run build`, `npm run verify:security`, and `npm run test:e2e`.

배포 후 HTTP 계약과 동일한 브라우저 행렬은 아래 명령으로 다시 확인합니다.

```powershell
npm run verify:deployed -- --origin https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/
$env:PLAYWRIGHT_BASE_URL='https://ghfkddl4818.github.io/beonyeok-ttukttak-portfolio/'
npm run test:e2e
Remove-Item Env:PLAYWRIGHT_BASE_URL
```

`src/data/public-works.json`은 공개 가능한 59개 작업의 엄격한 빌드 입력이며 네트워크 JSON endpoint가 아닙니다. 배포 검증기는 이 공개 안전 데이터의 스키마를 먼저 확인하고, 여기서 파생되는 59개 상세 경로와 657개 반응형 이미지 URL을 실제 배포 사이트에서 검증합니다.

## 공개 및 권리 범위

고객 제공 작업 픽셀은 승인된 59개 사례의 유기적 포트폴리오 공개에만 사용합니다. 유료 광고와 부스팅 사용은 승인 범위에 포함되지 않습니다. 저장소와 배포 결과에는 원본 작업 파일, 내부 매핑 정보, 권리 증빙 원문을 포함하지 않습니다.
