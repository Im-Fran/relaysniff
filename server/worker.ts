/** Worker entry. `vike:server` only takes Vike's default export, so `scheduled` has to be added here. */
import server from 'vike:server'

export default {
  fetch: server.fetch,
  scheduled: async () => {},
}
