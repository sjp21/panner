import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { isPlainNumber, unitOf } from './units.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */

/** The lists in src/core/make.ts, and what they hold. */
const everyPosition = new Map([['places', 'place'], ['rows', 'row'], ['steps', 'pan step']])
const positions = new Set(everyPosition.values())

/** Keeps the pan slider, or any other number, from being turned into a position outside the one file that may. */
export const onePlaceForPositions = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      pan: 'This works out a position from the pan slider. Only src/core/mixer.ts may do that, because where the slider is and where a sound is heard are two different things.',
      number: 'This makes a position out of a plain number, past the one place that may. Use the position that was made there.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()
    /** @param {TSESTree.Node} node */
    const unit = (node) => unitOf(checker, services.getTypeAtLocation(node))
    /** @param {TSESTree.Node} node */
    const isPosition = (node) => positions.has(unit(node) ?? '')
    /** Whether TypeScript only knows that it is a number. One that is written out is fine: the middle is 50. @param {TSESTree.Node} node */
    const isAnyNumber = (node) => isPlainNumber(checker, services.getTypeAtLocation(node))
    /** Whether it is the pan slider, also when rounded. @param {TSESTree.Node} node @returns {boolean} */
    const isPan = (node) => unit(node) === 'pan setting' || (node.type === AST_NODE_TYPES.CallExpression && node.arguments.some(isPan) && isAnyNumber(node))
    /** Whether it is worked out from a position of this kind, such as the next one. @param {TSESTree.Node} node @param {string | undefined} kind @returns {boolean} */
    const isFrom = (node, kind) => unit(node) === kind || (node.type === AST_NODE_TYPES.BinaryExpression && (isFrom(node.left, kind) || isFrom(node.right, kind)))
    /** Whether it makes a position of this kind out of another kind of number. @param {TSESTree.Node} node @param {string | undefined} kind */
    const isMadeUp = (node, kind) => (isAnyNumber(node) || unit(node) !== undefined) && !isFrom(node, kind)
    /** What it holds, if it is the list of every place, row or step, under any name. @param {TSESTree.Node} node */
    const heldBy = (node) => {
      const named = services.getSymbolAtLocation(node)
      const made = named && (named.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(named) : named
      return made?.declarations?.some((one) => one.getSourceFile().fileName.endsWith('/core/make.ts')) ? everyPosition.get(made.name) : undefined
    }

    return {
      'BinaryExpression[operator=/^[-+*/]$/]'(/** @type {TSESTree.BinaryExpression} */ node) {
        if (isPan(node.left) || isPan(node.right)) context.report({ node, messageId: 'pan' })
      },
      'BinaryExpression[operator=/^[!=]==?$/]'(/** @type {TSESTree.BinaryExpression} */ node) {
        const { left, right } = node
        if ((isPosition(left) && isMadeUp(right, unit(left))) || (isPosition(right) && isMadeUp(left, unit(right)))) context.report({ node, messageId: 'number' })
      },
      'MemberExpression[computed=true]'(/** @type {TSESTree.MemberExpression} */ node) {
        const kind = heldBy(node.object)
        if (kind !== undefined && isMadeUp(node.property, kind)) context.report({ node, messageId: 'number' })
      },
      'CallExpression[callee.property.name=/^(at|slice|with)$/]'(/** @type {TSESTree.CallExpression & { callee: TSESTree.MemberExpression }} */ node) {
        const kind = heldBy(node.callee.object)
        if (kind !== undefined && node.arguments.some((one) => isMadeUp(one, kind))) context.report({ node, messageId: 'number' })
      },
    }
  },
})
