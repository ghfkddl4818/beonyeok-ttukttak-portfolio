import {describe, expect, it} from 'vitest';

import {
  APPROVED_IDS,
  ApprovalEvidenceSchema,
  PublicationBatchesSchema,
  FEATURED_IDS,
  PrivateCatalogSchema,
  PrivateWorkSchema,
  PublicCatalogSchema,
  WORK_CONTRACT,
  altFor,
  improvementsFor,
  summaryFor,
  verifySha256Integrity,
} from '../scripts/catalog-schema.mjs';

const LOCALIZED_IDS = new Set([
  ...WORK_CONTRACT.slice(38).map(({id}) => id),
  'case-2026-0207',
  'case-2026-0507-01',
  'case-2026-0507-02',
  'case-2026-0513-01',
  'case-2026-0513-02',
  'case-2026-0621-01',
  'case-2026-0621-02',
  'case-2026-0621-03',
  'case-2026-0621-04',
  'case-2026-0713',
]);

const GROUP_COUNTS = new Map<string, number>([
  ['case-2025-1130', 3], ['case-2025-1205', 2], ['case-2025-1215-01', 1],
  ['case-2025-1215-02', 2], ['case-2025-1225', 2], ['case-2025-1227', 2],
  ['case-2026-0103', 1], ['case-2026-0106-01', 2], ['case-2026-0106-02', 2],
  ['case-2026-0106-03', 2], ['case-2026-0125', 1], ['case-2026-0127', 1],
  ['case-2026-0211', 3], ['case-2026-0216-01', 3], ['case-2026-0216-02', 3],
  ['case-2026-0226-01', 3], ['case-2026-0226-02', 3], ['case-2026-0226-03', 2],
  ['case-2026-0226-04', 3], ['case-2026-0303', 3], ['case-2026-0309-01', 3],
  ['case-2026-0309-02', 3], ['case-2026-0319', 1], ['case-2026-0324-01', 3],
  ['case-2026-0324-02', 3], ['case-2026-0331-01', 1], ['case-2026-0331-02', 3],
  ['case-2026-0420', 3],
]);

const PARTIAL_GROUPS = new Set([
  'case-2025-1215-01/cmp-01',
  'case-2026-0103/cmp-01',
]);

const COMPOSITE_GROUPS = new Set([
  'case-2026-0216-01/cmp-03',
  'case-2026-0226-03/cmp-01',
  'case-2026-0226-04/cmp-03',
]);

const clone = <T>(value: T): T => structuredClone(value);

const privateAsset = (assetId: string, sourcePath: string, crop: unknown = null) => ({
  assetId,
  sourcePath,
  crop,
});

const makePrivateCatalog = () => WORK_CONTRACT.map((work) => {
  const common = {
    ...work,
    publicationStatus: 'approved' as const,
    rightsStatus: 'confirmed' as const,
  };

  if (LOCALIZED_IDS.has(work.id)) {
    return {
      ...common,
      mode: 'localized-only' as const,
      completionGroups: Array.from({length: 3}, (_, index) => {
        const groupId = `done-${String(index + 1).padStart(2, '0')}`;
        return {
          groupId,
          after: privateAsset(`${groupId}-after-01`, `examples/${work.slug}/${index + 1}.jpg`),
        };
      }),
    };
  }

  return {
    ...common,
    mode: 'before-after' as const,
    comparisonGroups: Array.from({length: GROUP_COUNTS.get(work.id) ?? 0}, (_, index) => {
      const groupId = `cmp-${String(index + 1).padStart(2, '0')}`;
      const key = `${work.id}/${groupId}`;
      const relationship = COMPOSITE_GROUPS.has(key)
        ? 'composite' as const
        : PARTIAL_GROUPS.has(key)
          ? 'partial' as const
          : 'direct' as const;
      const beforeCount = relationship === 'composite' ? 2 : 1;
      const crop = key === 'case-2025-1215-01/cmp-01'
        ? {left: 0, top: 25600, width: 836, height: 1100}
        : null;
      return {
        groupId,
        relationship,
        before: Array.from({length: beforeCount}, (_, assetIndex) => privateAsset(
          `${groupId}-before-${String(assetIndex + 1).padStart(2, '0')}`,
          `examples/${work.slug}/before-${index + 1}-${assetIndex + 1}.jpg`,
        )),
        after: [privateAsset(
          `${groupId}-after-01`,
          `examples/${work.slug}/after-${index + 1}.jpg`,
          crop,
        )],
      };
    }),
  };
});

