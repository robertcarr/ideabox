/**
 * Sign-in with Cognito: authorization code flow with PKCE (no client secret in the browser).
 * Tokens are kept in sessionStorage, so they do not outlive the browser tab session.
 */
import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts';
import { isAdminToken } from './adminApi';
import { CALLBACK_PATH, type AuthConfig } from './authConfig';

export interface SignedInUser {
  id: string;
  name: string;
  email: string;
  picture?: string;
  /** In the platform-admins group (from the access token): shows the admin area. The admin API checks for itself. */
  isAdmin?: boolean;
}

export function createUserManager(config: AuthConfig, origin: string = window.location.origin): UserManager {
  return new UserManager({
    authority: `https://cognito-idp.${config.region}.amazonaws.com/${config.userPoolId}`,
    client_id: config.clientId,
    redirect_uri: `${origin}${CALLBACK_PATH}`,
    post_logout_redirect_uri: `${origin}/`,
    response_type: 'code',
    scope: 'openid email profile',
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    automaticSilentRenew: true,
  });
}

export function toSignedInUser(user: User): SignedInUser {
  const p = user.profile;
  const email = typeof p.email === 'string' ? p.email : '';
  return {
    id: p.sub,
    email,
    name: (typeof p.name === 'string' && p.name) || email || 'You',
    picture: typeof p.picture === 'string' ? p.picture : undefined,
    isAdmin: isAdminToken(user.access_token),
  };
}

/** Cognito has no standard end-session endpoint; this is its own logout URL. */
export function cognitoLogoutUrl(config: AuthConfig, origin: string = window.location.origin): string {
  const q = new URLSearchParams({ client_id: config.clientId, logout_uri: `${origin}/` });
  return `https://${config.domain}/logout?${q}`;
}
