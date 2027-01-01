import { ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { unitOf } from './units.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */

/** Keeps the pan slider's setting from being used as a place. Only src/core/mixer/desk.ts works out where a pan puts a sound. */
export const onePlaceForPositions = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      pan: 'This works out a position from the pan slider. Only src/core/mixer/desk.ts may do that, because where the slider is and where a sound is heard are two different things.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()
    /** @param {ts.Node} node */
    const isPan = (node) => unitOf(checker, checker.getTypeAtLocation(node)) === 'pan setting'
    /** @param {ts.Node} node */
    const isText = (node) => (checker.getTypeAtLocation(node).flags & ts.TypeFlags.StringLike) !== 0
    /** @param {ts.Node} node @returns {boolean} */
    const holdsPan = (node) => (ts.isExpression(node) && isPan(node)) || (ts.forEachChild(node, holdsPan) ?? false)
    /** @param {TSESTree.Node} node @param {TSESTree.Node} given */
    const refuse = (node, given) => { if (holdsPan(services.esTreeNodeToTSNodeMap.get(given))) context.report({ node, messageId: 'pan' }) }

    return {
      // From -50 to 50, moved to 0 to 100. How far two sliders are apart is not a place.
      'BinaryExpression[operator=/^[+-]$/]'(/** @type {TSESTree.BinaryExpression} */ node) {
        const { left, right } = services.esTreeNodeToTSNodeMap.get(node)
        if (isPan(left) !== isPan(right) && ![left, right].some(isText)) context.report({ node, messageId: 'pan' })
      },
      'CallExpression[callee.name="place"]'(/** @type {TSESTree.CallExpression} */ node) { node.arguments.forEach((one) => { refuse(node, one) }) },
      'MemberExpression[computed=true][object.name=/^(?:places|steps)$/]'(/** @type {TSESTree.MemberExpression} */ node) { refuse(node, node.property) },
    }
  },
})
