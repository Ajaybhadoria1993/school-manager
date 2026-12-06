/** What may be printed in a debug log: never a password, a token or a code. */
const SENSITIVE_KEYS = new Set([
  'otp',
  'accesstoken',
  'refreshtoken',
  'token',
  'authorization',
  'password',
  'newpassword',
  'currentpassword',
  'idtoken',
  'code',
]);

export function redactSensitive(data: unknown): unknown {
  if (typeof data === 'string') {
    try {
      return redactSensitive(JSON.parse(data));
    } catch {
      return data;
    }
  }
  if (Array.isArray(data)) {
    return data.map(redactSensitive);
  }
  if (data && typeof data === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      out[key] = SENSITIVE_KEYS.has(key.toLowerCase())
        ? '<redacted>'
        : redactSensitive(value);
    }
    return out;
  }
  return data;
}
