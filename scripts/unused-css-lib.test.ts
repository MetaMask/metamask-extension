/* eslint-disable no-template-curly-in-string -- fixtures intentionally contain template placeholders as strings */

import {
  buildBaselineKey,
  diffBaseline,
  extractDynamicFragments,
  findBalancedRegionEnd,
  findDynamicReferenceReason,
  parseBaselineKey,
  parseJsonc,
  selectorTokens,
  splitTopLevelSelector,
} from './unused-css-lib';

describe('selectorTokens', () => {
  it('extracts class and id tokens from a selector', () => {
    expect(selectorTokens('.foo .bar__baz#qux')).toStrictEqual([
      'foo',
      'bar__baz',
      'qux',
    ]);
  });

  it('returns an empty array for element selectors', () => {
    expect(selectorTokens('a > span:hover')).toStrictEqual([]);
  });

  it('does not treat escaped pseudo selectors as tokens', () => {
    expect(selectorTokens('.mm-box--sm\\:padding-0')).toStrictEqual([
      'mm-box--sm',
    ]);
  });
});

describe('splitTopLevelSelector', () => {
  it('splits on top-level commas and trims the parts', () => {
    expect(splitTopLevelSelector('.a, .b ,\n.c')).toStrictEqual([
      '.a',
      '.b',
      '.c',
    ]);
  });

  it('keeps commas inside functional pseudo-classes intact', () => {
    expect(
      splitTopLevelSelector(':root:has(.cta-footer, .multichain-page-footer)'),
    ).toStrictEqual([':root:has(.cta-footer, .multichain-page-footer)']);
    expect(
      splitTopLevelSelector(
        '.x:not(.multichain-network-list-item--selected, .multichain-network-list-item--disabled), .y',
      ),
    ).toStrictEqual([
      '.x:not(.multichain-network-list-item--selected, .multichain-network-list-item--disabled)',
      '.y',
    ]);
  });

  it('keeps commas inside attribute selectors intact', () => {
    expect(splitTopLevelSelector('[data-x="a,b"], .c')).toStrictEqual([
      '[data-x="a,b"]',
      '.c',
    ]);
  });

  it('does not split on escaped commas', () => {
    expect(splitTopLevelSelector('.a\\,b, .c')).toStrictEqual(['.a\\,b', '.c']);
  });

  it('drops empty parts', () => {
    expect(splitTopLevelSelector('.a,, .b')).toStrictEqual(['.a', '.b']);
  });
});

describe('extractDynamicFragments', () => {
  it('collects the prefix of a template literal in a className context', () => {
    const fragments = extractDynamicFragments(
      'const cls = <div className={`icon-${name}`} />;',
    );
    expect(fragments.prefix).toContain('icon-');
  });

  it('collects the suffix of a template literal in a className context', () => {
    const fragments = extractDynamicFragments(
      'const cls = <div className={`${classPrefix}-overview__button`} />;',
    );
    expect(fragments.suffix).toContain('-overview__button');
  });

  it('collects fragments from classnames() calls', () => {
    const fragments = extractDynamicFragments(
      "classnames('mm-box', { [`mm-box--${key}`]: enabled });",
    );
    expect(fragments.prefix).toContain('mm-box--');
  });

  it('resolves simple string constants used as classname bases', () => {
    const fragments = extractDynamicFragments(
      [
        "const BASE_CLASS_NAME = 'mm-box';",
        'const generate = (decl: string, value: string) => ({',
        '  [`${BASE_CLASS_NAME}--${decl}-${value}`]: true,',
        '});',
      ].join('\n'),
    );
    expect(fragments.prefix).toContain('mm-box--');
  });

  it('collects fragments from string concatenation in a className context', () => {
    const fragments = extractDynamicFragments(
      "const cls = <div className={'prefix-' + variant} />;",
    );
    expect(fragments.prefix).toContain('prefix-');
  });

  it('ignores template literals without interpolation', () => {
    const fragments = extractDynamicFragments(
      "const cls = <div className={'static-class'} />;",
    );
    expect(fragments.prefix).toStrictEqual([]);
    expect(fragments.suffix).toStrictEqual([]);
  });

  it('does not treat prose in classless templates as fragments', () => {
    const fragments = extractDynamicFragments(
      'const message = `The request for ${user} was received and is being processed now.`;',
    );
    // Words without BEM separators must not become fragments.
    expect(fragments.sub).toStrictEqual([]);
  });

  it('collects BEM-ish segments from template literals anywhere in the file', () => {
    const fragments = extractDynamicFragments(
      'const key = `${someObject.block}__element--${variant}`;',
    );
    expect(fragments.sub).toContain('__element--');
  });

  it('collects fragments from classList calls', () => {
    const fragments = extractDynamicFragments(
      'element.classList.add(`tab-${index}`);',
    );
    expect(fragments.prefix).toContain('tab-');
  });
});

