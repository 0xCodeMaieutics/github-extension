/** A pull request in a GitHub pull request stack, as listed in the PR page's embedded React payload. */
export interface StackPull {
  number: number;
  /** Repository-relative path, e.g. `/owner/repo/pull/42`. */
  url: string;
  title: string;
}

export interface StackNeighbours {
  /** 1 is the pull request closest to the base branch, as on GitHub's `1/3` stack badge. */
  position: number;
  size: number;
  /** One step toward the base branch. */
  previous: StackPull | null;
  /** One step toward the top of the stack. */
  next: StackPull | null;
}

function toPull(value: unknown): StackPull | null {
  if (!value || typeof value !== 'object') return null;
  const { number, url, title } = value as Record<string, unknown>;
  if (typeof number !== 'number' || typeof url !== 'string' || !url.startsWith('/')) return null;
  return { number, url, title: typeof title === 'string' ? title : `#${number}` };
}

/** Pulls of a `stack` object (`{ size, pulls: [...] }`), top of the stack first, or null when it isn't one. */
function stackPulls(value: unknown): StackPull[] | null {
  if (!value || typeof value !== 'object') return null;
  const { pulls } = value as Record<string, unknown>;
  if (!Array.isArray(pulls) || pulls.length === 0) return null;
  const parsed = pulls.map(toPull);
  return parsed.every((pull): pull is StackPull => pull !== null) ? parsed : null;
}

/** Depth-first search for a `stack` key holding pulls; GitHub keeps it at `payload.pullRequestsLayoutRoute.stack`. */
function findStack(value: unknown, depth = 0): StackPull[] | null {
  if (!value || typeof value !== 'object' || depth > 8) return null;
  const record = value as Record<string, unknown>;
  const direct = stackPulls(record.stack);
  if (direct) return direct;
  for (const child of Object.values(record)) {
    const found = findStack(child, depth + 1);
    if (found) return found;
  }
  return null;
}

/**
 * Reads the stack the PR page was rendered with from its embedded JSON. GitHub navigates between PRs without a
 * page load, so this may describe the page loaded first, not the current one; check it lists the current PR.
 */
export function readStackPulls(root: ParentNode = document): StackPull[] | null {
  for (const script of root.querySelectorAll('script[type="application/json"]')) {
    const text = script.textContent ?? '';
    if (!text.includes('"pulls"')) continue;
    try {
      const found = findStack(JSON.parse(text));
      if (found) return found;
    } catch {
      // Not JSON we understand; try the next script.
    }
  }
  return null;
}

/** Where `currentNumber` sits in `pulls` (top of the stack first), or null when the stack doesn't list it. */
export function stackNeighbours(pulls: StackPull[], currentNumber: number): StackNeighbours | null {
  const index = pulls.findIndex((pull) => pull.number === currentNumber);
  if (index === -1) return null;
  return {
    position: pulls.length - index,
    size: pulls.length,
    previous: pulls[index + 1] ?? null,
    next: pulls[index - 1] ?? null,
  };
}
