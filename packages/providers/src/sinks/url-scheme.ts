/** Query string for URL schemes: spaces as `%20`, empty and false values left out. */
export function qs(params: Record<string, string | boolean | undefined>): string {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== '' && value !== false)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join('&');
}
