// Native-only globals the app relies on, provided for the Node test runtime.
import { randomUUID } from 'node:crypto';

const expoGlobal = (globalThis as { expo?: Record<string, unknown> }).expo;
if (expoGlobal && !expoGlobal.uuidv4) expoGlobal.uuidv4 = randomUUID;

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories must require
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

// react-native-mmkv swaps in an in-memory instance under Jest but still imports Nitro.
jest.mock('react-native-nitro-modules', () => ({ NitroModules: {} }));
