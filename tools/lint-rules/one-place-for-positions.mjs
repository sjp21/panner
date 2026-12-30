import { ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { before, follow, from } from './follow.mjs'
import { isPlainNumber, unitOf } from './units.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */
/** @import { Back, Known } from './follow.mjs' */

/** The lists in src/core/make.ts, and what they hold. */
const everyPosition = new Map([['places', 'place'], ['rows', 'row'], ['steps', 'pan step']])
const positions = new Set(everyPosition.values())
/** What turns a number into a position there. */
const makers = new Set(['place', 'row', 'panStep'])
const calculating = new Set([ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken])
const comparing = new Set([
  ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.LessThanToken, ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.GreaterThanEqualsToken,
])
/** The one file that may, and the one that makes them. */
const isExempt = /\/core\/(?:mixer|make)\.ts$/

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
    const { walk, handedTo, into } = follow(services.program, services.esTreeNodeToTSNodeMap.get(context.sourceCode.ast))
    /** @param {TSESTree.Node} node */
    const unit = (node) => unitOf(checker, services.getTypeAtLocation(node))
    /** @param {TSESTree.Node} node */
    const isPosition = (node) => positions.has(unit(node) ?? '')
    /** Whether TypeScript only knows that it is a number. One that is written out is fine: the middle is 50. @param {TSESTree.Node} node */
    const isAnyNumber = (node) => isPlainNumber(checker, services.getTypeAtLocation(node))

    /** What an answer was worked out from, one step back. @param {Known} value */
    const sidesOf = ({ node, given }) => (ts.isBinaryExpression(node) && calculating.has(node.operatorToken.kind) ? [node.left, node.right] : ts.isPrefixUnaryExpression(node) ? [node.operand] : []).map((side) => ({ node: side, given }))
    /** Whether a number was worked out from one of these, also when it was rounded, limited or given another name. @param {readonly Back[]} start @param {(unit: string) => boolean} isIt */
    const comesFrom = (start, isIt) => {
      let isFound = false
      walk(start, (value) => {
        const kind = ts.isExpression(value.node) ? unitOf(checker, checker.getTypeAtLocation(value.node)) : undefined
        isFound ||= kind !== undefined && isIt(kind)
        if (kind !== undefined || isFound) return []
        const others = [...sidesOf(value), ...before(value)]
        return others.length > 0 ? others : undefined
      })
      return isFound
    }
    /** @param {TSESTree.Node} node */
    const start = (node) => [from(services.esTreeNodeToTSNodeMap.get(node))]
    /** @param {string} kind */
    const isSlider = (kind) => kind === 'pan setting'
    /** Whether it makes a position of this kind out of another kind of number. @param {TSESTree.Node} node @param {string | undefined} kind */
    const isMadeUp = (node, kind) => (isAnyNumber(node) || unit(node) !== undefined) && !comesFrom(start(node), (one) => one === kind)
    /** Its name in src/core/make.ts, if it was made there, under any name. @param {ts.Node} node */
    const nameInMake = (node) => {
      const named = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node)
      const made = named && (named.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(named) : named
      return made?.declarations?.some((one) => one.getSourceFile().fileName.endsWith('/core/make.ts')) ? made.name : undefined
    }
    /** What it holds, if it is the list of every place, row or step. @param {TSESTree.Node} node */
    const heldBy = (node) => everyPosition.get(nameInMake(services.esTreeNodeToTSNodeMap.get(node)) ?? '')
    /** Whether the slider's setting becomes a position here, or is compared with one. @param {Known} part @returns {boolean} */
    const movesSlider = ({ node, given }) => {
      /** @param {ts.Expression} one */
      const isPan = (one) => comesFrom([{ node: one, given }], isSlider)
      if (ts.isCallExpression(node)) return makers.has(nameInMake(node.expression) ?? '') && node.arguments.some(isPan)
      if (!ts.isBinaryExpression(node)) return false
      const { left, right } = node
      const { kind } = node.operatorToken
      // How far two sliders are apart is not a position.
      if (calculating.has(kind)) return isPan(left) ? kind !== ts.SyntaxKind.MinusToken || !isPan(right) : isPan(right)
      return comparing.has(kind) && [[left, right], [right, left]].some(([one, other]) => one && other && isPan(one) && comesFrom([{ node: other, given }], (unitName) => positions.has(unitName)))
    }

    return {
      'BinaryExpression, CallExpression'(/** @type {TSESTree.BinaryExpression | TSESTree.CallExpression} */ node) {
        const here = from(services.esTreeNodeToTSNodeMap.get(node))
        let isMoved = movesSlider(here)
        into(here, (part) => { isMoved ||= !isExempt.test(part.node.getSourceFile().fileName) && movesSlider(part) })
        if (isMoved) context.report({ node, messageId: 'pan' })
      },
      'BinaryExpression[operator=/^[!=]==?$/]'(/** @type {TSESTree.BinaryExpression} */ node) {
        const { left, right } = node
        const isMade = (isPosition(left) && isMadeUp(right, unit(left))) || (isPosition(right) && isMadeUp(left, unit(right)))
        if (isMade && !movesSlider(from(services.esTreeNodeToTSNodeMap.get(node)))) context.report({ node, messageId: 'number' })
      },
      'MemberExpression[computed=true]'(/** @type {TSESTree.MemberExpression} */ node) {
        const kind = heldBy(node.object)
        if (kind !== undefined && isMadeUp(node.property, kind)) context.report({ node, messageId: 'number' })
      },
      'CallExpression[callee.property.name=/^(at|slice|with)$/]'(/** @type {TSESTree.CallExpression & { callee: TSESTree.MemberExpression }} */ node) {
        const kind = heldBy(node.callee.object)
        if (kind !== undefined && node.arguments.some((one) => isMadeUp(one, kind))) context.report({ node, messageId: 'number' })
      },
      // The maker itself, handed to something that calls it.
      'CallExpression > Identifier.arguments'(/** @type {TSESTree.Identifier} */ node) {
        const made = services.esTreeNodeToTSNodeMap.get(node)
        if (makers.has(nameInMake(made) ?? '') && comesFrom(handedTo(made), isSlider)) context.report({ node, messageId: 'pan' })
      },
    }
  },
})
