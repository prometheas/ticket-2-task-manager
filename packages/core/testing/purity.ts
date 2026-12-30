export const PURITY_GLOBALS = [
  'fetch',
  'chrome',
  'browser',
  'document',
  'window',
  'localStorage',
  'XMLHttpRequest',
  'self',
  'location',
  'navigator',
  'sessionStorage',
  'indexedDB',
  'WebSocket',
  'Image',
] as const;

export class PurityViolation extends Error {
  readonly global: string;

  constructor(name: string) {
    super(`pure code touched global "${name}"`);
    this.name = 'PurityViolation';
    this.global = name;
  }
}

function throwingProxy(name: string): unknown {
  const trap = (): never => {
    throw new PurityViolation(name);
  };
  // A function target, so that calls and `new` reach their traps.
  return new Proxy(function () {}, {
    get: trap,
    set: trap,
    has: trap,
    apply: trap,
    construct: trap,
    deleteProperty: trap,
    ownKeys: trap,
    getOwnPropertyDescriptor: trap,
    defineProperty: trap,
    getPrototypeOf: trap,
  });
}

/**
 * Runs `fn` with each named global replaced by a proxy that throws `PurityViolation`.
 * For an async `fn` the globals stay replaced until its promise settles.
 */
export function withThrowingGlobals<T>(names: readonly string[], fn: () => T): T {
  // Descriptors rather than values: reading a getter global (Node's `localStorage`) has side effects.
  const saved = names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  const restore = () => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  };

  let pending = false;
  try {
    for (const name of names) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        enumerable: true,
        writable: true,
        value: throwingProxy(name),
      });
    }
    const result = fn();
    if (typeof (result as PromiseLike<unknown> | null | undefined)?.then === 'function') {
      pending = true;
      return Promise.resolve(result).finally(restore) as T;
    }
    return result;
  } finally {
    if (!pending) restore();
  }
}
