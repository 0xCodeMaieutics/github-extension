import type { StackNeighbours, StackPull } from '@/lib/stack';

export const STACK_ARROW_ATTRIBUTE = 'data-gvfo-stack-arrow';
const STYLE_ID = 'gvfo-stack-arrow-style';
/** On the badge's wrapper: the arrows' targets, so a rescan only rebuilds them when the stack or current PR changed. */
const TARGETS_ATTRIBUTE = 'data-gvfo-stack-targets';

const CHEVRON_LEFT =
  'M9.78 12.78a.75.75 0 0 1-1.06 0L4.47 8.53a.75.75 0 0 1 0-1.06l4.25-4.25a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042L6.06 8l3.72 3.72a.75.75 0 0 1 0 1.06Z';
const CHEVRON_RIGHT =
  'M6.22 3.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042L9.94 8 6.22 4.28a.75.75 0 0 1 0-1.06Z';

type Direction = 'previous' | 'next';

/**
 * The PR tab segment of `pathname` (`/changes`, `/files`, `/commits`, `/checks`), or '' on the conversation tab.
 * Deeper segments such as a commit sha belong to the current PR only, so they are dropped.
 */
export function pullRequestTab(pathname: string): string {
  return pathname.match(/\/pull\/\d+(\/[^/]+)/)?.[1] ?? '';
}

/** GitHub's stack badge (`1/3`) in the PR header; clicking it opens the stack popup. */
export function findStackBadge(root: ParentNode = document): HTMLElement | null {
  return root.querySelector<HTMLElement>(
    'button[data-telemetry-action="pull_requests.stack.open_navigation"], button[class*="stackBadge"]',
  );
}

/** Position and size shown on the badge, e.g. `1/3`. */
export function readBadgePosition(badge: HTMLElement): { position: number; size: number } | null {
  const match = badge.textContent?.match(/(\d+)\s*\/\s*(\d+)/);
  return match ? { position: Number(match[1]), size: Number(match[2]) } : null;
}

function installStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
[${STACK_ARROW_ATTRIBUTE}] {
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
  width: 28px; height: 28px; border-radius: 6px;
  color: var(--fgColor-muted, #59636e); text-decoration: none !important;
}
a[${STACK_ARROW_ATTRIBUTE}]:hover { color: var(--fgColor-default, #1f2328); background: var(--control-transparent-bgColor-hover, #818b981a); }
a[${STACK_ARROW_ATTRIBUTE}]:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -2px; }
span[${STACK_ARROW_ATTRIBUTE}] { opacity: 0.35; cursor: default; }`;
  document.head.append(style);
}

function createArrow(
  direction: Direction,
  target: StackPull | null,
  position: number,
  size: number,
  tab: string,
): HTMLElement {
  const label = direction === 'previous' ? 'Previous' : 'Next';
  const arrow = document.createElement(target ? 'a' : 'span');
  arrow.setAttribute(STACK_ARROW_ATTRIBUTE, direction);
  arrow.innerHTML = `<svg aria-hidden="true" focusable="false" viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="${
    direction === 'previous' ? CHEVRON_LEFT : CHEVRON_RIGHT
  }"></path></svg>`;
  if (target && arrow instanceof HTMLAnchorElement) {
    arrow.href = `${target.url}${tab}`;
    arrow.title = `${label} in stack (${position}/${size}): #${target.number} ${target.title}`;
    arrow.setAttribute('aria-label', `${label} pull request in stack: #${target.number} ${target.title}`);
  } else {
    arrow.setAttribute('aria-disabled', 'true');
    arrow.title = direction === 'previous' ? 'Bottom of the stack' : 'Top of the stack';
  }
  return arrow;
}

function keyOf(neighbours: StackNeighbours, tab: string): string {
  return `${neighbours.previous?.url ?? ''}|${neighbours.next?.url ?? ''}|${tab}`;
}

/**
 * Puts previous/next arrows on either side of the stack badge, or removes them when `neighbours` is null.
 * `tab` (see `pullRequestTab`) is appended to the targets so the arrows stay on the same PR tab.
 */
export function syncStackArrows(badge: HTMLElement, neighbours: StackNeighbours | null, tab = ''): void {
  const parent = badge.parentElement;
  if (!parent) return;
  const existing = parent.querySelectorAll(`[${STACK_ARROW_ATTRIBUTE}]`);
  if (!neighbours) {
    existing.forEach((arrow) => arrow.remove());
    return;
  }
  const key = keyOf(neighbours, tab);
  if (existing.length === 2 && parent.getAttribute(TARGETS_ATTRIBUTE) === key) return;

  existing.forEach((arrow) => arrow.remove());
  installStyle();
  parent.setAttribute(TARGETS_ATTRIBUTE, key);
  Object.assign(parent.style, { display: 'inline-flex', alignItems: 'center', gap: '2px' });
  badge.before(createArrow('previous', neighbours.previous, neighbours.position - 1, neighbours.size, tab));
  badge.after(createArrow('next', neighbours.next, neighbours.position + 1, neighbours.size, tab));
}
