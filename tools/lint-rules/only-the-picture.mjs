import { ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'

/** @import { TSESTree } from '@typescript-eslint/utils' */

/** Keeps `view` from reading the messages from Live, so that everything it shows comes from the picture. */
export const onlyThePicture = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      message: 'This reads a message from Live. Give it to receive() as it is, and take what is shown from the picture that look() returns. Otherwise what is drawn, hovered and read can disagree.',
      second: 'The page keeps one model, and every message goes to it. A second one can hear less, and then two parts of the page disagree.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)

    /** Whether it is one of the messages in FromLive. @param {TSESTree.Node} node */
    const isMessage = (node) => {
      const type = services.getTypeAtLocation(node)
      return (type.isUnion() ? type.types : [type]).some((part) => (part.getProperty('kind')?.declarations ?? []).some((made) => {
        const alias = ts.findAncestor(made, ts.isTypeAliasDeclaration)
        return alias?.name.text === 'FromLive'
      }))
    }
    /** @param {TSESTree.Node} node */
    const refuse = (node) => { if (isMessage(node)) context.report({ node, messageId: 'message' }) }

    /** @type {TSESTree.CallExpression[]} */
    const started = []

    return {
      'CallExpression[callee.name="start"]'(/** @type {TSESTree.CallExpression} */ node) {
        if (started.push(node) > 1) context.report({ node, messageId: 'second' })
      },
      'MemberExpression > .object': refuse,
      ObjectPattern: refuse,
      'SpreadElement > .argument': refuse,
      'ForInStatement > .right': refuse,
      'BinaryExpression[operator="in"]'(/** @type {TSESTree.BinaryExpression} */ node) {
        const name = services.getTypeAtLocation(node.left)
        if (!(name.isStringLiteral() && name.value === 'refused')) refuse(node.right)
      },
      // Only receive() may have one, and a function in this folder that says in its type that it takes one.
      'CallExpression, NewExpression'(/** @type {TSESTree.CallExpression | TSESTree.NewExpression} */ node) {
        const checker = services.program.getTypeChecker()
        for (const argument of node.arguments) {
          const given = services.esTreeNodeToTSNodeMap.get(argument)
          const taken = ts.isExpression(given) ? checker.getContextualType(given) : undefined
          const says = taken && (taken.isUnion() ? taken.types : [taken]).some((part) => part.getProperty('kind') !== undefined)
          if (!says) refuse(argument)
        }
      },
    }
  },
})
