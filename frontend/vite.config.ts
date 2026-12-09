import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // The public product name (see src/config/brand.ts). Deploys set it from the stack via
  // .env.production.local; any other build gets this default, so the page title never shows
  // an unreplaced %VITE_APP_NAME%. Only fill it in when nothing else did: values already in
  // the process environment would override the .env files.
  if (!loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_NAME) process.env.VITE_APP_NAME = 'Ideaboard';
  return { plugins: [react()] };
})
