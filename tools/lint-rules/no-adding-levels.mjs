import { ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { levelOf } from './units.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */

const { SyntaxKind } = ts
const sameScale = new Set(['round', 'floor', 'ceil', 'trunc', 'max', 'min'])

/** @param {ts.BinaryExpression} node */
const isScaling = ({ operatorToken: { kind } }) => kind === SyntaxKind.AsteriskToken || kind === SyntaxKind.SlashToken

/** Refuses adding gains, decibels and LUFS, where the sum itself or the names in it show what they are. */
export const noAddingLevels = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      added: 'Do not add {{unit}} values. Add Energy instead, and turn the total into decibels at the end.',
      shown: 'Do not add decibels or LUFS: two tracks at -12 dB make about -9 dB, not -24. Let core add the sounds. To place one level on a scale, subtract the bottom of the scale from it, or add a number that is written out.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()

    /** The value of a name that never changes. @param {ts.Expression} node */
    const valueOf = (node) => {
      const made = ts.isIdentifier(node) ? checker.getSymbolAtLocation(node)?.valueDeclaration : undefined
      const isFixed = made && ts.isVariableDeclaration(made) && (ts.getCombinedNodeFlags(made) & ts.NodeFlags.Const) !== 0
      return isFixed && made.getSourceFile() === node.getSourceFile() && made.end <= node.pos ? made.initializer : undefined
    }
    /** @param {ts.Expression} node */
    const inMath = (node) => (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === 'Math' ? node.expression.name.text : undefined)

    /** The level that this is, and whether it was put on another scale. @param {ts.Expression} node @returns {{ readonly unit: string, readonly isScaled: boolean } | undefined} */
    const levelIn = (node) => {
      const unit = levelOf(checker, checker.getTypeAtLocation(node))
      if (unit !== undefined) return { unit, isScaled: false }
      if (ts.isParenthesizedExpression(node)) return levelIn(node.expression)
      if (ts.isPrefixUnaryExpression(node)) return levelIn(node.operand)
      // A logarithm is the way to decibels. Of a gain it is fine: a fader and an effect in decibels add up.
      if (ts.isCallExpression(node) && inMath(node) === 'log10') return node.arguments[0] && levelOf(checker, checker.getTypeAtLocation(node.arguments[0])) === 'gain' ? undefined : { unit: 'shown level', isScaled: true }
      if (ts.isCallExpression(node)) return sameScale.has(inMath(node) ?? '') ? node.arguments.map(levelIn).find((level) => level) : undefined
      if (ts.isBinaryExpression(node) && isScaling(node)) {
        // Energy times a gain is energy.
        const found = [node.left, node.right].map((side) => levelIn(side)?.unit).find((one) => one !== undefined && one !== 'gain')
        return found === undefined ? undefined : { unit: found, isScaled: true }
      }
      const value = valueOf(node)
      return value && levelIn(value)
    }
    /** @param {ts.Expression} node */
    const isText = (node) => (checker.getTypeAtLocation(node).flags & ts.TypeFlags.StringLike) !== 0
    /** @param {ts.Expression} node */
    const isWrittenOut = (node) => checker.getTypeAtLocation(node).isNumberLiteral()

    /** The running total of a reduce(). @param {ts.Expression} node */
    const isTotal = (node) => {
      const made = ts.isIdentifier(node) ? checker.getSymbolAtLocation(node)?.valueDeclaration : undefined
      if (!made || !ts.isParameter(made) || made.parent.parameters[0] !== made) return false
      const call = made.parent.parent
      return ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'reduce'
    }

    /** Whether the sum goes back into one of the two, as in total = total + one. @param {ts.Node} sum @param {ts.Node[]} sides */
    const isPutBack = ({ parent }, sides) => ts.isBinaryExpression(parent) && parent.operatorToken.kind === SyntaxKind.EqualsToken && sides.some((side) => side.getText() === parent.left.getText())

    return {
      ':matches(BinaryExpression[operator="+"], AssignmentExpression[operator="+="])'(/** @type {TSESTree.BinaryExpression | TSESTree.AssignmentExpression} */ node) {
        const sum = services.esTreeNodeToTSNodeMap.get(node)
        const { left, right, operatorToken } = sum
        if (isText(left) || isText(right)) return
        const levels = [levelIn(left), levelIn(right)].flatMap((level) => level ?? [])
        const direct = levels.find(({ isScaled }) => !isScaled)
        const isGrowing = operatorToken.kind === SyntaxKind.PlusEqualsToken || isPutBack(sum, [left, right]) || [left, right].some(isTotal)
        const isOnScale = direct && direct.unit !== 'gain' && [left, right].some(isWrittenOut)
        // Such as 0.8 times the old one and 0.2 times the new one.
        const isWeighed = [left, right].every((side) => ts.isBinaryExpression(side) && isScaling(side) && [side.left, side.right].some(isWrittenOut))
        const found = levels.length === 2 || isGrowing || isWeighed ? levels[0] : isOnScale ? undefined : direct
        if (found) context.report({ node, messageId: found.unit === 'gain' ? 'added' : 'shown', data: { unit: found.unit } })
      },
    }
  },
})