const publicImage = (work: {slug: string; title: string; mode: string}, asset: {assetId: string}, role: 'before' | 'after', groupIndex: number, assetIndex = 0) => ({
  assetId: asset.assetId,
  alt: altFor({title: work.title, mode: work.mode, role, groupIndex, assetIndex}),
  sources: [{src: `work/${work.slug}/${asset.assetId}-w640.webp`, width: 640, height: 960}],
});

const makePublicCatalog = () => makePrivateCatalog().map((work) => {
  const common = {
    id: work.id,
    order: work.order,
    slug: work.slug,
    title: work.title,
    category: work.category,
    featured: work.featured,
    mode: work.mode,
    summary: summaryFor(work),
    improvements: improvementsFor(work),
  };
  if (work.mode === 'localized-only') {
    return {
      ...common,
      completionGroups: work.completionGroups.map((group, groupIndex) => ({
        groupId: group.groupId,
        after: publicImage(work, group.after, 'after', groupIndex),
      })),
    };
  }
  return {
    ...common,
    comparisonGroups: work.comparisonGroups.map((group, groupIndex) => ({
      groupId: group.groupId,
      relationship: group.relationship,
      before: group.before.map((asset, assetIndex) => publicImage(work, asset, 'before', groupIndex, assetIndex)),
      after: group.after.map((asset) => publicImage(work, asset, 'after', groupIndex)),
    })),
  };
});

const validApproval = () => ({
  approvedAt: '2026-07-21',
  scope: 'organic-portfolio-publication',
  paidUse: 'not-approved',
  evidenceKind: 'user-chat',
  approvedIds: APPROVED_IDS.slice(0, 38),
});

const expectRejected = (schema: {safeParse(value: unknown): {success: boolean}}, value: unknown) => {
  expect(schema.safeParse(value).success).toBe(false);
};

