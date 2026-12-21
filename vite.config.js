import { defineConfig } from 'vite'

export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'vue' },
  build: { chunkSizeWarningLimit: 1500 }
})
