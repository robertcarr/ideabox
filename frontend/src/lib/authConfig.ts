/**
 * Sign-in settings, written into .env.production.local by scripts/deploy_frontend.sh
 * from the Pulumi stack outputs. With none set (plain `npm run dev`), the app runs
 * without sign-in on local prototype data, as before.
 */
export interface AuthConfig {
  region: string;
  userPoolId: string;
  clientId: string;
  /** Cognito hosted UI domain, e.g. ideaboard-dev-123456.auth.us-west-2.amazoncognito.com */
  domain: string;
  apiUrl: string;
  googleEnabled: boolean;
}

type Env = Record<string, string | boolean | undefined>;

export function readAuthConfig(env: Env = import.meta.env): AuthConfig | null {
  const get = (k: string) => (typeof env[k] === 'string' ? (env[k] as string).trim() : '');
  const config = {
    region: get('VITE_REGION'),
    userPoolId: get('VITE_USER_POOL_ID'),
    clientId: get('VITE_USER_POOL_CLIENT_ID'),
    domain: get('VITE_AUTH_DOMAIN'),
    apiUrl: get('VITE_API_URL').replace(/\/$/, ''),
    googleEnabled: get('VITE_GOOGLE_SIGN_IN') === 'enabled',
  };
  const required = [config.region, config.userPoolId, config.clientId, config.domain, config.apiUrl];
  return required.every(Boolean) ? config : null;
}

export const CALLBACK_PATH = '/auth/callback';
