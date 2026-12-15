import { designShortAnchor, slug, uniqueSlugs } from './slug.js';

describe('slug', () => {
  it.each([
    ['Größe & Grenzen prüfen', 'grosse-grenzen-prufen'],
    ['  Log in with a passkey!  ', 'log-in-with-a-passkey'],
    ['Crème brûlée — ½ price', 'creme-brulee-1-2-price'],
    ['???', 'section'],
    ['', 'section'],
  ])('%j becomes %j', (text, expected) => {
    expect(slug(text)).toBe(expected);
  });

  it('numbers equal slugs in document order and keeps reserved ones taken', () => {
    const next = uniqueSlugs(['intro']);
    expect(['Tests', 'Tests', 'Intro', 'tests'].map(next)).toEqual([
      'tests',
      'tests-2',
      'intro-2',
      'tests-3',
    ]);
  });

  it.each([
    ['D3 Our own tar', 'd3'],
    ['D12 Versions', 'd12'],
    ['Decisions', undefined],
    ['D3a something', undefined],
  ])('the design heading %j has the short anchor %j', (heading, anchor) => {
    expect(designShortAnchor(heading)).toBe(anchor);
  });
});
