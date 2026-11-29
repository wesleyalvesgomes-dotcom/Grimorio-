/**
 * Servidor Full-Stack da plataforma Grimório VTT.
 *
 * Responsável por:
 * - Autenticação persistente (cadastro, login, logout e verificação de token)
 * - API REST com verificação de papel (Mestre vs Jogador) por campanha
 * - Sincronização em tempo real via WebSockets (/ws)
 * - Servir o frontend React/Vite na porta 3000
 */

import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { db } from './server/db.ts';
import {
  createAuthSession,
  generateInviteCode,
  getMemberRole,
  hashPassword,
  requireAuth,
  revokeAuthSession,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { RealtimeHub } from './server/realtime.ts';
import {
  ART_DIRECTION_ID,
  AVAILABLE_AI_MODELS,
  LIBRARY_ASSETS_DIR,
  VALID_CATEGORIES,
  createLibraryAssetBlueprint,
  deleteLibraryAsset,
  ensureLibrarySeeded,
  generateSingleLibraryAsset,
  getLibraryAssetById,
  isAiImageGenerationConfigured,
  listLibraryAssets,
} from './server/grimoireLibrary.ts';
import {
  createDefaultCharacterSheet,
  isValidRuleSystemId,
} from './src/systems/index.ts';
import {
  createEmptyMapState,
  sanitizeEventsForPlayer,
  sanitizeIncomingMapState,
  sanitizeMapStateForPlayer,
} from './src/shared/mapUtils.ts';
import { resolveCombatAction } from './src/shared/combatUtils.ts';
import type {
  Campaign,
  CampaignDetailData,
  CampaignMember,
  CampaignRole,
  Character,
  CharacterSheetData,
  ChatMessage,
  CombatActionKind,
  CombatActionPayload,
  CombatWeaponStyle,
  DiceRollRecord,
  DieType,
  GrimoireAiModelId,
  GrimoireAssetCategory,
  GrimoireBatchItemResult,
  MapState,
  RuleSystemId,
  SessionEventCategory,
  SessionEventRecord,
  SessionRoom,
  SessionStatus,
} from './src/shared/types.ts';
import {
  ABILITY_KEYS,
  DEFAULT_CAMPAIGN_DND5E_RULES,
  SRD_BACKGROUNDS_MAP,
  SRD_CLASSES_MAP,
  SRD_SKILLS_MAP,
  SRD_SPECIES_MAP,
  sanitizeCampaignDnd5eRules,
  syncSheetFromDnd5e,
} from './src/rules/dnd5e2024/index.ts';
import type {
  AbilityGenerationMethod,
  AbilityKey,
  BackgroundId,
  CampaignDnd5eRules,
  ClassId,
  Dnd5eCharacterState,
  EquipmentCategory,
  SkillId,
  SpeciesId,
} from './src/rules/dnd5e2024/types.ts';

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '5mb' }));

// Inicializa o catálogo persistente da Biblioteca do Grimório e serve ativos individuais gerados por IA
ensureLibrarySeeded();
app.use('/library-assets', express.static(LIBRARY_ASSETS_DIR));

const httpServer = http.createServer(app);
const realtime = new RealtimeHub(httpServer);

/* -------------------------------------------------------------------------- */
/* Helpers de serialização e sanitização                                      */
/* -------------------------------------------------------------------------- */

