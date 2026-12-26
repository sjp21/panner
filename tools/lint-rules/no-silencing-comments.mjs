import { ESLintUtils } from '@typescript-eslint/utils'

// ESLint's own switch-off comments, TypeScript's, and the tags that make knip skip an export.
const silencers = /eslint-(?:disable|enable)[\w-]*|@ts-(?:ignore|expect-error|nocheck)|@(?:public|beta|alias)\b/

export const noSilencingComments = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      silenced: 'Delete "{{comment}}" and fix what it hides. Checks are never switched off here.',
    },
  },
  defaultOptions: [],
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const found = silencers.exec(comment.value)
          if (found) context.report({ loc: comment.loc, messageId: 'silenced', data: { comment: found[0] } })
        }
      },
    }
  },
})
