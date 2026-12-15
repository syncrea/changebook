import { checkBundle } from '../checks/check.js';
import { indexBundle } from '../index/build.js';
import { largeBundle, largeBundlePath } from './build-bundle.js';

describe('a large change stays small (bundle-references)', () => {
  it('stores a skeleton of 2 000 files under a tenth of changes.patch', () => {
    const files = largeBundle({ files: 2000, lines: 100 });
    const { index, parts } = indexBundle(files);
    const patch = files.get('changes.patch')?.length ?? 0;
    const stored = new TextEncoder().encode(JSON.stringify(index)).length;
    expect(index.files).toHaveLength(2000);
    expect(stored).toBeLessThan(patch / 10);
    expect(parts(largeBundlePath(1999))?.contents?.new).toContain(
      "compute(75, 'module 1999')",
    );
    expect(checkBundle(files, { index }).map((f) => f.code)).toEqual([
      'unreferenced-files',
    ]);
  });
});
