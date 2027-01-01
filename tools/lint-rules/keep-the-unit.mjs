import { ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { brandsOf, isPlainNumber, levelOf } from './units.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */
/** @import { Type } from 'typescript' */

/** Refuses the likely ways to lose what a value is that TypeScript lets through. */
export const keepTheUnit = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      list: 'This takes the list as plain numbers, so levels in it could be added. Give it the type that the list has, such as readonly ShownLevel[].',
      number: 'This gives back a level as any number, so nothing knows any more that it must not be added. Leave "number" out, and TypeScript works it out, or write ShownLevel or Gain.',
      copy: 'A copy with other contents still counts as the real thing, such as a whole bar with a piece left out. Make it again in src/core/memory/bars.ts.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()
    /** What a list holds. @param {Type} type */
    const heldBy = (type) => (checker.isArrayType(type) ? checker.getTypeArguments(/** @type {ts.TypeReference} */ (type))[0] : undefined)
    /** @param {TSESTree.Node} node */
    const takenAs = (node) => {
      const expression = services.esTreeNodeToTSNodeMap.get(node)
      return ts.isExpression(expression) ? checker.getContextualType(expression) : undefined
    }
    /** @param {TSESTree.Node} node */
    const list = (node) => {
      const [holds, takes] = [heldBy(services.getTypeAtLocation(node)), heldBy(takenAs(node) ?? checker.getUnknownType())]
      if (holds && takes && levelOf(checker, holds) !== undefined && isPlainNumber(checker, takes)) context.report({ node, messageId: 'list' })
    }
    /** @param {TSESTree.Node} node */
    const givesBack = (node) => {
      list(node)
      const taken = takenAs(node)
      if (taken && levelOf(checker, services.getTypeAtLocation(node)) !== undefined && isPlainNumber(checker, taken)) context.report({ node, messageId: 'number' })
    }

    return {
      'VariableDeclarator[id.typeAnnotation] > .init': list,
      'CallExpression > .arguments': list,
      'ReturnStatement > .argument': givesBack,
      'ArrowFunctionExpression > .body[type!="BlockStatement"]': givesBack,
      'ObjectExpression[properties.length>1] > SpreadElement'(/** @type {TSESTree.SpreadElement} */ node) {
        if (brandsOf(services.getTypeAtLocation(node.argument)).length > 0) context.report({ node, messageId: 'copy' })
      },
    }
  },
})
