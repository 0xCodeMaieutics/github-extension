import { describe, expect, it } from 'vitest';
import { addRequestedReviewers, pullRequestKey, requestedReviewersFor } from '../lib/requested-reviewers';

describe('pullRequestKey', () => {
  it('ignores owner and repo casing', () => {
    expect(pullRequestKey({ owner: 'Acme', repo: 'Web', number: 42 })).toBe('acme/web#42');
  });
});

describe('addRequestedReviewers', () => {
  it('appends Reviewers for a pull request', () => {
    const list = addRequestedReviewers([], 'a/b#1', ['U1', 'U2'], 100);
    expect(list).toEqual([
      { pullRequest: 'a/b#1', reviewerId: 'U1', requestedAt: 100 },
      { pullRequest: 'a/b#1', reviewerId: 'U2', requestedAt: 100 },
    ]);
  });

  it('moves a re-requested Reviewer to the newest position', () => {
    let list = addRequestedReviewers([], 'a/b#1', ['U1', 'U2'], 100);
    list = addRequestedReviewers(list, 'a/b#1', ['U1'], 200);
    expect(list).toEqual([
      { pullRequest: 'a/b#1', reviewerId: 'U2', requestedAt: 100 },
      { pullRequest: 'a/b#1', reviewerId: 'U1', requestedAt: 200 },
    ]);
  });

  it('keeps the same Reviewer separately per pull request', () => {
    let list = addRequestedReviewers([], 'a/b#1', ['U1'], 100);
    list = addRequestedReviewers(list, 'a/b#2', ['U1'], 200);
    expect(requestedReviewersFor(list, 'a/b#1')).toEqual([{ pullRequest: 'a/b#1', reviewerId: 'U1', requestedAt: 100 }]);
    expect(requestedReviewersFor(list, 'a/b#2')).toEqual([{ pullRequest: 'a/b#2', reviewerId: 'U1', requestedAt: 200 }]);
  });

  it('drops the oldest entries beyond the limit of 20', () => {
    let list = addRequestedReviewers([], 'a/b#0', ['U0'], 0);
    for (let i = 1; i <= 20; i++) list = addRequestedReviewers(list, `a/b#${i}`, [`U${i}`], i);
    expect(list).toHaveLength(20);
    expect(list[0]).toEqual({ pullRequest: 'a/b#1', reviewerId: 'U1', requestedAt: 1 });
    expect(list.at(-1)).toEqual({ pullRequest: 'a/b#20', reviewerId: 'U20', requestedAt: 20 });
  });
});
