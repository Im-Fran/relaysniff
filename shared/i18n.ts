export const LOCALES = ['en', 'es'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'

/** `/es/docs` -> español, `/docs`. El inglés no lleva prefijo. */
export function splitLocale(pathname: string): { locale: Locale; pathname: string } {
  const match = /^\/es(?=\/|$)/.exec(pathname)
  return match ? { locale: 'es', pathname: pathname.slice(match[0].length) || '/' } : { locale: DEFAULT_LOCALE, pathname }
}

export const localizedPath = (locale: Locale, path: string) => (locale === DEFAULT_LOCALE ? path : `/${locale}${path}`)

const en = {
  title: 'relaysniff: is that IP Tor, a proxy, a VPN or a server?',
  description: 'Check for free, without signing up, whether an IP is Tor, a proxy, a VPN or a hosting provider.',
  nav: { main: 'Main', docs: 'Docs', code: 'Code', language: 'Español', dark: 'Dark mode', light: 'Light mode' },
  footer: { licensed: 'Lists under', license: 'CC BY 4.0 with attribution', privacy: 'IP addresses you check are never stored.' },
  home: {
    heading: 'Who is really behind that IP?',
    lead: 'Find out whether an address is Tor, a proxy, a VPN or a server. Free, no sign-up: here, by API or with the full lists.',
    label: 'IPv4 or IPv6 address',
    check: 'Check',
    checking: 'Checking',
    listed: 'is on these lists:',
    unlisted: 'is on no list. That does not guarantee it is a residential connection.',
    yes: 'Yes',
    no: 'No',
    wrong: 'Is this wrong?',
    reportFalse: 'Report a false positive',
    or: 'or',
    reportMissing: 'a missing network',
    public: 'Reports are public.',
    downloads: 'Download the lists',
    downloadsLead: 'If you check many addresses, download the lists and match them on your side: no limits, and no addresses sent to anyone.',
    list: 'List',
    ranges: 'Ranges',
    updated: 'Updated',
    failing: 'the source is failing',
    swarm: ['TOR?', 'PROXY?', 'VPN?', 'HOSTING?'],
    swarmNone: 'NOT LISTED',
  },
  errors: {
    rateLimited: 'Too many checks in a row. Wait a moment and try again.',
    invalid: 'That is not a valid IPv4 or IPv6 address.',
    unavailable: 'The check could not be completed. Check your connection and try again.',
  },
  categories: {
    tor: 'Exit node of the Tor network',
    proxy: 'Open proxy seen in the last 7 days',
    vpn: 'Network of a known VPN provider',
    hosting: 'Data center, cloud or content network',
    bot: 'Reported as a bot in the last 24 hours',
    spam: 'Reported for spam in the last 24 hours',
  },
  notFound: {
    missing: 'That page does not exist',
    failed: 'Something went wrong while loading the page',
    back: 'Go back to the',
    checker: 'IP check',
    read: 'or read the',
    docs: 'docs',
  },
}

const es: typeof en = {
  title: 'relaysniff: ¿esa IP es Tor, un proxy, una VPN o un servidor?',
  description: 'Comprueba gratis y sin registro si una IP es Tor, proxy, VPN o hosting.',
  nav: { main: 'Principal', docs: 'Documentación', code: 'Código', language: 'English', dark: 'Modo oscuro', light: 'Modo claro' },
  footer: { licensed: 'Listas bajo', license: 'CC BY 4.0 con atribuciones', privacy: 'Las IP que consultas no se guardan.' },
  home: {
    heading: '¿Quién está detrás de esa IP?',
    lead: 'Averigua si una dirección es Tor, un proxy, una VPN o un servidor. Gratis y sin registro: aquí, por API o con las listas completas.',
    label: 'Dirección IPv4 o IPv6',
    check: 'Consultar',
    checking: 'Consultando',
    listed: 'está en estas listas:',
    unlisted: 'no está en ninguna lista. Eso no garantiza que sea una conexión residencial.',
    yes: 'Sí',
    no: 'No',
    wrong: '¿No es correcto?',
    reportFalse: 'Reportar un falso positivo',
    or: 'o',
    reportMissing: 'una red que falta',
    public: 'Los reportes son públicos.',
    downloads: 'Descargar las listas',
    downloadsLead: 'Si compruebas muchas IP, descárgalas y compara en tu equipo: sin límites y sin enviar direcciones a nadie.',
    list: 'Lista',
    ranges: 'Rangos',
    updated: 'Actualizada',
    failing: 'la fuente está fallando',
    swarm: ['¿TOR?', '¿PROXY?', '¿VPN?', '¿HOSTING?'],
    swarmNone: 'SIN LISTAR',
  },
  errors: {
    rateLimited: 'Demasiadas consultas seguidas. Espera un momento y vuelve a probar.',
    invalid: 'Esa no es una dirección IPv4 o IPv6 válida.',
    unavailable: 'No se pudo consultar. Revisa tu conexión y vuelve a probar.',
  },
  categories: {
    tor: 'Nodo de salida de la red Tor',
    proxy: 'Proxy abierto visto en los últimos 7 días',
    vpn: 'Red de un proveedor de VPN conocido',
    hosting: 'Centro de datos, nube o red de contenido',
    bot: 'Reportada como bot en las últimas 24 horas',
    spam: 'Reportada por spam en las últimas 24 horas',
  },
  notFound: {
    missing: 'Esa página no existe',
    failed: 'Algo falló al cargar la página',
    back: 'Vuelve a la',
    checker: 'consulta de IP',
    read: 'o lee la',
    docs: 'documentación',
  },
}

export const messages: Record<Locale, typeof en> = { en, es }