describe('private portfolio catalog schema', () => {
  it('accepts the exact 59-work contract and exact topology totals', () => {
    const catalog = makePrivateCatalog();
    expect(PrivateCatalogSchema.parse(catalog)).toEqual(catalog);
    const groups = catalog.flatMap((work) => work.mode === 'before-after' ? work.comparisonGroups : []);
    expect(groups).toHaveLength(64);
    expect(groups.filter((group) => group.relationship === 'direct')).toHaveLength(59);
    expect(groups.filter((group) => group.relationship === 'partial')).toHaveLength(2);
    expect(groups.filter((group) => group.relationship === 'composite')).toHaveLength(3);
    expect(groups.flatMap((group) => group.before)).toHaveLength(67);
    expect(groups.flatMap((group) => group.after)).toHaveLength(64);
  });

  const slash = '/';
  it.each([
    ['drive path', ['C:', slash, 'secret', slash, 'file.jpg'].join('')],
    ['UNC path', [slash, slash, 'server', slash, 'share', slash, 'file.jpg'].join('')],
    ['POSIX absolute path', '/secret/file.jpg'],
    ['backslash', 'folder\\file.jpg'],
    ['parent segment', 'folder/../file.jpg'],
    ['current segment', 'folder/./file.jpg'],
    ['empty segment', 'folder//file.jpg'],
    ['drive-relative path', 'C:relative/file.jpg'],
    ['alternate data stream', 'folder/file.jpg:stream'],
    ['colon-bearing segment', 'folder:name/file.jpg'],
    ['reserved device segment', 'folder/CON/file.jpg'],
    ['reserved device filename', 'folder/nul.txt'],
    ['reserved numbered device filename', 'folder/COM1.jpg'],
    ['trailing dot', 'folder./file.jpg'],
    ['trailing space', 'folder /file.jpg'],
  ])('rejects %s', (_label, sourcePath) => {
    const work = clone(makePrivateCatalog()[0]);
    if (work.mode !== 'before-after') throw new Error('fixture mode');
    work.comparisonGroups[0].before[0].sourcePath = sourcePath;
    expectRejected(PrivateWorkSchema, work);
  });

  it.each([
    ['record', (work: any) => { delete work.title; }, (work: any) => { work.unexpected = true; }],
    ['group', (work: any) => { delete work.comparisonGroups[0].relationship; }, (work: any) => { work.comparisonGroups[0].unexpected = true; }],
    ['asset', (work: any) => { delete work.comparisonGroups[0].before[0].sourcePath; }, (work: any) => { work.comparisonGroups[0].before[0].unexpected = true; }],
    ['crop', (work: any) => { work.comparisonGroups[0].after[0].crop = {left: 0, top: 0, width: 10}; }, (work: any) => { work.comparisonGroups[0].after[0].crop = {left: 0, top: 0, width: 10, height: 10, unexpected: true}; }],
  ])('rejects missing and unknown keys at the %s level', (_level, removeRequired, addUnknown) => {
    const missing = clone(makePrivateCatalog()[0]);
    removeRequired(missing);
    expectRejected(PrivateWorkSchema, missing);
    const unknown = clone(makePrivateCatalog()[0]);
    addUnknown(unknown);
    expectRejected(PrivateWorkSchema, unknown);
  });

  it('rejects duplicate IDs, slugs, orders, group IDs, and asset IDs', () => {
    for (const field of ['id', 'slug', 'order'] as const) {
      const catalog = clone(makePrivateCatalog());
      (catalog[1] as any)[field] = catalog[0][field];
      expectRejected(PrivateCatalogSchema, catalog);
    }
    const duplicateGroup = clone(makePrivateCatalog());
    const groupWork = duplicateGroup.find((work) => work.id === 'case-2025-1130');
    if (!groupWork || groupWork.mode !== 'before-after') throw new Error('fixture mode');
    groupWork.comparisonGroups[1].groupId = groupWork.comparisonGroups[0].groupId;
    expectRejected(PrivateCatalogSchema, duplicateGroup);

    const duplicateAsset = clone(makePrivateCatalog());
    const assetWork = duplicateAsset.find((work) => work.id === 'case-2025-1130');
    if (!assetWork || assetWork.mode !== 'before-after') throw new Error('fixture mode');
    assetWork.comparisonGroups[1].before[0].assetId = assetWork.comparisonGroups[0].before[0].assetId;
    expectRejected(PrivateCatalogSchema, duplicateAsset);
  });

  it('rejects the wrong featured set, count, mode, category, and order', () => {
    const wrongFeatured = clone(makePrivateCatalog());
    wrongFeatured[0].featured = true;
    expectRejected(PrivateCatalogSchema, wrongFeatured);

    const wrongCount = clone(makePrivateCatalog()).slice(0, -1);
    expectRejected(PrivateCatalogSchema, wrongCount);

    const wrongMode = clone(makePrivateCatalog());
    const localized = wrongMode.find((work) => work.id === 'case-2026-0207') as any;
    localized.mode = 'before-after';
    localized.comparisonGroups = [{
      groupId: 'cmp-01', relationship: 'direct',
      before: [privateAsset('cmp-01-before-01', 'examples/before.jpg')],
      after: [privateAsset('cmp-01-after-01', 'examples/after.jpg')],
    }];
    delete localized.completionGroups;
    expectRejected(PrivateCatalogSchema, wrongMode);

    const wrongCategory = clone(makePrivateCatalog());
    (wrongCategory[0] as any).category = '기타';
    expectRejected(PrivateCatalogSchema, wrongCategory);

    const wrongOrder = clone(makePrivateCatalog());
    [wrongOrder[0], wrongOrder[1]] = [wrongOrder[1], wrongOrder[0]];
    expectRejected(PrivateCatalogSchema, wrongOrder);
  });

  it('rejects wrong discriminated-union branches and relationship cardinality', () => {
    const localized = clone(makePrivateCatalog().find((work) => work.mode === 'localized-only')) as any;
    localized.comparisonGroups = [];
    expectRejected(PrivateWorkSchema, localized);

    const compared = clone(makePrivateCatalog().find((work) => work.mode === 'before-after')) as any;
    compared.completionGroups = [];
    expectRejected(PrivateWorkSchema, compared);

    const composite = clone(makePrivateCatalog().find((work) => work.id === 'case-2026-0216-01')) as any;
    composite.comparisonGroups[2].before.pop();
    expectRejected(PrivateWorkSchema, composite);
  });

  it('requires sequential group-prefixed asset IDs and the one exact steamer crop', () => {
    const wrongGroup = clone(makePrivateCatalog());
    const work = wrongGroup.find((entry) => entry.id === 'case-2025-1130') as any;
    work.comparisonGroups[0].groupId = 'cmp-02';
    expectRejected(PrivateCatalogSchema, wrongGroup);

    const wrongAsset = clone(makePrivateCatalog());
    const assetWork = wrongAsset.find((entry) => entry.id === 'case-2025-1130') as any;
    assetWork.comparisonGroups[0].after[0].assetId = 'after-01';
    expectRejected(PrivateCatalogSchema, wrongAsset);

    const wrongCrop = clone(makePrivateCatalog());
    const steamer = wrongCrop.find((entry) => entry.id === 'case-2025-1215-01') as any;
    steamer.comparisonGroups[0].after[0].crop.top = 25599;
    expectRejected(PrivateCatalogSchema, wrongCrop);

    const extraCrop = clone(makePrivateCatalog());
    const first = extraCrop[0] as any;
    first.comparisonGroups[0].after[0].crop = {left: 0, top: 0, width: 10, height: 10};
    expectRejected(PrivateCatalogSchema, extraCrop);
  });
});

