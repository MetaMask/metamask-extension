const path = require('node:path');
const { defineConfig, globalIgnores } = require('eslint/config');
const { includeIgnoreFile } = require('@eslint/config-helpers');
const eslintConfig = require('@metamask/eslint-config').default;
const typescriptConfig = require('@metamask/eslint-config-typescript').default;
const mochaConfig = require('@metamask/eslint-config-mocha').default;
const jestConfig = require('@metamask/eslint-config-jest').default;
const babelParser = require('@babel/eslint-parser');
const reactPackageJson = require('react/package.json');
const reactPlugin = require('eslint-plugin-react');
const reactHooksPlugin = require('eslint-plugin-react-hooks');
const storybookPlugin = require('eslint-plugin-storybook');
const tailwindCssPlugin = require('eslint-plugin-tailwindcss');
const pageObjectMemberOrderRule = require('./development/eslint-rules/page-object-member-order');
const designSystemPlugin = require('./development/eslint-rules/design-system-plugin');
const {
  architecturalZones,
  buildSystemZones,
} = require('./development/eslint-restricted-paths-zones');
const baseConfig = require('./.eslintrc.base');
const babelConfig = require('./.eslintrc.babel');
const nodeConfigs = require('./.eslintrc.node');
const typescriptCompatConfig = require('./.eslintrc.typescript-compat');

const reactVersion = reactPackageJson.version;
const gitignorePath = path.resolve(__dirname, '.gitignore');

/**
 * Spacing sits on the 4px grid (Design Brain SP-S5). Selectors match on the
 * literal's source text: a number is a multiple of 4 when its last two digits
 * are, so OFF_GRID_NUMBER needs no arithmetic. Arbitrary class values only
 * count when they start with a digit, so calc(), var() and interpolated
 * values are not flagged.
 *
 * `design-system/spacing-grid` is core `no-restricted-syntax` re-exported
 * under the design-system plugin, so its selectors do not replace the
 * `no-restricted-syntax` configs that other blocks set on the same files (the
 * TypeScript block and the confirmations override both set it).
 */
const SPACING_KEY =
  '/^(margin|padding)(Top|Right|Bottom|Left|Horizontal|Vertical|Start|End|(Inline|Block)(Start|End)?)?$|^(row|column)?[Gg]ap$/';
const OFF_GRID_NUMBER =
  '/^(?!(\\d*[02468][048]|\\d*[13579][26]|[048])$)\\d+(\\.\\d+)?$/';
const OFF_GRID_PX_STRING =
  '/(?<![\\w.])(?!-?(?:\\d*[02468][048]|\\d*[13579][26]|[048])(?:\\.0+)?px)-?\\d+(?:\\.\\d+)?px/';
const ARBITRARY_SPACING_CLASS =
  '/(^|[\\s:!])-?((m|p)[trblxyse]?|gap(-[xy])?|space(-[xy])?)-\\[-?\\d/';
const CLASS_HELPER = '/^(twMerge|classnames|clsx|classNames)$/';
const OFF_GRID_MESSAGE =
  'Spacing is off the 4px grid. Use a Tailwind spacing class (p-4 = 16px, p-0.5 = 2px), or a multiple of 4. A 2px half-step or optical offset needs an eslint-disable comment that says why.';
const ARBITRARY_SPACING_MESSAGE =
  'Arbitrary spacing values like p-[15px] skip the 4px grid. Use a Tailwind spacing class (p-4 = 16px, p-0.5 = 2px). An optical offset needs an eslint-disable comment that says why.';
