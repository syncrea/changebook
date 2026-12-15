import { planVersionOf, versionOf } from './mock/mock-data';
import { SHOUT_PLAN } from './mock/plan-bundles';
import {
  backlinkRowsOf,
  homeTabOf,
  isContextReference,
  paneHeadingOf,
  tabOf,
} from './references';

const index = versionOf('hello-bundle-v2').index;

describe('references in the change view', () => {
  it('reads the tab of the URL, the walkthrough for anything else', () => {
    expect(tabOf('spec')).toBe('spec');
    expect(tabOf('nonsense')).toBe('walkthrough');
    expect(tabOf(null)).toBe('walkthrough');
  });

  it.each([
    ['patch', 'changes'],
    ['code', 'changes'],
    ['spec', 'spec'],
    ['openspec', 'spec'],
    ['walk', 'walkthrough'],
    ['asset', 'walkthrough'],
  ] as const)('opens a %s reference in its tab %s', (kind, tab) => {
    expect(homeTabOf(kind)).toBe(tab);
  });

  it('heads the pane with the path and the lines, or says the target is not in this version', () => {
    expect(paneHeadingOf(index, 'patch:src/greet.ts#L4-L8')).toEqual({
      kind: 'patch',
      title: 'src/greet.ts',
      subtitle: 'Lines 4–8 · new side',
      found: true,
    });
    const missing = paneHeadingOf(index, 'patch:src/gone.ts#L1');
    expect(missing?.found).toBe(false);
    expect(paneHeadingOf(index, 'not a reference')).toBeUndefined();
  });

  it('heads a file the change does not touch as unchanged, on whichever side its lines are named', () => {
    const plan = planVersionOf(SHOUT_PLAN).index;
    expect(paneHeadingOf(plan, 'code:src/greet.ts#L4-L8')).toEqual({
      kind: 'code',
      title: 'src/greet.ts',
      subtitle: 'Lines 4–8 · unchanged',
      found: true,
    });
    expect(paneHeadingOf(plan, 'code:src/greet.ts#old-L1')?.subtitle).toBe(
      'Line 1 · unchanged',
    );
    expect(paneHeadingOf(plan, 'code:src/greet.ts')?.subtitle).toBe(
      'The whole file · unchanged',
    );
    expect(
      isContextReference(plan, { kind: 'code', path: 'src/greet.ts' }),
    ).toBe(true);
    expect(
      isContextReference(index, { kind: 'code', path: 'src/greet.ts' }),
    ).toBe(false);
  });

  it('lists the places that refer to lines, with their labels', () => {
    const rows = backlinkRowsOf(index, 'patch:src/greet.ts#L4-L8');
    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.every(
        (row) => row.place.startsWith('walk:') && row.where !== row.place,
      ),
    ).toBe(true);
    expect(rows.some((row) => row.kind === 'node')).toBe(true);
  });
});
