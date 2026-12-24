import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** GitHub Pages needs .nojekyll so folders and files that start with an underscore are served. */
function ghPagesNoJekyll(): Plugin {
  return {
    name: 'pencraft-gh-pages',
    apply: 'build',
    closeBundle() {
      writeFileSync(resolve('dist/.nojekyll'), '')
    },
  }
}

// The site is served from https://habiff.github.io/pencraft/.
export default defineConfig({
  base: '/pencraft/',
  plugins: [react(), tailwindcss(), ghPagesNoJekyll()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: { port: 5173, strictPort: false },
})
