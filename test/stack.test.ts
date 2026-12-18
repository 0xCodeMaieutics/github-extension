import { beforeEach, describe, expect, it } from 'vitest';
import { findStackBadge, pullRequestTab, readBadgePosition, STACK_ARROW_ATTRIBUTE, syncStackArrows } from '../entrypoints/stack-nav.content/arrows';
import { readStackPulls, stackNeighbours, type StackPull } from '../lib/stack';

const pull = (number: number, title = `PR ${number}`) => ({
  isUnstackable: true,
  title,
  titleHtml: title,
  number,
  state: 'OPEN',
  url: `/acme/web/pull/${number}`,
  headBranch: `branch-${number}`,
});

/** Shape of GitHub's embedded React payload on a PR page, trimmed to what matters. */
function embeddedPayload(pulls: unknown[]): string {
  const data = {
    payload: {
      pullRequestsLayoutRoute: {
        featureStates: { pullRequestStacks: 'ENABLED' },
        stack: { id: 1, baseBranch: 'dev', number: 9, position: 2, size: pulls.length, pulls },
      },
    },
    appPayload: { enabled_features: { pull_request_stacks: true } },
  };
  return `<script type="application/json" data-target="react-app.embeddedData">${JSON.stringify(data)}</script>`;
}

// Top of the stack first, as GitHub lists them.
const STACK: StackPull[] = [
  { number: 3, url: '/acme/web/pull/3', title: 'PR 3' },
  { number: 2, url: '/acme/web/pull/2', title: 'PR 2' },
  { number: 1, url: '/acme/web/pull/1', title: 'PR 1' },
];

const BADGE = `<div class="stackState__Zul051"><button data-component="Button" type="button"
  data-telemetry-action="pull_requests.stack.open_navigation" class="stackBadge__CXihl8">
  <span data-component="text">2/3</span></button></div>`;

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('readStackPulls', () => {
  it('reads the stack from the embedded payload, top first', () => {
    document.body.innerHTML = `<script type="application/json">{"other":true}</script>${embeddedPayload([pull(3), pull(2), pull(1)])}`;
    expect(readStackPulls()).toEqual(STACK);
  });

  it('returns null when the PR is not in a stack', () => {
    document.body.innerHTML = `<script type="application/json">{"payload":{"pullRequestsLayoutRoute":{"stack":null}}}</script>`;
    expect(readStackPulls()).toBeNull();
  });

  it('ignores a stack whose entries lack a number or url', () => {
    document.body.innerHTML = embeddedPayload([pull(2), { title: 'broken' }]);
    expect(readStackPulls()).toBeNull();
  });

  it('reads a parsed document, as fetched after in-app navigation', () => {
    const fetched = new DOMParser().parseFromString(`<html><body>${embeddedPayload([pull(2), pull(1)])}</body></html>`, 'text/html');
    expect(readStackPulls(fetched)?.map((p) => p.number)).toEqual([2, 1]);
  });
});

describe('stackNeighbours', () => {
  it('points previous toward the base and next toward the top', () => {
    expect(stackNeighbours(STACK, 2)).toEqual({ position: 2, size: 3, previous: STACK[2], next: STACK[0] });
  });

  it('has no previous at the bottom and no next at the top', () => {
    expect(stackNeighbours(STACK, 1)).toMatchObject({ position: 1, previous: null, next: STACK[1] });
    expect(stackNeighbours(STACK, 3)).toMatchObject({ position: 3, previous: STACK[1], next: null });
  });

  it('returns null when the stack does not list the current PR (stale payload)', () => {
    expect(stackNeighbours(STACK, 42)).toBeNull();
  });
});

describe('syncStackArrows', () => {
  it('reads the badge position', () => {
    document.body.innerHTML = BADGE;
    expect(readBadgePosition(findStackBadge()!)).toEqual({ position: 2, size: 3 });
  });

  it('puts links on either side of the badge', () => {
    document.body.innerHTML = BADGE;
    const badge = findStackBadge()!;
    syncStackArrows(badge, stackNeighbours(STACK, 2));

    const previous = badge.previousElementSibling as HTMLAnchorElement;
    const next = badge.nextElementSibling as HTMLAnchorElement;
    expect(previous.getAttribute(STACK_ARROW_ATTRIBUTE)).toBe('previous');
    expect(previous.getAttribute('href')).toBe('/acme/web/pull/1');
    expect(next.getAttribute(STACK_ARROW_ATTRIBUTE)).toBe('next');
    expect(next.getAttribute('href')).toBe('/acme/web/pull/3');
  });

  it('keeps the current PR tab in the links', () => {
    document.body.innerHTML = BADGE;
    const badge = findStackBadge()!;
    syncStackArrows(badge, stackNeighbours(STACK, 2), '/changes');
    expect(badge.previousElementSibling?.getAttribute('href')).toBe('/acme/web/pull/1/changes');
    expect(badge.nextElementSibling?.getAttribute('href')).toBe('/acme/web/pull/3/changes');

    syncStackArrows(badge, stackNeighbours(STACK, 2), '/commits');
    expect(badge.previousElementSibling?.getAttribute('href')).toBe('/acme/web/pull/1/commits');
  });

  it('reads the PR tab from the path, dropping deeper segments', () => {
    expect(pullRequestTab('/acme/web/pull/3')).toBe('');
    expect(pullRequestTab('/acme/web/pull/3/')).toBe('');
    expect(pullRequestTab('/acme/web/pull/3/changes')).toBe('/changes');
    expect(pullRequestTab('/acme/web/pull/3/files')).toBe('/files');
    expect(pullRequestTab('/acme/web/pull/3/commits/abc123')).toBe('/commits');
  });

  it('disables the arrow past either end', () => {
    document.body.innerHTML = BADGE;
    const badge = findStackBadge()!;
    syncStackArrows(badge, stackNeighbours(STACK, 1));

    const previous = badge.previousElementSibling!;
    expect(previous.tagName).toBe('SPAN');
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    expect(badge.nextElementSibling?.getAttribute('href')).toBe('/acme/web/pull/2');
  });

  it('keeps the same arrows when nothing changed and swaps them when the PR changed', () => {
    document.body.innerHTML = BADGE;
    const badge = findStackBadge()!;
    syncStackArrows(badge, stackNeighbours(STACK, 2));
    const first = badge.previousElementSibling;
    syncStackArrows(badge, stackNeighbours(STACK, 2));
    expect(badge.previousElementSibling).toBe(first);

    syncStackArrows(badge, stackNeighbours(STACK, 3));
    expect(badge.parentElement!.querySelectorAll(`[${STACK_ARROW_ATTRIBUTE}]`)).toHaveLength(2);
    expect(badge.previousElementSibling?.getAttribute('href')).toBe('/acme/web/pull/2');
  });

  it('removes the arrows when the stack is unknown', () => {
    document.body.innerHTML = BADGE;
    const badge = findStackBadge()!;
    syncStackArrows(badge, stackNeighbours(STACK, 2));
    syncStackArrows(badge, null);
    expect(document.querySelectorAll(`[${STACK_ARROW_ATTRIBUTE}]`)).toHaveLength(0);
  });
});
