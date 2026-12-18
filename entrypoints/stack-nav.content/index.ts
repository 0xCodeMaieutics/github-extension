import { defineContentScript } from 'wxt/utils/define-content-script';
import { parsePullRequestPage } from '@/lib/file-opener/github';
import { readStackPulls, stackNeighbours, type StackNeighbours, type StackPull } from '@/lib/stack';
import { findStackBadge, pullRequestTab, readBadgePosition, STACK_ARROW_ATTRIBUTE, syncStackArrows } from './arrows';

/** Fresh stacks fetched for PRs reached by in-app navigation, keyed by PR path. */
const fetchedStacks = new Map<string, Promise<StackPull[] | null>>();

/** Reloads the PR page's HTML (same origin, signed in) and reads its embedded stack. */
function fetchStack(path: string): Promise<StackPull[] | null> {
  let pending = fetchedStacks.get(path);
  if (!pending) {
    pending = fetch(path, { credentials: 'same-origin', headers: { Accept: 'text/html' } })
      .then((response) => (response.ok ? response.text() : null))
      .then((html) => (html ? readStackPulls(new DOMParser().parseFromString(html, 'text/html')) : null))
      .catch(() => null);
    fetchedStacks.set(path, pending);
  }
  return pending;
}

function matchesBadge(neighbours: StackNeighbours | null, badge: HTMLElement): boolean {
  if (!neighbours) return false;
  const shown = readBadgePosition(badge);
  return !shown || (shown.position === neighbours.position && shown.size === neighbours.size);
}

/**
 * The page's embedded stack is from the first page load, so after in-app navigation it can be stale or
 * missing; when it disagrees with the badge, fetch the current PR page and use its stack instead.
 */
async function resolveNeighbours(number: number, path: string, badge: HTMLElement): Promise<StackNeighbours | null> {
  const embedded = readStackPulls();
  const fromPage = embedded && stackNeighbours(embedded, number);
  if (matchesBadge(fromPage, badge)) return fromPage;

  const fetched = await fetchStack(path);
  return fetched && stackNeighbours(fetched, number);
}

let generation = 0;

/** Set on the badge once resolved for a PR and badge text, so DOM churn doesn't re-read the page data. */
const RESOLVED_ATTRIBUTE = 'data-gvfo-stack-resolved';
const UNREADABLE_ATTRIBUTE = 'data-gvfo-stack-unreadable';

async function scan(): Promise<void> {
  const badge = findStackBadge();
  const pullRequest = parsePullRequestPage(location.href);
  if (!badge || !pullRequest) return;

  const path = `/${pullRequest.owner}/${pullRequest.name}/pull/${pullRequest.number}`;
  const tab = pullRequestTab(location.pathname);
  const resolvedKey = `${path}${tab}|${badge.textContent?.trim() ?? ''}`;
  if (badge.getAttribute(RESOLVED_ATTRIBUTE) === resolvedKey) {
    // Rebuild only if GitHub re-rendered the header and dropped the arrows; a stack we can't read stays unread.
    const hasArrows = badge.parentElement?.querySelector(`[${STACK_ARROW_ATTRIBUTE}]`);
    if (hasArrows || badge.hasAttribute(UNREADABLE_ATTRIBUTE)) return;
  }

  const run = ++generation;
  const neighbours = await resolveNeighbours(pullRequest.number, path, badge);
  // A newer scan (e.g. after navigating to another PR) owns the badge now.
  if (run !== generation || !badge.isConnected) return;
  syncStackArrows(badge, neighbours, tab);
  badge.setAttribute(RESOLVED_ATTRIBUTE, resolvedKey);
  badge.toggleAttribute(UNREADABLE_ATTRIBUTE, !neighbours);
}

let scanQueued = false;
function queueScan(): void {
  if (scanQueued) return;
  scanQueued = true;
  requestAnimationFrame(() => {
    scanQueued = false;
    void scan();
  });
}

export default defineContentScript({
  // All of github.com, because GitHub navigates to PR pages without a full page load.
  matches: ['https://github.com/*'],
  runAt: 'document_idle',

  main(ctx) {
    const observer = new MutationObserver(queueScan);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    ctx.onInvalidated(() => observer.disconnect());
    ctx.addEventListener(window, 'wxt:locationchange', queueScan);
    queueScan();
  },
});
