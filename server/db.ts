/**
 * Camada de persistência SQLite (better-sqlite3).
 *
 * Todas as consultas utilizam prepared statements parametrizados.
 * Estruturado para suportar campanhas multi-sistema, sessões em tempo real,
 * fichas modulares e expansão futura para rolagens de dados e mapas.
 */

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'grimorio-vtt.db');

export const db = new Database(DB_PATH);

// Configurações de integridade e concorrência
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Inicialização do esquema relacional da Etapa 1
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('gm', 'player')),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    system_id TEXT NOT NULL,
    gm_id TEXT NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (gm_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS campaign_members (
    campaign_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('gm', 'player')),
    joined_at TEXT NOT NULL,
    PRIMARY KEY (campaign_id, user_id),
    FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sessions (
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
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS characters (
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
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('gm', 'player')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS session_events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL CHECK (actor_role IN ('gm', 'player')),
    category TEXT NOT NULL,
    summary TEXT NOT NULL,
    gm_only INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS dice_rolls (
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
  );

  CREATE INDEX IF NOT EXISTS idx_campaign_members_user ON campaign_members(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_campaign ON sessions(campaign_id);
  CREATE INDEX IF NOT EXISTS idx_characters_campaign ON characters(campaign_id);
  CREATE INDEX IF NOT EXISTS idx_chat_session_created ON chat_messages(session_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_events_session_created ON session_events(session_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_rolls_session_rolled ON dice_rolls(session_id, rolled_at);
`);

// Migração segura para bancos criados na Etapa 1: adiciona coluna map_json se ausente
const sessionColumns = db.prepare(`PRAGMA table_info(sessions)`).all() as Array<{ name: string }>;
if (!sessionColumns.some((col) => col.name === 'map_json')) {
  db.exec(`ALTER TABLE sessions ADD COLUMN map_json TEXT NOT NULL DEFAULT ''`);
}

// Migração segura para tipo de usuário (mestre ou jogador) em bancos locais já existentes
const userColumns = db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>;
if (!userColumns.some((col) => col.name === 'role')) {
  db.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('gm', 'player'))`);
}

// Migração segura para regras da campanha controladas pelo Mestre (D&D 2024 · SRD 5.2.1)
const campaignColumns = db.prepare(`PRAGMA table_info(campaigns)`).all() as Array<{ name: string }>;
if (!campaignColumns.some((col) => col.name === 'rules_json')) {
  db.exec(`ALTER TABLE campaigns ADD COLUMN rules_json TEXT NOT NULL DEFAULT ''`);
}

// Tabela persistente da Biblioteca do Grimório (ativos individuais gerados por IA no estilo Mark of the Deep)
db.exec(`
  CREATE TABLE IF NOT EXISTS grimoire_library_assets (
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
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_grimoire_library_category_status
    ON grimoire_library_assets(category, status);
`);


