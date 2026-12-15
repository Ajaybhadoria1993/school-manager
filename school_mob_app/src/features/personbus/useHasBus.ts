/** Whether the signed-in teacher or staff member has a school bus, so "My bus" shows in their menu (one cached read). */
import { useQuery } from '@tanstack/react-query';
import type { AuthUser } from '@/core/session/types';
import { isDriver } from '@/core/utils/permissions';
import { personBusApi } from './api';

const EMPLOYED = new Set([
  'teacher',
  'principal',
  'accountant',
  'receptionist',
  'management',
  'staff',
]);

export function useHasBus(user: AuthUser): boolean {
  const eligible = EMPLOYED.has(user.role) && !isDriver(user);
  const bus = useQuery({
    queryKey: ['personbus', 'mine'],
    queryFn: personBusApi.mine,
    enabled: eligible,
    staleTime: 10 * 60_000,
  });
  return eligible && bus.data?.assigned === true;
}
