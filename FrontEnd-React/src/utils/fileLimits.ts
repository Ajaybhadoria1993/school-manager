/** A document, diary photo or resume is kept within this (backend: the upload middleware). */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** A PDF may be chosen bigger than that: the server compresses it to fit (backend: utils/compressPdf.ts). */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;
