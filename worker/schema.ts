/**
 * Verificação e inicialização idempotente do esquema D1 (grimorio-db) no Worker.
 *
 * Complementa as migrations SQL em `migrations/0001_initial_schema.sql` e
 * `migrations/0002_auth_users_schema.sql`, garantindo que o banco em produção
 * nunca falhe com `D1_ERROR: no such table: users` caso um deploy via GitHub
 * ocorra antes da execução manual de `wrangler d1 migrations apply`.
 */

import type { D1Database } from './types';

const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('gm', 'player')),
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    system_id TEXT NOT NULL,
    gm_id TEXT NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    rules_json TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (gm_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS campaign_members (
    campaign_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('gm', 'player')),
    joined_at TEXT NOT NULL,
    PRIMARY KEY (campaign_id, user_id),
    FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    title TEXT NOT NULL,
    scene_title TEXT NOT NULL DEFAULT 'Cena Inicial',
    scene_description TEXT NOT NULL DEFAULT '',
    gm_notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'ended')),
    allow_player_movement INTEGER NOT NULL DEFAULT 1,
    grid_visible INTEGER NOT NULL DEFAULT 1,
    grid_size_px INTEGER NOT NULL DEFAULT 48,
    map_json TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS session_participants (
    session_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('gm', 'player')),
    last_seen_at TEXT NOT NULL,
    PRIMARY KEY (session_id, user_id),
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    owner_user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    is_npc INTEGER NOT NULL DEFAULT 0,
    sheet_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS character_sheets (
    character_id TEXT PRIMARY KEY,
    system_id TEXT NOT NULL,
    concept TEXT NOT NULL DEFAULT '',
    level_or_rank TEXT NOT NULL DEFAULT 'Nível 1',
    dnd5e_class_id TEXT,
    dnd5e_species_id TEXT,
    dnd5e_background_id TEXT,
    dnd5e_level INTEGER,
    hp_current INTEGER NOT NULL DEFAULT 10,
    hp_max INTEGER NOT NULL DEFAULT 10,
    armor_class INTEGER NOT NULL DEFAULT 10,
    attributes_json TEXT NOT NULL DEFAULT '[]',
    resources_json TEXT NOT NULL DEFAULT '[]',
    skills_json TEXT NOT NULL DEFAULT '[]',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    dnd5e_json TEXT,
    biography TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS character_inventory_items (
    id TEXT PRIMARY KEY,
    character_id TEXT NOT NULL,
    item_id TEXT,
    name TEXT NOT NULL,
    category TEXT,
    quantity INTEGER NOT NULL DEFAULT 1,
    weight_label TEXT NOT NULL DEFAULT '',
    weight_lb REAL,
    equipped INTEGER NOT NULL DEFAULT 0,
    attuned INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS session_maps (
    session_id TEXT PRIMARY KEY,
    width INTEGER NOT NULL DEFAULT 1440,
    height INTEGER NOT NULL DEFAULT 912,
    background_image_url TEXT,
    background_opacity REAL NOT NULL DEFAULT 1.0,
    grid_visible INTEGER NOT NULL DEFAULT 1,
    grid_size_px INTEGER NOT NULL DEFAULT 48,
    snap_to_grid INTEGER NOT NULL DEFAULT 1,
    fog_of_war_enabled INTEGER NOT NULL DEFAULT 1,
    revealed_zones_json TEXT NOT NULL DEFAULT '[]',
    elements_json TEXT NOT NULL DEFAULT '[]',
    combat_round INTEGER NOT NULL DEFAULT 1,
    active_turn_token_id TEXT,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS map_tokens (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('pc', 'npc', 'monster', 'marker')),
    archetype TEXT,
    x REAL NOT NULL DEFAULT 0,
    y REAL NOT NULL DEFAULT 0,
    facing_angle REAL NOT NULL DEFAULT 0,
    size_cells INTEGER NOT NULL DEFAULT 1,
    color TEXT NOT NULL DEFAULT '#A855F7',
    image_url TEXT,
    character_id TEXT,
    owner_user_id TEXT,
    initiative INTEGER,
    conditions_json TEXT NOT NULL DEFAULT '[]',
    visible_to_players INTEGER NOT NULL DEFAULT 1,
    gm_note TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE SET NULL,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('gm', 'player')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS session_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL CHECK (actor_role IN ('gm', 'player')),
    category TEXT NOT NULL,
    summary TEXT NOT NULL,
    gm_only INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS dice_rolls (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    roller_id TEXT NOT NULL,
    roller_name TEXT NOT NULL,
    roller_role TEXT NOT NULL CHECK (roller_role IN ('gm', 'player')),
    die TEXT NOT NULL CHECK (die IN ('d4', 'd6', 'd8', 'd10', 'd12', 'd20')),
    count INTEGER NOT NULL DEFAULT 1,
    modifier INTEGER NOT NULL DEFAULT 0,
    results_json TEXT NOT NULL,
    total INTEGER NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    is_secret_gm_roll INTEGER NOT NULL DEFAULT 0,
    rolled_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (roller_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS grimoire_library_assets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('map', 'character', 'monster', 'dragon', 'boss', 'npc', 'prop')),
    description TEXT NOT NULL DEFAULT '',
    prompt_detail TEXT NOT NULL DEFAULT '',
    art_direction TEXT NOT NULL DEFAULT 'mark-of-the-deep',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
    generated_by_ai INTEGER NOT NULL DEFAULT 0,
    ai_model TEXT,
    file_url TEXT,
    aspect_ratio TEXT NOT NULL DEFAULT '1:1',
    width INTEGER,
    height INTEGER,
    recommended_size_cells INTEGER NOT NULL DEFAULT 1,
    native_facing INTEGER NOT NULL DEFAULT 1,
    transparent_background INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
  `CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)`,
  `CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_campaign_members_user ON campaign_members(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_campaign ON sessions(campaign_id)`,
  `CREATE INDEX IF NOT EXISTS idx_session_participants_seen ON session_participants(session_id, last_seen_at)`,
  `CREATE INDEX IF NOT EXISTS idx_characters_campaign ON characters(campaign_id)`,
  `CREATE INDEX IF NOT EXISTS idx_characters_owner ON characters(owner_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_inventory_character ON character_inventory_items(character_id)`,
  `CREATE INDEX IF NOT EXISTS idx_map_tokens_session ON map_tokens(session_id)`,
  `CREATE INDEX IF NOT EXISTS idx_chat_session_created ON chat_messages(session_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_events_session_created ON session_events(session_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_rolls_session_rolled ON dice_rolls(session_id, rolled_at)`,
  `CREATE INDEX IF NOT EXISTS idx_grimoire_library_category_status ON grimoire_library_assets(category, status)`,
];

const REQUIRED_CORE_TABLES = [
  'users',
  'auth_sessions',
  'campaigns',
  'campaign_members',
  'sessions',
  'grimoire_library_assets',
];

let cachedReadyDb: D1Database | null = null;
let inflightInit: Promise<void> | null = null;

async function initializeSchemaIfNeeded(db: D1Database): Promise<void> {
  const existingTables = await db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table'
         AND name IN ('users', 'auth_sessions', 'campaigns', 'campaign_members', 'sessions', 'grimoire_library_assets')`
    )
    .all<{ name: string }>();

  const tableSet = new Set(existingTables.results.map((row) => row.name));
  const missingAnyCoreTable = REQUIRED_CORE_TABLES.some((name) => !tableSet.has(name));

  if (missingAnyCoreTable) {
    await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));
  }

  // Migração segura de coluna para bancos D1 legados onde `users` já existia sem `role`
  const userCols = await db.prepare(`PRAGMA table_info(users)`).all<{ name: string }>();
  const hasRoleColumn = userCols.results.some((col) => col.name === 'role');
  if (!hasRoleColumn) {
    await db
      .prepare(
        `ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('gm', 'player'))`
      )
      .run();
    await db.prepare(`CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)`).run();
  }
}

/**
 * Garante uma única vez por instância de banco/isolate que todas as tabelas
 * necessárias (incluindo `users` com coluna `role` e `auth_sessions`) existam no D1.
 */
export async function ensureD1Schema(db: D1Database): Promise<void> {
  if (cachedReadyDb === db) return;

  if (!inflightInit) {
    inflightInit = initializeSchemaIfNeeded(db)
      .then(() => {
        cachedReadyDb = db;
      })
      .finally(() => {
        inflightInit = null;
      });
  }

  await inflightInit;
}
