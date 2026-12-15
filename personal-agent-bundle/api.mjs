import { fromGateway, fromHost } from './runtime.mjs'
import { personalRemote } from './remote.mjs'
const { TypertRemoteService, Remote } = await fromGateway('@deepseek-ai/dsh-typert-protocol')
const { z } = await fromHost('zod')
const contract = personalRemote(z)

// Apply standard method decorators in plain JS without a host transpilation step.
export class PersonalApi extends TypertRemoteService {
  static inject = ['typert', 'personalTasks']

  constructor(ctx) {
    super(ctx, 'personalApi', { namespace: 'personal' })
    for (const { method, mode } of contract.descriptors) {
      Remote(mode ? { mode } : method)(this[method], {
        name: method, kind: 'method', addInitializer: init => init.call(this),
      })
    }
    ctx.typert.register({
      package: contract.package, face: 'host', schemas: [],
      model: { services: [], events: [], objects: [] }, invocations: contract.descriptors,
    })
  }

  async main() {
    return { sessionId: await this.ctx.personalTasks.ensureMain() }
  }

  act(request) {
    return this.ctx.personalTasks.perform(contract.action.parse(request))
  }

  async *follow(signal) {
    yield* this.ctx.personalTasks.watch(signal)
  }
}
