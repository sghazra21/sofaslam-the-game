/** Estimated kilocalories for `seconds` of play at a movement level from 0 to 1. */
export function calories(level: number, kg: number, seconds: number): number {
  const met = 3 + 5 * Math.min(1, Math.max(0, level));
  return ((met * 3.5 * kg) / 200) * (seconds / 60);
}
