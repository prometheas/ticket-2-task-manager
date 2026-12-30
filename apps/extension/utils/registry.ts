import type { Registry } from '@t2tm/core';
import { createRegistry } from '@t2tm/providers';

// No WXT imports here: wxt.config.ts reaches this module from Node, through ./manifest.
export const registry: Registry = createRegistry();
