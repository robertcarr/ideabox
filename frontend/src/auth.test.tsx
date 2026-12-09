/** Sign-in (Cognito, PKCE) and the authorized API client. No network: the OIDC client is faked. */
import { ThemeProvider } from '@mui/material';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User, UserManager } from 'oidc-client-ts';
import { describe, expect, it, vi } from 'vitest';
import { AuthGate, AuthProvider } from './components/auth/AuthProvider';
import { AccountMenu } from './components/shell/AccountMenu';
import { cognitoLogoutUrl, createUserManager, toSignedInUser } from './lib/auth';
import { readAuthConfig, type AuthConfig } from './lib/authConfig';
import { ApiRequestError, createApiClient } from './lib/http';
import { theme } from './theme/theme';

const config: AuthConfig = {
  region: 'us-west-2',
  userPoolId: 'us-west-2_abc',
  clientId: 'client123',
  domain: 'ideaboard-dev-658599.auth.us-west-2.amazoncognito.com',
  apiUrl: 'https://api.example.com',
  googleEnabled: true,
};

const dana = { profile: { sub: 'u1', email: 'dana@example.com', name: 'Dana', picture: 'https://x/p.png' }, expired: false, access_token: 'tok' } as unknown as User;

function fakeManager(user: User | null): UserManager {
  const noop = () => undefined;
  return {
    getUser: vi.fn(async () => user),
    signinRedirect: vi.fn(async () => undefined),
    signinRedirectCallback: vi.fn(async () => user),
    removeUser: vi.fn(async () => undefined),
    events: {
      addUserLoaded: noop,
      removeUserLoaded: noop,
      addUserSignedOut: noop,
      removeUserSignedOut: noop,
      addAccessTokenExpired: noop,
      removeAccessTokenExpired: noop,
    },
  } as unknown as UserManager;
}

function renderGate(manager: UserManager | undefined, cfg: AuthConfig | null = config) {
  return render(
    <ThemeProvider theme={theme}>
      <AuthProvider config={cfg} manager={manager}>
        <AuthGate>
          <p>The app</p>
          <AccountMenu />
        </AuthGate>
      </AuthProvider>
    </ThemeProvider>,
  );
}

describe('readAuthConfig', () => {
  const full = {
    VITE_REGION: 'us-west-2',
    VITE_USER_POOL_ID: 'p',
    VITE_USER_POOL_CLIENT_ID: 'c',
    VITE_AUTH_DOMAIN: 'd.auth.us-west-2.amazoncognito.com',
    VITE_API_URL: 'https://api.example.com/',
    VITE_GOOGLE_SIGN_IN: 'enabled',
  };

  it('reads the deployed settings and trims the API URL', () => {
    expect(readAuthConfig(full)).toMatchObject({ apiUrl: 'https://api.example.com', googleEnabled: true });
  });

  it('is null (local prototype mode) when anything is missing', () => {
    expect(readAuthConfig({})).toBeNull();
    expect(readAuthConfig({ ...full, VITE_USER_POOL_CLIENT_ID: '' })).toBeNull();
  });
});

describe('Cognito helpers', () => {
  it('uses the user pool as the OIDC authority with a PKCE code flow back to /auth/callback', () => {
    const m = createUserManager(config, 'https://app.example.com');
    expect(m.settings.authority).toBe('https://cognito-idp.us-west-2.amazonaws.com/us-west-2_abc');
    expect(m.settings.response_type).toBe('code');
    expect(m.settings.redirect_uri).toBe('https://app.example.com/auth/callback');
  });

  it('builds the Cognito logout URL', () => {
    expect(cognitoLogoutUrl(config, 'https://app.example.com')).toBe(
      'https://ideaboard-dev-658599.auth.us-west-2.amazoncognito.com/logout?client_id=client123&logout_uri=https%3A%2F%2Fapp.example.com%2F',
    );
  });

  it('falls back to the email, then "You", for a name', () => {
    expect(toSignedInUser({ profile: { sub: 'u', email: 'a@b.c' } } as unknown as User).name).toBe('a@b.c');
    expect(toSignedInUser({ profile: { sub: 'u' } } as unknown as User).name).toBe('You');
  });
});

describe('API client', () => {
  it('sends the bearer token and returns JSON', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'u1' }), { status: 200 }));
    const api = createApiClient('https://api.example.com', async () => 'tok', fetchImpl as typeof fetch);
    expect(await api('/me')).toEqual({ id: 'u1' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.com/me');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer tok');
  });

  it('turns API errors into ApiRequestError with the server message', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'not_authenticated', message: 'Sign in to continue.' } }), { status: 401 }));
    const api = createApiClient('https://api.example.com', async () => null, fetchImpl as typeof fetch);
    await expect(api('/me')).rejects.toMatchObject({ status: 401, code: 'not_authenticated', message: 'Sign in to continue.' });
  });

  it('reports network failures clearly', async () => {
    const api = createApiClient('https://api.example.com', async () => null, (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch);
    await expect(api('/me')).rejects.toBeInstanceOf(ApiRequestError);
  });
});

describe('AuthGate', () => {
  it('shows the app straight away when sign-in is not configured', () => {
    renderGate(undefined, null);
    expect(screen.getByText('The app')).toBeInTheDocument();
  });

  it('shows signed-out visitors the homepage, whose buttons start sign-in', async () => {
    const user = userEvent.setup();
    const manager = fakeManager(null);
    renderGate(manager);
    expect(await screen.findByRole('heading', { level: 1, name: /Every big idea starts on a messy desk/ })).toBeInTheDocument();
    expect(screen.queryByText('The app')).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Continue with Google' })[0]);
    expect(manager.signinRedirect).toHaveBeenCalledWith({ extraQueryParams: { identity_provider: 'Google' } });
    await user.click(screen.getAllByRole('button', { name: 'Start free for 14 days' })[0]);
    expect(manager.signinRedirect).toHaveBeenLastCalledWith(undefined);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(manager.signinRedirect).toHaveBeenCalledTimes(3);
  });

  it('shows the app and an account menu that signs out', async () => {
    const user = userEvent.setup();
    const manager = fakeManager(dana);
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign, pathname: '/', origin: 'http://localhost:5173' });
    try {
      renderGate(manager);
      expect(await screen.findByText('The app')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Account: Dana' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
      await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(expect.stringContaining('/logout?client_id=client123')));
      expect(manager.removeUser).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
