import type { Config } from 'vike/types'
import vikeReact from 'vike-react/config'

export default {
  extends: [vikeReact],
  // Without `keepDistServer`, Vike drops the server once everything is pre-rendered and the API disappears.
  prerender: { keepDistServer: true },
} satisfies Config
