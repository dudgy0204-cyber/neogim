declare const __AMPLIFY_BACKEND_URL__: string
declare const __AMPLIFY_BACKEND_PUBLISHABLE_KEY__: string

export interface AmplifyEnv {
  url: string
  publishableKey: string
  configured: boolean
}

/** Injected at build time by vite.config.ts from AMPLIFY_BACKEND_URL / AMPLIFY_BACKEND_PUBLISHABLE_KEY. */
export const AMPLIFY_ENV: AmplifyEnv = (() => {
  const url = typeof __AMPLIFY_BACKEND_URL__ === 'string' ? __AMPLIFY_BACKEND_URL__ : ''
  const publishableKey =
    typeof __AMPLIFY_BACKEND_PUBLISHABLE_KEY__ === 'string' ? __AMPLIFY_BACKEND_PUBLISHABLE_KEY__ : ''
  return { url, publishableKey, configured: url.length > 0 && publishableKey.length > 0 }
})()
