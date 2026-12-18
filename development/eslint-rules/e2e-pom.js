'use strict';

/**
 * E2E Page Object Model (POM) rules.
 *
 * Specs under `test/e2e/tests/` orchestrate page objects and flows; locators
 * and UI actions live in page objects under `test/e2e/page-objects/pages/`;
 * multi-page workflows live in flows under `test/e2e/page-objects/flows/`.
 * These rules replace the prose checklist that used to live in
 * `test/e2e/AGENTS.md` and `.cursor/BUGBOT.md` sections 3.3–3.9.
 */

const ELEMENT_INTERACTION_METHODS = new Set([
  'clickElement',
  'clickElementSafe',
  'clickElementAndWaitToDisappear',
  'clickElementAndWaitForWindowToClose',
  'findElement',
  'findElements',
  'findClickableElement',
  'waitForSelector',
  'waitForElementNotPresent',
  'fill',
  'press',
  'isElementPresent',
  'isElementPresentAndVisible',
]);

const PAGE_OBJECT_CLASS_NAME = /(Page|Modal|Navbar)$/u;

/**
 * Returns the driver method name if `node` is `driver.x(...)` or
 * `this.driver.x(...)`.
 *
 * @param {import('estree').CallExpression} node
 * @returns {string | null}
 */
function getDriverMethod(node) {
  const { callee } = node;
  if (callee.type !== 'MemberExpression' || callee.computed) {
    return null;
  }
  const { object, property } = callee;
  const isDriver =
    (object.type === 'Identifier' && object.name === 'driver') ||
    (object.type === 'MemberExpression' &&
      object.object.type === 'ThisExpression' &&
      object.property.type === 'Identifier' &&
      object.property.name === 'driver');
  if (!isDriver || property.type !== 'Identifier') {
    return null;
  }
  return property.name;
}

/**
 * @param {import('estree').Node} node
 * @returns {string | null}
 */
function getNewCalleeName(node) {
  if (node.type !== 'NewExpression') {
    return null;
  }
  return node.callee.type === 'Identifier' ? node.callee.name : null;
}

/**
 * Depth-first walk over an AST subtree.
 *
 * @param {import('estree').Node} node
 * @param {(n: import('estree').Node) => void} visit
 */
function walk(node, visit) {
  if (!node || typeof node.type !== 'string') {
    return;
  }
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'parent') {
      continue;
    }
    const value = node[key];
    if (Array.isArray(value)) {
      value.forEach((child) => walk(child, visit));
    } else if (value && typeof value.type === 'string') {
      walk(value, visit);
    }
  }
}

const noElementInteractionInSpecs = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Specs must call page objects or flows instead of interacting with elements via the driver.',
    },
    messages: {
      direct:
        'Specs must not interact with page elements directly (`driver.{{method}}`). Call a page object method or a flow, and keep locators inside page objects.',
      helper:
        'Specs must not define UI helpers. Move these steps into a page object method, or into a flow when more than one page object is involved.',
    },
    schema: [],
  },
  create(context) {
    /**
     * @param {import('estree').Node} fn
     */
    function checkModuleLevelHelper(fn) {
      let instantiatesPageObject = false;
      walk(fn.body, (n) => {
        const name = getNewCalleeName(n);
        if (name && PAGE_OBJECT_CLASS_NAME.test(name)) {
          instantiatesPageObject = true;
        }
      });
      if (instantiatesPageObject) {
        context.report({ node: fn, messageId: 'helper' });
      }
    }

    return {
      CallExpression(node) {
        const method = getDriverMethod(node);
        if (method && ELEMENT_INTERACTION_METHODS.has(method)) {
          context.report({ node, messageId: 'direct', data: { method } });
        }
      },
      'Program > FunctionDeclaration': checkModuleLevelHelper,
      'Program > ExportNamedDeclaration > FunctionDeclaration':
        checkModuleLevelHelper,
      'Program > VariableDeclaration > VariableDeclarator > ArrowFunctionExpression':
        checkModuleLevelHelper,
    };
  },
};