function mapSessionRow(
  row: {
    id: string;
    campaign_id: string;
    title: string;
    scene_title: string;
    scene_description: string;
    gm_notes: string;
    status: SessionStatus;
    allow_player_movement: number;
    grid_visible: number;
    grid_size_px: number;
    created_by: string;
    created_at: string;
    updated_at: string;
  },
  role: CampaignRole
): SessionRoom {
  const base: SessionRoom = {
    id: row.id,
    campaignId: row.campaign_id,
    title: row.title,
    sceneTitle: row.scene_title,
    sceneDescription: row.scene_description,
    status: row.status,
    allowPlayerMovement: Boolean(row.allow_player_movement),
    gridVisible: Boolean(row.grid_visible),
    gridSizePx: row.grid_size_px,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (role === 'gm') {
    base.gmNotes = row.gm_notes;
  }
  return base;
}

function mapCharacterRow(row: {
  id: string;
  campaign_id: string;
  owner_user_id: string;
  owner_name: string;
  name: string;
  is_npc: number;
  sheet_json: string;
  created_at: string;
  updated_at: string;
}): Character {
  let sheet: CharacterSheetData;
  try {
    sheet = JSON.parse(row.sheet_json) as CharacterSheetData;
  } catch {
    sheet = createDefaultCharacterSheet('d20generic');
  }
  return {
    id: row.id,
    campaignId: row.campaign_id,
    ownerUserId: row.owner_user_id,
    ownerName: row.owner_name,
    name: row.name,
    isNpc: Boolean(row.is_npc),
    sheet,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const MAX_CHARACTER_AVATAR_DATA_URL_CHARS = 600_000;

function sanitizeCharacterAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (
    trimmed.length <= MAX_CHARACTER_AVATAR_DATA_URL_CHARS &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return trimmed;
  }

  if (
    trimmed.length <= 320 &&
    !trimmed.includes('..') &&
    /^\/(?:library-assets|src\/assets|assets)\/[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp)$/i.test(trimmed)
  ) {
    return trimmed;
  }

  return undefined;
}

function sanitizeSheet(raw: unknown, fallbackSystem: RuleSystemId): CharacterSheetData {
  const base = createDefaultCharacterSheet(fallbackSystem);
  if (!raw || typeof raw !== 'object') return base;
  const input = raw as Partial<CharacterSheetData>;

  const attributes = Array.isArray(input.attributes)
    ? input.attributes.slice(0, 20).map((attr) => ({
        key: String(attr?.key ?? '').slice(0, 32),
        label: String(attr?.label ?? '').slice(0, 48),
        shortLabel: String(attr?.shortLabel ?? '').slice(0, 8),
        value: Number.isFinite(Number(attr?.value))
          ? Math.max(-20, Math.min(999, Math.round(Number(attr?.value))))
          : 10,
      }))
    : base.attributes;

  const resources = Array.isArray(input.resources)
    ? input.resources.slice(0, 12).map((res) => ({
        key: String(res?.key ?? '').slice(0, 32),
        label: String(res?.label ?? '').slice(0, 48),
        current: Number.isFinite(Number(res?.current))
          ? Math.max(-999, Math.min(9999, Math.round(Number(res?.current))))
          : 0,
        max: Number.isFinite(Number(res?.max))
          ? Math.max(0, Math.min(9999, Math.round(Number(res?.max))))
          : 10,
      }))
    : base.resources;

  const skills = Array.isArray(input.skills)
    ? input.skills.slice(0, 50).map((skill, idx) => ({
        id: String(skill?.id ?? `skill-${idx + 1}`).slice(0, 48),
        name: String(skill?.name ?? 'Habilidade').slice(0, 64),
        attributeKey: String(skill?.attributeKey ?? '').slice(0, 32),
        rank: Number.isFinite(Number(skill?.rank))
          ? Math.max(-20, Math.min(99, Math.round(Number(skill?.rank))))
          : 0,
        proficient: Boolean(skill?.proficient),
      }))
    : base.skills;

  const inventory = Array.isArray(input.inventory)
    ? input.inventory.slice(0, 120).map((item, idx) => ({
        id: String(item?.id ?? `item-${idx + 1}`).slice(0, 48),
        itemId: item?.itemId ? String(item.itemId).slice(0, 48) : undefined,
        category: item?.category ? (String(item.category).slice(0, 32) as EquipmentCategory) : undefined,
        name: String(item?.name ?? 'Item').slice(0, 80),
        quantity: Number.isFinite(Number(item?.quantity))
          ? Math.max(0, Math.min(9999, Math.round(Number(item?.quantity))))
          : 1,
        weight: item?.weight ? String(item.weight).slice(0, 24) : '',
        weightLb: Number.isFinite(Number(item?.weightLb))
          ? Math.max(0, Math.min(5000, Number(item?.weightLb)))
          : undefined,
        equipped: typeof item?.equipped === 'boolean' ? item.equipped : undefined,
        attuned: typeof item?.attuned === 'boolean' ? item.attuned : undefined,
        notes: item?.notes ? String(item.notes).slice(0, 240) : '',
      }))
    : [];

  const systemMetadata: Record<string, string> = {};
  if (input.systemMetadata && typeof input.systemMetadata === 'object') {
    for (const [k, v] of Object.entries(input.systemMetadata).slice(0, 20)) {
      systemMetadata[String(k).slice(0, 40)] = String(v ?? '').slice(0, 160);
    }
  }

  const sanitizedDnd5e = sanitizeDnd5eState(input.dnd5e);
  const avatarUrl = sanitizeCharacterAvatarUrl(input.avatarUrl);
  const avatarIsCustom = Boolean(avatarUrl && input.avatarIsCustom);

  const result: CharacterSheetData = {
    concept: String(input.concept ?? '').slice(0, 140),
    levelOrRank: String(input.levelOrRank ?? base.levelOrRank).slice(0, 40),
    attributes,
    resources,
    skills,
    inventory,
    biography: String(input.biography ?? '').slice(0, 4000),
    avatarUrl,
    avatarIsCustom,
    systemMetadata,
  };

  if (sanitizedDnd5e) {
    return syncSheetFromDnd5e(sanitizedDnd5e, result);
  }
  return result;
}

function parseCampaignRules(rawJson: string | null | undefined): CampaignDnd5eRules {
  if (!rawJson) return { ...DEFAULT_CAMPAIGN_DND5E_RULES };
  try {
    return sanitizeCampaignDnd5eRules(JSON.parse(rawJson));
  } catch {
    return { ...DEFAULT_CAMPAIGN_DND5E_RULES };
  }
}

function sanitizeDnd5eState(raw: unknown): Dnd5eCharacterState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const input = raw as Partial<Dnd5eCharacterState>;
  const classId: ClassId =
    typeof input.classId === 'string' && input.classId in SRD_CLASSES_MAP
      ? (input.classId as ClassId)
      : 'fighter';
  const speciesId: SpeciesId =
    typeof input.speciesId === 'string' && input.speciesId in SRD_SPECIES_MAP
      ? (input.speciesId as SpeciesId)
      : 'human';
  const backgroundId: BackgroundId =
    typeof input.backgroundId === 'string' && input.backgroundId in SRD_BACKGROUNDS_MAP
      ? (input.backgroundId as BackgroundId)
      : 'soldier';

  const level = Number.isFinite(Number(input.level))
    ? Math.max(1, Math.min(20, Math.round(Number(input.level))))
    : 1;
  const xp = Number.isFinite(Number(input.xp))
    ? Math.max(0, Math.min(10_000_000, Math.round(Number(input.xp))))
    : 0;

  const validMethods: AbilityGenerationMethod[] = ['standard_array', 'point_buy', 'roll_4d6'];
  const abilityMethod: AbilityGenerationMethod = validMethods.includes(
    input.abilityMethod as AbilityGenerationMethod
  )
    ? (input.abilityMethod as AbilityGenerationMethod)
    : 'standard_array';

  const baseAbilities: Record<AbilityKey, number> = {
    str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10,
  };
  const asiBonuses: Record<AbilityKey, number> = {
    str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0,
  };
  for (const key of ABILITY_KEYS) {
    const rawBase = Number(input.baseAbilities?.[key]);
    if (Number.isFinite(rawBase)) {
      baseAbilities[key] = Math.max(3, Math.min(20, Math.round(rawBase)));
    }
    const rawAsi = Number(input.asiBonuses?.[key]);
    if (Number.isFinite(rawAsi)) {
      asiBonuses[key] = Math.max(0, Math.min(20, Math.round(rawAsi)));
    }
  }

  const rawBgAlloc = input.backgroundAbilities;
  const backgroundAbilities =
    rawBgAlloc && rawBgAlloc.mode === '1-1-1'
      ? { mode: '1-1-1' as const }
      : {
          mode: '2-1' as const,
          plusTwo:
            rawBgAlloc?.plusTwo && ABILITY_KEYS.includes(rawBgAlloc.plusTwo)
              ? rawBgAlloc.plusTwo
              : undefined,
          plusOne:
            rawBgAlloc?.plusOne && ABILITY_KEYS.includes(rawBgAlloc.plusOne)
              ? rawBgAlloc.plusOne
              : undefined,
        };

  const skillProficiencies = Array.isArray(input.skillProficiencies)
    ? Array.from(
        new Set(
          input.skillProficiencies.filter(
            (s): s is SkillId => typeof s === 'string' && s in SRD_SKILLS_MAP
          )
        )
      )
    : [];

  const skillExpertise = Array.isArray(input.skillExpertise)
    ? Array.from(
        new Set(
          input.skillExpertise.filter(
            (s): s is SkillId => typeof s === 'string' && s in SRD_SKILLS_MAP
          )
        )
      )
    : [];

  const hpRollsByLevel: Record<number, number> = {};
  if (input.hpRollsByLevel && typeof input.hpRollsByLevel === 'object') {
    for (const [k, v] of Object.entries(input.hpRollsByLevel)) {
      const lvl = Number(k);
      const val = Number(v);
      if (Number.isInteger(lvl) && lvl >= 2 && lvl <= 20 && Number.isFinite(val)) {
        hpRollsByLevel[lvl] = Math.max(1, Math.min(12, Math.round(val)));
      }
    }
  }

  const spellSlotsUsed: Record<number, number> = {};
  if (input.spellSlotsUsed && typeof input.spellSlotsUsed === 'object') {
    for (const [k, v] of Object.entries(input.spellSlotsUsed)) {
      const circle = Number(k);
      const used = Number(v);
      if (Number.isInteger(circle) && circle >= 1 && circle <= 9 && Number.isFinite(used)) {
        spellSlotsUsed[circle] = Math.max(0, Math.min(10, Math.round(used)));
      }
    }
  }

  const equipment = Array.isArray(input.equipment)
    ? input.equipment.slice(0, 120).map((eq, idx) => ({
        instanceId: String(eq?.instanceId ?? `eq-${idx + 1}`).slice(0, 48),
        itemId: eq?.itemId ? String(eq.itemId).slice(0, 48) : undefined,
        name: String(eq?.name ?? 'Item').slice(0, 80),
        category: (String(eq?.category ?? 'gear').slice(0, 32) as EquipmentCategory),
        quantity: Number.isFinite(Number(eq?.quantity))
          ? Math.max(1, Math.min(999, Math.round(Number(eq?.quantity))))
          : 1,
        weightLb: Number.isFinite(Number(eq?.weightLb))
          ? Math.max(0, Math.min(2000, Number(eq?.weightLb)))
          : 0,
        equipped: Boolean(eq?.equipped),
        attuned: Boolean(eq?.attuned),
        notes: eq?.notes ? String(eq.notes).slice(0, 240) : undefined,
      }))
    : [];

  const levelUpHistory = Array.isArray(input.levelUpHistory)
    ? input.levelUpHistory.slice(0, 25).map((entry) => ({
        level: Number.isFinite(Number(entry?.level))
          ? Math.max(2, Math.min(20, Math.round(Number(entry.level))))
          : 2,
        hpGained: Number.isFinite(Number(entry?.hpGained))
          ? Math.max(1, Math.min(40, Math.round(Number(entry.hpGained))))
          : 1,
        hpMethod:
          entry?.hpMethod === 'roll' || entry?.hpMethod === 'max'
            ? entry.hpMethod
            : ('average' as const),
        subclassSelected: entry?.subclassSelected
          ? String(entry.subclassSelected).slice(0, 64)
          : undefined,
        featSelected: entry?.featSelected
          ? String(entry.featSelected).slice(0, 64)
          : undefined,
        asiIncreases:
          entry?.asiIncreases && typeof entry.asiIncreases === 'object'
            ? entry.asiIncreases
            : undefined,
        timestamp: String(entry?.timestamp ?? new Date().toISOString()).slice(0, 40),
      }))
    : [];

  return {
    version: 'srd-5.2.1',
    classId,
    subclassId:
      typeof input.subclassId === 'string' && input.subclassId.length > 0
        ? input.subclassId.slice(0, 40)
        : undefined,
    speciesId,
    speciesSuboptionId:
      typeof input.speciesSuboptionId === 'string' && input.speciesSuboptionId.length > 0
        ? input.speciesSuboptionId.slice(0, 40)
        : undefined,
    size: input.size === 'Pequeno' ? 'Pequeno' : 'Médio',
    backgroundId,
    level,
    xp,
    abilityMethod,
    baseAbilities,
    backgroundAbilities,
    asiBonuses,
    skillProficiencies,
    skillExpertise,
    featIds: Array.isArray(input.featIds)
      ? input.featIds.slice(0, 20).map((f) => String(f).slice(0, 48))
      : [],
    fightingStyleId:
      typeof input.fightingStyleId === 'string' && input.fightingStyleId.length > 0
        ? input.fightingStyleId.slice(0, 48)
        : undefined,
    weaponMasteryIds: Array.isArray(input.weaponMasteryIds)
      ? input.weaponMasteryIds.slice(0, 10).map((w) => String(w).slice(0, 48))
      : [],
    hpRollsByLevel,
    currentHp: Number.isFinite(Number(input.currentHp))
      ? Math.max(0, Math.min(999, Math.round(Number(input.currentHp))))
      : 10,
    tempHp: Number.isFinite(Number(input.tempHp))
      ? Math.max(0, Math.min(999, Math.round(Number(input.tempHp))))
      : 0,
    hitDiceUsed: Number.isFinite(Number(input.hitDiceUsed))
      ? Math.max(0, Math.min(20, Math.round(Number(input.hitDiceUsed))))
      : 0,
    heroicInspiration: Boolean(input.heroicInspiration),
    goldGp: Number.isFinite(Number(input.goldGp))
      ? Math.max(0, Math.min(1_000_000, Math.round(Number(input.goldGp) * 100) / 100))
      : 0,
    equipment,
    preparedSpellIds: Array.isArray(input.preparedSpellIds)
      ? input.preparedSpellIds.slice(0, 60).map((s) => String(s).slice(0, 48))
      : [],
    cantripIds: Array.isArray(input.cantripIds)
      ? input.cantripIds.slice(0, 20).map((s) => String(s).slice(0, 48))
      : [],
    spellSlotsUsed,
    pactSlotsUsed: Number.isFinite(Number(input.pactSlotsUsed))
      ? Math.max(0, Math.min(10, Math.round(Number(input.pactSlotsUsed))))
      : 0,
    levelUpHistory,
    alignment: input.alignment ? String(input.alignment).slice(0, 40) : undefined,
    appearance: input.appearance ? String(input.appearance).slice(0, 400) : undefined,
    traits: input.traits ? String(input.traits).slice(0, 400) : undefined,
  };
}

/* -------------------------------------------------------------------------- */
/* Rotas de Autenticação                                                      */
/* -------------------------------------------------------------------------- */

app.post('/api/auth/register', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const rawRole = typeof req.body?.role === 'string' ? req.body.role.trim().toLowerCase() : 'player';

  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'Informe um nome entre 2 e 60 caracteres.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    res.status(400).json({ error: 'Informe um endereço de e-mail válido.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'A senha deve conter pelo menos 8 caracteres.' });
    return;
  }
  if (rawRole !== 'gm' && rawRole !== 'player') {
    res.status(400).json({ error: 'Tipo de usuário inválido. Selecione Mestre ou Jogador.' });
    return;
  }
  const role: CampaignRole = rawRole;

  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) {
    res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
    return;
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const passwordHash = hashPassword(password);

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, name, email, passwordHash, role, createdAt);

  const token = createAuthSession(id);
  res.status(201).json({
    token,
    user: { id, name, email, role, createdAt },
  });
});

