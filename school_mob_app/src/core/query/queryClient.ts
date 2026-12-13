import { QueryClient } from '@tanstack/react-query';
import { apiRetryDelay } from '@/core/network/apiClient';

/**
 * Each page reads when it opens and keeps nothing after it closes, so no one
 * sees another sign-in's data. Live updates mark what is on screen stale.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => apiRetryDelay(count, error) != null,
      retryDelay: (count, error) => apiRetryDelay(count, error) ?? 0,
      gcTime: 0,
      staleTime: Infinity,
      refetchOnMount: true,
    },
    mutations: { retry: false },
  },
});
