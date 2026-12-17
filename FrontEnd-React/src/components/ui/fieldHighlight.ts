import { createContext } from "react";

/** The ids of the form rows to point at ("Fill in" on a student's page: what is still empty). A row of these is drawn with an amber ring. */
export const FieldHighlight = createContext<ReadonlySet<string>>(new Set());