describe('tracked catalog contract privacy', () => {
  it('contains no private mapping markers or date-folder path literals', async () => {
    const {readFileSync} = await import(['node', 'fs'].join(':'));
    const trackedSources = [
      new URL('../scripts/catalog-schema.mjs', import.meta.url),
      new URL(import.meta.url),
    ].map((url) => readFileSync(url, 'utf8'));
    const forbiddenTokens = [
      ['source', 'Dir'].join(''),
      ['ROOT', ':'].join(''),
      ['tmall', '_images_'].join(''),
    ];
    const dateFolderPattern = new RegExp(
      String.raw`(?:^|[^0-9])\d{4}_` + ['번', '역'].join('') + String.raw`[/\\]`,
    );

    for (const source of trackedSources) {
      for (const token of forbiddenTokens) expect(source).not.toContain(token);
      expect(dateFolderPattern.test(source)).toBe(false);
    }
  });
});

describe('catalog byte integrity', () => {
  it('accepts exact bytes with a matching SHA-256 digest', () => {
    const bytes = new TextEncoder().encode('abc');
    expect(verifySha256Integrity(
      bytes,
      'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD',
    )).toBe(true);
  });

  it('rejects tampered bytes and malformed expected digests', () => {
    const expected = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    expect(verifySha256Integrity(new TextEncoder().encode('abd'), expected)).toBe(false);
    expect(verifySha256Integrity(new TextEncoder().encode('abc'), 'not-a-digest')).toBe(false);
  });
});

