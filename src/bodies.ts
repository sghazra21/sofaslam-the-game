/**
 * Turns hip positions in the webcam picture (0 left edge, 1 right edge) into metres to each player's right.
 * The camera faces the players, so its picture is flipped: whoever stands on the left of the room is player 1.
 */
export function assignBodies(hips: number[], playing: [boolean, boolean]): [number | null, number | null] {
  const lane = (x: number, centre: number, half: number) => Math.max(-1, Math.min(1, (centre - x) / half)) * 4;
  if (!playing[1]) {
    // A passer-by at the edge should not take over from the person in front.
    const nearest = [...hips].sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5))[0];
    return [nearest === undefined ? null : lane(nearest, 0.5, 0.36), null];
  }
  const sorted = [...hips].sort((a, b) => b - a);
  const first = sorted.length > 1 ? sorted[0] : sorted.find((x) => x >= 0.5);
  const second = sorted.length > 1 ? sorted[1] : sorted.find((x) => x < 0.5);
  return [first === undefined ? null : lane(first, 0.75, 0.2), second === undefined ? null : lane(second, 0.25, 0.2)];
}