const noLocatorsInFlows = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Flows compose page objects; locators and element interactions belong in page objects.',
    },
    messages: {
      locator:
        'Locators must live in page object classes, not in flows. Move this into a page object under `test/e2e/page-objects/pages/` and call it from the flow.',
      singlePageObject:
        'Flows exist for workflows that span more than one page object. Move `{{name}}` onto `{{pageObject}}`.',
    },
    schema: [],
  },
  create(context) {
    /** @type {Set<string>} */
    const importedFlowFunctions = new Set();

    /**
     * @param {import('estree').Function} fn
     * @param {string} name
     */
    function checkSinglePageObjectFlow(fn, name) {
      const pageObjects = new Set();
      let callsAnotherFlow = false;
      walk(fn.body, (n) => {
        const newName = getNewCalleeName(n);
        if (newName && PAGE_OBJECT_CLASS_NAME.test(newName)) {
          pageObjects.add(newName);
        }
        if (
          n.type === 'CallExpression' &&
          n.callee.type === 'Identifier' &&
          importedFlowFunctions.has(n.callee.name)
        ) {
          callsAnotherFlow = true;
        }
      });
      if (pageObjects.size === 1 && !callsAnotherFlow) {
        context.report({
          node: fn,
          messageId: 'singlePageObject',
          data: { name, pageObject: [...pageObjects][0] },
        });
      }
    }

    return {
      ImportDeclaration(node) {
        if (/flow/u.test(String(node.source.value))) {
          node.specifiers.forEach((s) =>
            importedFlowFunctions.add(s.local.name),
          );
        }
      },
      CallExpression(node) {
        const method = getDriverMethod(node);
        if (method && ELEMENT_INTERACTION_METHODS.has(method)) {
          context.report({ node, messageId: 'locator' });
        }
      },
      Literal(node) {
        if (typeof node.value === 'string' && /data-testid/u.test(node.value)) {
          context.report({ node, messageId: 'locator' });
        }
      },
      TemplateElement(node) {
        if (/data-testid/u.test(node.value.raw)) {
          context.report({ node, messageId: 'locator' });
        }
      },
      ObjectExpression(node) {
        const keys = node.properties
          .filter((p) => p.type === 'Property' && p.key.type === 'Identifier')
          .map((p) => p.key.name);
        if (keys.includes('css') || keys.includes('xpath')) {
          context.report({ node, messageId: 'locator' });
        }
      },
      'ExportNamedDeclaration > FunctionDeclaration'(node) {
        checkSinglePageObjectFlow(node, node.id.name);
      },
      'ExportNamedDeclaration > VariableDeclaration > VariableDeclarator'(
        node,
      ) {
        if (
          node.init &&
          (node.init.type === 'ArrowFunctionExpression' ||
            node.init.type === 'FunctionExpression') &&
          node.id.type === 'Identifier'
        ) {
          checkSinglePageObjectFlow(node.init, node.id.name);
        }
      },
    };
  },
};

const noHardcodedDelay = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Wait for a condition instead of a fixed delay, or explain in a comment why a delay is unavoidable.',
    },
    messages: {
      delay:
        'Wait for a condition instead of a fixed delay (`waitForSelector`, `waitForElementNotPresent`, `driver.wait`). If a fixed delay is unavoidable, add a comment within the 3 preceding lines explaining why.',
    },
    schema: [],
  },
  create(context) {
    const { sourceCode } = context;

    /**
     * @param {import('estree').Node} node
     * @returns {boolean}
     */
    function hasJustifyingComment(node) {
      const { line } = node.loc.start;
      return sourceCode
        .getAllComments()
        .some((c) => c.loc.end.line < line + 1 && c.loc.end.line >= line - 3);
    }

    return {
      CallExpression(node) {
        const isDriverDelay = getDriverMethod(node) === 'delay';
        const isSetTimeoutResolve =
          node.callee.type === 'Identifier' &&
          node.callee.name === 'setTimeout' &&
          node.arguments[0]?.type === 'Identifier' &&
          /^(r|res|resolve)$/u.test(node.arguments[0].name);
        if (
          (isDriverDelay || isSetTimeoutResolve) &&
          !hasJustifyingComment(node)
        ) {
          context.report({ node, messageId: 'delay' });
        }
      },
    };
  },
};

const noPageObjectCrossInstantiation = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Page objects must not instantiate other page objects; use a flow for multi-page steps.',
    },
    messages: {
      crossPageObject:
        'Page objects must stay independent. Move the steps that need `{{name}}` into a flow under `test/e2e/page-objects/flows/`.',
    },
    schema: [],
  },
  create(context) {
    return {
      NewExpression(node) {
        const name = getNewCalleeName(node);
        if (name && PAGE_OBJECT_CLASS_NAME.test(name)) {
          context.report({
            node,
            messageId: 'crossPageObject',
            data: { name },
          });
        }
      },
    };
  },
};

const noTryCatchInPageObjects = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Do not swallow failures in page objects or flows; let waits and `check*` methods surface them.',
    },
    messages: {
      tryCatch:
        'Do not swallow failures in page objects or flows. Let the error surface, using driver wait helpers and `check*` methods with clear messages.',
    },
    schema: [],
  },
  create(context) {
    return {
      TryStatement(node) {
        // Allowed: polling callbacks passed to `driver.wait(...)`.
        let ancestor = node.parent;
        while (ancestor) {
          if (
            ancestor.type === 'CallExpression' &&
            ['wait', 'waitUntil'].includes(getDriverMethod(ancestor))
          ) {
            return;
          }
          ancestor = ancestor.parent;
        }
        context.report({ node, messageId: 'tryCatch' });
      },
    };
  },
};

module.exports = {
  rules: {
    'no-element-interaction-in-specs': noElementInteractionInSpecs,
    'no-locators-in-flows': noLocatorsInFlows,
    'no-hardcoded-delay': noHardcodedDelay,
    'no-page-object-cross-instantiation': noPageObjectCrossInstantiation,
    'no-try-catch-in-page-objects': noTryCatchInPageObjects,
  },
};
