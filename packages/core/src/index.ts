export * from './account';
export * from './contracts';
export * from './registry';
export * from './task';
export * from './template';
export * from './ticket';

export function newId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rand}`;
}

export function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return ''; }
}
