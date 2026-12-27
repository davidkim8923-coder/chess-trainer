/** A promotion picker belongs to the position it was opened for; anything else closes it. */
export function pickerStillValid(openedFen: string, v: { fen: string; phase: string }): boolean {
  return v.fen === openedFen && v.phase === 'user-turn';
}
