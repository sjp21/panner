import { ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'

// Decibels are not numbers, so the types refuse to add them. A gain has to be one, because it multiplies energy.
const levels = new Set(['gain'])

/**
 * The unit a type from src/core/types.ts carries, if it is one that must not be added.
 * @param {import('typescript').TypeChecker} checker
 * @param {import('typescript').Type} type
 * @returns {string | undefined}
 */
function levelOf(checker, type) {
  const base = checker.getBaseConstraintOfType(type) ?? type
  if (base.isUnion()) {
    return base.types.map((part) => levelOf(checker, part)).find((name) => name !== undefined)
  }
  // TypeScript names a property keyed by the unique symbol `unit` "__@unit@<number>".
  const tag = base.getProperties().find((property) => property.name.startsWith('__@unit@'))
  const value = tag && checker.getTypeOfSymbol(tag)
  return value?.isStringLiteral() && levels.has(value.value) ? value.value : undefined
}

export const noAddingLevels = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      added: 'Do not add {{unit}} values. Add Energy instead, and turn the total into decibels at the end.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()

    /**
     * @param {import('@typescript-eslint/utils').TSESTree.BinaryExpression | import('@typescript-eslint/utils').TSESTree.AssignmentExpression} node
     */
    function refuse(node) {
      const sides = [services.getTypeAtLocation(node.left), services.getTypeAtLocation(node.right)]
      // level + ' dB' makes text, not a sum.
      if (sides.some((type) => type.flags & ts.TypeFlags.StringLike)) return
      const unit = sides.map((type) => levelOf(checker, type)).find((name) => name !== undefined)
      if (unit !== undefined) context.report({ node, messageId: 'added', data: { unit } })
    }

    return {
      'BinaryExpression[operator="+"]': refuse,
      'AssignmentExpression[operator="+="]': refuse,
    }
  },
})
