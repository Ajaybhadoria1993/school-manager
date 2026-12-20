import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { downloadAsPdf } from "../../utils/downloadPdf";

/**
 * Saves what it is given as a PDF file on the person's computer: it draws a copy of its one child out of sight (a picture can only be taken of
 * what the browser has laid out), downloads it and tells its owner (`onDone`), so the copy goes. Rendered only when Download has been pressed.
 */
export function PdfPortal({ children, fileName, onDone, onError }: { children: ReactNode; fileName: string; onDone: () => void; onError: () => void }) {
  const copy = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const paper = copy.current!.firstElementChild as HTMLElement;
      void downloadAsPdf(paper, fileName).catch(onError).finally(onDone);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [fileName, onDone, onError]);
  return createPortal(
    <div ref={copy} aria-hidden style={{ position: "fixed", top: 0, left: -10000 }}>
      {children}
    </div>,
    document.body
  );
}
