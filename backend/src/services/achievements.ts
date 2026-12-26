import { getDb } from '../db/client.js';

/** Award an achievement to a user (idempotent). Returns true if newly awarded. */
export function award(userId: number, slug: string): boolean {
  const db = getDb();
  if (!db.prepare('SELECT 1 FROM achievements WHERE slug = ?').get(slug)) return false;
  return db.prepare('INSERT OR IGNORE INTO user_achievements (user_id, achievement_slug) VALUES (?, ?)').run(userId, slug).changes > 0;
}

export function userAchievements(userId: number) {
  return getDb()
    .prepare(
      `SELECT a.slug, a.title, a.description, a.icon, ua.awarded_at
       FROM achievements a
       LEFT JOIN user_achievements ua ON ua.achievement_slug = a.slug AND ua.user_id = ?
       ORDER BY a.id`,
    )
    .all<{ slug: string; title: string; description: string; icon: string; awarded_at: string | null }>(userId);
}

/** Look up achievement titles so newly earned ones can be announced. */
export function achievementInfo(slugs: string[]) {
  if (!slugs.length) return [];
  const db = getDb();
  return slugs
    .map((s) => db.prepare('SELECT slug, title, icon FROM achievements WHERE slug = ?').get<{ slug: string; title: string; icon: string }>(s))
    .filter((x): x is { slug: string; title: string; icon: string } => !!x);
}
