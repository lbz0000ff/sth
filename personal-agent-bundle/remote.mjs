// Shared wire contract for the browser and the host. Only the host owns validation.
export function personalRemote(z) {
  const pkg = '@local/dsh-personal-agent'
  const codec = (typeSymbol, create) => ({ mode: 'strict', typeSymbol, create })
  const topic = z.strictObject({
    id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
    aliases: z.array(z.string().trim().min(3).max(96)).min(1).max(8),
    version: z.number().int().positive(),
    decision: z.string().trim().min(1).max(600),
    openQuestion: z.string().trim().max(400).optional(),
    nextStep: z.string().trim().max(400).optional(),
    source: z.string().trim().min(1).max(240),
  })
  const action = z.discriminatedUnion('action', [
    ...['cancel', 'detail'].map(action => z.strictObject({ action: z.literal(action), id: z.string().uuid() })),
    z.strictObject({action:z.literal('seen'),id:z.string().uuid(),attempt:z.number().int().positive().optional()}),
    z.strictObject({action:z.literal('followup'),id:z.string().uuid(),text:z.string().trim().min(1).max(12000),key:z.string().uuid()}),
    z.strictObject({ action: z.literal('search'), query:z.string().trim().min(1).max(100), before:z.number().int().positive().optional() }),
    z.strictObject({ action: z.literal('topics') }),
    z.strictObject({ action: z.literal('dismiss'), id: z.string().uuid() }),
    z.strictObject({ action: z.literal('save'), topic, draftId: z.string().uuid().optional(), revision: z.string().length(64) }),
    z.strictObject({ action: z.literal('remove'), id: z.string().max(64), revision: z.string().length(64) }),
    z.strictObject({ action: z.literal('schedule-toggle'), id: z.string().min(1).max(120), expectedUpdatedAt: z.string().min(1).max(80), resume: z.boolean() }),
    z.strictObject({ action: z.literal('schedule-delete'), id: z.string().min(1).max(120), expectedUpdatedAt: z.string().min(1).max(80) }),
  ])
  const descriptors = ['main', 'act', 'follow'].map(method => ({
    id: pkg + '#personal/' + method, service: 'personalApi', namespace: 'personal', method,
    invocation: { kind: 'direct' },
    parameters: method === 'act' ? [{ name: 'request', wire: 'request', source: 'json', codec: codec('Action', () => action) }] : [],
    ...(method === 'follow' ? { mode: 'stream', cancellation: { parameter: 'signal' } } : {}),
    result: codec('PersonalResponse', () => z.json()),
  }))
  return { package: pkg, descriptors, topic, action }
}
