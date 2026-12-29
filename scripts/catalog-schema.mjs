import {createHash, timingSafeEqual} from 'node:crypto';

import {z} from 'zod';

export const FEATURED_IDS = Object.freeze([
  'case-2026-0324-01',
  'case-2026-0713',
  'case-2026-0507-01',
  'case-2026-0621-04',
]);

export const WORK_CONTRACT = Object.freeze([
  {id: 'case-2025-1130', order: 1, slug: '299cc-gas-chainsaw', title: '고출력 299cc 가솔린 체인톱', category: '산업·공구', mode: 'before-after', featured: false},
  {id: 'case-2025-1205', order: 2, slug: 'smart-kotatsu-table', title: '스마트 리모컨 원목 코타츠 테이블', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2025-1215-01', order: 3, slug: 'stainless-electric-steamer', title: '대용량 다층 스테인리스 전기 찜기', category: '주방·가전', mode: 'before-after', featured: false},
  {id: 'case-2025-1215-02', order: 4, slug: 'lift-top-sofa-table', title: '원목 리프트업 수납형 소파 테이블', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2025-1225', order: 5, slug: 'steel-loft-bed', title: '수납·책상 일체형 철제 벙커침대', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2025-1227', order: 6, slug: 'wood-kids-bunk-bed', title: '수납계단형 원목 키즈 이층침대', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2026-0103', order: 7, slug: 'expandable-lift-top-coffee-table', title: '확장형 리프트업 수납 커피 테이블', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2026-0106-01', order: 8, slug: 'folding-display-walking-machine', title: '4단 접이식 디스플레이 워킹머신', category: '운동·헬스', mode: 'before-after', featured: false},
  {id: 'case-2026-0106-02', order: 9, slug: 'manual-multi-walking-pad', title: '무전원 다기능 멀티 워킹패드', category: '운동·헬스', mode: 'before-after', featured: false},
  {id: 'case-2026-0106-03', order: 10, slug: 'smart-electric-treadmill', title: '스마트 가정용 전동 러닝머신', category: '운동·헬스', mode: 'before-after', featured: false},
  {id: 'case-2026-0125', order: 11, slug: 'no-drill-folding-door', title: '무타공 접착식 폴딩도어 3.0', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2026-0127', order: 12, slug: 'dome-greenhouse', title: '라운드 돔형 조립식 비닐하우스', category: '아웃도어', mode: 'before-after', featured: false},
  {id: 'case-2026-0207', order: 13, slug: 'massage-office-recliner', title: '마사지·온열 전동 리클라이닝 중역의자', category: '가구·인테리어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0211', order: 14, slug: 'home-climbing-machine', title: '가정용 마운틴 클라이밍 운동기구', category: '운동·헬스', mode: 'before-after', featured: false},
  {id: 'case-2026-0216-01', order: 15, slug: 'massage-recliner-sofa', title: '마사지 기능 1인용 전동 리클라이너 소파', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2026-0216-02', order: 16, slug: 'phoenix-folding-ebike', title: '피닉스 20인치 접이식 리튬이온 전기자전거', category: '모빌리티', mode: 'before-after', featured: false},
  {id: 'case-2026-0226-01', order: 17, slug: '26in-electric-mtb', title: '26인치 리튬이온 전기 산악자전거', category: '모빌리티', mode: 'before-after', featured: false},
  {id: 'case-2026-0226-02', order: 18, slug: '20in-fat-tire-folding-ebike', title: '20인치 광폭타이어 접이식 전기자전거', category: '모빌리티', mode: 'before-after', featured: false},
  {id: 'case-2026-0226-03', order: 19, slug: 'electric-assist-mtb', title: '3모드 전동 어시스트 산악자전거', category: '모빌리티', mode: 'before-after', featured: false},
  {id: 'case-2026-0226-04', order: 20, slug: 'commercial-ice-maker', title: '상업용 일체형 제빙기', category: '주방·가전', mode: 'before-after', featured: false},
  {id: 'case-2026-0303', order: 21, slug: 'outdoor-mesh-tent', title: '야외 대형 메시 천막', category: '아웃도어', mode: 'before-after', featured: false},
  {id: 'case-2026-0309-01', order: 22, slug: 'cream-ceramic-dining-table', title: '크림 화이트 세라믹 식탁', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2026-0309-02', order: 23, slug: 'elephant-leg-ceramic-table', title: '코끼리다리 세라믹 식탁', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2026-0319', order: 24, slug: 'vehicle-canopy-tent', title: '차량용 차고 캐노피 천막', category: '아웃도어', mode: 'before-after', featured: false},
  {id: 'case-2026-0324-01', order: 25, slug: 'solid-wood-slab-table', title: '천연 통원목 슬랩 테이블', category: '가구·인테리어', mode: 'before-after', featured: true},
  {id: 'case-2026-0324-02', order: 26, slug: 'electric-sofa-bed', title: '스마트 전동 소파베드', category: '가구·인테리어', mode: 'before-after', featured: false},
  {id: 'case-2026-0331-01', order: 27, slug: 'industrial-wet-dry-vacuum', title: '산업용 건습식 청소기', category: '산업·공구', mode: 'before-after', featured: false},
  {id: 'case-2026-0331-02', order: 28, slug: 'manual-mobile-lift-table', title: '수동 이동식 리프트 테이블', category: '산업·공구', mode: 'before-after', featured: false},
  {id: 'case-2026-0420', order: 29, slug: 'multi-seat-electric-tricycle', title: '다인승 전동 삼륜 스쿠터', category: '모빌리티', mode: 'before-after', featured: false},
  {id: 'case-2026-0507-01', order: 30, slug: 'offroad-electric-bike', title: '오프로드 전기자전거', category: '모빌리티', mode: 'localized-only', featured: true},
  {id: 'case-2026-0507-02', order: 31, slug: 'city-lithium-electric-bike', title: '도심형 리튬 전기자전거', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0513-01', order: 32, slug: 'patio-parasol-dining-set', title: '파라솔 야외 테이블 세트', category: '아웃도어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0513-02', order: 33, slug: 'industrial-outdoor-table-set', title: '인더스트리얼 아웃도어 테이블 세트', category: '아웃도어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0621-01', order: 34, slug: 'manual-hydraulic-stacker', title: '수동 유압 스태커', category: '산업·공구', mode: 'localized-only', featured: false},
  {id: 'case-2026-0621-02', order: 35, slug: 'heavy-duty-drum-clamp', title: '포크리프트용 헤비듀티 드럼통 클램프', category: '산업·공구', mode: 'localized-only', featured: false},
  {id: 'case-2026-0621-03', order: 36, slug: 'swan-garden-canopy', title: '스완 캐노피 야외 정원 차양막', category: '아웃도어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0621-04', order: 37, slug: 'solar-aluminum-pergola', title: '태양광 알루미늄 합금 차양 퍼골라', category: '아웃도어', mode: 'localized-only', featured: true},
  {id: 'case-2026-0713', order: 38, slug: 'electric-beauty-bed', title: '다기능 전동 미용 베드', category: '뷰티·리빙', mode: 'localized-only', featured: true},
  {id: 'case-2026-0821-01', order: 39, slug: 'motor-assisted-bike', title: '디스크 브레이크 전기자전거', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0806-01', order: 40, slug: 'swivel-recliner', title: '회전형 전동 리클라이너 소파', category: '가구·인테리어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0821-02', order: 41, slug: 'jianshe-city-bike', title: '젠서 도심형 전기자전거', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0905-02', order: 42, slug: 'removable-battery-mtb', title: '26인치 탈착식 배터리 전기 산악자전거', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0806-02', order: 43, slug: 'cloud-lounge-recliner', title: '쿠션형 전동 리클라이너 소파', category: '가구·인테리어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0824-01', order: 44, slug: 'folding-bike-guide', title: '접이식 자전거 사이즈와 구성 안내', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0905-03', order: 45, slug: 'commuter-basket-ebike', title: '바구니형 출퇴근 전기자전거', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0729-01', order: 46, slug: 'folding-fabric-sofa', title: '다용도 패브릭 소파베드', category: '가구·인테리어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0905-04', order: 47, slug: 'phoenix-low-step', title: '피닉스 저상형 전기자전거', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0731', order: 48, slug: 'galvanized-pavilion', title: '아연도금 지붕 파고라', category: '아웃도어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0729-02', order: 49, slug: 'curved-module-sofa', title: '곡선형 모듈 소파', category: '가구·인테리어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0824-02', order: 50, slug: 'phoenix-folding-mtb', title: '피닉스 접이식 산악자전거', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-1019-02', order: 51, slug: 'wood-fireplace', title: '실내용 장작 벽난로', category: '뷰티·리빙', mode: 'localized-only', featured: false},
  {id: 'case-2026-0821-03', order: 52, slug: 'space-pod-office-chair', title: '스페이스팟 리클라이닝 사무용 의자', category: '가구·인테리어', mode: 'localized-only', featured: false},
  {id: 'case-2026-0528', order: 53, slug: 'magnetic-phone-mount', title: '다이얼 흡착식 차량용 휴대폰 거치대', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0722', order: 54, slug: 'double-roof-gazebo', title: '이중 지붕 방수 가제보', category: '아웃도어', mode: 'localized-only', featured: false},
  {id: 'case-2026-1018', order: 55, slug: 'bingxiong-chest-freezer', title: 'BingXiong 소형 냉동고', category: '주방·가전', mode: 'localized-only', featured: false},
  {id: 'case-2026-0824-03', order: 56, slug: 'yunxiao-road-bike', title: 'YUNXIAO 에어로 로드바이크', category: '모빌리티', mode: 'localized-only', featured: false},
  {id: 'case-2026-0905-01', order: 57, slug: 'cloud-nest-sofa', title: '클라우드 네스트 패브릭 소파', category: '가구·인테리어', mode: 'localized-only', featured: false},
  {id: 'case-2026-1019-01', order: 58, slug: 'portable-solar-panel', title: '캠핑용 접이식 태양광 충전 패널', category: '아웃도어', mode: 'localized-only', featured: false},
  {id: 'case-2026-1115', order: 59, slug: 'studio-sound-booth', title: '조립식 방음·녹음 부스', category: '가구·인테리어', mode: 'localized-only', featured: false},
]);

export const APPROVED_IDS = Object.freeze(WORK_CONTRACT.map(({id}) => id));

export const verifySha256Integrity = (catalogBytes, expectedDigest) => {
  if (!(catalogBytes instanceof Uint8Array) ||
      typeof expectedDigest !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(expectedDigest)) {
    return false;
  }
  const actual = createHash('sha256').update(catalogBytes).digest();
  const expected = Buffer.from(expectedDigest, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

const RELATIONSHIP_CONTRACT = Object.freeze({
  'case-2025-1130': ['direct', 'direct', 'direct'],
  'case-2025-1205': ['direct', 'direct'],
  'case-2025-1215-01': ['partial'],
  'case-2025-1215-02': ['direct', 'direct'],
  'case-2025-1225': ['direct', 'direct'],
  'case-2025-1227': ['direct', 'direct'],
  'case-2026-0103': ['partial'],
  'case-2026-0106-01': ['direct', 'direct'],
  'case-2026-0106-02': ['direct', 'direct'],
  'case-2026-0106-03': ['direct', 'direct'],
  'case-2026-0125': ['direct'],
  'case-2026-0127': ['direct'],
  'case-2026-0211': ['direct', 'direct', 'direct'],
  'case-2026-0216-01': ['direct', 'direct', 'composite'],
  'case-2026-0216-02': ['direct', 'direct', 'direct'],
  'case-2026-0226-01': ['direct', 'direct', 'direct'],
  'case-2026-0226-02': ['direct', 'direct', 'direct'],
  'case-2026-0226-03': ['composite', 'direct'],
  'case-2026-0226-04': ['direct', 'direct', 'composite'],
  'case-2026-0303': ['direct', 'direct', 'direct'],
  'case-2026-0309-01': ['direct', 'direct', 'direct'],
  'case-2026-0309-02': ['direct', 'direct', 'direct'],
  'case-2026-0319': ['direct'],
  'case-2026-0324-01': ['direct', 'direct', 'direct'],
  'case-2026-0324-02': ['direct', 'direct', 'direct'],
  'case-2026-0331-01': ['direct'],
  'case-2026-0331-02': ['direct', 'direct', 'direct'],
  'case-2026-0420': ['direct', 'direct', 'direct'],
});

const Id = z.string().regex(/^case-\d{4}-\d{4}(?:-\d{2})?$/);
const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const SafeId = z.string().regex(/^[a-z][a-z0-9-]*$/);
const WindowsReservedSegment = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9]|conin\$|conout\$)(?:\..*)?$/i;
const RootRelativePath = z.string().min(1).superRefine((value, ctx) => {
  if (/^[A-Za-z]:[\\/]/.test(value) || /^[\\/]{1,2}/.test(value) || value.includes('\\')) {
    ctx.addIssue({code: 'custom', message: 'path must be root-relative POSIX form'});
  }
  const parts = value.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    ctx.addIssue({code: 'custom', message: 'path has unsafe segment'});
  }
  if (parts.some((part) => part.includes(':'))) {
    ctx.addIssue({code: 'custom', message: 'path segments must not contain a colon'});
  }
  if (parts.some((part) => WindowsReservedSegment.test(part))) {
    ctx.addIssue({code: 'custom', message: 'path contains a reserved Windows device segment'});
  }
  if (parts.some((part) => /[. ]$/.test(part))) {
    ctx.addIssue({code: 'custom', message: 'path segments must not end in a dot or space'});
  }
});

const Crop = z.object({
  left: z.int().nonnegative(),
  top: z.int().nonnegative(),
  width: z.int().positive(),
  height: z.int().positive(),
}).strict();

const PrivateAsset = z.object({
  assetId: SafeId,
  sourcePath: RootRelativePath,
  crop: Crop.nullable(),
}).strict();

const ComparisonGroup = z.object({
  groupId: z.string().regex(/^cmp-\d{2}$/),
  relationship: z.enum(['direct', 'partial', 'composite']),
  before: z.array(PrivateAsset).min(1).max(2),
  after: z.array(PrivateAsset).length(1),
}).strict().superRefine((group, ctx) => {
  const expected = group.relationship === 'composite' ? 2 : 1;
  if (group.before.length !== expected) {
    ctx.addIssue({code: 'custom', message: 'relationship cardinality mismatch'});
  }
});

const CompletionGroup = z.object({
  groupId: z.string().regex(/^done-\d{2}$/),
  after: PrivateAsset,
}).strict();

const Common = z.object({
  id: Id,
  order: z.int().min(1).max(WORK_CONTRACT.length),
  slug: Slug,
  title: z.string().trim().min(1),
  category: z.enum(['산업·공구', '가구·인테리어', '주방·가전', '운동·헬스', '아웃도어', '모빌리티', '뷰티·리빙']),
  featured: z.boolean(),
  publicationStatus: z.literal('approved'),
  rightsStatus: z.literal('confirmed'),
}).strict();

const addAssetIdentityIssues = (work, ctx) => {
  const groups = work.mode === 'before-after' ? work.comparisonGroups : work.completionGroups;
  const expectedPrefix = work.mode === 'before-after' ? 'cmp' : 'done';
  const assetIds = [];
  groups.forEach((group, groupIndex) => {
    const expectedGroupId = `${expectedPrefix}-${String(groupIndex + 1).padStart(2, '0')}`;
    if (group.groupId !== expectedGroupId) {
      ctx.addIssue({code: 'custom', message: 'group IDs must be sequential'});
    }
    if (work.mode === 'before-after') {
      group.before.forEach((asset, assetIndex) => {
        assetIds.push(asset.assetId);
        if (asset.assetId !== `${group.groupId}-before-${String(assetIndex + 1).padStart(2, '0')}`) {
          ctx.addIssue({code: 'custom', message: 'before asset ID must be group-prefixed'});
        }
      });
      group.after.forEach((asset, assetIndex) => {
        assetIds.push(asset.assetId);
        if (asset.assetId !== `${group.groupId}-after-${String(assetIndex + 1).padStart(2, '0')}`) {
          ctx.addIssue({code: 'custom', message: 'after asset ID must be group-prefixed'});
        }
      });
    } else {
      assetIds.push(group.after.assetId);
      if (group.after.assetId !== `${group.groupId}-after-01`) {
        ctx.addIssue({code: 'custom', message: 'completion asset ID must be group-prefixed'});
      }
    }
  });
  if (new Set(groups.map(({groupId}) => groupId)).size !== groups.length) {
    ctx.addIssue({code: 'custom', message: 'group IDs must be unique within a work'});
  }
  if (new Set(assetIds).size !== assetIds.length) {
    ctx.addIssue({code: 'custom', message: 'asset IDs must be unique within a work'});
  }
};

export const PrivateWorkSchema = z.discriminatedUnion('mode', [
  Common.extend({
    mode: z.literal('before-after'),
    comparisonGroups: z.array(ComparisonGroup).min(1),
  }).strict(),
  Common.extend({
    mode: z.literal('localized-only'),
    completionGroups: z.array(CompletionGroup).length(3),
  }).strict(),
]).superRefine(addAssetIdentityIssues);

const addCatalogContractIssues = (catalog, ctx) => {
  if (catalog.length !== WORK_CONTRACT.length) return;
  const publicFields = ['id', 'order', 'slug', 'title', 'category', 'mode', 'featured'];
  catalog.forEach((work, index) => {
    const expected = WORK_CONTRACT[index];
    for (const field of publicFields) {
      if (work[field] !== expected[field]) {
        ctx.addIssue({code: 'custom', message: `work contract mismatch at order ${index + 1}`});
      }
    }
    if (work.mode === 'before-after') {
      const relationships = RELATIONSHIP_CONTRACT[work.id] ?? [];
      if (work.comparisonGroups.length !== relationships.length ||
          work.comparisonGroups.some((group, groupIndex) => group.relationship !== relationships[groupIndex])) {
        ctx.addIssue({code: 'custom', message: `comparison topology mismatch for ${work.id}`});
      }
    }
  });
};

const addPrivateCropIssues = (catalog, ctx) => {
  const exactCrop = {left: 0, top: 25600, width: 836, height: 1100};
  let cropCount = 0;
  for (const work of catalog) {
    const groups = work.mode === 'before-after' ? work.comparisonGroups : work.completionGroups;
    for (const group of groups) {
      const assets = work.mode === 'before-after' ? [...group.before, ...group.after] : [group.after];
      for (const asset of assets) {
        if (asset.crop !== null) {
          cropCount += 1;
          const isExactSteamerAfter = work.id === 'case-2025-1215-01' &&
            group.groupId === 'cmp-01' &&
            work.mode === 'before-after' &&
            group.after[0] === asset &&
            Object.entries(exactCrop).every(([key, value]) => asset.crop[key] === value);
          if (!isExactSteamerAfter) {
            ctx.addIssue({code: 'custom', message: 'only the exact steamer AFTER crop is allowed'});
          }
        }
      }
    }
  }
  if (cropCount !== 1) ctx.addIssue({code: 'custom', message: 'exactly one crop is required'});
};

export const PrivateCatalogSchema = z.array(PrivateWorkSchema).length(WORK_CONTRACT.length).superRefine((catalog, ctx) => {
  addCatalogContractIssues(catalog, ctx);
  addPrivateCropIssues(catalog, ctx);
});

const Source = z.object({
  src: z.string().regex(/^work\/[a-z0-9-]+\/[a-z0-9-]+-w\d+\.webp$/),
  width: z.int().positive(),
  height: z.int().positive(),
}).strict();

const PublicImage = z.object({
  assetId: SafeId,
  alt: z.string().trim().min(1),
  sources: z.array(Source).min(1),
}).strict();

const PublicCommon = Common.omit({publicationStatus: true, rightsStatus: true}).extend({
  summary: z.string().trim().min(1),
  improvements: z.array(z.string().trim().min(1)).min(1).max(3),
}).strict();

const PublicComparisonGroup = z.object({
  groupId: z.string().regex(/^cmp-\d{2}$/),
  relationship: z.enum(['direct', 'partial', 'composite']),
  before: z.array(PublicImage).min(1).max(2),
  after: z.array(PublicImage).length(1),
}).strict().superRefine((group, ctx) => {
  const expected = group.relationship === 'composite' ? 2 : 1;
  if (group.before.length !== expected) {
    ctx.addIssue({code: 'custom', message: 'relationship cardinality mismatch'});
  }
});

const PublicCompletionGroup = z.object({
  groupId: z.string().regex(/^done-\d{2}$/),
  after: PublicImage,
}).strict();

const addPublicCopyIssues = (work, ctx) => {
  if (work.summary !== summaryFor(work)) {
    ctx.addIssue({code: 'custom', message: 'summary must come from summaryFor'});
  }
  if (JSON.stringify(work.improvements) !== JSON.stringify(improvementsFor(work))) {
    ctx.addIssue({code: 'custom', message: 'improvements must come from improvementsFor'});
  }

  const checkImage = (image, role, groupIndex, assetIndex = 0) => {
    if (image.alt !== altFor({
      title: work.title,
      mode: work.mode,
      role,
      groupIndex,
      assetIndex,
    })) {
      ctx.addIssue({code: 'custom', message: 'alt must come from altFor'});
    }
    const prefix = `work/${work.slug}/${image.assetId}-w`;
    if (image.sources.some(({src}) => !src.startsWith(prefix))) {
      ctx.addIssue({code: 'custom', message: 'source filename must begin with the full asset ID'});
    }
  };

  if (work.mode === 'before-after') {
    work.comparisonGroups.forEach((group, groupIndex) => {
      group.before.forEach((image, assetIndex) => checkImage(image, 'before', groupIndex, assetIndex));
      group.after.forEach((image) => checkImage(image, 'after', groupIndex));
    });
  } else {
    work.completionGroups.forEach((group, groupIndex) => {
      checkImage(group.after, 'after', groupIndex);
    });
  }
};

const PublicWorkSchema = z.discriminatedUnion('mode', [
  PublicCommon.extend({
    mode: z.literal('before-after'),
    comparisonGroups: z.array(PublicComparisonGroup).min(1),
  }).strict(),
  PublicCommon.extend({
    mode: z.literal('localized-only'),
    completionGroups: z.array(PublicCompletionGroup).length(3),
  }).strict(),
]).superRefine(addAssetIdentityIssues).superRefine(addPublicCopyIssues);

export const PublicCatalogSchema = z.array(PublicWorkSchema).length(WORK_CONTRACT.length).superRefine(addCatalogContractIssues);

const evidenceFor = (date, ids) => z.object({
  approvedAt: z.literal(date),
  scope: z.literal('organic-portfolio-publication'),
  paidUse: z.literal('not-approved'),
  evidenceKind: z.literal('user-chat'),
  approvedIds: z.array(Id).length(ids.length),
}).strict().superRefine((approval, ctx) => {
  if (approval.approvedIds.some((id, index) => id !== ids[index])) {
    ctx.addIssue({code: 'custom', message: 'approvedIds must exactly match Appendix A order'});
  }
});

export const ApprovalEvidenceSchema = evidenceFor('2026-07-21', APPROVED_IDS.slice(0, 38));
export const PublicationBatchesSchema = z.tuple([
  ApprovalEvidenceSchema,
  evidenceFor('2026-12-29', APPROVED_IDS.slice(38)),
]);

export const summaryFor = ({title, mode}) => mode === 'before-after'
  ? `${title} 상세페이지의 중국어 원문과 한국어 완성본을 함께 확인할 수 있는 작업입니다.`
  : `${title} 상세페이지의 한국어 완성본을 확인할 수 있는 작업입니다.`;

export const improvementsFor = (work) => work.mode === 'localized-only'
  ? ['한국어 완성본 대표 구간 구성', '모바일에서 확인하기 쉬운 이미지 순서 정리']
  : [
      '중국어 원문과 한국어 완성본 비교',
      ...(work.comparisonGroups.some((group) => group.relationship === 'partial') ? ['부분 대응 구간을 구분해 표시'] : []),
      ...(work.comparisonGroups.some((group) => group.relationship === 'composite') ? ['여러 원본이 이어지는 합성 대응 관계를 표시'] : []),
      '모바일에서 확인하기 쉬운 대표 구간 구성',
    ].slice(0, 3);

export const altFor = ({title, mode, role, groupIndex, assetIndex = 0}) => mode === 'localized-only'
  ? `${title} 한국어 완성본 ${groupIndex + 1}`
  : role === 'after'
    ? `${title} 한국어 완성본 비교 ${groupIndex + 1}`
    : `${title} 중국어 원문 비교 ${groupIndex + 1}${assetIndex ? `-${assetIndex + 1}` : ''}`;
