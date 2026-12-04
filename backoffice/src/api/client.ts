/**
 * The back office talks to /api/admin on the same origin (its session cookie goes along). Shapes
 * come from the OpenAPI spec: run `make api-types` after changing an admin resource.
 */
export class ApiError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(status: number, body: unknown) {
    super(ApiError.describe(status, body))
    this.status = status
    this.body = body
  }

  /** The violations of a 422, by field, as the API words them. */
  get violations(): { propertyPath: string; message: string }[] {
    const body = this.body as { violations?: { propertyPath: string; message: string }[] } | null
    return body?.violations ?? []
  }

  private static describe(status: number, body: unknown): string {
    const b = body as { detail?: string; description?: string; error?: string } | null
    return b?.detail ?? b?.description ?? b?.error ?? `Error ${status}`
  }
}

type Options = { method?: string; json?: unknown; form?: FormData; patch?: boolean }

export async function api<T>(path: string, { method = 'GET', json, form, patch }: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: BodyInit | undefined
  if (form) body = form
  else if (json !== undefined) {
    headers['Content-Type'] = patch ? 'application/merge-patch+json' : 'application/json'
    body = JSON.stringify(json)
  }
  const response = await fetch(path, { method, headers, body, credentials: 'same-origin' })
  const text = await response.text()
  const data: unknown = text ? JSON.parse(text) : null
  if (!response.ok) {
    if (response.status === 401 && !path.endsWith('/login')) window.dispatchEvent(new Event('admin:signed-out'))
    throw new ApiError(response.status, data)
  }
  return data as T
}
