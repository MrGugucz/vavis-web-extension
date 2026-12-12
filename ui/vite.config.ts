import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import path from 'node:path'
import fs from 'node:fs'

// Grafika Gugu Studios (Wlšek, tlapky, intro, logo, zvuky) je v src/brand a upravené verze ji nesmí šířit (BRAND.md).
// Když složka brand chybí, použije se src/brand-neutral – aplikace se postaví bez ní.
const src = path.resolve(import.meta.dirname, 'src')
const brand = fs.existsSync(path.join(src, 'brand')) ? path.join(src, 'brand') : path.join(src, 'brand-neutral')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@brand': brand, '@': src } },
  server: { port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
})
