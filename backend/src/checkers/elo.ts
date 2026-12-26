/**
 * Elo with a K-factor that adapts to experience.
 * score: 1 = win, 0.5 = draw, 0 = loss for player A.
 */
export function eloDelta(ratingA: number, ratingB: number, score: number, gamesPlayedA: number): number {
  const K = gamesPlayedA < 10 ? 40 : ratingA >= 2000 ? 20 : 30;
  const expected = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  return Math.round(K * (score - expected));
}

export const FLOOR_RATING = 100;
