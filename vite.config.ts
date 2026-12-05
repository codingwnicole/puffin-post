import { execSync } from 'node:child_process'
import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// B17: stamp the git revision into worker + client so the live origin can be verified.
const revision = (() => { try { return execSync('git rev-parse --short HEAD').toString().trim() } catch { return 'unknown' } })()

// S17: never ship client source maps to production; worker maps are not public.
export default defineConfig({
  // Production builds pass WRANGLER_CONFIG=wrangler.production.jsonc (see docs/beta-runbook.md).
  plugins: [react(), cloudflare({ configPath: process.env.WRANGLER_CONFIG })],
  define: { __BUILD_REVISION__: JSON.stringify(revision) },
  build: { sourcemap: false },
})
