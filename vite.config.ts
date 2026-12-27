import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Amplify Gen 3 sets AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY while the app
// builds and runs. Vite only exposes VITE_* variables to client code, so we inline both
// (plus optional VITE_* overrides for local development) as compile-time constants.
// Neither value is a secret: the publishable key grants the `anon` role and is gated by RLS.
const amplifyUrl =
  process.env.AMPLIFY_BACKEND_URL ?? process.env.VITE_AMPLIFY_BACKEND_URL ?? ''
const amplifyKey =
  process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ??
  process.env.VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY ??
  ''

export default defineConfig({
  plugins: [react()],
  define: {
    __AMPLIFY_BACKEND_URL__: JSON.stringify(amplifyUrl),
    __AMPLIFY_BACKEND_PUBLISHABLE_KEY__: JSON.stringify(amplifyKey),
  },
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 4173, host: '127.0.0.1' },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
