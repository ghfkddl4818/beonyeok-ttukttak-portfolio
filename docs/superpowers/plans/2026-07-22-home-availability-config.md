# 홈 작업 접수 현황 설정 분리 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 홈 상태 띠의 접근성 이름·문구·강조 여부를 한 개의 로컬 설정 모듈에서 관리하면서 렌더 결과를 유지한다.

**Architecture:** `src/data/home-availability.ts`는 불변 설정 객체만 제공하고, `src/pages/index.astro`는 해당 항목을 순서대로 렌더링한다. 단위 테스트는 설정 계약을 고정하고 기존 빌드 테스트는 최종 HTML을 검증한다.

**Tech Stack:** Astro, TypeScript, Vitest, Playwright

## Global Constraints

- 현재 표시 문구와 순서를 바꾸지 않는다.
- `2자리`에만 기존 `metric-accent` 클래스를 적용한다.
- 영역 접근성 이름은 정확히 `이번 주 작업 접수 현황`이다.
- `src/data/public-works.json`과 공개 작업 수 38/28/10은 변경하지 않는다.
- Instagram, 휴대폰, DM, 고객 데이터를 다루지 않는다.

---

### Task 1: 상태 설정 모듈과 렌더링 연결

**Files:**
- Create: `src/data/home-availability.ts`
- Modify: `src/pages/index.astro`
- Modify: `tests/config.test.ts`
- Verify: `tests/content-rendering.test.ts`

**Interfaces:**
- Produces: `homeAvailability.ariaLabel`과 순서가 고정된 `homeAvailability.items`
- Consumes: Astro 홈 페이지의 기존 `.metrics-band`, `.metrics`, `.metric-accent` 구조

- [ ] **Step 1: 실패하는 설정 계약 테스트를 작성한다**

`tests/config.test.ts`에서 설정 모듈을 가져오고 정확한 접근성 이름, 세 항목의 순서·문구, 두 번째 항목만 `emphasized: true`인지 단언한다.

- [ ] **Step 2: 테스트가 모듈 부재로 실패하는지 확인한다**

Run: `npm test -- --run tests/config.test.ts`

Expected: `src/data/home-availability.ts`를 찾지 못해 실패한다.

- [ ] **Step 3: 최소 설정 모듈을 만들고 홈에 연결한다**

설정 객체를 `as const`로 내보내고, `index.astro`에서 `aria-label`과 세 항목을 설정 기반으로 렌더링한다.

- [ ] **Step 4: 단위 및 렌더링 테스트를 통과시킨다**

Run: `npm test -- --run tests/config.test.ts tests/content-rendering.test.ts`

Expected: 두 테스트 파일이 모두 통과하고 기존 홈 문자열·접근성 계약이 유지된다.

### Task 2: 운영 문서와 전체 회귀 검증

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: Task 1의 `src/data/home-availability.ts`
- Produces: 운영자가 상태값 수정 위치와 배포 검증 명령을 찾을 수 있는 안내

- [ ] **Step 1: README에 상태값 수정 위치를 기록한다**

기존 28/10 카탈로그 설명은 유지하고, 홈 작업 접수 현황은 `src/data/home-availability.ts`에서 수정한다는 문장을 추가한다.

- [ ] **Step 2: 전체 검증을 실행한다**

Run: `npm test`

Expected: 모든 테스트 통과.

Run: `npm run check`

Expected: 오류·경고·힌트 0건.

Run: `npm run build`

Expected: 정적 빌드와 내부 검증 통과.

Run: `npm run verify:security`

Expected: 보안 검증 통과.

Run: `npm run test:e2e`

Expected: 전체 브라우저 테스트 통과.