describe('findDynamicReferenceReason', () => {
  const fragments = {
    prefix: ['icon-', 'mm-box--'],
    suffix: ['-overview__button'],
    sub: ['__element--'],
    literals: [],
  };

  it('flags tokens that start with a prefix fragment', () => {
    expect(findDynamicReferenceReason('.icon-arrow-up', fragments)).toContain(
      'icon-',
    );
  });

  it('flags tokens that end with a suffix fragment', () => {
    expect(
      findDynamicReferenceReason('.coin-overview__button', fragments),
    ).toContain('-overview__button');
  });

  it('flags tokens that contain a BEM-ish dynamic segment', () => {
    expect(
      findDynamicReferenceReason('.card__element--open', fragments),
    ).toContain('__element--');
  });

  it('does not flag plain static selectors', () => {
    expect(
      findDynamicReferenceReason('.mm-box--padding-4 .other-class', fragments),
    ).toContain('mm-box--');
    expect(
      findDynamicReferenceReason('.totally-unrelated', fragments),
    ).toBeNull();
  });
});

describe('findBalancedRegionEnd', () => {
  it('finds the end of a balanced brace region', () => {
    const text = 'className={foo({ a: 1 })} trailing';
    expect(findBalancedRegionEnd(text, 10)).toBe(24);
  });

  it('handles strings and templates inside the region', () => {
    const text = 'fn("a}b", `c{d`) { tail';
    expect(findBalancedRegionEnd(text, 2)).toBe(15);
  });

  it('returns -1 for unbalanced regions', () => {
    expect(findBalancedRegionEnd('fn(', 2)).toBe(-1);
  });
});

describe('baseline keys', () => {
  it('round-trips selector and file', () => {
    const key = buildBaselineKey('.foo__bar', 'ui/pages/x/index.scss');
    expect(parseBaselineKey(key)).toStrictEqual({
      selector: '.foo__bar',
      file: 'ui/pages/x/index.scss',
    });
  });
});

describe('diffBaseline', () => {
  it('reports added and stale entries', () => {
    const { added, stale } = diffBaseline(
      ['.a | f.scss', '.b | g.scss'],
      ['.b | g.scss', '.c | h.scss'],
    );
    expect(added).toStrictEqual(['.a | f.scss']);
    expect(stale).toStrictEqual(['.c | h.scss']);
  });

  it('returns empty diffs for identical sets', () => {
    expect(diffBaseline(['.a | f.scss'], ['.a | f.scss'])).toStrictEqual({
      added: [],
      stale: [],
    });
  });
});

describe('parseJsonc', () => {
  it('strips full-line comments and trailing commas', () => {
    const jsonc = `{\n  // a comment\n  "items": [\n    "a",\n    // inline note\n    "b",\n  ],\n}`;
    expect(parseJsonc(jsonc)).toStrictEqual({ items: ['a', 'b'] });
  });
});