app.post('/api/auth/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Preencha e-mail e senha para entrar.' });
    return;
  }

  const userRow = db
    .prepare(`SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = ?`)
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        password_hash: string;
        role?: string;
        created_at: string;
      }
    | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    return;
  }

  const token = createAuthSession(userRow.id);
  res.json({
    token,
    user: {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role === 'gm' ? 'gm' : 'player',
      createdAt: userRow.created_at,
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authTokenHash) {
    revokeAuthSession(req.authTokenHash);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

/* -------------------------------------------------------------------------- */
/* Rotas de Campanhas                                                         */
/* -------------------------------------------------------------------------- */

app.get('/api/campaigns', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;

  const rows = db
    .prepare(
      `SELECT
         c.id,
         c.title,
         c.description,
         c.system_id,
         c.gm_id,
         gm.name AS gm_name,
         c.invite_code,
         cm.role,
         c.created_at,
         c.updated_at,
         (SELECT COUNT(*) FROM campaign_members m WHERE m.campaign_id = c.id) AS member_count,
         (SELECT COUNT(*) FROM sessions s WHERE s.campaign_id = c.id AND s.status = 'active') AS active_session_count
       FROM campaigns c
       JOIN campaign_members cm ON cm.campaign_id = c.id AND cm.user_id = ?
       JOIN users gm ON gm.id = c.gm_id
       ORDER BY c.updated_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    title: string;
    description: string;
    system_id: RuleSystemId;
    gm_id: string;
    gm_name: string;
    invite_code: string;
    role: CampaignRole;
    created_at: string;
    updated_at: string;
    member_count: number;
    active_session_count: number;
  }>;

  const campaigns: Campaign[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    systemId: row.system_id,
    gmId: row.gm_id,
    gmName: row.gm_name,
    inviteCode: row.invite_code,
    role: row.role,
    memberCount: row.member_count,
    activeSessionCount: row.active_session_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  res.json({ campaigns });
});

app.post('/api/campaigns', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const systemId = typeof req.body?.systemId === 'string' ? req.body.systemId : '';

  if (title.length < 3 || title.length > 80) {
    res.status(400).json({ error: 'O título da campanha deve ter entre 3 e 80 caracteres.' });
    return;
  }
  if (description.length > 500) {
    res.status(400).json({ error: 'A descrição pode ter no máximo 500 caracteres.' });
    return;
  }
  if (!isValidRuleSystemId(systemId)) {
    res.status(400).json({ error: 'Selecione um sistema de regras válido.' });
    return;
  }

  const campaignId = crypto.randomUUID();
  const now = new Date().toISOString();

  // Garante código de convite único
  let inviteCode = generateInviteCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const exists = db
      .prepare(`SELECT id FROM campaigns WHERE invite_code = ?`)
      .get(inviteCode);
    if (!exists) break;
    inviteCode = generateInviteCode();
  }

  const createTx = db.transaction(() => {
    db.prepare(
      `INSERT INTO campaigns (id, title, description, system_id, gm_id, invite_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(campaignId, title, description, systemId, user.id, inviteCode, now, now);

    db.prepare(
      `INSERT INTO campaign_members (campaign_id, user_id, role, joined_at)
       VALUES (?, ?, 'gm', ?)`
    ).run(campaignId, user.id, now);
  });

  createTx();

  const campaign: Campaign = {
    id: campaignId,
    title,
    description,
    systemId,
    gmId: user.id,
    gmName: user.name,
    inviteCode,
    role: 'gm',
    memberCount: 1,
    activeSessionCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  res.status(201).json({ campaign });
});

app.post('/api/campaigns/join', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const rawCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';

  if (!rawCode || rawCode.length < 4 || rawCode.length > 20) {
    res.status(400).json({ error: 'Informe um código de convite válido.' });
    return;
  }

  const campaignRow = db
    .prepare(`SELECT id, title FROM campaigns WHERE invite_code = ?`)
    .get(rawCode) as { id: string; title: string } | undefined;

  if (!campaignRow) {
    res.status(404).json({ error: 'Nenhuma campanha encontrada com este código de convite.' });
    return;
  }

  const existingRole = getMemberRole(campaignRow.id, user.id);
  if (!existingRole) {
    db.prepare(
      `INSERT INTO campaign_members (campaign_id, user_id, role, joined_at)
       VALUES (?, ?, 'player', ?)`
    ).run(campaignRow.id, user.id, new Date().toISOString());
  }

  res.json({
    campaignId: campaignRow.id,
    role: existingRole ?? 'player',
  });
});

app.get('/api/campaigns/:campaignId', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const campaignId = String(req.params.campaignId);

  const role = getMemberRole(campaignId, userId);
  if (!role) {
    res.status(403).json({ error: 'Você não tem permissão para acessar esta campanha.' });
    return;
  }

  const campaignRow = db
    .prepare(
      `SELECT c.*, gm.name AS gm_name
       FROM campaigns c
       JOIN users gm ON gm.id = c.gm_id
       WHERE c.id = ?`
    )
    .get(campaignId) as
    | {
        id: string;
        title: string;
        description: string;
        system_id: RuleSystemId;
        gm_id: string;
        gm_name: string;
        invite_code: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!campaignRow) {
    res.status(404).json({ error: 'Campanha não encontrada.' });
    return;
  }

  const memberRows = db
    .prepare(
      `SELECT cm.user_id, u.name, u.email, cm.role, cm.joined_at
       FROM campaign_members cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.campaign_id = ?
       ORDER BY CASE WHEN cm.role = 'gm' THEN 0 ELSE 1 END, u.name ASC`
    )
    .all(campaignId) as Array<{
    user_id: string;
    name: string;
    email: string;
    role: CampaignRole;
    joined_at: string;
  }>;

  const sessionRows = db
    .prepare(
      `SELECT * FROM sessions
       WHERE campaign_id = ?
       ORDER BY CASE WHEN status = 'active' THEN 0 WHEN status = 'paused' THEN 1 ELSE 2 END, updated_at DESC`
    )
    .all(campaignId) as Array<{
    id: string;
    campaign_id: string;
    title: string;
    scene_title: string;
    scene_description: string;
    gm_notes: string;
    status: SessionStatus;
    allow_player_movement: number;
    grid_visible: number;
    grid_size_px: number;
    created_by: string;
    created_at: string;
    updated_at: string;
  }>;

  const members: CampaignMember[] = memberRows.map((m) => ({
    userId: m.user_id,
    name: m.name,
    email: m.email,
    role: m.role,
    joinedAt: m.joined_at,
  }));

  const sessions = sessionRows.map((s) => mapSessionRow(s, role));

  const detail: CampaignDetailData = {
    id: campaignRow.id,
    title: campaignRow.title,
    description: campaignRow.description,
    systemId: campaignRow.system_id,
    gmId: campaignRow.gm_id,
    gmName: campaignRow.gm_name,
    inviteCode: campaignRow.invite_code,
    role,
    memberCount: members.length,
    activeSessionCount: sessions.filter((s) => s.status === 'active').length,
    rules: parseCampaignRules((campaignRow as { rules_json?: string }).rules_json),
    createdAt: campaignRow.created_at,
    updatedAt: campaignRow.updated_at,
    members,
    sessions,
  };

  res.json({ campaign: detail });
});

app.patch('/api/campaigns/:campaignId/rules', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const campaignId = String(req.params.campaignId);
  const role = getMemberRole(campaignId, userId);

  if (role !== 'gm') {
    res.status(403).json({ error: 'Apenas o Mestre da campanha pode alterar as regras da mesa.' });
    return;
  }

  const sanitizedRules = sanitizeCampaignDnd5eRules(req.body?.rules);
  const now = new Date().toISOString();

  db.prepare(`UPDATE campaigns SET rules_json = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(sanitizedRules),
    now,
    campaignId
  );

  res.json({ rules: sanitizedRules });
});

/* -------------------------------------------------------------------------- */
/* Rotas de Salas de Sessão                                                   */
/* -------------------------------------------------------------------------- */

app.post('/api/campaigns/:campaignId/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const campaignId = String(req.params.campaignId);
  const role = getMemberRole(campaignId, userId);

  if (role !== 'gm') {
    res.status(403).json({ error: 'Apenas o Mestre da campanha pode criar salas de sessão.' });
    return;
  }

  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const sceneTitle =
    typeof req.body?.sceneTitle === 'string' && req.body.sceneTitle.trim().length > 0
      ? req.body.sceneTitle.trim().slice(0, 80)
      : 'Cena Inicial';
  const sceneDescription =
    typeof req.body?.sceneDescription === 'string'
      ? req.body.sceneDescription.trim().slice(0, 1200)
      : '';

  if (title.length < 3 || title.length > 80) {
    res.status(400).json({ error: 'O nome da sala deve ter entre 3 e 80 caracteres.' });
    return;
  }

  const sessionId = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO sessions (
      id, campaign_id, title, scene_title, scene_description, gm_notes,
      status, allow_player_movement, grid_visible, grid_size_px,
      created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, '', 'active', 1, 1, 48, ?, ?, ?)`
  ).run(sessionId, campaignId, title, sceneTitle, sceneDescription, userId, now, now);

  db.prepare(`UPDATE campaigns SET updated_at = ? WHERE id = ?`).run(now, campaignId);

  const row = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(sessionId) as Parameters<
    typeof mapSessionRow
  >[0];

  res.status(201).json({ session: mapSessionRow(row, 'gm') });
});

