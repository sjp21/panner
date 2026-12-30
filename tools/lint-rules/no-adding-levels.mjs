import { ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { before, follow, from } from './follow.mjs'
import { levelOf, unitOf } from './units.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */
/** @import { Known } from './follow.mjs' */

/** @typedef {{ readonly unit: string, readonly of: string, readonly isScaled: boolean, readonly isFromEnergy?: boolean }} Level What it is a level of, as it is written here, whether it was put on another scale, and whether it was worked out from energy here. */

const { SyntaxKind, TypeFlags } = ts
const calculating = new Set([SyntaxKind.PlusToken, SyntaxKind.MinusToken, SyntaxKind.AsteriskToken, SyntaxKind.SlashToken, SyntaxKind.AsteriskAsteriskToken, SyntaxKind.PercentToken])
/** The mark for what was put on another scale. */
const scaled = 'scaled'
/** Text can be read back into a number, so it counts too. @param {ts.Type} type */
const mayBeNumber = (type) => (type.isUnion() ? type.types : [type]).some(({ flags }) => (flags & (TypeFlags.NumberLike | TypeFlags.StringLike | TypeFlags.Any | TypeFlags.Unknown | TypeFlags.TypeParameter)) !== 0)

/** Whether this name is in it. @param {ts.Node} node @param {string} name @returns {boolean} */
const names = (node, name) => (ts.isIdentifier(node) && node.text === name) || (ts.forEachChild(node, (part) => names(part, name)) ?? false)

/** Refuses adding gains, decibels and LUFS, also once they are rounded, limited or scaled, and by any other name. */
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
    const { walk, into } = follow(services.program, services.esTreeNodeToTSNodeMap.get(context.sourceCode.ast))

    /** Decibels that were worked out here: 10 or 20 times a logarithm. @param {ts.BinaryExpression} node */
    const isInDecibels = ({ left, right }) => [[left, right], [right, left]].some(([times, log]) =>
      times && log && /^[12]0$/.test(times.getText()) && ts.isCallExpression(log) && log.expression.getText() === 'Math.log10')

    /** @param {Known} start @returns {Omit<Level, 'of'> | undefined} */
    const levelIn = (start) => {
      /** @type {Omit<Level, 'of'>[]} */
      const found = []
      walk([start], (value) => {
        const { node, given, mark } = value
        if (!ts.isExpression(node)) return undefined
        const type = checker.getTypeAtLocation(node)
        const [unit, level] = [unitOf(checker, type), levelOf(checker, type)]
        // Energy times a gain is energy.
        if (level !== undefined && !(level === 'gain' && mark === scaled)) found.push({ unit: level, isScaled: mark === scaled })
        if (unit !== undefined || !mayBeNumber(type)) return []
        if (ts.isPrefixUnaryExpression(node)) return [{ node: node.operand, given }]
        if (ts.isBinaryExpression(node) && calculating.has(node.operatorToken.kind)) {
          const { kind } = node.operatorToken
          if (kind === SyntaxKind.AsteriskAsteriskToken || kind === SyntaxKind.PercentToken || (kind === SyntaxKind.MinusToken && isDistance({ node, given }))) return []
          const isScaling = kind === SyntaxKind.AsteriskToken || kind === SyntaxKind.SlashToken
          if (isScaling && isInDecibels(node)) {
            found.push({ unit: 'shown level', isScaled: true, isFromEnergy: true })
            return []
          }
          return [node.left, node.right].map((side) => ({ node: side, given, ...(isScaling && { mark: scaled }) }))
        }
        const others = before(value)
        return others.length > 0 ? others : undefined
      })
      return found.find(({ isScaled }) => !isScaled) ?? found[0]
    }
    /** @type {WeakMap<Known['given'], Map<ts.Node, boolean>>} */
    const distances = new WeakMap()
    /** How far two levels are apart is not a level. @param {{ readonly node: ts.BinaryExpression, readonly given: Known['given'] }} one */
    const isDistance = ({ node, given }) => {
      /** @type {Map<ts.Node, boolean>} */
      const known = distances.get(given) ?? new Map()
      distances.set(given, known)
      const answer = known.get(node)
      if (answer !== undefined) return answer
      // One side can be made from this difference, as in a running mean. That does not make it a level of its own.
      known.set(node, true)
      known.set(node, [node.left, node.right].every((side) => levelIn({ node: side, given })))
      return known.get(node) === true
    }
    /** @param {ts.Type} type @param {number} flag */
    const isOf = (type, flag) => (type.flags & flag) !== 0
    /** @param {ts.Expression} node */
    const isText = (node) => isOf(checker.getTypeAtLocation(node), TypeFlags.StringLike)
    /** @param {ts.Expression} node */
    const isWrittenOut = (node) => checker.getTypeAtLocation(node).isNumberLiteral()
    /** Whether it can happen more than once to the same number, so that it adds up. @param {ts.BinaryExpression} node */
    const isRepeated = ({ left, parent }) => {
      const made = ts.isIdentifier(left) ? checker.getSymbolAtLocation(left)?.valueDeclaration : undefined
      /** @param {ts.Node | undefined} node */
      const holds = (node) => made !== undefined && node !== undefined && node.pos <= made.pos && node.end >= made.end
      /** @param {ts.Node} around @returns {boolean} */
      const isInside = (around) => {
        if (ts.isForStatement(around) && holds(around.initializer)) return true
        if (holds(around)) return false
        return ts.isIterationStatement(around, false) || ts.isFunctionLike(around) || ts.isSourceFile(around) || isInside(around.parent)
      }
      return isInside(parent)
    }

    /** The unit of what is added here, if it must not be. @param {Known} part @returns {string | undefined} */
    const addedIn = ({ node, given }) => {
      if (!ts.isBinaryExpression(node)) return undefined
      const { left, right, parent } = node
      const { kind } = node.operatorToken
      /** @param {ts.Expression} side @returns {Level | undefined} */
      const levelAt = (side) => {
        const found = levelIn({ node: side, given })
        return found && { ...found, of: leaf(side) }
      }
      /** The part of a sum that the level comes from. @param {ts.Expression} side @returns {string} */
      const leaf = (side) => {
        const part = ts.isParenthesizedExpression(side) ? side.expression : ts.isBinaryExpression(side) ? [side.left, side.right].find((one) => levelIn({ node: one, given })) : undefined
        return part ? leaf(part) : side.getText()
      }
      /** What is added to this name, somewhere in the expression. @param {ts.Expression} sum @param {string} name @returns {Level | undefined} */
      const addedTo = (sum, name) => {
        if (ts.isParenthesizedExpression(sum)) return addedTo(sum.expression, name)
        if (!ts.isBinaryExpression(sum)) return undefined
        const isAdding = sum.operatorToken.kind === SyntaxKind.PlusToken || sum.operatorToken.kind === SyntaxKind.MinusToken
        const other = isAdding ? [sum.left, sum.right].filter((side) => !names(side, name)) : []
        return (other.length === 1 && other[0] ? levelAt(other[0]) : undefined) ?? addedTo(sum.left, name) ?? addedTo(sum.right, name)
      }
      /** Whether this side is the same sum, from the time before, as in reduce(). @param {ts.Expression} side */
      const isBefore = (side) => {
        let isFound = false
        walk([{ node: side, given }], ({ node: one, given: here }) => {
          isFound ||= one === node
          return ts.isBinaryExpression(one) && calculating.has(one.operatorToken.kind) ? [{ node: one.left, given: here }, { node: one.right, given: here }] : undefined
        })
        return isFound
      }

      // A total that grows, or a number that glides from one level to the next.
      const isGrowing = kind === SyntaxKind.PlusEqualsToken || kind === SyntaxKind.MinusEqualsToken
      if (isGrowing || (kind === SyntaxKind.EqualsToken && ts.isIdentifier(left))) {
        if (isText(left) || isText(right)) return undefined
        const level = isGrowing ? levelAt(right) ?? levelAt(left) : addedTo(right, left.getText())
        return level && (!level.isScaled || isRepeated(node)) ? level.unit : undefined
      }
      if (kind === SyntaxKind.MinusToken) return ts.isPrefixUnaryExpression(right) && right.operator === SyntaxKind.MinusToken ? levelAt(right.operand)?.unit : undefined
      if (kind !== SyntaxKind.PlusToken || isText(left) || isText(right)) return undefined
      const [atLeft, atRight] = [levelAt(left), levelAt(right)]
      const direct = [atLeft, atRight].find((level) => level && !level.isScaled)
      // One of the two can be how much a fader or an effect turns the other up, as long as no average is made of them.
      const around = ts.isParenthesizedExpression(parent) ? parent.parent : parent
      const isAveraged = ts.isBinaryExpression(around) && (around.operatorToken.kind === SyntaxKind.AsteriskToken || around.operatorToken.kind === SyntaxKind.SlashToken)
      const isMove = atLeft?.isFromEnergy && atRight?.isFromEnergy && !isAveraged
      if (atLeft && atRight && !isMove && (direct || atLeft.of !== atRight.of)) return atLeft.unit
      if (direct && (direct.unit === 'gain' || ![left, right].some(isWrittenOut))) return direct.unit
      const isKept = ts.isBinaryExpression(parent) && parent.operatorToken.kind === SyntaxKind.EqualsToken && ts.isIdentifier(parent.left)
      return !isKept && ((atRight && isBefore(left)) || (atLeft && isBefore(right))) ? (atLeft ?? atRight)?.unit : undefined
    }

    /** @param {TSESTree.Node} node @param {string} unit */
    const refuse = (node, unit) => { context.report({ node, messageId: unit === 'gain' ? 'added' : 'shown', data: { unit } }) }
    return {
      'BinaryExpression, AssignmentExpression'(/** @type {TSESTree.BinaryExpression | TSESTree.AssignmentExpression} */ node) {
        const unit = addedIn(from(services.esTreeNodeToTSNodeMap.get(node)))
        if (unit !== undefined) refuse(node, unit)
      },
      CallExpression(node) {
        /** @type {string | undefined} */
        let unit
        into(from(services.esTreeNodeToTSNodeMap.get(node)), (part) => { unit ??= addedIn(part) })
        if (unit !== undefined) refuse(node, unit)
      },
    }
  },
})
