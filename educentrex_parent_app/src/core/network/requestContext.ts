/** Set by the live line, sent with each call so this phone is not told of its own change. */
export const requestContext: { socketId: string | null } = {
  socketId: null,
};
