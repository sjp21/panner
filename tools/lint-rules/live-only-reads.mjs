import { AST_NODE_TYPES, ASTUtils, ESLintUtils } from '@typescript-eslint/utils'

export const liveOnlyReads = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      set: 'The tool never changes the user\'s set. Remove ".set" and read with ".get" or an observer instead.',
      call: 'The tool never changes the user\'s set, and ".call" can. Only .call(\'str_for_value\', ...) is allowed, written out like that.',
      remote: 'The tool never changes the user\'s set. Remove "live.remote~", which moves its controls.',
      computed: 'Write the name of the LiveAPI member out, so this check can see that it only reads.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)

    /** @param {import('@typescript-eslint/utils').TSESTree.Node} node */
    function isLiveApi(node) {
      return services.getTypeAtLocation(node).getSymbol()?.name === 'LiveAPI'
    }

    return {
      MemberExpression(node) {
        const name = ASTUtils.getPropertyName(node)
        if (name === null && isLiveApi(node.object)) context.report({ node, messageId: 'computed' })
        if (name === 'set') context.report({ node, messageId: 'set' })
        if (name === 'call') {
          const { parent } = node
          const first = parent.type === AST_NODE_TYPES.CallExpression && parent.callee === node ? parent.arguments[0] : undefined
          const allowed = first?.type === AST_NODE_TYPES.Literal && first.value === 'str_for_value'
          if (!allowed) context.report({ node, messageId: 'call' })
        }
      },
      'ObjectPattern > Property'(/** @type {import('@typescript-eslint/utils').TSESTree.Property} */ node) {
        const name = ASTUtils.getPropertyName(node)
        if (name === 'set' || name === 'call') context.report({ node, messageId: name })
      },
      Literal(node) {
        if (typeof node.value === 'string' && node.value.includes('live.remote~')) {
          context.report({ node, messageId: 'remote' })
        }
      },
      TemplateElement(node) {
        if (node.value.raw.includes('live.remote~')) context.report({ node, messageId: 'remote' })
      },
    }
  },
})
