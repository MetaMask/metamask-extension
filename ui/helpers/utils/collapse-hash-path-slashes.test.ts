import { it as jestIt } from '@jest/globals';
import { createHashRouter } from 'react-router-dom';
import { collapseHashPathSlashes } from './collapse-hash-path-slashes';

describe('collapseHashPathSlashes', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '#');
  });

  jestIt.each([
    ['#/settings//privacy', '#/settings/privacy'],
    ['#//x', '#/x'],
    ['#/x///y?url=https://example.com//a', '#/x/y?url=https://example.com//a'],
    ['#/x//y#//section', '#/x/y#//section'],
  ])('rewrites %s to %s', (hash, expected) => {
    window.history.replaceState(null, '', hash);

    collapseHashPathSlashes();

    expect(window.location.hash).toBe(expected);
  });

  jestIt.each(['', '#/', '#/settings/privacy?url=https://example.com//a'])(
    'leaves %p unchanged',
    (hash) => {
      window.history.replaceState(null, '', hash || '#');
      const replaceState = jest.spyOn(window.history, 'replaceState');

      collapseHashPathSlashes();

      expect(replaceState).not.toHaveBeenCalled();
      replaceState.mockRestore();
    },
  );

  it('collapses a long run of slashes, which stalls React Router matching', () => {
    window.history.replaceState(null, '', `#/x${'/'.repeat(40_000)}y`);

    collapseHashPathSlashes();

    expect(window.location.hash).toBe('#/x/y');
  });

  it('hands a hash router created afterwards the collapsed path', () => {
    window.history.replaceState(null, '', `#/x${'/'.repeat(40_000)}y`);

    collapseHashPathSlashes();
    const router = createHashRouter([
      { path: '/settings/*', element: null },
      { path: '*', element: null },
    ]);

    expect(router.state.location.pathname).toBe('/x/y');
    router.dispose();
  });
});