function parseSessionMap(rawJson: string | undefined, gridSizePx: number, gridVisible: boolean): MapState {
  if (!rawJson) return createEmptyMapState(gridSizePx, gridVisible);
  try {
    return sanitizeIncomingMapState(JSON.parse(rawJson), gridSizePx);
  } catch {
    return createEmptyMapState(gridSizePx, gridVisible);
  }
}

function recordSessionEvent(params: {
  sessionId: string;
  actorName: string;
  actorRole: CampaignRole;
  category: SessionEventCategory;
  summary: string;
  gmOnly?: boolean;
}): SessionEventRecord {
  const event: SessionEventRecord = {
    id: crypto.randomUUID(),
    sessionId: params.sessionId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    category: params.category,
    summary: params.summary.slice(0, 240),
    gmOnly: Boolean(params.gmOnly),
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO session_events (id, session_id, actor_name, actor_role, category, summary, gm_only, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    event.id,
    event.sessionId,
    event.actorName,
    event.actorRole,
    event.category,
    event.summary,
    Number(event.gmOnly),
    event.createdAt
  );

  realtime.broadcastSessionEvent(event);
  return event;
}

app.get('/api/sessions/:sessionId', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const sessionId = String(req.params.sessionId);

  const sessionRow = db
    .prepare(`SELECT * FROM sessions WHERE id = ?`)
    .get(sessionId) as (Parameters<typeof mapSessionRow>[0] & { map_json?: string }) | undefined;

  if (!sessionRow) {
    res.status(404).json({ error: 'Sala de sessão não encontrada.' });
    return;
  }

  const role = getMemberRole(sessionRow.campaign_id, userId);
  if (!role) {
    res.status(403).json({ error: 'Você não tem acesso a esta sala.' });
    return;
  }

  const chatRows = db
    .prepare(
      `SELECT id, session_id, sender_id, sender_name, sender_role, content, created_at
       FROM chat_messages
       WHERE session_id = ?
       ORDER BY created_at ASC
       LIMIT 200`
    )
    .all(sessionId) as Array<{
    id: string;
    session_id: string;
    sender_id: string;
    sender_name: string;
    sender_role: CampaignRole;
    content: string;
    created_at: string;
  }>;

  const eventRows = db
    .prepare(
      `SELECT id, session_id, actor_name, actor_role, category, summary, gm_only, created_at
       FROM session_events
       WHERE session_id = ?
       ORDER BY created_at DESC
       LIMIT 120`
    )
    .all(sessionId) as Array<{
    id: string;
    session_id: string;
    actor_name: string;
    actor_role: CampaignRole;
    category: SessionEventCategory;
    summary: string;
    gm_only: number;
    created_at: string;
  }>;

  const messages: ChatMessage[] = chatRows.map((m) => ({
    id: m.id,
    sessionId: m.session_id,
    senderId: m.sender_id,
    senderName: m.sender_name,
    senderRole: m.sender_role,
    content: m.content,
    createdAt: m.created_at,
  }));

  const allEvents: SessionEventRecord[] = eventRows.map((ev) => ({
    id: ev.id,
    sessionId: ev.session_id,
    actorName: ev.actor_name,
    actorRole: ev.actor_role,
    category: ev.category,
    summary: ev.summary,
    gmOnly: Boolean(ev.gm_only),
    createdAt: ev.created_at,
  }));

  const rollRows = db
    .prepare(
      `SELECT id, session_id, roller_id, roller_name, roller_role, die, count, modifier,
              results_json, total, label, is_secret_gm_roll, rolled_at
       FROM dice_rolls
       WHERE session_id = ?
       ORDER BY rolled_at DESC
       LIMIT 80`
    )
    .all(sessionId) as Array<{
    id: string;
    session_id: string;
    roller_id: string;
    roller_name: string;
    roller_role: CampaignRole;
    die: DieType;
    count: number;
    modifier: number;
    results_json: string;
    total: number;
    label: string;
    is_secret_gm_roll: number;
    rolled_at: string;
  }>;

  const allRolls: DiceRollRecord[] = rollRows.map((r) => {
    let individualResults: number[] = [];
    try {
      individualResults = JSON.parse(r.results_json) as number[];
    } catch {
      individualResults = [r.total];
    }
    return {
      id: r.id,
      sessionId: r.session_id,
      rollerId: r.roller_id,
      rollerName: r.roller_name,
      rollerRole: r.roller_role,
      die: r.die,
      count: r.count,
      modifier: r.modifier,
      individualResults,
      total: r.total,
      label: r.label || undefined,
      isSecretGmRoll: Boolean(r.is_secret_gm_roll),
      rolledAt: r.rolled_at,
    };
  });

  const fullMap = parseSessionMap(
    sessionRow.map_json,
    sessionRow.grid_size_px,
    Boolean(sessionRow.grid_visible)
  );

  res.json({
    session: mapSessionRow(sessionRow, role),
    role,
    participants: realtime.getRoomParticipants(sessionId),
    messages,
    mapState: role === 'gm' ? fullMap : sanitizeMapStateForPlayer(fullMap, userId),
    events: role === 'gm' ? allEvents : sanitizeEventsForPlayer(allEvents),
    diceRolls: role === 'gm' ? allRolls : allRolls.filter((r) => !r.isSecretGmRoll),
  });
});

