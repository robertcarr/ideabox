import { createContext, useContext } from 'react';
import type { SignedInUser } from '../lib/auth';
import type { ApiClient } from '../lib/http';

export type AuthStatus =
  /** No sign-in configured: local prototype mode. */
  | 'disabled'
  | 'loading'
  | 'signedOut'
  | 'signedIn'
  | 'error';

export interface AuthState {
  status: AuthStatus;
  user: SignedInUser | null;
  error: string | null;
  googleEnabled: boolean;
  /** Calls the Ideaboard API as the signed-in person; null when sign-in is not configured. */
  api: ApiClient | null;
  signIn: (provider?: 'Google') => void;
  signOut: () => void;
}

export const AuthContext = createContext<AuthState>({
  status: 'disabled',
  user: null,
  error: null,
  googleEnabled: false,
  api: null,
  signIn: () => undefined,
  signOut: () => undefined,
});

export function useAuth(): AuthState {
  return useContext(AuthContext);
}
