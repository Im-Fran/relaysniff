import { describe, expect, test } from 'vitest'
import { localizedPath, messages, splitLocale } from '../shared/i18n.ts'

describe('i18n', () => {
  test('English is the default and Spanish lives under /es', () => {
    expect(splitLocale('/')).toEqual({ locale: 'en', pathname: '/' })
    expect(splitLocale('/docs')).toEqual({ locale: 'en', pathname: '/docs' })
    expect(splitLocale('/es')).toEqual({ locale: 'es', pathname: '/' })
    expect(splitLocale('/es/')).toEqual({ locale: 'es', pathname: '/' })
    expect(splitLocale('/es/docs')).toEqual({ locale: 'es', pathname: '/docs' })
    expect(splitLocale('/especial')).toEqual({ locale: 'en', pathname: '/especial' })
  })

  test('builds links for each language', () => {
    expect(localizedPath('en', '/docs')).toBe('/docs')
    expect(localizedPath('es', '/docs')).toBe('/es/docs')
    expect(localizedPath('es', '/')).toBe('/es/')
  })

  test('both languages say everything', () => {
    const keys = (value: object): string[] =>
      Object.entries(value).flatMap(([k, v]) => (typeof v === 'object' ? keys(v).map((c) => `${k}.${c}`) : [k]))
    expect(keys(messages.es)).toEqual(keys(messages.en))
    expect(Object.values(messages.en).every(Boolean)).toBe(true)
  })
})
