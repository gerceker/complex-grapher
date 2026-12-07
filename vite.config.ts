import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the build works under any folder, such as GitHub Pages'
  // https://<user>.github.io/complex-grapher/ (the app has a single page, no routes).
  base: './',
})
