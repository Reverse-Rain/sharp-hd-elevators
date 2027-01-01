-- The portal's database (Cloudflare D1). Safe to run again: it only adds what is missing.

-- the services, projects, clients and brands, one row for every save. The highest number is what counts
CREATE TABLE IF NOT EXISTS content (rev INTEGER PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS enquiries (
  id TEXT PRIMARY KEY, time INTEGER NOT NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, emirate TEXT NOT NULL, product TEXT NOT NULL, service TEXT NOT NULL, note TEXT NOT NULL,
  whatsapp INTEGER NOT NULL DEFAULT 0, answered INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS enquiries_time ON enquiries (time);

-- which photos and logos were taken in. The pictures themselves are in Workers KV
CREATE TABLE IF NOT EXISTS photos (name TEXT PRIMARY KEY, at INTEGER NOT NULL);

-- signing in. Passwords, sessions and invitations are only kept scrambled
CREATE TABLE IF NOT EXISTS admins (email TEXT PRIMARY KEY, password TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, email TEXT NOT NULL, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invites (key TEXT PRIMARY KEY, until INTEGER NOT NULL);

-- wrong passwords and sent enquiries of the last minutes, so that nobody can try or send without end
CREATE TABLE IF NOT EXISTS tries (kind TEXT NOT NULL, who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS tries_at ON tries (kind, at);

-- the email alerts. The password of the mailbox is encrypted
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
