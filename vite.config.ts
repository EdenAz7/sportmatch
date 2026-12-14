import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Web: served from https://edenaz7.github.io/sportmatch/
// Native (vite build --mode native): files are loaded from the app bundle root
export default defineConfig(({ mode }) => ({
  base: mode === 'native' ? '/' : '/sportmatch/',
  plugins: [react(), tailwindcss()],
}))
