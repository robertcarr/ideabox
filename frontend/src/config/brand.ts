/**
 * The product's public name. Change it in one place: the stack's `ideaboard:appName` config
 * (deploy_frontend.sh passes it through as VITE_APP_NAME). The default is in vite.config.ts.
 *
 * Only what people see uses this. Internal identifiers (AWS resource names, the
 * `ideaboard_core` package, storage keys) keep the code name "ideaboard" on purpose:
 * renaming them would mean recreating cloud resources and migrating data.
 */
const DEFAULT_NAME = 'Ideaboard';

export const brand = {
  name: (import.meta.env.VITE_APP_NAME as string | undefined)?.trim() || DEFAULT_NAME,
} as const;
