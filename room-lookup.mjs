export function findRooms(rooms, query) {
  const input = query.trim().toUpperCase();
  if (!input) return [];
  const exact = rooms.filter(room => room.number === input || room.tag === input);
  if (exact.length || !/^\d+$/.test(input)) return exact;
  return rooms.filter(room => room.number.endsWith(`-${input}`));
}
