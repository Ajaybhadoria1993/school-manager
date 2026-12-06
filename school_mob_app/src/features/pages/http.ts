import { authedApi, unwrap } from '@/core/network/apiClient';

/** One read of the school's API; `undefined` params are left out. */
export async function read<T>(
  url: string,
  params?: Record<string, string | number | boolean | null | undefined>,
): Promise<T> {
  const clean = Object.fromEntries(
    Object.entries(params ?? {}).filter(
      ([, v]) => v !== undefined && v !== null && v !== '',
    ),
  );
  const res = await authedApi.get(url, { params: clean });
  return unwrap<T>(res.data);
}
