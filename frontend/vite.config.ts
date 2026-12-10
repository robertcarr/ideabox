import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'

/** The git commit this build is made from ("-dirty" with uncommitted changes), or "dev" without git. */
function gitBuildId(): string {
  try {
    const sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    const dirty = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    return dirty ? `${sha}-dirty` : sha
  } catch {
    return 'dev'
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  // The public product name (see src/config/brand.ts). Deploys set it from the stack via
  // .env.production.local; any other build gets this default, so the page title never shows
  // an unreplaced %VITE_APP_NAME%. Only fill it in when nothing else did: values already in
  // the process environment would override the .env files.
  if (!env.VITE_APP_NAME) process.env.VITE_APP_NAME = 'Ideaboard'
  // What is running, shown in the top bar (src/config/build.ts): the product version from
  // package.json, the commit (deploy_frontend.sh passes it as VITE_APP_VERSION) and the build time.
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
  const build = { version: pkg.version, id: env.VITE_APP_VERSION || gitBuildId(), builtAt: new Date().toISOString() }
  return { plugins: [react()], define: { __APP_BUILD__: JSON.stringify(build) } }
})
