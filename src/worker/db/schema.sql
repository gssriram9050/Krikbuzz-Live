PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
	id TEXT PRIMARY KEY,
	email TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	name TEXT NOT NULL,
	role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS matches (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	team_a TEXT NOT NULL,
	team_b TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('upcoming', 'live', 'completed')),
	innings INTEGER NOT NULL DEFAULT 1,
	legal_balls INTEGER NOT NULL DEFAULT 0,
	runs INTEGER NOT NULL DEFAULT 0,
	wickets INTEGER NOT NULL DEFAULT 0,
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS balls (
	id TEXT PRIMARY KEY,
	match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
	seq INTEGER NOT NULL,
	innings INTEGER NOT NULL,
	over_num INTEGER NOT NULL,
	ball_in_over INTEGER NOT NULL,
	batter TEXT NOT NULL,
	bowler TEXT NOT NULL,
	runs INTEGER NOT NULL DEFAULT 0,
	extra_type TEXT,
	is_legal INTEGER NOT NULL DEFAULT 1 CHECK (is_legal IN (0, 1)),
	is_wicket INTEGER NOT NULL DEFAULT 0 CHECK (is_wicket IN (0, 1)),
	commentary TEXT,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	UNIQUE (match_id, seq)
);

CREATE TABLE IF NOT EXISTS predictions (
	id TEXT PRIMARY KEY,
	match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	innings INTEGER NOT NULL,
	over_num INTEGER NOT NULL,
	bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
	points INTEGER,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	UNIQUE (user_id, match_id, innings, over_num)
);

CREATE TABLE IF NOT EXISTS chat_messages (
	id TEXT PRIMARY KEY,
	match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	user_name TEXT NOT NULL,
	text TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- UNIQUE (match_id, seq) already creates an implicit B-tree index on (match_id, seq).
DROP INDEX IF EXISTS idx_balls_match_seq;

CREATE INDEX IF NOT EXISTS idx_balls_match_innings_over
	ON balls (match_id, innings, over_num);

CREATE INDEX IF NOT EXISTS idx_predictions_match_innings_over
	ON predictions (match_id, innings, over_num);

CREATE INDEX IF NOT EXISTS idx_predictions_match_user
	ON predictions (match_id, user_id);

CREATE INDEX IF NOT EXISTS idx_chat_match_created
	ON chat_messages (match_id, created_at);

INSERT OR IGNORE INTO matches (
	id, title, team_a, team_b, status, innings, legal_balls, runs, wickets
) VALUES (
	'demo', 'Krikbuzz Demo T20', 'Mumbai Mavericks', 'Bengaluru Blazers', 'live', 1, 0, 0, 0
);
