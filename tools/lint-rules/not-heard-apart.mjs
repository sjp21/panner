import { AST_NODE_TYPES, ASTUtils, ESLintUtils } from '@typescript-eslint/utils'

/** @import { TSESTree } from '@typescript-eslint/utils' */

const unheard = 'nothing heard yet'
/** Answers that show nothing by themselves, such as flat ground. */
const showsNothing = /^(?:0|false|""|\[\]|-Infinity)$/

/** Makes `view` read a spot through answerFor, with an answer of its own for "nothing heard yet". */
export const notHeardApart = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      door: 'Read a spot with answerFor(spot, { heard, silent, "nothing heard yet" }) from core/spot. Then all three get an answer, and a section nobody has played cannot look like free space.',
      own: '"nothing heard yet" and "silent" get the same answer here. Give each its own words or color, or a section nobody has played can look like free space. An answer that shows nothing can be shared, such as 0 or false.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()

    /** Refuses reading a spot that nobody may have heard yet by itself. @param {TSESTree.Node} read @param {TSESTree.Node} from */
    const door = (read, from) => {
      const state = services.getTypeAtLocation(from).getProperty('state')
      const states = state && checker.getTypeOfSymbol(state)
      if (states?.isUnion() && states.types.some((type) => type.isStringLiteral() && type.value === unheard)) context.report({ node: read, messageId: 'door' })
    }

    /** The code of an answer, or what it says, whichever quotation marks are around it. @param {TSESTree.Expression} answer */
    const asWritten = (answer) => {
      const known = ASTUtils.getStaticValue(answer, context.sourceCode.getScope(answer))?.value
      return typeof known === 'string' ? JSON.stringify(known) : context.sourceCode.getText(answer)
    }

    return {
      ':matches(MemberExpression[property.name=/^(?:state|level)$/], MemberExpression[property.value=/^(?:state|level)$/])'(/** @type {TSESTree.MemberExpression} */ node) { door(node, node.object) },
      'BinaryExpression[operator="in"]'(/** @type {TSESTree.BinaryExpression} */ node) { door(node, node.right) },
      ObjectPattern(node) { door(node, node) },
      'CallExpression[callee.name="answerFor"] > ObjectExpression'(/** @type {TSESTree.ObjectExpression} */ node) {
        /** @param {string} name */
        const answer = (name) => node.properties.flatMap((one) => (one.type === AST_NODE_TYPES.Property && ('value' in one.key ? one.key.value : context.sourceCode.getText(one.key)) === name ? [one.value] : [])).at(0)
        const [silent, notYet] = [answer('silent'), answer(unheard)]
        if (!silent || !notYet) return
        const same = asWritten(notYet)
        if (asWritten(silent) === same && !showsNothing.test(same)) context.report({ node: notYet, messageId: 'own' })
      },
    }
  },
})
