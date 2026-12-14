/** A school writes its rooms as "408" or as "Room 408" / "Science Lab": only a bare number needs the word. */
export const roomName = (room: string) =>
  /^\d/.test(room) ? `Room ${room}` : room;
