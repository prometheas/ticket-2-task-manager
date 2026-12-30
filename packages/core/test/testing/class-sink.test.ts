import type { SendResult, VerifyResult } from '../../src/contracts/results';
import type { TaskSink } from '../../src/contracts/sink';
import { fakeSink, fakeSinkFixtures, sinkContract } from '../../testing';

/** `delivery`, `send` and `verify` live on the prototype, where an object spread would lose them. */
class ClassSink implements TaskSink {
  readonly id = fakeSink.id;
  readonly name = fakeSink.name;
  readonly settings = fakeSink.settings;
  readonly capabilities = fakeSink.capabilities;

  delivery(): 'api' {
    return 'api';
  }

  async send(): Promise<SendResult> {
    return { kind: 'created', id: 'class-1' };
  }

  async verify(): Promise<VerifyResult> {
    return { ok: true, message: 'class ok' };
  }
}

sinkContract(new ClassSink(), fakeSinkFixtures);
