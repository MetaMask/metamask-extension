'use strict';

/**
 * Custom ESLint rule: disallow React class components. New UI code uses
 * function components with hooks.
 */

const REACT_BASE_CLASSES = new Set(['Component', 'PureComponent']);

/**
 * @param {import('estree').Expression | null | undefined} superClass
 * @returns {boolean}
 */
function isReactComponentClass(superClass) {
  if (!superClass) {
    return false;
  }
  if (superClass.type === 'Identifier') {
    return REACT_BASE_CLASSES.has(superClass.name);
  }
  return (
    superClass.type === 'MemberExpression' &&
    superClass.object.type === 'Identifier' &&
    superClass.object.name === 'React' &&
    superClass.property.type === 'Identifier' &&
    REACT_BASE_CLASSES.has(superClass.property.name)
  );
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Use function components with hooks, not class components.',
    },
    messages: {
      classComponent:
        'Use a function component with hooks instead of a React class component.',
    },
    schema: [],
  },
  create(context) {
    /** @param {import('estree').Class} node */
    function check(node) {
      if (isReactComponentClass(node.superClass)) {
        context.report({ node, messageId: 'classComponent' });
      }
    }
    return { ClassDeclaration: check, ClassExpression: check };
  },
};
