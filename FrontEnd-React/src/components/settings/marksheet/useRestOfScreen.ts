import { useEffect, useState } from "react";

/** The height left in the app's page area under an element, so that what stands there fills the screen and the page itself does not scroll. */
export function useRestOfScreen() {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const main = node?.closest("main");
    if (!node || !main) return;
    const measure = () => {
      // offsetTop, not the place on the screen: it does not move while the page is scrolled or easing in.
      let top = 0;
      for (let at: HTMLElement | null = node; at && at !== main; at = at.offsetParent as HTMLElement | null) top += at.offsetTop;
      setHeight(Math.max(420, main.clientHeight - top - parseFloat(getComputedStyle(main).paddingBottom)));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [node]);
  return [setNode, height] as const;
}
