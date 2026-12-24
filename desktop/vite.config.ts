import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/renderer'),
  base: './',
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, 'dist/renderer'),
    emptyOutDir: true,
    target: 'chrome120',
    rollupOptions: {
      input: {
        dashboard: resolve(import.meta.dirname, 'src/renderer/dashboard.html'),
        overlay: resolve(import.meta.dirname, 'src/renderer/overlay.html'),
        underline: resolve(import.meta.dirname, 'src/renderer/underline.html'),
        pill: resolve(import.meta.dirname, 'src/renderer/pill.html'),
        card: resolve(import.meta.dirname, 'src/renderer/card.html'),
        assist: resolve(import.meta.dirname, 'src/renderer/assist.html'),
      },
    },
  },
})