describe('public catalog schema and deterministic copy', () => {
  it('accepts a sanitized public catalog and rejects empty alt text', () => {
    const catalog = makePublicCatalog();
    expect(PublicCatalogSchema.parse(catalog)).toEqual(catalog);
    const invalid = clone(catalog) as any;
    invalid[0].comparisonGroups[0].before[0].alt = '   ';
    expectRejected(PublicCatalogSchema, invalid);
  });

  it('rejects missing and unknown source-variant keys', () => {
    const missing = clone(makePublicCatalog()) as any;
    delete missing[0].comparisonGroups[0].before[0].sources[0].height;
    expectRejected(PublicCatalogSchema, missing);
    const unknown = clone(makePublicCatalog()) as any;
    unknown[0].comparisonGroups[0].before[0].sources[0].unexpected = true;
    expectRejected(PublicCatalogSchema, unknown);
  });

  it('rejects noncanonical copy and source filenames not bound to the work asset', () => {
    const wrongSummary = clone(makePublicCatalog()) as any;
    wrongSummary[0].summary = '임의 홍보 문구';
    expectRejected(PublicCatalogSchema, wrongSummary);

    const wrongImprovements = clone(makePublicCatalog()) as any;
    wrongImprovements[0].improvements = ['임의 개선 문구'];
    expectRejected(PublicCatalogSchema, wrongImprovements);

    const wrongAlt = clone(makePublicCatalog()) as any;
    wrongAlt[0].comparisonGroups[0].after[0].alt = '임의 대체 텍스트';
    expectRejected(PublicCatalogSchema, wrongAlt);

    const wrongSource = clone(makePublicCatalog()) as any;
    wrongSource[0].comparisonGroups[0].before[0].sources[0].src =
      'work/another-work/another-asset-w640.webp';
    expectRejected(PublicCatalogSchema, wrongSource);
  });

  it('uses only the exact approved copy constructors', () => {
    expect(summaryFor({title: '샘플', mode: 'before-after'})).toBe(
      '샘플 상세페이지의 중국어 원문과 한국어 완성본을 함께 확인할 수 있는 작업입니다.',
    );
    expect(summaryFor({title: '샘플', mode: 'localized-only'})).toBe(
      '샘플 상세페이지의 한국어 완성본을 확인할 수 있는 작업입니다.',
    );
    expect(improvementsFor({mode: 'before-after', comparisonGroups: [
      {relationship: 'partial'}, {relationship: 'composite'},
    ]})).toEqual([
      '중국어 원문과 한국어 완성본 비교',
      '부분 대응 구간을 구분해 표시',
      '여러 원본이 이어지는 합성 대응 관계를 표시',
    ]);
    expect(improvementsFor({mode: 'localized-only'})).toEqual([
      '한국어 완성본 대표 구간 구성',
      '모바일에서 확인하기 쉬운 이미지 순서 정리',
    ]);
    expect(altFor({title: '샘플', mode: 'before-after', role: 'before', groupIndex: 1, assetIndex: 1}))
      .toBe('샘플 중국어 원문 비교 2-2');
    expect(altFor({title: '샘플', mode: 'before-after', role: 'after', groupIndex: 1}))
      .toBe('샘플 한국어 완성본 비교 2');
    expect(altFor({title: '샘플', mode: 'localized-only', role: 'after', groupIndex: 1}))
      .toBe('샘플 한국어 완성본 2');
  });
});

describe('private approval evidence schema', () => {
  it('accepts only the exact five-key approval and Appendix A allowlist order', () => {
    expect(ApprovalEvidenceSchema.parse(validApproval())).toEqual(validApproval());
    expect(APPROVED_IDS).toHaveLength(59);
    expect(FEATURED_IDS).toEqual([
      'case-2026-0324-01',
      'case-2026-0713',
      'case-2026-0507-01',
      'case-2026-0621-04',
    ]);
  });

  it('checks both publication dates and their respective case IDs', () => {
    const first = validApproval();
    const next = {...first, approvedAt: '2026-12-29', approvedIds: APPROVED_IDS.slice(38)};
    expect(PublicationBatchesSchema.parse([first, next])).toEqual([first, next]);
    expectRejected(PublicationBatchesSchema, [first]);
    expectRejected(PublicationBatchesSchema, [first, {...next, approvedAt: first.approvedAt}]);
    expectRejected(PublicationBatchesSchema, [first, {...next, paidUse: 'approved'}]);
    expectRejected(PublicationBatchesSchema, [first, {...next, approvedIds: [first.approvedIds[0], ...next.approvedIds.slice(1)]}]);
  });

  it('rejects missing and unknown approval-evidence keys', () => {
    const missing = validApproval() as any;
    delete missing.scope;
    expectRejected(ApprovalEvidenceSchema, missing);
    const unknown = {...validApproval(), unexpected: true};
    expectRejected(ApprovalEvidenceSchema, unknown);
  });

  it('rejects duplicates, omissions, additions, reordering, or changed approval values', () => {
    const mutations = [
      {...validApproval(), approvedIds: [...validApproval().approvedIds, APPROVED_IDS[0]]},
      {...validApproval(), approvedIds: validApproval().approvedIds.slice(0, -1)},
      {...validApproval(), approvedIds: [...validApproval().approvedIds.slice(0, -1), 'case-2099-9999']},
      {...validApproval(), approvedIds: [APPROVED_IDS[1], APPROVED_IDS[0], ...validApproval().approvedIds.slice(2)]},
      {...validApproval(), paidUse: 'approved'},
    ];
    for (const mutation of mutations) expectRejected(ApprovalEvidenceSchema, mutation);
  });
});
