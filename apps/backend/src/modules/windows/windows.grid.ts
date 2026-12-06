// Pieces shared by the searches over a grid of equal time steps (30-minute slots for windows,
// whole hours for plans).

// Prefix sums over the scores, so the score of any range is a subtraction. `gaps` counts the
// cells without data (null), so a range with data in every cell has `gaps` equal at both ends.
export function prefixSums(scores: readonly (number | null)[]): { sums: number[]; gaps: number[] } {
  const sums = new Array<number>(scores.length + 1).fill(0);
  const gaps = new Array<number>(scores.length + 1).fill(0);
  scores.forEach((score, index) => {
    sums[index + 1] = (sums[index] as number) + (score ?? 0);
    gaps[index + 1] = (gaps[index] as number) + (score === null ? 1 : 0);
  });
  return { sums, gaps };
}

interface Booking {
  chargerId: string;
  startsAt: Date;
  endsAt: Date;
}

// free[c][i]: charger c has no booking at any time in cell i. A booking that touches a cell,
// even partly, makes the whole cell taken.
export function buildFreeGrid(
  chargerIds: readonly string[],
  bookings: readonly Booking[],
  gridStart: number,
  stepMs: number,
  cellCount: number,
): boolean[][] {
  const chargerIndex = new Map(chargerIds.map((id, index) => [id, index]));
  const free = chargerIds.map(() => new Array<boolean>(cellCount).fill(true));
  for (const booking of bookings) {
    const row = free[chargerIndex.get(booking.chargerId) ?? -1];
    if (!row) continue;
    const from = Math.max(0, Math.floor((booking.startsAt.getTime() - gridStart) / stepMs));
    const to = Math.min(cellCount, Math.ceil((booking.endsAt.getTime() - gridStart) / stepMs));
    for (let cell = from; cell < to; cell++) row[cell] = false;
  }
  return free;
}
