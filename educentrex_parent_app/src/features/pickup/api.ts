/** Who took the child home from school, and when (2026-12-27): the school's register, the child's own lines only. */
import { useInfiniteQuery } from '@tanstack/react-query';
import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';

export interface ChildPickup {
  id: string;
  /** The school day, "2026-12-27". */
  pickupDate: string;
  releasedAt: string;
  pickedUpByName: string;
  relation: string;
  /** One of the child's own parents came. */
  byParent: boolean;
  note: string | null;
  hasPhoto: boolean;
  /** The person of the school who handed the child over. */
  releasedByName: string;
}

interface PickupPage {
  items: ChildPickup[];
  page: number;
  total: number;
  totalPages: number;
}

/** Newest first, 20 a page; "Show older" reads the next. */
export const useChildPickups = (childId: string) =>
  useInfiniteQuery({
    queryKey: ['pickups', childId],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const res = await authedApi.get(ApiEndpoints.pickups(childId), {
        params: { page: pageParam },
      });
      return unwrap<PickupPage>(res.data);
    },
    getNextPageParam: last =>
      last.page < last.totalPages ? last.page + 1 : undefined,
  });
