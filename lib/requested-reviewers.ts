import { storage } from 'wxt/utils/storage';
import type { PullRequest } from './pull-request';

/** A Reviewer the user sent a Review Request to for one pull request. */
export interface RequestedReviewer {
  /** `owner/repo#number`, lower-cased owner and repo. */
  pullRequest: string;
  reviewerId: string;
  requestedAt: number;
}

/** Oldest entries are dropped beyond this, so the stored list stays small. */
export const MAX_REQUESTED_REVIEWERS = 20;

export const requestedReviewers = storage.defineItem<RequestedReviewer[]>('local:requestedReviewers', {
  fallback: [],
});

export function pullRequestKey(pr: Pick<PullRequest, 'owner' | 'repo' | 'number'>): string {
  return `${pr.owner}/${pr.repo}`.toLowerCase() + `#${pr.number}`;
}

/** Appends the Reviewers as newest (re-requesting moves an entry to the end), keeping the newest `max` entries. */
export function addRequestedReviewers(
  list: RequestedReviewer[],
  pullRequest: string,
  reviewerIds: string[],
  requestedAt: number,
  max = MAX_REQUESTED_REVIEWERS,
): RequestedReviewer[] {
  const ids = new Set(reviewerIds);
  const kept = list.filter((entry) => entry.pullRequest !== pullRequest || !ids.has(entry.reviewerId));
  const added = [...ids].map((reviewerId) => ({ pullRequest, reviewerId, requestedAt }));
  return [...kept, ...added].slice(-max);
}

export function requestedReviewersFor(list: RequestedReviewer[], pullRequest: string): RequestedReviewer[] {
  return list.filter((entry) => entry.pullRequest === pullRequest);
}
