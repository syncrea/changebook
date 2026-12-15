import { TestBed } from '@angular/core/testing';
import type { BundleSummary } from '@changebook/format/contract';

import { filtersOf, paramsOf, repoNames, sortChanges } from './change-list';
import { ChangeListStore } from './change-list.store';
import { MOCK_SERVER, provideMockApi } from './mock/mock-api';
import { versionOf } from './mock/mock-data';

const summary = (
  id: string,
  status: BundleSummary['status'],
  updatedAt: string,
  repo = 'hello',
): BundleSummary => ({
  id,
  title: id,
  summary: '',
  repo: { name: repo },
  status,
  latestVersion: 1,
  author: 'claude',
  createdAt: updatedAt,
  updatedAt,
  openThreads: 0,
});

describe('the list filters', () => {
  it('reads the URL, falls back to open for an unknown status, and writes defaults as nothing', () => {
    const filters = filtersOf({
      status: 'approved',
      repo: 'origami',
      q: ' rate ',
    });
    expect(filters).toEqual({ status: 'approved', repo: 'origami', q: 'rate' });
    expect(paramsOf(filters)).toEqual({
      status: 'approved',
      repo: 'origami',
      q: 'rate',
    });
    expect(filtersOf({ status: 'whatever' }).status).toBe('open');
    expect(paramsOf(filtersOf({}))).toEqual({
      status: null,
      repo: null,
      q: null,
    });
  });

  it('puts open changes first, then the newest update', () => {
    const sorted = sortChanges([
      summary('merged-new', 'merged', '2026-12-14T12:00:00Z'),
      summary('review-old', 'in-review', '2026-12-01T12:00:00Z'),
      summary('draft-new', 'draft', '2026-12-13T12:00:00Z'),
    ]);
    expect(sorted.map((s) => s.id)).toEqual([
      'draft-new',
      'review-old',
      'merged-new',
    ]);
  });

  it('keeps the picked repo among the choices when nothing of it is left', () => {
    expect(
      repoNames(
        [summary('a', 'draft', '2026-12-01T00:00:00Z', 'zeta')],
        'alpha',
      ),
    ).toEqual(['alpha', 'zeta']);
  });
});

describe('the list store', () => {
  const setUp = () => {
    TestBed.configureTestingModule({
      providers: [ChangeListStore, ...provideMockApi({ signedIn: true })],
    });
    return {
      store: TestBed.inject(ChangeListStore),
      server: TestBed.inject(MOCK_SERVER),
    };
  };

  it('filters by status and repo on the server', async () => {
    const { store } = setUp();
    await store.load({ status: 'approved', repo: 'parcel-api', q: '' });
    expect(store.changes().map((c) => c.id)).toEqual(['retry-webhooks']);
  });

  it('shows a change an agent publishes while the list is open, without a reload', async () => {
    const { store, server } = setUp();
    await store.load({ status: 'open', repo: '', q: '' });
    TestBed.inject(ChangeListStore); // the store lives
    await Promise.resolve();
    server.changes.push({
      id: 'brand-new',
      status: 'in-review',
      updatedAt: '2026-12-14T23:00:00Z',
      versions: [
        versionOf('hello-bundle', { id: 'brand-new', title: 'Brand new' }),
      ],
      threads: [],
      reviews: [],
    });
    server.emit({ type: 'bundle-created', id: 'brand-new' });
    await vi.waitFor(() => expect(store.changes()[0]?.id).toBe('brand-new'));
  });
});
