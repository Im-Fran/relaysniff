import type { Server } from 'vike/types'
import { app } from './server/app.ts'

export default { fetch: app.fetch } satisfies Server
