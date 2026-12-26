import { getDb } from './client.js';

/**
 * Idempotent schema creation. Runs on every boot so a fresh volume self-initialises and repeat
 * boots are safe.
 */
export function migrate(): void {
  const db = getDb();

  // An earlier build stored whole games as JSON blobs in `games`. Move that table aside so the
  // event-sourced schema below can be created (accounts and ratings are kept as they are).
  const gameCols = new Set(db.prepare('PRAGMA table_info(games)').all<{ name: string }>().map((c) => c.name));
  if (gameCols.has('board_json')) db.exec('ALTER TABLE games RENAME TO games_legacy_v0');
  const inviteCols = new Set(db.prepare('PRAGMA table_info(invite_codes)').all<{ name: string }>().map((c) => c.name));
  if (inviteCols.size && !inviteCols.has('expires_at')) db.exec('ALTER TABLE invite_codes ADD COLUMN expires_at TEXT');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'player',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_active INTEGER NOT NULL DEFAULT 1,
      title TEXT,
      rating_blitz INTEGER NOT NULL DEFAULT 1200,
      rating_rapid INTEGER NOT NULL DEFAULT 1200,
      rating_unlimited INTEGER NOT NULL DEFAULT 1200,
      games_played INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS invite_codes (
      code TEXT PRIMARY KEY,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT
    );

    CREATE TABLE IF NOT EXISTS games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      status TEXT NOT NULL DEFAULT 'active',
      time_control TEXT NOT NULL,
      rated INTEGER NOT NULL DEFAULT 1,
      result TEXT,
      end_reason TEXT,
      brass_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      iron_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      vs_computer INTEGER NOT NULL DEFAULT 0,
      computer_level INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      started_at TEXT,
      ended_at TEXT,
      pdn TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_games_brass ON games(brass_id);
    CREATE INDEX IF NOT EXISTS idx_games_iron ON games(iron_id);
    CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);

    CREATE TABLE IF NOT EXISTS game_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      ply INTEGER NOT NULL,
      notation TEXT NOT NULL,
      path TEXT NOT NULL,
      captures TEXT NOT NULL DEFAULT '',
      crowned INTEGER NOT NULL DEFAULT 0,
      side TEXT NOT NULL,
      fen_after TEXT NOT NULL,
      brass_clock_ms INTEGER,
      iron_clock_ms INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_game_events_game ON game_events(game_id, ply);

    CREATE TABLE IF NOT EXISTS ratings_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id INTEGER,
      time_control TEXT NOT NULL,
      rating_before INTEGER NOT NULL,
      rating_after INTEGER NOT NULL,
      delta INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_ratings_user ON ratings_history(user_id, created_at);

    CREATE TABLE IF NOT EXISTS achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'trophy'
    );

    CREATE TABLE IF NOT EXISTS user_achievements (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      achievement_slug TEXT NOT NULL REFERENCES achievements(slug) ON DELETE CASCADE,
      awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, achievement_slug)
    );
  `);

  // --- Lobby chat: the group "workshop" room and 1-on-1 direct messages --------------------
  // channel is 'hall' or 'dm:<lowId>:<highId>' so both directions share one thread.
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel TEXT NOT NULL,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_chat_channel ON chat_messages(channel, id);
    CREATE INDEX IF NOT EXISTS idx_chat_recipient ON chat_messages(recipient_id, id);

    CREATE TABLE IF NOT EXISTS chat_reads (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      last_read_id INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, channel)
    );
  `);

  // Additive column migrations (safe on existing databases).
  const userCols = new Set(db.prepare('PRAGMA table_info(users)').all<{ name: string }>().map((c) => c.name));
  for (const col of ['rating_blitz', 'rating_rapid', 'rating_unlimited']) {
    if (!userCols.has(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 1200`);
  }
  // Coach: switched on per user by an admin; the player picks how much help they want.
  if (!userCols.has('coach_enabled')) db.exec('ALTER TABLE users ADD COLUMN coach_enabled INTEGER NOT NULL DEFAULT 0');
  if (!userCols.has('coach_level')) db.exec("ALTER TABLE users ADD COLUMN coach_level TEXT NOT NULL DEFAULT 'guided'");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrate();
  console.log('✔ migrations complete');
}
