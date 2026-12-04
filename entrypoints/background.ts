import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import type { Envelope, RequestMessage, SendResult } from '@/lib/messaging';
import {
  addRequestedReviewers,
  pullRequestKey,
  requestedReviewers,
  requestedReviewersFor,
} from '@/lib/requested-reviewers';
import { formatReviewRequest, type ReviewRequest } from '@/lib/review-request';
import { defaultChannel, developers, migrateDefaultReviewers, slackToken } from '@/lib/settings';
import { listChannels, listMembers, openDirectMessage, postMessage } from '@/lib/slack';

async function sendReviewRequest(token: string, reviewRequest: ReviewRequest): Promise<SendResult> {
  if (reviewRequest.reviewerIds.length === 0) throw new Error('Pick at least one Reviewer.');
  const text = formatReviewRequest(reviewRequest);
  const { destination } = reviewRequest;

  if (destination.type === 'channel') {
    await postMessage(token, destination.channelId, text);
    return { delivered: 1, failures: [] };
  }

  const results = await Promise.allSettled(
    reviewRequest.reviewerIds.map(async (reviewerId) => {
      const channel = await openDirectMessage(token, reviewerId);
      await postMessage(token, channel, text);
    }),
  );
  const failures = reviewRequest.reviewerIds.flatMap((reviewerId, i) => {
    const result = results[i];
    return result?.status === 'rejected' ? [{ reviewerId, error: String(result.reason?.message ?? result.reason) }] : [];
  });
  return { delivered: results.length - failures.length, failures };
}

async function markRequested(pullRequest: string, reviewerIds: string[]): Promise<void> {
  if (reviewerIds.length === 0) return;
  const list = await requestedReviewers.getValue();
  await requestedReviewers.setValue(addRequestedReviewers(list, pullRequest, reviewerIds, Date.now()));
}

/** Remembers the Reviewers who actually got the Review Request, so the dialog can show them next time. */
async function rememberRequestedReviewers(reviewRequest: ReviewRequest, result: SendResult): Promise<void> {
  const failed = new Set(result.failures.map((f) => f.reviewerId));
  const delivered = reviewRequest.reviewerIds.filter((id) => !failed.has(id));
  await markRequested(pullRequestKey(reviewRequest.pullRequest), delivered);
}

async function handle(message: RequestMessage): Promise<unknown> {
  switch (message.type) {
    case 'getSetup':
      return {
        configured: Boolean(await slackToken.getValue()),
        defaultChannel: await defaultChannel.getValue(),
        developers: await developers.getValue(),
      };
    case 'listChannels':
      return listChannels(await slackToken.getValue());
    case 'listMembers':
      return listMembers(await slackToken.getValue());
    case 'sendReviewRequest': {
      const result = await sendReviewRequest(await slackToken.getValue(), message.reviewRequest);
      await rememberRequestedReviewers(message.reviewRequest, result);
      return result;
    }
    case 'getRequestedReviewers':
      return requestedReviewersFor(await requestedReviewers.getValue(), message.pullRequest);
    case 'markReviewersRequested':
      await markRequested(message.pullRequest, message.reviewerIds);
      return null;
    case 'openSettings':
      await browser.tabs.create({ url: browser.runtime.getURL('/options.html#slack') });
      return null;
  }
}

export default defineBackground(() => {
  browser.action.onClicked.addListener(() => browser.runtime.openOptionsPage());
  browser.runtime.onInstalled.addListener(() => migrateDefaultReviewers());

  browser.runtime.onMessage.addListener((message: RequestMessage, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return;
    handle(message).then(
      (data) => sendResponse({ ok: true, data } satisfies Envelope<unknown>),
      (error) => sendResponse({ ok: false, error: String(error?.message ?? error) } satisfies Envelope<unknown>),
    );
    return true;
  });
});
