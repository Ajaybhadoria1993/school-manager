/** A failure the app itself raises (a response it could not use). Never retried. */
export class ApiException extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ApiException';
    this.code = code;
  }
}
