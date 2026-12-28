declare module 'cloudflare:workers' {
  type Limiter = { limit(options: { key: string }): Promise<{ success: boolean }> }
  export const env: {
    ASSETS: { fetch(url: string): Promise<Response> }
    API_LIMITER: Limiter
    REPORT_LIMITER: Limiter
    REPORT_CALLER_LIMITER: Limiter
    DB: import('./reports.ts').Db
    REPORTS: import('./publish.ts').Kv & {
      get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>
      get(key: string, type: 'text'): Promise<string | null>
    }
    REPORT_HMAC_SECRET?: string
    REPORT_WINDOW_HOURS: number
    REPORT_MIN_REPORTERS: number
    REPORT_MIN_TOTAL: number
  }
}

declare module 'vike:server' {
  const server: { fetch(request: Request, env: unknown, ctx: unknown): Response | Promise<Response> }
  export default server
}
