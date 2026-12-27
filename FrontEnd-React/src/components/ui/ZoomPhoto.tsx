import { useState, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from "react";
import { ImageIcon } from "lucide-react";
import { cn } from "../../utils/helpers";
import { AppModal } from "./AppModal";

/** Keeps a click on the photo (or in its window) from also opening the row or the card the photo sits in. */
const keep = (e: SyntheticEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

/**
 * A person's photo that opens large in a window when it is clicked (2026-12-27, the owner: "jahan bhi image hai, click karoon to preview ho,
 * modal mein badi dikhe"): students, parents, teachers, staff, pickups. It fills the box it is put in, like the plain picture it replaces.
 * A photo inside a link or a clickable row stays a photo: the click opens the window only. Only a real photo zooms; a drawn face does not.
 */
export function ZoomPhoto({ src, alt, title, className }: { src: string; alt: string; /** The window's title: whose photo it is. */ title: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const show = (e: MouseEvent | KeyboardEvent) => {
    keep(e);
    setOpen(true);
  };
  return (
    <>
      <span
        role="button"
        tabIndex={0}
        aria-label={`See ${title} larger`}
        onClick={show}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") show(e);
        }}
        className={cn("block size-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/30", className)}
      >
        <img src={src} alt={alt} className="size-full object-cover" />
      </span>
      {open && (
        // The window is drawn elsewhere on the page, but its clicks still travel up this tree: they stop here.
        <span className="contents" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <AppModal title={title} icon={ImageIcon} size="lg" onClose={() => setOpen(false)}>
            <img src={src} alt={alt} className="mx-auto max-h-[70vh] max-w-full rounded-xl object-contain" />
          </AppModal>
        </span>
      )}
    </>
  );
}
