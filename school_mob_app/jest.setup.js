/* Native modules replaced by in-memory ones. No test reaches a real server. */
/* eslint-env jest */
jest.mock('react-native-keychain', () => {
  const store = new Map();
  return {
    ACCESSIBLE: { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'device-only' },
    getGenericPassword: jest.fn(async ({ service }) =>
      store.has(service) ? { password: store.get(service) } : false,
    ),
    setGenericPassword: jest.fn(async (_name, password, { service }) => {
      store.set(service, password);
    }),
    resetGenericPassword: jest.fn(async ({ service }) => {
      store.delete(service);
    }),
    getAllGenericPasswordServices: jest.fn(async () => [...store.keys()]),
  };
});

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async key => store.get(key) ?? null),
      setItem: jest.fn(async (key, value) => {
        store.set(key, value);
      }),
      removeItem: jest.fn(async key => {
        store.delete(key);
      }),
    },
  };
});

jest.mock('react-native-config', () => ({ __esModule: true, default: {} }));

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: { getVersion: () => '1.0.0' },
}));

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(async () => ({ didCancel: true })),
  launchImageLibrary: jest.fn(async () => ({ didCancel: true })),
}));
