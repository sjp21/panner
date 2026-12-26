import { AST_NODE_TYPES, ASTUtils, ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'

// Where each way of sending a Max message takes the message's name. Sent to a live.object, "set" and "call"
// change the set: https://docs.cycling74.com/reference/live.object/
const senders = new Map([['outlet', 1], ['messnamed', 1], ['message', 0]])
const writes = new Set(['set', 'call'])
// The classes of Max that can send a message or change the patch.
const reachLive = new Set(['LiveAPI', 'Max', 'Maxobj', 'Patcher'])

export const liveOnlyReads = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      set: 'The tool never changes the user\'s set. Remove ".set" and read with ".get" or an observer instead.',
      call: 'The tool never changes the user\'s set, and ".call" can. Only .call(\'str_for_value\', ...) is allowed, written out like that.',
      remote: 'The tool never changes the user\'s set. Remove "live.remote~", which moves its controls.',
      builds: 'Code in live never makes Max objects, because one of them, live.remote~, moves Live\'s controls. Place the object in the Max patch by hand.',
      sent: 'The tool never changes the user\'s set, and a "{{name}}" message to a live.object can. Give the message another name.',
      unclear: 'Write the message\'s name out as the first thing sent, such as outlet(0, \'level\', value), so this check can see that it is not "set" or "call".',
      renamed: 'Call outlet and messnamed directly, by name, so this check can see what is sent.',
      computed: 'Write the name of the member out, so this check can see that it only reads.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()

    /** @param {import('@typescript-eslint/utils').TSESTree.Node} node */
    function canReachLive(node) {
      return reachLive.has(services.getTypeAtLocation(node).getSymbol()?.name ?? '')
    }

    /**
     * What is wrong with a message that starts with a value of this type, if anything.
     * @param {ts.Type} type
     * @returns {{ messageId: 'sent', data: { name: string } } | { messageId: 'unclear' | 'builds' } | undefined}
     */
    function problemWith(type) {
      if (type.isUnion()) return type.types.map(problemWith).find((problem) => problem !== undefined)
      // Energy and the other special types are a number or text with a tag.
      if (type.isIntersection()) {
        const problems = type.types.map(problemWith)
        return problems.includes(undefined) ? undefined : problems[0]
      }
      if (type.isStringLiteral() && type.value === 'script') return { messageId: 'builds' }
      if (type.isStringLiteral()) return writes.has(type.value) ? { messageId: 'sent', data: { name: type.value } } : undefined
      if (checker.isArrayType(type) || checker.isTupleType(type)) {
        const item = checker.getTypeArguments(/** @type {ts.TypeReference} */ (type))[0]
        return item && problemWith(item)
      }
      const plain = ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Undefined | ts.TypeFlags.Null
      return type.flags & plain ? undefined : { messageId: 'unclear' }
    }

    return {
      CallExpression(node) {
        const { callee } = node
        const sender = callee.type === AST_NODE_TYPES.Identifier ? callee.name
          : callee.type === AST_NODE_TYPES.MemberExpression ? ASTUtils.getPropertyName(callee) : null
        const position = senders.get(sender ?? '')
        if (position === undefined) return
        const spread = node.arguments.slice(0, position + 1).find((argument) => argument.type === AST_NODE_TYPES.SpreadElement)
        /** @type {import('@typescript-eslint/utils').TSESTree.Node | null | undefined} */
        let first = spread ?? node.arguments[position]
        // Max sends a list as a message that starts with the list's first item.
        while (first?.type === AST_NODE_TYPES.ArrayExpression) first = first.elements[0]
        if (!first) return
        /** @type {ReturnType<typeof problemWith>} */
        const problem = first.type === AST_NODE_TYPES.SpreadElement ? { messageId: 'unclear' } : problemWith(services.getTypeAtLocation(first))
        if (problem) context.report({ node, ...problem })
      },
      // Under another name, or handed to something else, nothing could follow what is sent.
      'Identifier[name=/^(outlet|messnamed)$/]'(/** @type {import('@typescript-eslint/utils').TSESTree.Identifier} */ node) {
        if (node.parent.type !== AST_NODE_TYPES.CallExpression || node.parent.callee !== node) context.report({ node, messageId: 'renamed' })
      },
      MemberExpression(node) {
        const name = ASTUtils.getPropertyName(node)
        if (name === null && canReachLive(node.object)) context.report({ node, messageId: 'computed' })
        if (name === 'newdefault' || name === 'newobject') context.report({ node, messageId: 'builds' })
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