app.put('/api/sessions/:sessionId/map', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sessionId = String(req.params.sessionId);

  const existing = db
    .prepare(`SELECT id, campaign_id, grid_size_px FROM sessions WHERE id = ?`)
    .get(sessionId) as { id: string; campaign_id: string; grid_size_px: number } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }

  const role = getMemberRole(existing.campaign_id, user.id);
  if (role !== 'gm') {
    res.status(403).json({ error: 'Apenas o Mestre pode editar o mapa da sessão.' });
    return;
  }

  const sanitizedMap = sanitizeIncomingMapState(req.body?.mapState, existing.grid_size_px);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE sessions SET map_json = ?, grid_visible = ?, grid_size_px = ?, updated_at = ? WHERE id = ?`
  ).run(
    JSON.stringify(sanitizedMap),
    Number(sanitizedMap.gridVisible),
    sanitizedMap.gridSizePx,
    now,
    sessionId
  );

  realtime.broadcastMapUpdated(sessionId, sanitizedMap);

  let event: SessionEventRecord | undefined;
  const eventSummary =
    typeof req.body?.eventSummary === 'string' ? req.body.eventSummary.trim() : '';
  const validCategories: SessionEventCategory[] = ['map', 'token', 'fog', 'scene', 'combat', 'dice'];
  const eventCategory: SessionEventCategory = validCategories.includes(req.body?.eventCategory)
    ? req.body.eventCategory
    : 'map';

  if (eventSummary) {
    event = recordSessionEvent({
      sessionId,
      actorName: user.name,
      actorRole: 'gm',
      category: eventCategory,
      summary: eventSummary,
      gmOnly: Boolean(req.body?.gmOnly),
    });
  }

  res.json({ mapState: sanitizedMap, event });
});

app.post('/api/sessions/:sessionId/map/move-token', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sessionId = String(req.params.sessionId);

  const sessionRow = db
    .prepare(
      `SELECT id, campaign_id, allow_player_movement, grid_size_px, grid_visible, map_json
       FROM sessions WHERE id = ?`
    )
    .get(sessionId) as
    | {
        id: string;
        campaign_id: string;
        allow_player_movement: number;
        grid_size_px: number;
        grid_visible: number;
        map_json?: string;
      }
    | undefined;

  if (!sessionRow) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }

  const role = getMemberRole(sessionRow.campaign_id, user.id);
  if (!role) {
    res.status(403).json({ error: 'Você não pertence a esta campanha.' });
    return;
  }

  if (role === 'player' && !sessionRow.allow_player_movement) {
    res.status(403).json({ error: 'A movimentação de tokens está bloqueada pelo Mestre.' });
    return;
  }

  const tokenId = typeof req.body?.tokenId === 'string' ? req.body.tokenId : '';
  const nextX = Number(req.body?.x);
  const nextY = Number(req.body?.y);

  if (!tokenId || !Number.isFinite(nextX) || !Number.isFinite(nextY)) {
    res.status(400).json({ error: 'Coordenadas de movimentação inválidas.' });
    return;
  }

  const fullMap = parseSessionMap(
    sessionRow.map_json,
    sessionRow.grid_size_px,
    Boolean(sessionRow.grid_visible)
  );

  const targetToken = fullMap.tokens.find((t) => t.id === tokenId);
  if (!targetToken) {
    res.status(404).json({ error: 'Token não encontrado no mapa.' });
    return;
  }

  if (role === 'player' && (targetToken.kind !== 'pc' || targetToken.ownerUserId !== user.id)) {
    res.status(403).json({ error: 'Você só pode movimentar o token do seu próprio personagem.' });
    return;
  }

  const clampedX = Math.max(16, Math.min(fullMap.width - 16, Math.round(nextX)));
  const clampedY = Math.max(16, Math.min(fullMap.height - 16, Math.round(nextY)));
  const rawFacing = req.body?.facingAngle;
  const nextFacing =
    rawFacing !== undefined && Number.isFinite(Number(rawFacing))
      ? Number(rawFacing)
      : targetToken.facingAngle;
  const now = new Date().toISOString();

  const updatedMap: MapState = {
    ...fullMap,
    tokens: fullMap.tokens.map((t) =>
      t.id === tokenId ? { ...t, x: clampedX, y: clampedY, facingAngle: nextFacing } : t
    ),
    updatedAt: now,
  };

  db.prepare(`UPDATE sessions SET map_json = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(updatedMap),
    now,
    sessionId
  );

  realtime.broadcastMapUpdated(sessionId, updatedMap);

  const event = recordSessionEvent({
    sessionId,
    actorName: user.name,
    actorRole: role,
    category: 'token',
    summary: `Moveu o token ${targetToken.name} no tabuleiro.`,
    gmOnly: !targetToken.visibleToPlayers,
  });

  res.json({
    mapState: role === 'gm' ? updatedMap : sanitizeMapStateForPlayer(updatedMap, user.id),
    event: role === 'gm' || !event.gmOnly ? event : undefined,
  });
});

