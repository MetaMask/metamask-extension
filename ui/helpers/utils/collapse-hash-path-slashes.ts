// TODO: Remove this helper and its call in `ui/pages/index.tsx` when React
// Router is upgraded: https://github.com/MetaMask/metamask-extension/issues/48467
/**
 * Collapses slash runs in the hash path. Call it before the hash router reads
 * the location: React Router 6 matches a slash run in quadratic time
 * (GHSA-x8j4-g9rr-8j87), and no route contains `//`.
 */
export function collapseHashPathSlashes(): void {
  const location = window.location.hash.slice(1);
  const pathEnd = location.search(/[?#]/u);
  const path = pathEnd === -1 ? location : location.slice(0, pathEnd);

  if (!path.includes('//')) {
    return;
  }

  const rest = location.slice(path.length);
  window.history.replaceState(
    window.history.state,
    '',
    `#${path.replace(/\/{2,}/gu, '/')}${rest}`,
  );
}
