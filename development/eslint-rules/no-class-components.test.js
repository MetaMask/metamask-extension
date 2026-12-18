'use strict';

const { RuleTester } = require('eslint');
const { parser: tsParser } = require('typescript-eslint');
const rule = require('./no-class-components');

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 2022,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run('no-class-components', rule, {
  valid: [
    { code: 'const Foo = () => <div />;' },
    { code: 'class Store extends EventEmitter {}' },
    { code: 'class Foo extends Bar.Component {}' },
  ],
  invalid: [
    {
      code: 'class Foo extends Component { render() { return null; } }',
      errors: [{ messageId: 'classComponent' }],
    },
    {
      code: 'export default class Foo extends React.PureComponent {}',
      errors: [{ messageId: 'classComponent' }],
    },
    {
      code: 'const Foo = class extends React.Component {};',
      errors: [{ messageId: 'classComponent' }],
    },
  ],
});
