// @vitest-environment jsdom
import { fakeSink, fakeSinkFixtures, fakeSource, fakeSourceFixtures, sinkContract, sourceContract } from '../../testing';

sourceContract(fakeSource, fakeSourceFixtures);
sinkContract(fakeSink, fakeSinkFixtures);
