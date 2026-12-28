declare module 'cloudflare:workers' {
  export const env: {
    ASSETS: { fetch(url: string): Promise<Response> }
    API_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> }
  }
}

declare module 'vike:server' {
  const server: { fetch(request: Request, env: unknown, ctx: unknown): Response | Promise<Response> }
  export default server
}
