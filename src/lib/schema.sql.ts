// Ordered migrations. Never edit an applied one — append a new entry instead.
export const MIGRATIONS: string[] = [
  /* 1: core */ `
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  avatar TEXT,
  is_admin INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE pages (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES pages(id),
  kind TEXT NOT NULL DEFAULT 'page',          -- page | database | row
  title TEXT NOT NULL DEFAULT '',
  icon TEXT,
  cover TEXT,
  visibility TEXT NOT NULL DEFAULT 'workspace', -- workspace | private
  owner_id TEXT REFERENCES users(id),
  position REAL NOT NULL DEFAULT 0,
  full_width INTEGER NOT NULL DEFAULT 0,
  small_text INTEGER NOT NULL DEFAULT 0,
  font TEXT NOT NULL DEFAULT 'sans',
  locked INTEGER NOT NULL DEFAULT 0,
  verified_until INTEGER,
  created_by TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_by TEXT REFERENCES users(id),
  updated_at INTEGER NOT NULL,
  trashed_at INTEGER,
  trashed_by TEXT
);
CREATE INDEX pages_parent ON pages(parent_id, position);

CREATE TABLE page_permissions (
  page_id TEXT NOT NULL REFERENCES pages(id),
  user_id TEXT NOT NULL,   -- a user id, or '*' for everyone
  level TEXT NOT NULL,     -- full | edit | comment | view | none
  PRIMARY KEY (page_id, user_id)
);

CREATE TABLE docs (
  name TEXT PRIMARY KEY,   -- page:<id> | task:<id>
  state BLOB NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE doc_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_name TEXT NOT NULL,
  state BLOB NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  created_by TEXT
);
CREATE INDEX doc_snapshots_name ON doc_snapshots(doc_name, created_at);

CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  logo TEXT,
  contact TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',  -- active | paused | past
  created_by TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  number INTEGER NOT NULL,
  client_id TEXT NOT NULL REFERENCES clients(id),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo',      -- todo | in_progress | review | done
  priority TEXT NOT NULL DEFAULT 'medium',  -- low | medium | high | urgent
  due_date TEXT,                            -- YYYY-MM-DD
  tags TEXT NOT NULL DEFAULT '[]',
  recurrence TEXT,                          -- null | daily | weekly | monthly
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER,
  deleted_at INTEGER
);
CREATE INDEX tasks_client ON tasks(client_id);
CREATE INDEX tasks_creator ON tasks(created_by);

CREATE TABLE task_assignees (
  task_id TEXT NOT NULL REFERENCES tasks(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (task_id, user_id)
);
CREATE INDEX task_assignees_user ON task_assignees(user_id);

CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id),
  author_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL DEFAULT 'update',  -- update | note | blocker | feedback
  minutes INTEGER,
  content TEXT NOT NULL,                -- BlockNote JSON
  text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  deleted_at INTEGER,
  deleted_by TEXT
);
CREATE INDEX entries_task ON entries(task_id, created_at);
CREATE INDEX entries_created ON entries(created_at);
CREATE INDEX entries_author ON entries(author_id, created_at);

CREATE TABLE entry_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id TEXT NOT NULL REFERENCES entries(id),
  content TEXT NOT NULL,
  text TEXT NOT NULL,
  type TEXT NOT NULL,
  minutes INTEGER,
  replaced_at INTEGER NOT NULL,
  replaced_by TEXT NOT NULL
);

CREATE TABLE activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  client_id TEXT,
  task_id TEXT,
  page_id TEXT,
  entry_id TEXT,
  summary TEXT NOT NULL DEFAULT '',
  meta TEXT NOT NULL DEFAULT '{}',
  at INTEGER NOT NULL
);
CREATE INDEX activity_user_at ON activity_log(user_id, at);
CREATE INDEX activity_client_at ON activity_log(client_id, at);
CREATE INDEX activity_at ON activity_log(at);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL, -- task | page
  target_id TEXT NOT NULL,
  parent_id TEXT,
  author_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  resolved_at INTEGER,
  deleted_at INTEGER
);
CREATE INDEX comments_target ON comments(target_type, target_id, created_at);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,       -- mention | assigned | comment | entry | reminder | status
  actor_id TEXT,
  target_type TEXT,
  target_id TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX notifications_user ON notifications(user_id, read_at, created_at);

CREATE TABLE favorites (
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, target_type, target_id)
);

CREATE TABLE views_log (
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (target_type, target_id, user_id)
);
CREATE TABLE view_counts (
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (target_type, target_id)
);

CREATE TABLE announcements (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  title TEXT NOT NULL,
  remind_at INTEGER NOT NULL,
  sent_at INTEGER
);

CREATE TABLE uploads (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  uploaded_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE db_properties (
  id TEXT PRIMARY KEY,
  database_id TEXT NOT NULL REFERENCES pages(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  config TEXT NOT NULL DEFAULT '{}',
  position REAL NOT NULL DEFAULT 0
);
CREATE INDEX db_properties_db ON db_properties(database_id, position);

CREATE TABLE db_cells (
  row_id TEXT NOT NULL REFERENCES pages(id),
  property_id TEXT NOT NULL REFERENCES db_properties(id),
  value TEXT,
  PRIMARY KEY (row_id, property_id)
);

CREATE TABLE db_views (
  id TEXT PRIMARY KEY,
  database_id TEXT NOT NULL REFERENCES pages(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL,  -- table | board | list | gallery | calendar | timeline | chart
  config TEXT NOT NULL DEFAULT '{}',
  position REAL NOT NULL DEFAULT 0
);

CREATE TABLE webhooks (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  events TEXT NOT NULL DEFAULT '["*"]',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);

CREATE VIRTUAL TABLE search_index USING fts5(
  kind UNINDEXED, ref_id UNINDEXED, title, body, tokenize = 'porter unicode61'
);
`,
  // 2: teams, client codes, internal workspaces, personal to-dos, check-ins, conversions, appearance
  `
ALTER TABLE users ADD COLUMN team TEXT;
ALTER TABLE clients ADD COLUMN code TEXT;
ALTER TABLE clients ADD COLUMN kind TEXT NOT NULL DEFAULT 'client';   -- client | internal | personal
ALTER TABLE clients ADD COLUMN sort_order REAL NOT NULL DEFAULT 100;
ALTER TABLE tasks ADD COLUMN team TEXT;                                -- SD | CRO | GD | NULL
ALTER TABLE tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'task';        -- task | conversion | personal
ALTER TABLE tasks ADD COLUMN pending TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN images INTEGER;
ALTER TABLE tasks ADD COLUMN start_date TEXT;
ALTER TABLE tasks ADD COLUMN done_date TEXT;
ALTER TABLE tasks ADD COLUMN status_changed_at INTEGER;
ALTER TABLE tasks ADD COLUMN template_id TEXT;
ALTER TABLE entries ADD COLUMN images TEXT NOT NULL DEFAULT '[]';
UPDATE tasks SET status = CASE status WHEN 'todo' THEN 'to_be_started' WHEN 'review' THEN 'checking' ELSE status END;
UPDATE tasks SET start_date = date(created_at / 1000, 'unixepoch', '+330 minutes');
UPDATE tasks SET done_date = date(completed_at / 1000, 'unixepoch', '+330 minutes') WHERE status = 'done' AND completed_at IS NOT NULL;
CREATE INDEX tasks_team ON tasks(team, status);
CREATE INDEX tasks_done ON tasks(done_date);

INSERT INTO clients (id, name, color, code, kind, sort_order, created_at, updated_at) VALUES
  ('internal-add', 'Additional', '#8a8580', 'ADD', 'internal', 900, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('internal-rnd', 'R&D / Learning', '#7c6fd6', 'RND', 'internal', 910, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('internal-office', 'Office', '#5f8f7a', 'OFF', 'internal', 920, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('personal', 'Personal', '#9b9a97', NULL, 'personal', 999, strftime('%s','now') * 1000, strftime('%s','now') * 1000);

CREATE TABLE conversions (
  id TEXT PRIMARY KEY,
  task_id TEXT REFERENCES tasks(id),
  client_id TEXT REFERENCES clients(id),
  product TEXT NOT NULL,
  platform TEXT NOT NULL,          -- Shopify | Eraya | ...
  old_pct REAL,
  new_pct REAL,
  day TEXT NOT NULL,               -- YYYY-MM-DD
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX conversions_day ON conversions(day);

CREATE TABLE checkin_archives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team TEXT NOT NULL,
  day TEXT NOT NULL,
  version INTEGER NOT NULL,
  text TEXT NOT NULL,
  remarks TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'auto',   -- auto | manual | import
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX checkin_archives_v ON checkin_archives(team, day, version);

CREATE TABLE daily_templates (
  id TEXT PRIMARY KEY,
  team TEXT,
  client_id TEXT NOT NULL REFERENCES clients(id),
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'task',
  assignees TEXT NOT NULL DEFAULT '[]',
  weekdays TEXT NOT NULL DEFAULT '123456',   -- ISO weekdays it runs on (1 = Monday)
  active INTEGER NOT NULL DEFAULT 1,
  last_day TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE user_prefs (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  prefs TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

CREATE TABLE themes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  prefs TEXT NOT NULL,
  created_by TEXT,
  shared INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
`,
  // 3: accounts (id + password), sign-up requests, end-of-day check-in reviews
  `
CREATE TABLE accounts (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  login_id TEXT NOT NULL,
  pass TEXT,                              -- scrypt hash; NULL = can't sign in until the admin sets one
  must_change INTEGER NOT NULL DEFAULT 0,
  session_v INTEGER NOT NULL DEFAULT 1,   -- +1 signs the person out everywhere
  last_login_at INTEGER
);
CREATE UNIQUE INDEX accounts_login ON accounts(login_id);

CREATE TABLE signup_requests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  login_id TEXT NOT NULL,
  pass TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX signup_requests_login ON signup_requests(login_id);

CREATE TABLE checkin_reviews (
  user_id TEXT NOT NULL REFERENCES users(id),
  day TEXT NOT NULL,
  confirmed_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
`,
  // 4: change history (undo / restore) and the knowledge base
  `
CREATE TABLE changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id TEXT NOT NULL,        -- everything one click changed shares a group
  user_id TEXT NOT NULL,
  entity TEXT NOT NULL,          -- task | page | client | entry | comment | kbgroup | record
  entity_id TEXT NOT NULL,
  field TEXT NOT NULL,
  old TEXT,                      -- JSON
  new TEXT,                      -- JSON
  undo_of INTEGER,               -- the change this one reversed
  at INTEGER NOT NULL
);
CREATE INDEX changes_entity ON changes(entity, entity_id, id);
CREATE INDEX changes_user ON changes(user_id, id);
CREATE INDEX changes_group ON changes(group_id);
CREATE INDEX changes_undo ON changes(undo_of);

CREATE TABLE kb_groups (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,            -- notebook | topic
  name TEXT NOT NULL,
  icon TEXT,
  color TEXT NOT NULL,
  source TEXT,                   -- Notion id, so importing twice doesn't copy it twice
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  trashed_at INTEGER,
  trashed_by TEXT
);
CREATE TABLE kb_notes (
  page_id TEXT PRIMARY KEY REFERENCES pages(id),
  notebook_id TEXT REFERENCES kb_groups(id),
  status TEXT NOT NULL DEFAULT 'inbox',   -- inbox | drafting | finalized
  archived_at INTEGER,
  image TEXT,                    -- first image in the note, for its card
  source TEXT
);
CREATE INDEX kb_notes_notebook ON kb_notes(notebook_id);
CREATE TABLE kb_note_topics (
  page_id TEXT NOT NULL REFERENCES pages(id),
  topic_id TEXT NOT NULL REFERENCES kb_groups(id),
  PRIMARY KEY (page_id, topic_id)
);
`,
  // 5: problems log, own task fields, project templates, saved filters, automations, client info
  `
CREATE TABLE problems (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,          -- page | action | browser | a background job | server
  message TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 1,
  first_at INTEGER NOT NULL,
  last_at INTEGER NOT NULL,
  cleared_at INTEGER
);
CREATE UNIQUE INDEX problems_key ON problems(source, message);

CREATE TABLE task_fields (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,            -- text | url | number | date | select | checkbox | person
  options TEXT NOT NULL DEFAULT '[]',
  in_list INTEGER NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0,
  archived_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE task_values (
  task_id TEXT NOT NULL REFERENCES tasks(id),
  field_id TEXT NOT NULL REFERENCES task_fields(id),
  value TEXT NOT NULL,
  PRIMARY KEY (task_id, field_id)
);

CREATE TABLE project_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  team TEXT,
  tasks TEXT NOT NULL DEFAULT '[]',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE saved_views (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  href TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE automations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  rule TEXT NOT NULL,            -- JSON: when, only, then
  runs INTEGER NOT NULL DEFAULT 0,
  last_run_at INTEGER,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE automation_runs (   -- an overdue rule runs once per task and deadline
  automation_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (automation_id, task_id, key)
);

ALTER TABLE clients ADD COLUMN info TEXT NOT NULL DEFAULT '{}';
`,
];
