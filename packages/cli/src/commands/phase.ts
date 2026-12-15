import { phaseSchema, type Phase } from '@changebook/format';

import {
  readBundleRecord,
  writeBundleRecord,
  type BundleFolder,
} from '../lib/bundle-folder.js';
import { EXIT, fail, type Context } from '../lib/context.js';

/** The phase a `bundle.json` says: format 1 and a missing phase read as `build`. */
export const phaseOfRecord = (
  record: Readonly<Record<string, unknown>>,
): Phase => (record['phase'] === 'plan' ? 'plan' : 'build');

/**
 * `changebook phase [plan|build]` (add-plan-phase D3): prints the folder's phase, or sets what the next published
 * version is. A format 1 `bundle.json` becomes format 2, the format that has a phase. The server is not contacted.
 */
export const phase = async (
  ctx: Context,
  folder: BundleFolder,
  wanted: string | undefined,
): Promise<void> => {
  const record = await readBundleRecord(folder.dir);
  if (wanted === undefined) {
    ctx.out(`phase: ${phaseOfRecord(record)}`);
    return;
  }
  const parsed = phaseSchema.safeParse(wanted);
  if (!parsed.success)
    return fail(EXIT.usage, `${wanted} is no phase (plan or build)`);
  await writeBundleRecord(folder.dir, {
    ...record,
    ...(record['format'] === 1 ? { format: 2 } : {}),
    phase: parsed.data,
  });
  ctx.out(
    `phase: ${parsed.data} (the next publish is a ${parsed.data} version)`,
  );
};
