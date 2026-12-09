/** Calls to the Ideaboard HTTP API, with the signed-in person's access token. */
import { brand } from '../config/brand';

export class ApiRequestError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

export type TokenSource = () => Promise<string | null>;

export function createApiClient(baseUrl: string, getToken: TokenSource, fetchImpl: typeof fetch = (...a) => fetch(...a)) {
  return async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await getToken();
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, { ...init, headers });
    } catch {
      throw new ApiRequestError(0, 'network_error', `Could not reach ${brand.name}. Check your connection and try again.`);
    }
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const err = body?.error;
      throw new ApiRequestError(res.status, err?.code ?? 'http_error', err?.message ?? `Request failed (${res.status}).`);
    }
    return body as T;
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
