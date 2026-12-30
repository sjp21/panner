import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'
import { levelOf } from './units.mjs'

/** @import { TSESTree } from '@typescript-eslint/utils' */

const reshaping = new Set(['round', 'floor', 'ceil', 'trunc', 'abs', 'max', 'min', 'Number'])

/** Refuses adding gains, decibels and LUFS, also once they are rounded, limited or scaled. */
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
    const { sourceCode } = context

    /** What a function gives back, as far as it can be read here. @param {TSESTree.Node} node @returns {TSESTree.Node[]} */
    const results = (node) => {
      if (node.type === AST_NODE_TYPES.ObjectExpression) return node.properties.flatMap((property) => (property.type === AST_NODE_TYPES.Property ? results(property.value) : []))
      if (node.type !== AST_NODE_TYPES.ArrowFunctionExpression && node.type !== AST_NODE_TYPES.FunctionExpression) return []
      if (node.body.type !== AST_NODE_TYPES.BlockStatement) return [node.body]
      return node.body.body.flatMap((statement) => (statement.type === AST_NODE_TYPES.ReturnStatement && statement.argument ? [statement.argument] : []))
    }
    /**
     * The unit of what this still is a level of, whatever was done to it. With onScale, also once it is on another scale.
     * @param {TSESTree.Node} node @param {boolean} onScale @returns {string | undefined}
     */
    const levelIn = (node, onScale) => {
      const unit = levelOf(checker, services.getTypeAtLocation(node))
      if (unit !== undefined) return unit
      /** @param {readonly TSESTree.Node[]} nodes */
      const first = (nodes) => nodes.map((one) => levelIn(one, onScale)).find((name) => name !== undefined)
      if (node.type === AST_NODE_TYPES.UnaryExpression) return first([node.argument])
      if (node.type === AST_NODE_TYPES.ConditionalExpression) return first([node.consequent, node.alternate])
      if (node.type === AST_NODE_TYPES.LogicalExpression) return first([node.left, node.right])
      if (node.type === AST_NODE_TYPES.CallExpression) {
        const { callee } = node
        const name = callee.type === AST_NODE_TYPES.MemberExpression ? callee.property : callee
        if (name.type === AST_NODE_TYPES.Identifier && reshaping.has(name.name)) return first(node.arguments)
        if (name.type === AST_NODE_TYPES.Identifier && name.name === 'toFixed' && callee.type === AST_NODE_TYPES.MemberExpression) return first([callee.object])
        const isNumber = (services.getTypeAtLocation(node).flags & ts.TypeFlags.NumberLike) !== 0
        return isNumber ? first(node.arguments.flatMap(results)) : undefined
      }
      if (node.type !== AST_NODE_TYPES.BinaryExpression || !/^[-+*/]$/.test(node.operator)) return undefined
      const [left, right] = [levelIn(node.left, onScale), levelIn(node.right, onScale)]
      // How far two levels are apart is not a level.
      if (left !== undefined && right !== undefined && node.operator === '-') return undefined
      const either = left ?? right
      // Energy times a gain is energy.
      return /^[*/]$/.test(node.operator) && (either === 'gain' || !onScale) ? undefined : either
    }
    /** @param {TSESTree.Node} node @param {string} unit */
    const refuse = (node, unit) => { context.report({ node, messageId: unit === 'gain' ? 'added' : 'shown', data: { unit } }) }
    /** @param {TSESTree.Node} node */
    const isText = (node) => (services.getTypeAtLocation(node).flags & ts.TypeFlags.StringLike) !== 0
    /** @param {TSESTree.Node} node */
    const isWrittenOut = (node) => services.getTypeAtLocation(node).isNumberLiteral()
    /** Whether a level is added to this, somewhere in the expression. @param {TSESTree.Node} node @param {string} name @returns {string | undefined} */
    const addedTo = (node, name) => {
      if (node.type !== AST_NODE_TYPES.BinaryExpression) return undefined
      if (/^[-+]$/.test(node.operator)) {
        const [left, right] = [node.left, node.right].map((side) => ({ side, isIt: sourceCode.getTokens(side).some(({ value }) => value === name) }))
        const other = left?.isIt ? right : right?.isIt ? left : undefined
        const unit = other && !other.isIt ? levelIn(other.side, true) : undefined
        if (unit !== undefined) return unit
      }
      return addedTo(node.left, name) ?? addedTo(node.right, name)
    }

    return {
      'BinaryExpression[operator="+"]'(/** @type {TSESTree.BinaryExpression} */ node) {
        if (isText(node.left) || isText(node.right)) return
        const sides = [node.left, node.right]
        const units = sides.map((side) => levelIn(side, true)).filter((unit) => unit !== undefined)
        const direct = sides.map((side) => levelIn(side, false)).find((unit) => unit !== undefined)
        if (units[0] !== undefined && units.length === 2) refuse(node, units[0])
        else if (direct !== undefined && (direct === 'gain' || !sides.some(isWrittenOut))) refuse(node, direct)
      },
      'BinaryExpression[operator="-"] > UnaryExpression.right[operator="-"]'(/** @type {TSESTree.UnaryExpression} */ node) {
        const unit = levelIn(node.argument, true)
        if (unit !== undefined) refuse(node, unit)
      },
      // A total that grows, or a number that glides from one level to the next.
      'AssignmentExpression[operator=/^[-+]=$/]'(/** @type {TSESTree.AssignmentExpression} */ node) {
        const unit = levelIn(node.right, true) ?? levelIn(node.left, true)
        if (unit !== undefined && !isText(node.left) && !isText(node.right)) refuse(node, unit)
      },
      'AssignmentExpression[operator="="][left.type="Identifier"]'(/** @type {TSESTree.AssignmentExpression} */ node) {
        const unit = isText(node.right) ? undefined : addedTo(node.right, sourceCode.getText(node.left))
        if (unit !== undefined) refuse(node, unit)
      },
      // The same, inside the function that reduce() is given: its first parameter is the total.
      'CallExpression[callee.property.name=/^reduce/] > :function.arguments'(/** @type {TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression} */ node) {
        const [total] = node.params
        const { callee } = /** @type {TSESTree.CallExpression} */ (node.parent)
        const list = callee.type === AST_NODE_TYPES.MemberExpression ? callee.object : undefined
        const isMade = list?.type === AST_NODE_TYPES.CallExpression && list.callee.type === AST_NODE_TYPES.MemberExpression && sourceCode.getText(list.callee.property) === 'map'
        const made = isMade ? list.arguments.flatMap(results).map((one) => levelIn(one, true)).find((unit) => unit !== undefined) : undefined
        for (const result of total?.type === AST_NODE_TYPES.Identifier ? results(node) : []) {
          const isAdded = result.type === AST_NODE_TYPES.BinaryExpression && result.operator === '+'
          const unit = isText(result) ? undefined : addedTo(result, sourceCode.getText(total)) ?? (isAdded ? made : undefined)
          if (unit !== undefined) refuse(result, unit)
        }
      },
    }
  },
})
