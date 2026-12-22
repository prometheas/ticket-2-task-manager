export function qs(params: Record<string, string | undefined | boolean>): string {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '' && v !== false)
    .map(([k, v]) => `${k}=${encodeURIComponent(v === true ? 'true' : String(v))}`)
    .join('&');
}