app.patch('/api/sessions/:sessionId', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const sessionId = String(req.params.sessionId);

  const existing = db
    .prepare(`SELECT * FROM sessions WHERE id = ?`)
    .get(sessionId) as Parameters<typeof mapSessionRow>[0] | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }

  const role = getMemberRole(existing.campaign_id, userId);
  if (role !== 'gm') {
    res.status(403).json({ error: 'Apenas o Mestre pode alterar as configurações da sala.' });
    return;
  }

  const nextTitle =
    typeof req.body?.title === 'string' && req.body.title.trim().length >= 3
      ? req.body.title.trim().slice(0, 80)
      : existing.title;

  const nextSceneTitle =
    typeof req.body?.sceneTitle === 'string'
      ? req.body.sceneTitle.trim().slice(0, 80) || 'Cena Atual'
      : existing.scene_title;

  const nextSceneDescription =
    typeof req.body?.sceneDescription === 'string'
      ? req.body.sceneDescription.trim().slice(0, 1500)
      : existing.scene_description;

  const nextGmNotes =
    typeof req.body?.gmNotes === 'string'
      ? req.body.gmNotes.slice(0, 4000)
      : existing.gm_notes;

  const validStatuses: SessionStatus[] = ['active', 'paused', 'ended'];
  const nextStatus: SessionStatus = validStatuses.includes(req.body?.status)
    ? req.body.status
    : existing.status;

  const nextAllowMove =
    typeof req.body?.allowPlayerMovement === 'boolean'
      ? Number(req.body.allowPlayerMovement)
      : existing.allow_player_movement;

  const nextGridVisible =
    typeof req.body?.gridVisible === 'boolean'
      ? Number(req.body.gridVisible)
      : existing.grid_visible;

  const nextGridSize =
    Number.isFinite(Number(req.body?.gridSizePx))
      ? Math.max(24, Math.min(96, Math.round(Number(req.body.gridSizePx))))
      : existing.grid_size_px;

  const now = new Date().toISOString();

  db.prepare(
    `UPDATE sessions
     SET title = ?, scene_title = ?, scene_description = ?, gm_notes = ?,
         status = ?, allow_player_movement = ?, grid_visible = ?, grid_size_px = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextTitle,
    nextSceneTitle,
    nextSceneDescription,
    nextGmNotes,
    nextStatus,
    nextAllowMove,
    nextGridVisible,
    nextGridSize,
    now,
    sessionId
  );

  const updatedRow = db
    .prepare(`SELECT * FROM sessions WHERE id = ?`)
    .get(sessionId) as Parameters<typeof mapSessionRow>[0];

  const gmSession = mapSessionRow(updatedRow, 'gm');
  realtime.broadcastSessionUpdated(gmSession);

  res.json({ session: gmSession });
});

app.post('/api/sessions/:sessionId/chat', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sessionId = String(req.params.sessionId);

  const sessionRow = db
    .prepare(`SELECT id, campaign_id FROM sessions WHERE id = ?`)
    .get(sessionId) as { id: string; campaign_id: string } | undefined;

  if (!sessionRow) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }

  const role = getMemberRole(sessionRow.campaign_id, user.id);
  if (!role) {
    res.status(403).json({ error: 'Acesso negado a esta sala.' });
    return;
  }

  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content || content.length > 1000) {
    res.status(400).json({ error: 'A mensagem deve conter entre 1 e 1000 caracteres.' });
    return;
  }

  const message: ChatMessage = {
    id: crypto.randomUUID(),
    sessionId,
    senderId: user.id,
    senderName: user.name,
    senderRole: role,
    content,
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO chat_messages (id, session_id, sender_id, sender_name, sender_role, content, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    message.id,
    message.sessionId,
    message.senderId,
    message.senderName,
    message.senderRole,
    message.content,
    message.createdAt
  );

  realtime.broadcastChatMessage(message);
  res.status(201).json({ message });
});

/* -------------------------------------------------------------------------- */
/* Rotas de Rolagem de Dados (Processamento Imutável no Servidor)             */
/* -------------------------------------------------------------------------- */

const DIE_SIDES: Record<DieType, number> = {
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10,
  d12: 12,
  d20: 20,
};

app.post('/api/sessions/:sessionId/combat-action', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sessionId = String(req.params.sessionId);

  const sessionRow = db
    .prepare(
      `SELECT id, campaign_id, grid_size_px, grid_visible, map_json FROM sessions WHERE id = ?`
    )
    .get(sessionId) as
    | {
        id: string;
        campaign_id: string;
        grid_size_px: number;
        grid_visible: number;
        map_json?: string;
      }
    | undefined;

  if (!sessionRow) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }

  const role = getMemberRole(sessionRow.campaign_id, user.id);
  if (!role) {
    res.status(403).json({ error: 'Acesso negado a esta sala.' });
    return;
  }

  const validActionTypes: CombatActionKind[] = [
    'sword_attack',
    'spell_cast',
    'shield_defend',
    'monster_attack',
    'damage_reaction',
  ];
  const rawActionType = String(req.body?.actionType ?? '') as CombatActionKind;
  if (!validActionTypes.includes(rawActionType)) {
    res.status(400).json({ error: 'Tipo de ação de combate inválido.' });
    return;
  }

  const attackerTokenId =
    typeof req.body?.attackerTokenId === 'string' ? req.body.attackerTokenId.trim() : '';
  if (!attackerTokenId) {
    res.status(400).json({ error: 'Miniatura de origem obrigatória.' });
    return;
  }

  const fullMap = parseSessionMap(
    sessionRow.map_json,
    sessionRow.grid_size_px,
    Boolean(sessionRow.grid_visible)
  );
  const attackerToken = fullMap.tokens.find((t) => t.id === attackerTokenId);
  if (!attackerToken) {
    res.status(404).json({ error: 'Miniatura de origem não encontrada no tabuleiro.' });
    return;
  }

  if (role !== 'gm') {
    if (rawActionType === 'damage_reaction' || rawActionType === 'monster_attack') {
      res.status(403).json({ error: 'Apenas o Mestre pode executar esta ação de combate.' });
      return;
    }
    if (attackerToken.kind !== 'pc' || attackerToken.ownerUserId !== user.id) {
      res.status(403).json({ error: 'Você só pode executar ações de combate com seu próprio personagem.' });
      return;
    }
  }

  const characterRows = db
    .prepare(
      `SELECT c.*, u.name AS owner_name
       FROM characters c
       JOIN users u ON u.id = c.owner_user_id
       WHERE c.campaign_id = ?`
    )
    .all(sessionRow.campaign_id) as Array<Parameters<typeof mapCharacterRow>[0]>;
  const characters = characterRows.map(mapCharacterRow);

  const validWeaponStyles: CombatWeaponStyle[] = [
    'sword',
    'dual_daggers',
    'axe',
    'spear',
    'magic',
    'shield',
  ];
  const rawWeaponStyle =
    typeof req.body?.weaponStyle === 'string' &&
    validWeaponStyles.includes(req.body.weaponStyle as CombatWeaponStyle)
      ? (req.body.weaponStyle as CombatWeaponStyle)
      : undefined;

  const payload: CombatActionPayload = {
    attackerTokenId,
    targetTokenId:
      typeof req.body?.targetTokenId === 'string' ? req.body.targetTokenId.trim() : undefined,
    actionType: rawActionType,
    weaponStyle: rawWeaponStyle,
    attackBonus: Number.isFinite(Number(req.body?.attackBonus))
      ? Number(req.body.attackBonus)
      : undefined,
    damageDiceCount: Number.isFinite(Number(req.body?.damageDiceCount))
      ? Number(req.body.damageDiceCount)
      : undefined,
    damageDieSides: Number.isFinite(Number(req.body?.damageDieSides))
      ? Number(req.body.damageDieSides)
      : undefined,
    damageBonus: Number.isFinite(Number(req.body?.damageBonus))
      ? Number(req.body.damageBonus)
      : undefined,
    forcedDamage: Number.isFinite(Number(req.body?.forcedDamage))
      ? Number(req.body.forcedDamage)
      : undefined,
    label: typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 64) : undefined,
    vfxColor:
      typeof req.body?.vfxColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.vfxColor.trim())
        ? req.body.vfxColor.trim()
        : undefined,
  };

  const now = new Date().toISOString();
  const actionId = crypto.randomUUID();
  const resolved = resolveCombatAction({
    sessionId,
    actionId,
    nowIso: now,
    payload,
    tokens: fullMap.tokens,
    characters,
    rollDie: (sides) => crypto.randomInt(1, Math.max(2, sides) + 1),
  });

  if (!resolved.ok) {
    res.status(resolved.status).json({ error: resolved.error });
    return;
  }

  const {
    combatAction,
    updatedTokens,
    updatedTargetCharacter,
    diceRoll,
    chatContent,
    eventSummary,
    gmOnly,
  } = resolved.result;

  const updatedMap: MapState = {
    ...fullMap,
    tokens: updatedTokens,
    lastCombatAction: combatAction,
    updatedAt: now,
  };

  db.prepare(`UPDATE sessions SET map_json = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(updatedMap),
    now,
    sessionId
  );

  let updatedCharacter: Character | undefined;
  if (updatedTargetCharacter) {
    const existingChar = characters.find((c) => c.id === updatedTargetCharacter.characterId);
    if (existingChar) {
      const nextResources = existingChar.sheet.resources.map((r) =>
        r.key === 'hp' ? { ...r, current: updatedTargetCharacter.newHp } : r
      );
      const nextSheet: CharacterSheetData = {
        ...existingChar.sheet,
        resources: nextResources,
      };
      db.prepare(`UPDATE characters SET sheet_json = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify(nextSheet),
        now,
        existingChar.id
      );
      updatedCharacter = {
        ...existingChar,
        sheet: nextSheet,
        updatedAt: now,
      };
      realtime.broadcastCharacterEvent(sessionRow.campaign_id, 'character:upserted', {
        character: updatedCharacter,
      });
    }
  }

  let roll: DiceRollRecord | undefined;
  if (diceRoll) {
    roll = {
      id: crypto.randomUUID(),
      sessionId,
      rollerId: user.id,
      rollerName: combatAction.attackerName,
      rollerRole: role,
      die: diceRoll.die,
      count: diceRoll.count,
      modifier: diceRoll.modifier,
      individualResults: diceRoll.individualResults,
      total: diceRoll.total,
      label: diceRoll.label,
      isSecretGmRoll: gmOnly,
      rolledAt: now,
    };
    db.prepare(
      `INSERT INTO dice_rolls (
        id, session_id, roller_id, roller_name, roller_role, die, count, modifier,
        results_json, total, label, is_secret_gm_roll, rolled_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      roll.id,
      roll.sessionId,
      roll.rollerId,
      roll.rollerName,
      roll.rollerRole,
      roll.die,
      roll.count,
      roll.modifier,
      JSON.stringify(roll.individualResults),
      roll.total,
      roll.label ?? null,
      Number(roll.isSecretGmRoll),
      roll.rolledAt
    );
    realtime.broadcastDiceRoll(roll);
  }

  let message: ChatMessage | undefined;
  if (!gmOnly && chatContent) {
    message = {
      id: crypto.randomUUID(),
      sessionId,
      senderId: user.id,
      senderName: combatAction.attackerName,
      senderRole: role,
      content: chatContent,
      createdAt: now,
    };
    db.prepare(
      `INSERT INTO chat_messages (id, session_id, sender_id, sender_name, sender_role, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      message.id,
      message.sessionId,
      message.senderId,
      message.senderName,
      message.senderRole,
      message.content,
      message.createdAt
    );
    realtime.broadcastChatMessage(message);
  }

  const event = recordSessionEvent({
    sessionId,
    actorName: user.name,
    actorRole: role,
    category: 'combat',
    summary: eventSummary,
    gmOnly,
  });

  realtime.broadcastMapUpdated(sessionId, updatedMap);
  realtime.broadcastCombatAction(sessionId, combatAction, updatedMap);

  const safeMap = role === 'gm' ? updatedMap : sanitizeMapStateForPlayer(updatedMap, user.id);
  res.status(201).json({
    combatAction,
    mapState: safeMap,
    roll,
    message,
    event: role === 'gm' || !event.gmOnly ? event : undefined,
    updatedCharacter:
      updatedCharacter && (role === 'gm' || !updatedCharacter.isNpc)
        ? updatedCharacter
        : undefined,
  });
});

app.post('/api/sessions/:sessionId/rolls', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sessionId = String(req.params.sessionId);

  const sessionRow = db
    .prepare(`SELECT id, campaign_id FROM sessions WHERE id = ?`)
    .get(sessionId) as { id: string; campaign_id: string } | undefined;

  if (!sessionRow) {
    res.status(404).json({ error: 'Sala não encontrada.' });
    return;
  }

  const role = getMemberRole(sessionRow.campaign_id, user.id);
  if (!role) {
    res.status(403).json({ error: 'Acesso negado a esta sala.' });
    return;
  }

  const die = String(req.body?.die ?? 'd20').toLowerCase() as DieType;
  const sides = DIE_SIDES[die];
  if (!sides) {
    res.status(400).json({ error: 'Dado inválido. Use D4, D6, D8, D10, D12 ou D20.' });
    return;
  }

  const count = Number.isFinite(Number(req.body?.count))
    ? Math.max(1, Math.min(10, Math.round(Number(req.body.count))))
    : 1;
  const modifier = Number.isFinite(Number(req.body?.modifier))
    ? Math.max(-50, Math.min(50, Math.round(Number(req.body.modifier))))
    : 0;
  const label =
    typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 64) : undefined;
  const rollerDisplayName =
    typeof req.body?.rollerName === 'string' && req.body.rollerName.trim().length > 0
      ? req.body.rollerName.trim().slice(0, 48)
      : user.name;
  // Somente o Mestre pode realizar rolagens secretas
  const isSecretGmRoll = role === 'gm' && Boolean(req.body?.isSecretGmRoll);

  const individualResults: number[] = [];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const val = crypto.randomInt(1, sides + 1);
    individualResults.push(val);
    sum += val;
  }
  const total = sum + modifier;

  const roll: DiceRollRecord = {
    id: crypto.randomUUID(),
    sessionId,
    rollerId: user.id,
    rollerName: rollerDisplayName,
    rollerRole: role,
    die,
    count,
    modifier,
    individualResults,
    total,
    label,
    isSecretGmRoll,
    rolledAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO dice_rolls (
      id, session_id, roller_id, roller_name, roller_role, die, count, modifier,
      results_json, total, label, is_secret_gm_roll, rolled_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    roll.id,
    roll.sessionId,
    roll.rollerId,
    roll.rollerName,
    roll.rollerRole,
    roll.die,
    roll.count,
    roll.modifier,
    JSON.stringify(roll.individualResults),
    roll.total,
    roll.label ?? '',
    Number(roll.isSecretGmRoll),
    roll.rolledAt
  );

  realtime.broadcastDiceRoll(roll);
  res.status(201).json({ roll });
});

/* -------------------------------------------------------------------------- */
/* Rotas de Personagens (Fichas de Jogadores e NPCs)                          */
/* -------------------------------------------------------------------------- */

app.get('/api/campaigns/:campaignId/characters', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const campaignId = String(req.params.campaignId);
  const role = getMemberRole(campaignId, userId);

  if (!role) {
    res.status(403).json({ error: 'Acesso negado às fichas desta campanha.' });
    return;
  }

  // Mestre vê todas as fichas (jogadores + NPCs). Jogadores veem apenas personagens de jogadores.
  const rows = (
    role === 'gm'
      ? db
          .prepare(
            `SELECT ch.*, u.name AS owner_name
             FROM characters ch
             JOIN users u ON u.id = ch.owner_user_id
             WHERE ch.campaign_id = ?
             ORDER BY ch.is_npc ASC, ch.updated_at DESC`
          )
          .all(campaignId)
      : db
          .prepare(
            `SELECT ch.*, u.name AS owner_name
             FROM characters ch
             JOIN users u ON u.id = ch.owner_user_id
             WHERE ch.campaign_id = ? AND ch.is_npc = 0
             ORDER BY CASE WHEN ch.owner_user_id = ? THEN 0 ELSE 1 END, ch.updated_at DESC`
          )
          .all(campaignId, userId)
  ) as Array<Parameters<typeof mapCharacterRow>[0]>;

  res.json({ characters: rows.map(mapCharacterRow) });
});

app.post('/api/campaigns/:campaignId/characters', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const campaignId = String(req.params.campaignId);
  const role = getMemberRole(campaignId, user.id);

  if (!role) {
    res.status(403).json({ error: 'Você não pertence a esta campanha.' });
    return;
  }

  const campaignRow = db
    .prepare(`SELECT system_id FROM campaigns WHERE id = ?`)
    .get(campaignId) as { system_id: RuleSystemId } | undefined;

  if (!campaignRow) {
    res.status(404).json({ error: 'Campanha não encontrada.' });
    return;
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const isNpc = Boolean(req.body?.isNpc);

  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ error: 'O nome do personagem deve ter entre 2 e 60 caracteres.' });
    return;
  }

  if (isNpc && role !== 'gm') {
    res.status(403).json({ error: 'Apenas o Mestre pode criar NPCs ou monstros.' });
    return;
  }

  const sheet = req.body?.sheet
    ? sanitizeSheet(req.body.sheet, campaignRow.system_id)
    : createDefaultCharacterSheet(campaignRow.system_id);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO characters (id, campaign_id, owner_user_id, name, is_npc, sheet_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, campaignId, user.id, name, Number(isNpc), JSON.stringify(sheet), now, now);

  const character: Character = {
    id,
    campaignId,
    ownerUserId: user.id,
    ownerName: user.name,
    name,
    isNpc,
    sheet,
    createdAt: now,
    updatedAt: now,
  };

  realtime.broadcastCharacterEvent(campaignId, 'character:upserted', { character });
  res.status(201).json({ character });
});

app.put('/api/characters/:characterId', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const characterId = String(req.params.characterId);

  const existing = db
    .prepare(
      `SELECT ch.*, c.system_id, c.rules_json, u.name AS owner_name
       FROM characters ch
       JOIN campaigns c ON c.id = ch.campaign_id
       JOIN users u ON u.id = ch.owner_user_id
       WHERE ch.id = ?`
    )
    .get(characterId) as
    | (Parameters<typeof mapCharacterRow>[0] & { system_id: RuleSystemId; rules_json?: string })
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Personagem não encontrado.' });
    return;
  }

  const role = getMemberRole(existing.campaign_id, user.id);
  if (!role) {
    res.status(403).json({ error: 'Acesso negado.' });
    return;
  }

  // Jogador só pode editar personagens próprios (não-NPC). Mestre pode editar qualquer ficha da campanha.
  if (role !== 'gm' && (existing.owner_user_id !== user.id || Boolean(existing.is_npc))) {
    res.status(403).json({ error: 'Você só pode editar as fichas dos seus próprios personagens.' });
    return;
  }

  const nextName =
    typeof req.body?.name === 'string' && req.body.name.trim().length >= 2
      ? req.body.name.trim().slice(0, 60)
      : existing.name;

  const nextSheet = sanitizeSheet(req.body?.sheet, existing.system_id);

  // Respeita a regra controlada pelo Mestre sobre permissão de subida de nível pelo jogador
  if (role !== 'gm' && nextSheet.dnd5e) {
    const campaignRules = parseCampaignRules(existing.rules_json);
    let prevLevel = 1;
    try {
      const prevSheet = JSON.parse(existing.sheet_json) as CharacterSheetData;
      prevLevel = prevSheet?.dnd5e?.level ?? 1;
    } catch {
      prevLevel = 1;
    }
    if (!campaignRules.allowPlayerLevelUp && nextSheet.dnd5e.level > prevLevel) {
      res.status(403).json({
        error: 'A subida de nível está controlada exclusivamente pelo Mestre nas regras desta campanha.',
      });
      return;
    }
  }

  const now = new Date().toISOString();

  db.prepare(
    `UPDATE characters SET name = ?, sheet_json = ?, updated_at = ? WHERE id = ?`
  ).run(nextName, JSON.stringify(nextSheet), now, characterId);

  const character: Character = {
    id: existing.id,
    campaignId: existing.campaign_id,
    ownerUserId: existing.owner_user_id,
    ownerName: existing.owner_name,
    name: nextName,
    isNpc: Boolean(existing.is_npc),
    sheet: nextSheet,
    createdAt: existing.created_at,
    updatedAt: now,
  };

  realtime.broadcastCharacterEvent(existing.campaign_id, 'character:upserted', { character });
  res.json({ character });
});

app.delete('/api/characters/:characterId', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const characterId = String(req.params.characterId);

  const existing = db
    .prepare(`SELECT id, campaign_id, owner_user_id, is_npc FROM characters WHERE id = ?`)
    .get(characterId) as
    | { id: string; campaign_id: string; owner_user_id: string; is_npc: number }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Personagem não encontrado.' });
    return;
  }

  const role = getMemberRole(existing.campaign_id, user.id);
  if (!role) {
    res.status(403).json({ error: 'Acesso negado.' });
    return;
  }

  if (role !== 'gm' && (existing.owner_user_id !== user.id || Boolean(existing.is_npc))) {
    res.status(403).json({ error: 'Você não tem permissão para remover esta ficha.' });
    return;
  }

  db.prepare(`DELETE FROM characters WHERE id = ?`).run(characterId);
  realtime.broadcastCharacterEvent(existing.campaign_id, 'character:deleted', { characterId });
  res.json({ ok: true });
});

/* -------------------------------------------------------------------------- */
/* Rotas da Biblioteca do Grimório (Geração Visual Individual por IA)         */
/* -------------------------------------------------------------------------- */

app.get('/api/library/assets', (_req, res) => {
  try {
    const assets = listLibraryAssets();
    res.json({
      assets,
      aiConfigured: isAiImageGenerationConfigured(),
      artDirection: ART_DIRECTION_ID,
      availableModels: AVAILABLE_AI_MODELS,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao listar ativos da Biblioteca do Grimório.',
    });
  }
});

app.post('/api/library/assets', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const category = String(req.body?.category ?? '') as GrimoireAssetCategory;
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const promptDetail =
    typeof req.body?.promptDetail === 'string' ? req.body.promptDetail.trim() : undefined;
  const recommendedSizeCells =
    req.body?.recommendedSizeCells !== undefined
      ? Number(req.body.recommendedSizeCells)
      : undefined;

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Informe um nome entre 2 e 80 caracteres.' });
    return;
  }
  if (!VALID_CATEGORIES.includes(category)) {
    res.status(400).json({ error: 'Selecione uma categoria válida da Biblioteca do Grimório.' });
    return;
  }
  if (description.length < 4 || description.length > 400) {
    res.status(400).json({ error: 'Informe uma descrição visual entre 4 e 400 caracteres.' });
    return;
  }

  try {
    const asset = createLibraryAssetBlueprint({
      name,
      category,
      description,
      promptDetail,
      recommendedSizeCells,
    });
    res.status(201).json({ asset });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Não foi possível criar o recurso.',
    });
  }
});

app.post('/api/library/assets/:assetId/generate', async (req, res) => {
  const assetId = String(req.params.assetId ?? '').trim();
  const model =
    typeof req.body?.model === 'string' ? (req.body.model as GrimoireAiModelId) : undefined;

  if (!assetId || !/^[a-z0-9-]+$/i.test(assetId)) {
    res.status(400).json({ error: 'Identificador de recurso inválido.' });
    return;
  }

  const existing = getLibraryAssetById(assetId);
  if (!existing) {
    res.status(404).json({ error: 'Recurso não encontrado na Biblioteca do Grimório.' });
    return;
  }

  try {
    const asset = await generateSingleLibraryAsset(assetId, model);
    res.json({ asset });
  } catch (err) {
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar a imagem individual com a IA.',
    });
  }
});

app.post('/api/library/generate-batch', async (req, res) => {
  const rawIds = Array.isArray(req.body?.assetIds) ? req.body.assetIds : [];
  const assetIds = rawIds
    .filter((id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]+$/i.test(id))
    .slice(0, 6);

  if (assetIds.length === 0) {
    res.status(400).json({ error: 'Selecione entre 1 e 6 recursos para geração em lote.' });
    return;
  }

  const model =
    typeof req.body?.model === 'string' ? (req.body.model as GrimoireAiModelId) : undefined;

  const results: GrimoireBatchItemResult[] = [];
  for (const id of assetIds) {
    const target = getLibraryAssetById(id);
    if (!target) {
      results.push({
        assetId: id,
        name: id,
        ok: false,
        error: 'Recurso não encontrado.',
      });
      continue;
    }

    try {
      const updated = await generateSingleLibraryAsset(id, model);
      results.push({
        assetId: id,
        name: updated.name,
        ok: true,
        asset: updated,
      });
    } catch (err) {
      results.push({
        assetId: id,
        name: target.name,
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao gerar recurso.',
      });
    }
  }

  res.json({
    results,
    assets: listLibraryAssets(),
  });
});

app.delete('/api/library/assets/:assetId', (req, res) => {
  const assetId = String(req.params.assetId ?? '').trim();
  if (!assetId || !/^[a-z0-9-]+$/i.test(assetId)) {
    res.status(400).json({ error: 'Identificador de recurso inválido.' });
    return;
  }
  try {
    deleteLibraryAsset(assetId);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Não foi possível remover o recurso.',
    });
  }
});

/* -------------------------------------------------------------------------- */
/* Inicialização Vite (dev) ou arquivos estáticos (produção)                  */
/* -------------------------------------------------------------------------- */

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Grimório VTT ativo em http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Erro ao iniciar servidor:', err);
  process.exit(1);
});
