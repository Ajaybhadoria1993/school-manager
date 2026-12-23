import { authedApi, unwrap } from '@/core/network/apiClient';
import type { AdmitSettings } from '../admit/model';
import type { FillRequests } from './model';

/** What the Fill in page asks the server: the school's own fields (for their labels), then the changes, one after another. */
export const fillInApi = {
  /** The school's own fields: read once when the page opens (the other boxes are fixed). */
  customFields: async () =>
    (unwrap<AdmitSettings>((await authedApi.get('/students/settings')).data))
      .customFields ?? [],
  /** The student's change, the parents' changes, then the new parent: the first that fails stops the rest and is said. */
  async save(studentId: string, sent: FillRequests, familyRelation = '') {
    if (sent.patch) {
      await authedApi.patch(`/students/${studentId}`, sent.patch);
    }
    if (sent.roll !== undefined) {
      await authedApi.patch(`/students/${studentId}/enrolment`, { rollNumber: sent.roll });
    }
    for (const g of sent.guardians) {
      // With this student, so a parent who has other children keeps this child's own details apart.
      await authedApi.patch(`/students/guardians/${g.id}`, { ...g.body, studentId });
    }
    if (sent.add) {
      await authedApi.post(`/students/${studentId}/guardians`, familyRelation ? { ...sent.add, familyRelation } : sent.add);
    }
  },
};
