import { AST_NODE_TYPES, ASTUtils, ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'

// Where each way of sending a Max message takes the message's name. Sent to a live.object, "set" and "call"
// change the set: https://docs.cycling74.com/reference/live.object/
const senders = new Map([['outlet', 1], ['messnamed', 1], ['message', 0]])
const writes = new Set(['set', 'call'])
// The one thing the tool may change, on pressing Set up: where its own inputs listen.
const writer = /\/src\/live\/max-inputs\.ts$/
const ownInput = 'this_device audio_inputs '
const routings = new Set(['routing_type', 'routing_channel'])
const builders = new Set(['newdefault', 'newobject'])
// What must never be used under a name that this check cannot read.
const risky = new Set([...writes, ...builders, ...senders.keys()])

// Types that say nothing about whether the value is a function. The last one is every type that only the caller knows, such as T.
const hidesWhatItIs = ts.TypeFlags.Unknown | ts.TypeFlags.NonPrimitive | ts.TypeFlags.Instantiable

export const liveOnlyReads = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      set: 'The tool never changes the user\'s set. Remove ".set" and read with ".get" or an observer instead. Only Set up may write, and only where the tool\'s own inputs listen, in src/live/max-inputs.ts.',
      call: 'The tool never changes the user\'s set, and ".call" can. Only .call(\'str_for_value\', ...) is allowed, written out like that.',
      remote: 'The tool never changes the user\'s set. Remove "live.remote~", which moves its controls.',
      builds: 'Code in live never makes Max objects, because one of them, live.remote~, moves Live\'s controls. Place the object in the Max patch by hand.',
      sent: 'The tool never changes the user\'s set, and a "{{name}}" message to a live.object can. Give the message another name.',
      unclear: 'Write the message\'s name out as the first thing sent, such as outlet(0, \'level\', value), so this check can see that it is not "set" or "call".',
      renamed: 'Call outlet and messnamed directly, by name, so this check can see what is sent.',
      indirect: 'Send the message directly, by name, so this check can see what is sent, such as box.message(\'level\', value). If it is not a message to send, give it a type such as string.',
      computed: 'Write the name of the member out, so this check can see that it only reads.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()

    /**
     * Everything a value of this type can be: each half of "LiveAPI | undefined", and LiveAPI itself for "T extends LiveAPI".
     * @param {ts.Type} type
     * @returns {ts.Type[]}
     */
    function partsOf(type) {
      const real = checker.getBaseConstraintOfType(type) ?? type
      return real.isUnion() ? real.types : [real]
    }

    /** Whether it could be a function. An error has a "message" too, but that is text. @param {ts.Type} type */
    const canBeCalled = (type) => partsOf(type).some((part) => part.getCallSignatures().length > 0 || (part.flags & hidesWhatItIs) !== 0)

    /**
     * Whether this is new LiveAPI(told, `this_device audio_inputs ${number}`).set('routing_type' or 'routing_channel', ...), written out like that.
     * @param {import('@typescript-eslint/utils').TSESTree.MemberExpression} member
     */
    function isSettingAnOwnInput({ object, parent }) {
      if (!writer.test(context.filename.replaceAll('\\', '/'))) return false
      if (object.type !== AST_NODE_TYPES.NewExpression || object.callee.type !== AST_NODE_TYPES.Identifier || object.callee.name !== 'LiveAPI') return false
      const [told, path] = object.arguments
      const isOfMax = context.sourceCode.getScope(object).references.some(({ identifier, resolved }) => identifier === object.callee && (resolved?.defs.length ?? 0) === 0)
      if (!isOfMax || (told?.type !== AST_NODE_TYPES.ArrowFunctionExpression && told?.type !== AST_NODE_TYPES.Literal)) return false
      const [property] = parent.type === AST_NODE_TYPES.CallExpression && parent.callee.type === AST_NODE_TYPES.MemberExpression && parent.callee.object === object ? parent.arguments : []
      if (path?.type !== AST_NODE_TYPES.TemplateLiteral || !property || property.type === AST_NODE_TYPES.SpreadElement) return false
      const [place, ...more] = path.expressions
      const isOwn = place !== undefined && more.length === 0 && path.quasis.map(({ value }) => value.cooked).join('|') === `${ownInput}|`
        && partsOf(services.getTypeAtLocation(place)).every((part) => (part.flags & ts.TypeFlags.NumberLike) !== 0)
      return isOwn && partsOf(services.getTypeAtLocation(property)).every((part) => part.isStringLiteral() && routings.has(part.value))
    }

    /** Whether only the caller knows what it is, as with keyof T. @param {ts.Type} type */
    const isOpen = (type) => (type.isUnion() ? type.types : [type]).some((part) => (part.flags & ts.TypeFlags.Instantiable) !== 0)

    /**
     * Whether `taken`, a member of `object`, could change the set, when only the type of its name is known.
     * @param {import('@typescript-eslint/utils').TSESTree.Node} object
     * @param {import('@typescript-eslint/utils').TSESTree.Node} key
     * @param {import('@typescript-eslint/utils').TSESTree.Node} taken
     */
    function hidesTheMember(object, key, taken) {
      const name = services.getTypeAtLocation(key)
      const names = partsOf(name).flatMap((part) => {
        if (part.isStringLiteral()) return risky.has(part.value) ? [part.value] : []
        return part.flags & ts.TypeFlags.String ? [...risky] : []
      })
      // Then the caller could hand in a LiveAPI and "set".
      if (names.length > 0 && isOpen(name) && canBeCalled(services.getTypeAtLocation(taken))) return true
      return partsOf(services.getTypeAtLocation(object)).some((part) => names.some((risk) => {
        const member = checker.getPropertyOfType(part, risk)
        return member !== undefined && canBeCalled(checker.getTypeOfSymbol(member))
      }))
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
        const isList = first?.type === AST_NODE_TYPES.ArrayExpression
        while (first?.type === AST_NODE_TYPES.ArrayExpression) first = first.elements[0]
        if (!first && !isList) return
        /** @type {ReturnType<typeof problemWith>} */
        const problem = !first || first.type === AST_NODE_TYPES.SpreadElement ? { messageId: 'unclear' } : problemWith(services.getTypeAtLocation(first))
        if (problem) context.report({ node, ...problem })
      },
      // Under another name, or handed to something else, nothing could follow what is sent.
      'Identifier[name=/^(outlet|messnamed)$/]'(/** @type {import('@typescript-eslint/utils').TSESTree.Identifier} */ node) {
        if (node.parent.type !== AST_NODE_TYPES.CallExpression || node.parent.callee !== node) context.report({ node, messageId: 'renamed' })
      },
      MemberExpression(node) {
        const name = ASTUtils.getPropertyName(node)
        if (name === null && hidesTheMember(node.object, node.property, node)) context.report({ node, messageId: 'computed' })
        const isCalled = node.parent.type === AST_NODE_TYPES.CallExpression && node.parent.callee === node
        if (senders.has(name ?? '') && !isCalled && canBeCalled(services.getTypeAtLocation(node))) context.report({ node, messageId: 'indirect' })
        if (builders.has(name ?? '')) context.report({ node, messageId: 'builds' })
        if (name === 'set' && !isSettingAnOwnInput(node)) context.report({ node, messageId: 'set' })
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
        if (name === null && hidesTheMember(node.parent, node.key, node.value)) context.report({ node, messageId: 'computed' })
        if (builders.has(name ?? '')) context.report({ node, messageId: 'builds' })
        if (senders.has(name ?? '') && canBeCalled(services.getTypeAtLocation(node.value))) context.report({ node, messageId: 'indirect' })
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
