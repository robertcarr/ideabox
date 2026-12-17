import { Box, CircularProgress, Paper, Stack, Typography } from '@mui/material';
import type { UserManager } from 'oidc-client-ts';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthContext, useAuth, type AuthState, type AuthStatus } from '../../hooks/useAuth';
import { cognitoLogoutUrl, createUserManager, toSignedInUser, type SignedInUser } from '../../lib/auth';
import { CALLBACK_PATH, readAuthConfig, type AuthConfig } from '../../lib/authConfig';
import { trackLogin, trackSignInStart } from '../../lib/analytics';
import { createApiClient } from '../../lib/http';
import { localDataApi } from '../../lib/dataApi';
import { createRemoteApi } from '../../lib/remoteApi';
import { DataApiContext } from '../../hooks/dataApi';
import { QuickQuestionsProvider } from '../../hooks/quickQuestions';
import { LandingPage } from '../landing/LandingPage';
import { ErrorState } from '../StateViews';
import { brand } from '../../config/brand';

interface Props {
  children: ReactNode;
  /** For tests: override the deployed settings and the OIDC client. */
  config?: AuthConfig | null;
  manager?: UserManager;
}

/** Provides sign-in state to the app. Signing in itself happens on Cognito's hosted pages. */
export function AuthProvider({ children, config: configProp, manager: managerProp }: Props) {
  const config = useMemo(() => (configProp === undefined ? readAuthConfig() : configProp), [configProp]);
  const manager = useMemo(() => managerProp ?? (config ? createUserManager(config) : null), [config, managerProp]);
  const [status, setStatus] = useState<AuthStatus>(config ? 'loading' : 'disabled');
  const [user, setUser] = useState<SignedInUser | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!manager) return;
    let cancelled = false;
    const finish = (u: Parameters<typeof toSignedInUser>[0] | null) => {
      if (cancelled) return;
      setUser(u ? toSignedInUser(u) : null);
      setStatus(u ? 'signedIn' : 'signedOut');
    };
    (async () => {
      try {
        if (window.location.pathname === CALLBACK_PATH) {
          const u = await manager.signinRedirectCallback();
          window.history.replaceState({}, '', '/');
          trackLogin();
          finish(u);
        } else {
          const u = await manager.getUser();
          finish(u && !u.expired ? u : null);
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Sign-in failed.');
        setStatus('error');
      }
    })();
    const onLoaded = (u: Parameters<typeof toSignedInUser>[0]) => setUser(toSignedInUser(u));
    const onSignedOut = () => {
      setUser(null);
      setStatus('signedOut');
    };
    manager.events.addUserLoaded(onLoaded);
    manager.events.addUserSignedOut(onSignedOut);
    manager.events.addAccessTokenExpired(onSignedOut);
    return () => {
      cancelled = true;
      manager.events.removeUserLoaded(onLoaded);
      manager.events.removeUserSignedOut(onSignedOut);
      manager.events.removeAccessTokenExpired(onSignedOut);
    };
  }, [manager]);

  const signIn = useCallback(
    (provider?: 'Google') => {
      trackSignInStart(provider === 'Google' ? 'google' : 'email');
      void manager?.signinRedirect(provider ? { extraQueryParams: { identity_provider: provider } } : undefined);
    },
    [manager],
  );

  const signOut = useCallback(() => {
    if (!manager || !config) return;
    void manager.removeUser().then(() => window.location.assign(cognitoLogoutUrl(config)));
  }, [manager, config]);

  const api = useMemo(
    () =>
      config && manager
        ? createApiClient(config.apiUrl, async () => {
            const u = await manager.getUser();
            return u && !u.expired ? u.access_token : null;
          })
        : null,
    [config, manager],
  );

  // Signed in: ideas live on the server. Sign-in not configured (local development): in this browser.
  const data = useMemo(() => (api ? createRemoteApi(api) : localDataApi), [api]);

  const value: AuthState = { status, user, error, googleEnabled: config?.googleEnabled ?? false, api, signIn, signOut };
  return (
    <AuthContext.Provider value={value}>
      <DataApiContext.Provider value={data}>
        <QuickQuestionsProvider>{children}</QuickQuestionsProvider>
      </DataApiContext.Provider>
    </AuthContext.Provider>
  );
}

/** The homepage is always available here, so it can be previewed without signing out. */
export const WELCOME_PATH = '/welcome';

/**
 * Shows the app once signed in (or straight away when sign-in is not configured).
 * Signed-out visitors, and anyone on /welcome, see the homepage.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { status, error, signIn } = useAuth();
  if (window.location.pathname === WELCOME_PATH) return <LandingPage />;
  if (status === 'disabled' || status === 'signedIn') return <>{children}</>;
  if (status === 'signedOut') return <LandingPage />;

  return (
    <Box component="main" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', bgcolor: 'background.default', p: 3 }}>
      <Paper variant="outlined" sx={{ p: 4, width: '100%', maxWidth: 420 }}>
        <Stack spacing={2.5} sx={{ alignItems: 'stretch' }}>
          <Typography variant="h1" component="h1">
            {brand.name}
          </Typography>
          {status === 'loading' && (
            <Stack direction="row" spacing={1.5} role="status" sx={{ alignItems: 'center' }}>
              <CircularProgress size={20} aria-hidden="true" />
              <Typography>Signing you in…</Typography>
            </Stack>
          )}
          {status === 'error' && <ErrorState message={error ?? 'Sign-in failed.'} onRetry={() => signIn()} />}
        </Stack>
      </Paper>
    </Box>
  );
}
