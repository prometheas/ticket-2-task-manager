import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { SendResult, VerifyResult } from '../../src/contracts/results';
import { defineHandler, UnhandledMessageError } from '../../src/engine/protocol';
import type { Msg, Reply } from '../../src/engine/protocol';

describe('defineHandler', () => {
  it('calls the handler for the message type and returns its result', async () => {
    const msg: Msg = { type: 'sink:verify', sinkAccountId: 'acc-1' };
    const verify = vi.fn(async () => ({ ok: false, message: 'bad token' }));
    const open = vi.fn(async () => ({ ok: true as const }));
    const dispatch = defineHandler({ 'sink:verify': verify, 'settings:open': open });

    await expect(dispatch(msg)).resolves.toEqual({ ok: false, message: 'bad token' });
    expect(verify).toHaveBeenCalledExactlyOnceWith(msg);
    expect(open).not.toHaveBeenCalled();
  });

  it('rejects with UnhandledMessageError naming the type when no handler exists', async () => {
    const dispatch = defineHandler({});
    const result = dispatch({ type: 'page:state' });

    await expect(result).rejects.toBeInstanceOf(UnhandledMessageError);
    await expect(result).rejects.toMatchObject({
      type: 'page:state',
      message: expect.stringContaining('page:state'),
    });
  });

  it('rejects a type that only matches an inherited object member', async () => {
    const dispatch = defineHandler({});
    const msg = { type: 'toString' } as unknown as Msg;

    await expect(dispatch(msg)).rejects.toBeInstanceOf(UnhandledMessageError);
  });

  it('maps message types to reply types', () => {
    expectTypeOf<Reply<{ type: 'task:send' }>>().toEqualTypeOf<SendResult>();
    expectTypeOf<Reply<{ type: 'settings:open' }>>().toEqualTypeOf<{ ok: true }>();
    expectTypeOf<Reply<{ type: 'sink:verify' } | { type: 'settings:open' }>>().toEqualTypeOf<
      VerifyResult | { ok: true }
    >();
    expectTypeOf<Reply<{ type: 'sink:verify' | 'settings:open' }>>().toEqualTypeOf<
      VerifyResult | { ok: true }
    >();
  });
});
