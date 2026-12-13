import { createContext, useContext } from "react";

/**
 * The free middle of the bar above every page, where a page's own search can stand (the teacher's home). `MainLayout` hands its element
 * out here. `null` where there is no such layout (a page on its own, a test): the search then stands inside the page.
 */
export const HeaderSlotContext = createContext<HTMLElement | null>(null);

export const useHeaderSlot = () => useContext(HeaderSlotContext);
