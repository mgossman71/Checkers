import { getDb } from './client.js';
import { migrate } from './migrate.js';

export const ACHIEVEMENTS = [
  { slug: 'first-game', title: 'First Engagement', description: 'Play your first rated game.', icon: '⚙️' },
  { slug: 'first-win', title: 'Gears Turning', description: 'Win your first rated game.', icon: '🏆' },
  { slug: 'beat-automaton', title: 'Ghost in the Machine', description: 'Beat the Automaton on Engineer or Master.', icon: '🤖' },
  { slug: 'crown-forge', title: 'Crown Forge', description: 'Crown a king.', icon: '👑' },
  { slug: 'triple-jump', title: 'Chain Reaction', description: 'Capture three or more pieces in one move.', icon: '⛓️' },
  { slug: 'ten-games', title: 'Journeyman', description: 'Play ten rated games.', icon: '🔧' },
  { slug: 'fifty-games', title: 'Master Engineer', description: 'Play fifty rated games.', icon: '🛠️' },
  { slug: 'rating-1500', title: 'Brass Commander', description: 'Reach a rating of 1500.', icon: '⭐' },
  { slug: 'rating-1800', title: 'Grand Horologist', description: 'Reach a rating of 1800.', icon: '🌟' },
];

/** Idempotent seed: (re)writes the achievement list on every boot. */
export function seed(): void {
  const db = getDb();
  const insert = db.prepare(`
    INSERT INTO achievements (slug, title, description, icon) VALUES (?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET title = excluded.title, description = excluded.description, icon = excluded.icon
  `);
  for (const a of ACHIEVEMENTS) insert.run(a.slug, a.title, a.description, a.icon);
  // retire achievements from older builds that no longer exist
  const keep = ACHIEVEMENTS.map((a) => `'${a.slug}'`).join(',');
  db.exec(`DELETE FROM achievements WHERE slug NOT IN (${keep})`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrate();
  seed();
  console.log('✔ seed complete');
}
