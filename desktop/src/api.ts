export const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '')

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(baseUrl + path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    ...options,
    headers
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`)
  if (data === null) throw new Error('Сервер не вернул JSON')
  return data as T
}
