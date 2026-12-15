import { findingSchema, type Finding } from './finding.js';
import { phaseOf, readBundleJson } from './bundle.js';
import { loadExample, text } from '../testing/examples.js';

const example = (): Record<string, unknown> =>
  JSON.parse(text(loadExample('hello-bundle'), 'bundle.json')) as Record<
    string,
    unknown
  >;
const read = (json: Record<string, unknown>) =>
  readBundleJson(JSON.stringify(json));

describe('readBundleJson', () => {
  it('reads the example', () => {
    expect(read(example()).ok).toBe(true);
  });

  it('names an unknown field', () => {
    const result = read({ ...example(), titel: 'x' });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'schema', fields: ['titel'] },
    });
  });

  it('asks for a note from version 2 on', () => {
    const result = read({ ...example(), version: 2 });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'schema', fields: ['versionNote'] },
    });
  });

  it('reads a format 1 bundle as a build', () => {
    const result = read(example());
    expect(result.ok && phaseOf(result.value)).toBe('build');
  });

  it('reads a plan of format 2', () => {
    const result = read({ ...example(), format: 2, phase: 'plan' });
    expect(result.ok && phaseOf(result.value)).toBe('plan');
  });

  it.each([
    ['without a phase', { format: 2 }, 'phase'],
    ['with an unknown phase', { format: 2, phase: 'review' }, 'phase'],
    ['of format 1 with a phase', { phase: 'plan' }, 'phase'],
  ])('refuses a bundle.json %s', (_, change, field) => {
    const result = read({ ...example(), ...change });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'schema', fields: [field] },
    });
  });

  it('refuses a newer format before looking at anything else', () => {
    const result = read({ format: 3, whatever: true });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'unknown-format' },
    });
  });

  it.each([
    ['an id with capitals', { id: 'Hello' }, 'id'],
    ['a short commit', { base: 'abc' }, 'base'],
    ['an unknown status', { status: 'merged' }, 'status'],
    [
      'a rename without old path',
      {
        files: [
          {
            path: 'a',
            change: 'renamed',
            additions: 0,
            deletions: 0,
            binary: false,
            before: true,
            after: true,
          },
        ],
      },
      'files.0.oldPath',
    ],
    [
      'a text file omitted as binary',
      {
        files: [
          {
            path: 'a',
            change: 'modified',
            additions: 0,
            deletions: 0,
            binary: false,
            before: false,
            after: false,
            omitted: 'binary',
          },
        ],
      },
      'files.0.omitted',
    ],
  ])('refuses %s', (_, change, field) => {
    const result = read({ ...example(), ...change });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.fields).toContain(field);
  });

  it('answers a schema error for text that is not JSON', () => {
    expect(readBundleJson('{')).toMatchObject({
      ok: false,
      error: { code: 'schema' },
    });
  });
});

describe('findingSchema', () => {
  it('round-trips a finding through JSON', () => {
    const finding: Finding = {
      severity: 'error',
      code: 'unresolved-reference',
      message: 'spec:auth#log-in: no requirement',
      file: 'walkthrough.md',
      line: 14,
      details: { suggestions: ['log-in-with-a-passkey'] },
    };
    expect(findingSchema.parse(JSON.parse(JSON.stringify(finding)))).toEqual(
      finding,
    );
  });
});
