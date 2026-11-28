import createClient from 'openapi-fetch';

import { forgetToken, getToken } from './auth';
import { API_URL } from './client-config';
import type { paths } from './schema';

export { API_URL };

/**
 * Typed API client, the same one the web app uses. Types come from the Symfony/API Platform
 * OpenAPI spec: `make api-types` regenerates them for both apps.
 *
 * Unlike the web app (same origin, session cookie), every request carries the app token from
 * sign-in (./auth.ts). A 401 means it's no longer good, so it's forgotten.
 */
export const api = createClient<paths, 'application/json'>({
  baseUrl: API_URL,
  headers: { Accept: 'application/json' },
});

// Middleware returns nothing when it leaves the request or response as is: openapi-fetch treats
// a returned object as a replacement, and refuses the same Response handed back.
api.use({
  async onRequest({ request }) {
    const token = await getToken();
    if (token !== null) request.headers.set('Authorization', `Bearer ${token}`);
  },
  async onResponse({ response }) {
    if (response.status === 401) await forgetToken();
  },
});

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message ?? `API error ${status}`);
    this.status = status;
  }
}
