/** Which child the pages are about, when a parent has more than one. */
import { create } from 'zustand';

export const useChosenChild = create<{
  id: string | null;
  choose: (id: string | null) => void;
}>(set => ({
  id: null,
  choose: id => set({ id }),
}));
