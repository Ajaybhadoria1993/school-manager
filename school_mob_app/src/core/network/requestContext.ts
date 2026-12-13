/** What every signed-in request carries besides the token. */
export const requestContext: {
  /** The board/branch that is open; null for the first one. */
  mediumId: string | null;
  /** This app's live line, so its own saves are known as its own. */
  socketId: string | null;
} = { mediumId: null, socketId: null };