const spacingGridSelectors = [
  // Off-grid px numbers on spacing keys, inside inline `style` objects.
  // Box-prop objects such as `labelProps={{ marginBottom: 1 }}` use the
  // design-system scale (1 = 4px) and are not flagged.
  {
    selector: `JSXAttribute[name.name='style'] Property[key.name=${SPACING_KEY}] > Literal[raw=${OFF_GRID_NUMBER}]`,
    message: OFF_GRID_MESSAGE,
  },
  {
    selector: `JSXAttribute[name.name='style'] Property[key.name=${SPACING_KEY}] > UnaryExpression > Literal[raw=${OFF_GRID_NUMBER}]`,
    message: OFF_GRID_MESSAGE,
  },
  // Ternary branches, including nested ones, e.g. `style={{ paddingTop:
  // expanded ? 22 : 0 }}`. `:not(.test)` skips the condition, so a number in
  // `count > 3 ? 8 : 0` is not flagged.
  {
    selector: `JSXAttribute[name.name='style'] Property[key.name=${SPACING_KEY}] ConditionalExpression > Literal[raw=${OFF_GRID_NUMBER}]:not(.test)`,
    message: OFF_GRID_MESSAGE,
  },
  {
    selector: `JSXAttribute[name.name='style'] Property[key.name=${SPACING_KEY}] ConditionalExpression > UnaryExpression:not(.test) > Literal[raw=${OFF_GRID_NUMBER}]`,
    message: OFF_GRID_MESSAGE,
  },
  // Off-grid px tokens in string values, e.g. `style={{ margin: '1px 4px' }}`.
  {
    selector: `JSXAttribute[name.name='style'] Property[key.name=${SPACING_KEY}] > Literal[value=${OFF_GRID_PX_STRING}]`,
    message: OFF_GRID_MESSAGE,
  },
  {
    selector: `JSXAttribute[name.name='style'] Property[key.name=${SPACING_KEY}] ConditionalExpression > Literal[value=${OFF_GRID_PX_STRING}]:not(.test)`,
    message: OFF_GRID_MESSAGE,
  },
  // Arbitrary Tailwind spacing classes in className strings. The `:not` keeps
  // the call helpers below from double-reporting the same string.
  {
    selector: `JSXAttribute[name.name='className'] Literal[value=${ARBITRARY_SPACING_CLASS}]:not(CallExpression[callee.name=${CLASS_HELPER}] Literal)`,
    message: ARBITRARY_SPACING_MESSAGE,
  },
  {
    selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=${ARBITRARY_SPACING_CLASS}]:not(CallExpression[callee.name=${CLASS_HELPER}] TemplateElement)`,
    message: ARBITRARY_SPACING_MESSAGE,
  },
  // ...and in arguments to twMerge, classnames and clsx. Descendant matching
  // covers ternary branches, nested calls and classnames object keys.
  {
    selector: `CallExpression[callee.name=${CLASS_HELPER}] Literal[value=${ARBITRARY_SPACING_CLASS}]`,
    message: ARBITRARY_SPACING_MESSAGE,
  },
  {
    selector: `CallExpression[callee.name=${CLASS_HELPER}] TemplateElement[value.raw=${ARBITRARY_SPACING_CLASS}]`,
    message: ARBITRARY_SPACING_MESSAGE,
  },
];

module.exports = defineConfig([
  includeIgnoreFile(gitignorePath),
  globalIgnores([
    // vendored code
    '.yarn/**/*',
    'app/vendor/**',
    'development/chromereload.js',
    'test/e2e/send-eth-with-private-key-test/**/*',
    // snapshots
    '**/__snapshots__/**/*',
  ]),
  {
    languageOptions: {
      // eslint's parser, esprima, is not compatible with ESM, so use the babel parser instead
      parser: babelParser,
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
  },

  /**
   * == Modules ==
   *
   * The first three sections here, which cover module syntax, are mutually
   * exclusive: the set of files covered between them may NOT overlap. This is
   * because we do not allow a file to use two different styles for specifying
   * imports and exports (however theoretically possible it may be).
   */
  {
    /**
     * Modules (CommonJS module syntax)
     *
     * This is code that uses `require()` and `module.exports` to import and
     * export other modules.
     */
    files: [
      '.eslintrc.js',
      '.eslintrc.*.js',
      '.mocharc.js',
      '*.config.js',
      'development/**/*.js',
      'test/e2e/**/*.js',
      'test/helpers/*.js',
      'test/run-unit-tests.js',
    ],
    extends: [
      eslintConfig,
      baseConfig,
      nodeConfigs,
      babelConfig,
      typescriptCompatConfig,
    ],
    settings: {
      'import-x/resolver': {
        // When determining the location of a `require()` call, use Node's
        // resolution algorithm, then fall back to TypeScript's. This allows
        // TypeScript files (which Node's algorithm doesn't recognize) to be
        // imported from JavaScript files, while also preventing issues when
        // using packages like `prop-types` (where we would otherwise get "No
        // default export found in imported module 'prop-types'" from
        // TypeScript because imports work differently there).
        node: {},
        typescript: {
          // Always try to resolve types under `<root>/@types` directory even
          // it doesn't contain any source code, like `@types/unist`
          alwaysTryTypes: true,
        },
      },
    },
  },
  /**
   * Modules (ES module syntax)
   *
   * This is code that explicitly uses `import`/`export` instead of
   * `require`/`module.exports`.
   */
  {
    files: [
      'app/**/*.js',
      'shared/**/*.js',
      'ui/**/*.js',
      '**/*.test.js',
      'test/lib/**/*.js',
      'test/mocks/**/*.js',
      'test/jest/**/*.js',
      'test/stub/**/*.js',
      'test/unit-global/**/*.js',
    ],
    extends: [
      eslintConfig,
      baseConfig,
      nodeConfigs,
      babelConfig,
      typescriptCompatConfig,
    ],
    languageOptions: {
      sourceType: 'module',
    },
    settings: {
      'import-x/resolver': {
        // When determining the location of an `import`, use Node's resolution
        // algorithm, then fall back to TypeScript's. This allows TypeScript
        // files (which Node's algorithm doesn't recognize) to be imported
        // from JavaScript files, while also preventing issues when using
        // packages like `prop-types` (where we would otherwise get "No
        // default export found in imported module 'prop-types'" from
        // TypeScript because imports work differently there).
        node: {},
        typescript: {
          // Always try to resolve types under `<root>/@types` directory even
          // it doesn't contain any source code, like `@types/unist`
          alwaysTryTypes: true,
        },
      },
    },
  },
  /**
   * TypeScript files
   */
  {
    files: ['**/*.{cts,mts,ts,tsx}'],
    ignores: [
      // Stories currently excluded from tsconfig due to type errors.
      // Ignore TypeScript lint rules for these until types are fixed.
      '**/*.stories.tsx',
      '**/*.stories.ts',
    ],
    languageOptions: {
      parserOptions: {
        // https://github.com/typescript-eslint/typescript-eslint/issues/251#issuecomment-463943250
        tsconfigRootDir: __dirname,
      },
    },
    extends: [
      eslintConfig,
      baseConfig,
      typescriptConfig,
      typescriptCompatConfig,
    ],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // this rule is new, but we didn't use it before, so it's off now
      '@typescript-eslint/no-duplicate-enum-values': 'off',
      '@typescript-eslint/no-shadow': [
        'error',
        {
          builtinGlobals: true,
          allow: [
            'ErrorOptions',
            'Text',
            'Screen',
            'KeyboardEvent',
            'Lock',
            'Navigation',
            'navigator',
            'Notification',
            'CSS',
            'Props',
          ],
        },
      ],
      // `no-parameter-properties` was removed in favor of `parameter-properties`
      // Yeah, they have opposite names but do the same thing?!
      '@typescript-eslint/no-parameter-properties': 'off',
      '@typescript-eslint/parameter-properties': 'error',
      // Turn these off, as it's recommended by typescript-eslint.
      // See: <https://typescript-eslint.io/docs/linting/troubleshooting#eslint-plugin-import>
      'import-x/named': 'off',
      'import-x/namespace': 'off',
      'import-x/default': 'off',
      'import-x/no-named-as-default-member': 'off',
      // Set to ban interfaces due to their incompatibility with Record<string, unknown>.
      // See: <https://github.com/Microsoft/TypeScript/issues/15300#issuecomment-702872440>
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      // This rule temporarily applies the latest `@typescript-eslint/naming-convention` config found in `@metamask/eslint-config`.
      // TODO: Remove once `@metamask/eslint-config` is updated to `^14.0.0`.
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'default',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
          trailingUnderscore: 'forbid',
        },
        { selector: 'enumMember', format: ['PascalCase'] },
        {
          selector: 'function',
          modifiers: ['exported'],
          format: ['camelCase', 'PascalCase'],
        },
        {
          selector: 'import',
          format: ['camelCase', 'PascalCase', 'snake_case', 'UPPER_CASE'],
        },
        {
          selector: 'interface',
          format: ['PascalCase'],
          custom: { regex: '^I[A-Z]', match: false },
        },
        {
          selector: 'objectLiteralMethod',
          format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
        },
        {
          selector: 'objectLiteralProperty',
          format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
        },
        { selector: 'typeLike', format: ['PascalCase'] },
        {
          selector: 'typeParameter',
          format: ['PascalCase'],
          custom: { regex: '^.{3,}', match: true },
        },
        {
          selector: 'variable',
          format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'parameter',
          format: ['camelCase', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: [
            'classProperty',
            'objectLiteralProperty',
            'typeProperty',
            'classMethod',
            'objectLiteralMethod',
            'typeMethod',
            'accessor',
            'enumMember',
          ],
          format: null,
          modifiers: ['requiresQuotes'],
        },
      ],
      // This rule temporarily applies the latest `@typescript-eslint/restrict-template-expressions` config found in `@metamask/eslint-config`.
      // TODO: Remove once `@metamask/eslint-config` is updated to `^14.0.0`.
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        {
          allowBoolean: true,
          allowNumber: true,
        },
      ],
      // TODO: Remove once `@metamask/eslint-config-typescript` is updated to a version with this setting.
      'consistent-return': 'off',

      // These rule modifications are removing changes to our shared ESLint config made after
      // version v9. This is a temporary measure to get us to ESLint v9 compatible versions,
      // at which point we can restore the intended rules and use error suppression instead.
      //
      // TODO: Remove these modifications after the ESLint v9 update
      '@typescript-eslint/await-thenable': 'off',
      '@typescript-eslint/consistent-type-exports': 'off',
      '@typescript-eslint/consistent-type-imports': 'off',
      'import-x/consistent-type-specifier-style': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-base-to-string': 'off',
      '@typescript-eslint/no-duplicate-type-constituents': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-misused-promises': 'off',
      '@typescript-eslint/no-redundant-type-constituents': 'off',
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
      '@typescript-eslint/no-unnecessary-type-arguments': 'off',
      '@typescript-eslint/no-unsafe-enum-comparison': 'off',
      '@typescript-eslint/no-unnecessary-boolean-literal-compare': 'off',
      '@typescript-eslint/no-unsafe-function-type': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      '@typescript-eslint/only-throw-error': 'off',
      '@typescript-eslint/prefer-enum-initializers': 'off',
      '@typescript-eslint/prefer-includes': 'off',
      '@typescript-eslint/prefer-nullish-coalescing': 'off',
      '@typescript-eslint/prefer-optional-chain': 'off',
      '@typescript-eslint/prefer-promise-reject-errors': 'off',
      '@typescript-eslint/prefer-readonly': 'off',
      '@typescript-eslint/prefer-reduce-type-parameter': 'off',
      '@typescript-eslint/prefer-string-starts-ends-with': 'off',
      '@typescript-eslint/promise-function-async': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/switch-exhaustiveness-check': 'off',
      '@typescript-eslint/unbound-method': 'off',
      'import-x/no-named-as-default': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'WithStatement',
          message: 'With statements are not allowed',
        },
        {
          selector: 'SequenceExpression',
          message: 'Sequence expressions are not allowed',
        },
        // {
        //   selector: "BinaryExpression[operator='in']",
        //   message: 'The "in" operator is not allowed',
        // },
        // {
        //   selector:
        //     "PropertyDefinition[accessibility='private'], MethodDefinition[accessibility='private'], TSParameterProperty[accessibility='private']",
        //   message: 'Use a hash name instead.',
        // },
      ],
      'jsdoc/check-tag-names': 'off',
      'jsdoc/require-jsdoc': 'off',
      'jsdoc/require-param': 'off',
      'jsdoc/require-param-description': 'off',
      'jsdoc/require-returns': 'off',
      'jsdoc/require-returns-description': 'off',
      'jsdoc/tag-lines': 'off',
      'promise/param-names': 'off',
    },
    settings: {
      'import-x/resolver': {
        // When determining the location of an `import`, prefer TypeScript's
        // resolution algorithm. Note that due to how we've configured
        // TypeScript in `tsconfig.json`, we are able to import JavaScript
        // files from TypeScript files.
        typescript: {
          // Always try to resolve types under `<root>/@types` directory even
          // it doesn't contain any source code, like `@types/unist`
          alwaysTryTypes: true,
        },
      },
    },
  },
  /**
   * == Everything else ==
   *
   * The sections from here on out may overlap with each other in various
   * ways depending on their function.
   */

  /**
   * .mts files
   */
  {
    files: ['**/*.mts'],
    rules: {
      // Extensions are required by Node.js for `.mts` files
      'import-x/extensions': 'off',
    },
  },

  /**
   * React-specific code
   *
   * Code in this category contains JSX and hence needs to be run through the
   * React plugin.
   */
  {
    files: [
      'test/lib/render-helpers.js',
      'test/jest/rendering.js',
      'ui/**/*.js',
    ],
    extends: [
      reactPlugin.configs.flat.recommended,
      reactHooksPlugin.configs.flat['recommended-latest'],
    ],
    languageOptions: {
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    plugins: {
      react: reactPlugin,
    },
    rules: {
      'react/no-unused-prop-types': 'error',
      'react/no-unused-state': 'error',
      'react/jsx-boolean-value': 'error',
      'react/jsx-curly-brace-presence': [
        'error',
        {
          props: 'never',
          children: 'never',
        },
      ],
      'react/no-deprecated': 'error',
      'react/default-props-match-prop-types': 'error',
      'react/jsx-no-duplicate-props': 'error',
      'react-hooks/exhaustive-deps': [
        'error',
        {
          additionalHooks: 'useAsync(Callback|Result|ResultOrThrow)',
        },
      ],
      'react-hooks/config': 'error',
      'react-hooks/error-boundaries': 'error',
      'react-hooks/gating': 'error',
      'react-hooks/globals': 'error',
      'react-hooks/immutability': 'error',
      'react-hooks/preserve-manual-memoization': 'error',
      'react-hooks/purity': 'error',
      'react-hooks/refs': 'error',
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/set-state-in-render': 'error',
      'react-hooks/static-components': 'error',
      'react-hooks/use-memo': 'error',
      'react-hooks/incompatible-library': 'error',
    },
    settings: {
      react: {
        // If this is set to 'detect', ESLint will import React in order to
        // find its version. Because we run ESLint in the build system under
        // LavaMoat, this means that detecting the React version requires a
        // LavaMoat policy for all of React, in the build system. That's a
        // no-go, so we grab it from React's package.json.
        version: reactVersion,
      },
    },
  },

  /**
   * TypeScript React-specific code
   *
   * TODO: combine rulesets where possible.
   */
  {
    files: ['ui/**/*.ts', 'ui/**/*.tsx'],
    extends: [
      reactPlugin.configs.flat.recommended,
      reactHooksPlugin.configs.flat['recommended-latest'],
    ],
    languageOptions: {
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    plugins: {
      react: reactPlugin,
    },
    rules: {
      'react/no-unused-prop-types': 'error',
      'react/no-unused-state': 'error',
      'react/jsx-boolean-value': 'off',
      'react/jsx-curly-brace-presence': 'off',
      'react/no-deprecated': 'error',
      'react/default-props-match-prop-types': 'error',
      'react/jsx-no-duplicate-props': 'error',
      'react/display-name': 'off',
      'react/no-unescaped-entities': 'error',
      'react/prop-types': 'off',
      'react/no-children-prop': 'off',
      'react/jsx-key': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': [
        'error',
        {
          additionalHooks: 'useAsync(Callback|Result|ResultOrThrow)',
        },
      ],
      'react-hooks/config': 'error',
      'react-hooks/error-boundaries': 'error',
      'react-hooks/gating': 'error',
      'react-hooks/globals': 'error',
      'react-hooks/immutability': 'error',
      'react-hooks/preserve-manual-memoization': 'error',
      'react-hooks/purity': 'error',
      'react-hooks/refs': 'error',
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/set-state-in-render': 'error',
      'react-hooks/static-components': 'error',
      'react-hooks/use-memo': 'error',
      'react-hooks/incompatible-library': 'error',
    },
    settings: {
      react: {
        // If this is set to 'detect', ESLint will import React in order to
        // find its version. Because we run ESLint in the build system under
        // LavaMoat, this means that detecting the React version requires a
        // LavaMoat policy for all of React, in the build system. That's a
        // no-go, so we grab it from React's package.json.
        version: reactVersion,
      },
    },
  },
  /**
   * Tailwind CSS
   */
  {
    files: [
      'ui/pages/design-system/**/*.{ts,tsx}',
      // Add your workspace if you'd like to start using tailwind css,
      // for example:
      // 'ui/pages/your-page/**/*.{ts,tsx}',
    ],
    plugins: {
      tailwindcss: tailwindCssPlugin,
    },
    rules: {
      // Tailwind CSS rules - same as design system
      'tailwindcss/classnames-order': 'error',
      'tailwindcss/enforces-negative-arbitrary-values': 'error',
      'tailwindcss/enforces-shorthand': 'error',
      'tailwindcss/no-arbitrary-value': 'off', // There are legitimate reasons to use arbitrary values but we should specifically error on static colors
      'tailwindcss/no-custom-classname': 'error',
      'tailwindcss/no-contradicting-classname': 'error',
      'tailwindcss/no-unnecessary-arbitrary-value': 'error',
    },
    settings: {
      tailwindcss: {
        callees: ['twMerge'],
        config: 'tailwind.config.js',
        classRegex: ['^(class(Name)?)$'],
      },
    },
  },
  /**
   * Mocha tests
   *
   * These are files that make use of globals and syntax introduced by the
   * Mocha library.
   */
  {
    files: ['test/e2e/**/*.spec.{js,ts}'],
    extends: [mochaConfig],
    rules: {
      // In Mocha tests, it is common to use `this` to store values or do
      // things like force the test to fail.
      '@babel/no-invalid-this': 'off',
      'mocha/no-setup-in-describe': 'off',

      // Static hex values are only discouraged in application code, using them in tests is OK.
      '@metamask/design-tokens/color-no-hex': 'off',

      // These rule modifications are removing changes to our shared ESLint config made after
      // version v9. This is a temporary measure to get us to ESLint v9 compatible versions,
      // at which point we can restore the intended rules and use error suppression instead.
      //
      // TODO: Remove these modifications after the ESLint v9 update
      'mocha/consistent-spacing-between-blocks': 'off',
    },
  },
  /**
   * Jest tests
   *
   * These are files that make use of globals and syntax introduced by the
   * Jest library.
   * TODO: This list of files is incomplete, and should be replaced with globs that match the
   * Jest config.
   */
  {
    files: [
      'app/scripts/controllers/app-state-controller.test.ts',
      'app/scripts/controllers/alert-controller.test.ts',
      'app/scripts/metamask-controller.actions.test.js',
      'app/scripts/detect-multiple-instances.test.js',
      'app/scripts/controllers/swaps/**/*.test.js',
      'app/scripts/controllers/swaps/**/*.test.ts',
      'app/scripts/controllers/metametrics.test.js',
      'app/scripts/controllers/permissions/**/*.test.js',
      'app/scripts/controllers/preferences-controller.test.ts',
      'app/scripts/controllers/account-tracker-controller.test.ts',
      'app/scripts/lib/**/*.test.js',
      'app/scripts/metamask-controller.test.js',
      'app/scripts/migrations/*.test.js',
      'app/scripts/platforms/*.test.js',
      'development/**/*.test.js',
      'development/**/*.test.ts',
      'shared/**/*.test.js',
      'shared/**/*.test.ts',
      'test/helpers/*.js',
      'test/jest/*.js',
      'test/lib/timer-helpers.js',
      'test/e2e/helpers.test.js',
      'test/unit-global/*.test.js',
      'ui/**/*.test.js',
      'ui/__mocks__/*.js',
      'shared/lib/error-utils.test.ts',
    ],
    extends: [jestConfig],
    languageOptions: {
      sourceType: 'module',
    },
    rules: {
      'import-x/unambiguous': 'off',
      'import-x/named': 'off',

      // Static hex values are only discouraged in application code, using them in tests is OK.
      '@metamask/design-tokens/color-no-hex': 'off',
      'jest/no-restricted-matchers': 'off',

      /**
       * jest/prefer-to-be is a new rule that was disabled to reduce churn
       * when upgrading eslint. It should be considered for use and enabled
       * in a future PR if agreeable.
       */
      'jest/prefer-to-be': 'off',

      /**
       * jest/lowercase-name was renamed to jest/prefer-lowercase-title this
       * change was made to essentially retain the same state as the original
       * eslint-config-jest until it is updated. At which point the following
       * two lines can be deleted.
       */
      'jest/lowercase-name': 'off',
      'jest/prefer-lowercase-title': [
        'error',
        {
          ignore: ['describe'],
        },
      ],

      // TODO: Re-enable after ESLint v9 update
      'jest/unbound-method': 'off',

      // TODO: Update to `@metamask/eslint-config-jest@15`, which includes these changes
      'jest/no-disabled-tests': 'error',
    },
  },
  /**
   * Jest files that aren't currently covered by Jest configuration above
   *
   * TODO: Update the `files` list for the Jest configuration.
   */
  {
    files: ['**/*.test.{js,ts,tsx}'],
    rules: {
      // Static hex values are only discouraged in application code, using them in tests is OK.
      '@metamask/design-tokens/color-no-hex': 'off',
    },
  },
  /**
   * Legacy migrations
   */
  {
    files: ['app/scripts/migrations/*.js'],
    rules: {
      // Disable various rules that our legacy migrations don't follow
      'import-x/no-anonymous-default-export': 'off',
    },
  },
  /**
   * Executables and related files
   *
   * These are files that run in a Node context. They are either designed to
   * run as executables (in which case they will have a shebang at the top) or
   * are dependencies of executables (in which case they may use
   * `process.exit` to exit).
   */
  {
    files: ['development/**/*.js', 'test/helpers/setup-helper.js'],
    rules: {
      'n/no-process-exit': 'off',
      'n/hashbang': 'off',
    },
  },
  /**
   * Storybook
   */
  {
    files: ['**/*.stories.js', '**/*.stories.ts', '**/*.stories.tsx'],
    // Suggested addition from the storybook 6.5 update
    extends: [storybookPlugin.configs['flat/recommended']],
    rules: {
      // Static hex values are only discouraged in application code, using them in stories is OK.
      '@metamask/design-tokens/color-no-hex': 'off',
      'storybook/no-redundant-story-name': 'error',
    },
  },
  /**
   * Storybook (JavaScript only)
   *
   * This block is for overriding settings from the base config. It's JavaScript-only because the
   * Storybook TypeScript files don't have the base config applied.
   *
   * TODO: Apply base config to all Storybook files, and combine these two blocks.
   */
  {
    files: ['**/*.stories.js'],
    rules: {
      // Anonymous object exports are conventional for Storybook files
      'import-x/no-anonymous-default-export': [
        'error',
        {
          allowObject: true,
        },
      ],
    },
  },
  /**
   * Modules with sorted keys (to be expanded over time)
   *
   * TODO: Either continue migrating code to this rule, or abandon the effort.
   */
  {
    files: ['ui/pages/settings/*.js'],
    rules: {
      'sort-keys': [
        'error',
        'asc',
        {
          natural: true,
        },
      ],
    },
  },
  /**
   * Modules with sorted imports
   *
   * TODO: Remove in favor of `import-x/order`, which our shared config uses.
   */
  {
    files: ['ui/components/multichain/**/*.{js}'],
    rules: {
      'sort-imports': [
        'error',
        {
          ignoreCase: false,
          ignoreDeclarationSort: true,
          ignoreMemberSort: true,
          memberSyntaxSortOrder: ['none', 'all', 'multiple', 'single'],
          allowSeparatedGroups: false,
        },
      ],
    },
  },
  /**
   * Proof files for type-level testing (compile-time assertions, no runtime code)
   */
  {
    files: ['**/*.proof.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'after-used',
          ignoreRestSiblings: true,
          varsIgnorePattern: '^Describe_',
        },
      ],
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'typeLike',
          format: ['PascalCase'],
          leadingUnderscore: 'allow',
          filter: { regex: '^Describe_', match: false },
        },
        {
          selector: 'typeLike',
          format: null,
          filter: { regex: '^Describe_', match: true },
        },
        {
          selector: 'typeProperty',
          format: ['camelCase', 'PascalCase'],
        },
      ],
    },
  },
  /**
   * TypeScript declaration files.
   *
   * TODO: Move this to `@metamask/eslint-config-typescript`
   */
  {
    files: ['**/*.d.ts'],
    rules: {
      'import-x/unambiguous': 'off',
    },
  },
  /**
   * Prevent new references to deprecated "globally selected network"
   *
   * This can be removed after all usages have been removed.
   *
   * TODO: Expand coverage to include non-confirmation UI as well.
   */
  {
    files: ['ui/pages/confirmations/**/*.{js,ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: `ImportSpecifier[imported.name=/${[
            'getConversionRate',
            'getCurrentChainId',
            'getNativeCurrency',
            'getNetworkIdentifier',
            'getNftContracts',
            'getNfts',
            'getProviderConfig',
            'getRpcPrefsForCurrentProvider',
            'getUSDConversionRate',
            'isCurrentProviderCustom',
          ]
            .map((method) => `(${method})`)
            .join('|')}/]`,
          message: 'Avoid using global network selectors in confirmations',
        },
      ],
    },
  },
  /**
   * Route module isolation exemptions (defense-in-depth)
   *
   * The router registry (`ui/pages/routes/`) and the top-level
   * `ui/pages/index.js` must reference every route module by design.
   * In the current setup the route-isolation zones don't actually
   * target these files — `routes` is excluded from `ROUTE_ISOLATION_EXEMPT_DIRS`
   * in `development/eslint-restricted-paths-zones.js`, and `index.js`
   * sits above any route's `target`. Still, this override re-defines
   * `import-x/no-restricted-paths` for these paths with **only** the
   * source-boundary zones so that if the
   * exemption list is ever changed, the registry's sibling-route
   * imports continue to be permitted without silently losing the
   * `ui` <-> `app` and runtime <-> build-system boundaries.
   * See ADR 0021 (modularize-routes).
   */
  {
    files: ['ui/pages/routes/**/*.{js,ts,tsx}', 'ui/pages/index.js'],
    rules: {
      'import-x/no-restricted-paths': [
        'error',
        {
          basePath: './',
          zones: [...architecturalZones, ...buildSystemZones],
        },
      ],
    },
  },
  /**
   * E2E page objects
   *
   * Page objects should declare selectors first (both constant fields and
   * arrow-function locator builders), followed by the constructor, then the
   * action methods that drive the `driver` (including async arrow-function
   * properties). Everything is alphabetical within its group.
   */
  {
    files: ['test/e2e/page-objects/**/*.ts'],
    plugins: {
      'page-object': {
        rules: {
          'member-order': pageObjectMemberOrderRule,
        },
      },
    },
    rules: {
      'page-object/member-order': 'error',
    },
  },
  /**
   * Webpack
   */
  {
    files: [
      './development/webpack/**/*.ts',
      './development/lib/**/*.ts',
      './development/build/set-environment-variables.ts',
    ],
    rules: {
      // Build tooling dependencies belong to the root project.
      'import-x/no-extraneous-dependencies': [
        'error',
        { packageDir: __dirname, devDependencies: true, includeTypes: true },
      ],
      'import-x/extensions': 'off',
      // Native Node requires the explicit index filename in directory imports.
      'import-x/no-useless-path-segments': ['error', { noUselessIndex: false }],
    },
  },
  {
    files: [
      './development/webpack/**/*.ts',
      './development/lib/build-paths.test.ts',
    ],
    rules: {
      '@typescript-eslint/no-shadow': [
        'error',
        {
          allow: [
            // so uh, these aren't always globals, ya know.
            'describe',
            'it',
            'test',
            'afterEach',
            'beforeEach',
          ],
        },
      ],
      // useful for lazy `require`s (makes start up faster)
      '@typescript-eslint/no-require-imports': 'off',
      // useful for modifying properties of `require`d modules (something `import`ed modules don't allow)
      '@typescript-eslint/no-var-requires': 'off',
      // Fun fact: ESM imports _require_ extensions. So silly.
      'import-x/extensions': 'off',
      // sometimes its nice to do things like `something = else = null;`
      'no-multi-assign': ['error', { ignoreNonDeclaration: true }],
      // Why? What's next, no addition?
      'no-bitwise': 'off',
      // `void` is useful to ignore return values, the option `allowAsStatement: true` is broken for lambda functions, e.g., `() => void something()`.
      'no-void': 'off',
      // `if (condition) return;` is useful for early returns without adding noise.
      curly: ['error', 'multi-line'],
      // require is required to load dynamic modules (well, JSON, mostly) synchronously (with Node's require cache, too!).
      'import-x/no-dynamic-require': 'off',
      // uh, they're bullet points in markdown in a JSDoc comment. Stop this nonsense.
      'jsdoc/no-multi-asterisks': ['error', { allowWhitespace: true }],
      // Really? I was joking about "no addition" above, but its (almost) real!
      'no-plusplus': 'off',
      // I want to increment a variable outside my loop. This prevents that.
      'no-loop-func': 'off',
      // This rule is very noisy because we need to deal with extension manifest
      // keys very often, and these keys often violate the rule
      '@typescript-eslint/naming-convention': 'off',
    },
  },
  /**
   * Design system spacing grid
   *
   * Spacing should sit on the 4px grid (Design Brain SP-S5). Off-grid values
   * are an error, and existing violations are baselined in
   * eslint-suppressions.json. After fixing one, run
   * `yarn eslint <file> --prune-suppressions`.
   *
   * Only inline `style` objects are checked for numbers and px strings:
   * Box-prop objects such as `labelProps={{ marginBottom: 1 }}` use the
   * design-system scale (1 = 4px) and are not flagged. The block sits at the
   * end of the config so no later block can override the rules.
   */
  {
    files: ['ui/**/*.{js,jsx,ts,tsx}', 'shared/**/*.{js,jsx,ts,tsx}'],
    ignores: [
      '**/*.test.{js,jsx,ts,tsx}',
      '**/*.stories.{js,jsx,ts,tsx}',
      '**/__mocks__/**',
    ],
    plugins: {
      'design-system': designSystemPlugin,
    },
    rules: {
      'design-system/spacing-grid': ['error', ...spacingGridSelectors],
      'design-system/spacing-grid-disable-reason': 'error',
    },
  },
]);
