declare module 'cloudflare:workers' {
  export const env: {
    ASSETS: { fetch(url: string): Promise<Response> }
    API_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> }
  }
}
