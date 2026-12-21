import { lastReviewedBefore } from './reviewed.store';

describe('lastReviewedBefore', () => {
  it('is the highest reviewed version under the one shown, not simply the one before', () => {
    const reviews = [{ version: 1 }, { version: 2 }, { version: 2 }];
    expect(lastReviewedBefore(reviews, 4)).toBe(2);
    expect(lastReviewedBefore(reviews, 2)).toBe(1);
    expect(lastReviewedBefore(reviews, 1)).toBeNull();
    expect(lastReviewedBefore([], 3)).toBeNull();
  });
});
