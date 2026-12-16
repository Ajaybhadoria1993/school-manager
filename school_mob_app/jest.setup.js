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

// "Continue with Google" (features/auth/google.ts): a test sets what the account picker answers.
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signOut: jest.fn(async () => null),
    signIn: jest.fn(),
  },
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
  isErrorWithCode: e => typeof e?.code === 'string',
  isSuccessResponse: r => r?.type === 'success',
}));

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

// The QR scanner (2026-12-08): a plain view in tests; a test reads its onReadCode and calls it with what the camera "read".
jest.mock('react-native-camera-kit', () => {
  const { View } = require('react-native');
  return { __esModule: true, Camera: props => require('react').createElement(View, { ...props, testID: 'qr-camera' }), CameraType: { Back: 'back', Front: 'front' } };
});

// The resume picker (features/inquiries): a test sets what pick() answers.
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => []),
  types: {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
  isErrorWithCode: (e) => !!e && typeof e === 'object' && 'code' in e,
}));

// Phone push (core/services/pushService.ts): no test talks to Firebase.
jest.mock('@react-native-firebase/messaging', () => ({
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(async () => 'test-phone-token-0123456789abcdef'),
  deleteToken: jest.fn(async () => undefined),
  onTokenRefresh: jest.fn(() => jest.fn()),
  onNotificationOpenedApp: jest.fn(() => jest.fn()),
  getInitialNotification: jest.fn(async () => null),
  setBackgroundMessageHandler: jest.fn(),
}));

// The bus map (features/personbus): a plain view in tests.
jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    WebView: props =>
      require('react').createElement(View, {
        testID: 'bus-map',
        source: props.source,
      }),
  };
});
