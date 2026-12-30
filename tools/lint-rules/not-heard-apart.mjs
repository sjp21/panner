import { AST_NODE_TYPES, ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'

/** @import { TSESTree } from '@typescript-eslint/utils' */
/** @import { Type } from 'typescript' */

const unheard = new Set(['nothing heard yet', 'not heard'])

/** @param {Type} type */
const partsOf = (type) => (type.isUnion() ? type.types : [type])
/** @param {Type} type */
const isUnheard = (type) => type.isStringLiteral() && unheard.has(type.value)

/** Makes `view` give "nothing heard yet" an answer of its own. */
export const notHeardApart = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      door: 'Read a spot with answerFor(spot, { heard, silent, "nothing heard yet" }) from core/spot. Then all three get an answer, and a section nobody has played cannot look like free space.',
      name: 'Where nobody has played anything, this is the text "{{name}}". Ask for that by name first, so that it cannot pass for silence.',
      spread: 'Write the three answers out here, so that this can see that "{{name}}" has one of its own.',
      own: '"{{name}}" shares its answer with something else here. Give it an answer of its own, or a section nobody has played can look like free space.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const checker = services.program.getTypeChecker()
    const { sourceCode } = context

    /** @param {Type} type */
    const saysUnheard = (type) => partsOf(type).flatMap((part) => part.getProperty('state') ?? []).flatMap((state) => partsOf(checker.getTypeOfSymbol(state))).some(isUnheard)
    /** Whether it is a spot that nobody may have heard yet. @param {TSESTree.Node} node */
    const isSpot = (node) => saysUnheard(services.getTypeAtLocation(node))
    /** @param {TSESTree.Node} node */
    const door = (node) => { context.report({ node, messageId: 'door' }) }
    /** @param {TSESTree.Node} node @param {string} name */
    const own = (node, name) => { context.report({ node, messageId: 'own', data: { name } }) }

    /**
     * A comparison with "not heard" or "nothing heard yet", and what is compared.
     * @param {TSESTree.Node} node
     */
    const asked = (node) => {
      if (node.type !== AST_NODE_TYPES.BinaryExpression || !/^[!=]==?$/.test(node.operator)) return undefined
      const [named, subject] = isUnheard(services.getTypeAtLocation(node.left)) ? [node.left, node.right] : [node.right, node.left]
      const type = services.getTypeAtLocation(named)
      return type.isStringLiteral() && unheard.has(type.value) ? { name: type.value, about: sourceCode.getText(subject), isIt: node.operator.startsWith('=') } : undefined
    }
    /** @param {TSESTree.Expression} node @param {string} operator @returns {TSESTree.Expression[]} */
    const joined = (node, operator) =>
      (node.type === AST_NODE_TYPES.LogicalExpression && node.operator === operator ? [...joined(node.left, operator), ...joined(node.right, operator)] : [node])
    /** Whether a comparison asks what else the same thing is. @param {TSESTree.Expression} node @param {string} about */
    const asksMore = (node, about) => node.type === AST_NODE_TYPES.BinaryExpression && /^(?:[!=]==?|in)$/.test(node.operator)
      && asked(node) === undefined && [node.left, node.right].some((side) => {
      const text = sourceCode.getText(side)
      return text === about || text.startsWith(`${about}.`)
    })

    /** Everything that a statement or an expression can come to, one text for each. @param {TSESTree.Node | null | undefined} node @returns {string[]} */
    const answersIn = (node) => {
      if (!node) return []
      if (node.type === AST_NODE_TYPES.BlockStatement && node.body.length === 1) return answersIn(node.body[0])
      if (node.type === AST_NODE_TYPES.ConditionalExpression || node.type === AST_NODE_TYPES.IfStatement) return [...answersIn(node.consequent), ...answersIn(node.alternate)]
      if (node.type === AST_NODE_TYPES.ReturnStatement && node.argument) return answersIn(node.argument)
      if (node.type === AST_NODE_TYPES.ExpressionStatement) return answersIn(node.expression)
      if (node.type === AST_NODE_TYPES.ArrowFunctionExpression && node.params.length === 0) return answersIn(node.body)
      const type = services.getTypeAtLocation(node)
      return [type.isStringLiteral() || type.isNumberLiteral() ? JSON.stringify(type.value) : sourceCode.getText(node)]
    }
    /** The object that a value is, or that a small function gives. @param {TSESTree.Node} node @returns {TSESTree.ObjectExpression | undefined} */
    const objectIn = (node) => (node.type === AST_NODE_TYPES.ObjectExpression ? node : node.type === AST_NODE_TYPES.ArrowFunctionExpression ? objectIn(node.body) : undefined)
    /** What each field of it is, such as its color. @param {TSESTree.Node} node */
    const fieldsIn = (node) => (objectIn(node)?.properties ?? []).flatMap((field) => (field.type === AST_NODE_TYPES.Property ? answersIn(field.value).map((value) => `${sourceCode.getText(field.key)}: ${value}`) : []))
    /** The statement that runs if this one did not leave. @param {TSESTree.IfStatement} node */
    const after = ({ parent, range }) =>
      ('body' in parent && Array.isArray(parent.body) ? parent.body.find((other) => other.range[0] >= range[1]) : undefined)

    return {
      'MemberExpression[property.name=/^(?:state|level)$/]'(/** @type {TSESTree.MemberExpression} */ node) {
        if (isSpot(node.object)) door(node)
      },
      'MemberExpression[computed=true]'(/** @type {TSESTree.MemberExpression} */ node) {
        if (isSpot(node.object)) door(node)
      },
      ObjectPattern(node) {
        if (isSpot(node)) door(node)
      },
      'BinaryExpression[operator="in"]'(/** @type {TSESTree.BinaryExpression} */ node) {
        if (isSpot(node.right)) door(node)
      },
      // Handed to something that no longer knows that nobody may have heard it.
      'CallExpression > .arguments'(/** @type {TSESTree.CallExpressionArgument} */ node) {
        const given = services.esTreeNodeToTSNodeMap.get(node)
        const taken = ts.isExpression(given) ? checker.getContextualType(given) : undefined
        if (isSpot(node) && !(taken && saysUnheard(taken))) door(node)
      },
      ':matches(UnaryExpression[operator="typeof"] > .argument, MemberExpression > .object)'(/** @type {TSESTree.Expression} */ node) {
        const text = partsOf(services.getTypeAtLocation(node)).find(isUnheard)
        if (text?.isStringLiteral()) context.report({ node, messageId: 'name', data: { name: text.value } })
      },
      ObjectExpression(node) {
        const named = node.properties.flatMap((property) => (property.type === AST_NODE_TYPES.Property ? [{ property, key: 'value' in property.key ? String(property.key.value) : sourceCode.getText(property.key) }] : []))
        for (const { property, key } of named) {
          if (!unheard.has(key)) continue
          if (node.properties.some(({ type }) => type === AST_NODE_TYPES.SpreadElement)) context.report({ node: property, messageId: 'spread', data: { name: key } })
          const answers = [...answersIn(property.value), ...fieldsIn(property.value)]
          const others = named.filter((other) => other.property !== property).flatMap(({ property: { value } }) => [...answersIn(value), ...fieldsIn(value)])
          if (answers.some((answer) => others.includes(answer))) own(property, key)
        }
      },
      'SwitchCase[test]'(/** @type {TSESTree.SwitchCase & { parent: TSESTree.SwitchStatement }} */ node) {
        const type = node.test && services.getTypeAtLocation(node.test)
        if (!type?.isStringLiteral() || !isUnheard(type)) return
        const others = node.parent.cases.filter((other) => other !== node).flatMap(({ consequent }) => consequent.flatMap(answersIn))
        // With nothing of its own it falls through to the next one.
        if (node.consequent.length === 0 || node.consequent.filter(({ type: kind }) => kind !== AST_NODE_TYPES.BreakStatement).flatMap(answersIn).some((answer) => others.includes(answer))) own(node, type.value)
      },
      LogicalExpression(node) {
        if (node.parent.type === AST_NODE_TYPES.LogicalExpression && node.parent.operator === node.operator) return
        const parts = joined(node, node.operator)
        for (const part of parts) {
          const question = asked(part)
          if (question && question.isIt === (node.operator === '||') && parts.some((other) => asksMore(other, question.about))) own(node, question.name)
        }
      },
      'ConditionalExpression, IfStatement'(/** @type {TSESTree.ConditionalExpression | TSESTree.IfStatement} */ node) {
        const question = asked(node.test)
        if (!question) return
        const otherwise = node.alternate ?? (node.type === AST_NODE_TYPES.IfStatement ? after(node) : undefined)
        const [unheardAnswers, others] = question.isIt ? [node.consequent, otherwise] : [otherwise, node.consequent]
        const known = answersIn(others)
        if (answersIn(unheardAnswers).some((answer) => known.includes(answer))) own(node, question.name)
      },
    }
  },
})
