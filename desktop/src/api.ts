export const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '')

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    ...options,
    headers
  })
  let data: T
  try {
    data = await response.json()
  } catch {
    throw new Error(response.ok ? 'Сервер не вернул JSON' : `HTTP ${response.status}`)
  }
  if (!response.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? data.error : null
    throw new Error(typeof message === 'string' && message ? message : `HTTP ${response.status}`)
  }
  return data as T
}
