/**
 * Ponto de entrada do Cloudflare Worker Full-Stack — Grimório VTT.
 *
 * Responsabilidades:
 * - Rotas REST `/api/*` com persistência em Cloudflare D1 (`env.DB`)
 * - Servimento gratuito de mapas, monstros, personagens e ativos estáticos via `env.ASSETS` (`dist/`)
 * - Chamadas server-side à API Gemini usando secret `env.GEMINI_API_KEY` (nunca exposta ao navegador)
 * - Autenticação Bearer + autorização por papel na campanha (Mestre vs Jogador), bloqueando
 *   totalmente o vazamento de anotações privadas, rolagens secretas, armadilhas e tokens ocultos
 */

import {
  createEmptyMapState,
  sanitizeEventsForPlayer,
  sanitizeIncomingMapState,
  sanitizeMapStateForPlayer,
} from '../src/shared/mapUtils';
import { resolveCombatAction } from '../src/shared/combatUtils';
import {
  createDefaultCharacterSheet,
  isValidRuleSystemId,
} from '../src/systems';
import {
  DEFAULT_CAMPAIGN_DND5E_RULES,
  sanitizeCampaignDnd5eRules,
} from '../src/rules/dnd5e2024';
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
  GrimoireLibraryAsset,
  MapState,
  RoomParticipant,
  RuleSystemId,
  SessionEventCategory,
  SessionEventRecord,
  SessionRoom,
  SessionStatus,
} from '../src/shared/types';
import {
  authenticateRequest,
  createAuthSession,
  errorResponse,
  generateId,
  generateInviteCode,
  getMemberRole,
  hashPassword,
  jsonResponse,
  parseJsonBody,
  revokeAuthSession,
  verifyPassword,
} from './auth';
import {
  GRIMOIRE_STATIC_LIBRARY_SEEDS,
  PROTECTED_CORE_ASSET_IDS,
} from '../src/shared/grimoireStaticCatalog';
import {
  ART_DIRECTION_ID,
  AVAILABLE_AI_MODELS,
  generateGmNarrativeAssist,
  generateLibraryAssetWithGemini,
  isGeminiConfigured,
  validateInlineImageDataUrl,
} from './gemini';
import {
  parseCampaignRules,
  sanitizeSheet,
  syncCharacterNormalizedTables,
  syncMapNormalizedTables,
} from './sanitize';
import { ensureD1Schema } from './schema';
import type { D1Database, WorkerEnv, WorkerExecutionContext } from './types';

const VALID_DICE: Record<DieType, number> = {
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10,
  d12: 12,
  d20: 20,
};

const VALID_LIBRARY_CATEGORIES = new Set<GrimoireAssetCategory>([
  'map',
  'character',
  'monster',
  'dragon',
  'boss',
  'npc',
  'prop',
]);

/* -------------------------------------------------------------------------- */
/* Helpers de mapeamento D1 -> domínio                                        */
/* -------------------------------------------------------------------------- */

interface SessionRow {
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
  map_json?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface CharacterRow {
  id: string;
  campaign_id: string;
  owner_user_id: string;
  owner_name: string;
  name: string;
  is_npc: number;
  sheet_json: string;
  created_at: string;
  updated_at: string;
}

interface LibraryAssetRow {
  id: string;
  name: string;
  category: GrimoireAssetCategory;
  description: string;
  prompt_detail: string;
  art_direction: string;
  status: 'pending' | 'completed';
  generated_by_ai: number;
  ai_model: string | null;
  file_url: string | null;
  aspect_ratio: string;
  width: number | null;
  height: number | null;
  recommended_size_cells: number;
  native_facing: number;
  transparent_background: number;
  created_at: string;
  updated_at: string;
}

/**
 * Garante de forma idempotente que o catálogo estático real (/library-assets/{categoria}/...)
 * esteja registrado no banco D1 sem exigir R2.
 */
async function ensureD1LibrarySeeded(db: D1Database): Promise<void> {
  const now = new Date().toISOString();
  const statements = [];

  for (const s of GRIMOIRE_STATIC_LIBRARY_SEEDS) {
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO grimoire_library_assets (
             id, name, category, description, prompt_detail, art_direction,
             status, generated_by_ai, ai_model, file_url, aspect_ratio,
             width, height, recommended_size_cells, native_facing,
             transparent_background, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          s.id,
          s.name,
          s.category,
          s.description,
          s.promptDetail,
          ART_DIRECTION_ID,
          s.status,
          s.generatedByAi,
          s.aiModel,
          s.fileUrl,
          s.aspectRatio,
          s.width,
          s.height,
          s.recommendedSizeCells,
          s.nativeFacing,
          s.transparentBackground,
          now,
          now
        )
    );

    if (s.status === 'completed' && s.fileUrl) {
      statements.push(
        db
          .prepare(
            `UPDATE grimoire_library_assets
             SET name = ?,
                 description = ?,
                 prompt_detail = ?,
                 status = 'completed',
                 generated_by_ai = 1,
                 ai_model = ?,
                 file_url = ?,
                 width = ?,
                 height = ?,
                 recommended_size_cells = ?,
                 updated_at = ?
             WHERE id = ? AND (status != 'completed' OR file_url IS NULL OR file_url != ?)`
          )
          .bind(
            s.name,
            s.description,
            s.promptDetail,
            s.aiModel,
            s.fileUrl,
            s.width,
            s.height,
            s.recommendedSizeCells,
            now,
            s.id,
            s.fileUrl
          )
      );
    }
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }
}

function mapSessionRow(row: SessionRow, role: CampaignRole): SessionRoom {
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

function mapCharacterRow(row: CharacterRow): Character {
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

function mapLibraryAssetRow(row: LibraryAssetRow): GrimoireLibraryAsset {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    promptDetail: row.prompt_detail,
    artDirection: row.art_direction,
    status: row.status,
    generatedByAi: Boolean(row.generated_by_ai) && row.status === 'completed',
    aiModel: row.ai_model,
    fileUrl: row.file_url,
    aspectRatio: row.aspect_ratio,
    width: row.width,
    height: row.height,
    recommendedSizeCells: row.recommended_size_cells,
    nativeFacing: row.native_facing === -1 ? -1 : 1,
    transparentBackground: Boolean(row.transparent_background),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseSessionMap(row: SessionRow): MapState {
  if (!row.map_json) {
    return createEmptyMapState(row.grid_size_px || 48, Boolean(row.grid_visible));
  }
  try {
    const parsed = JSON.parse(row.map_json) as MapState;
    return sanitizeIncomingMapState(parsed, row.grid_size_px || 48);
  } catch {
    return createEmptyMapState(row.grid_size_px || 48, Boolean(row.grid_visible));
  }
}

function rollCryptographicDie(sides: number): number {
  const arr = new Uint32Array(1);
  const maxUnbiased = Math.floor(0xffffffff / sides) * sides;
  let val = 0;
  do {
    crypto.getRandomValues(arr);
    val = arr[0];
  } while (val >= maxUnbiased);
  return (val % sides) + 1;
}

async function logSessionEvent(
  db: D1Database,
  params: {
    sessionId: string;
    actorName: string;
    actorRole: CampaignRole;
    category: SessionEventCategory;
    summary: string;
    gmOnly?: boolean;
  }
): Promise<SessionEventRecord> {
  const id = generateId('evt');
  const createdAt = new Date().toISOString();
  const gmOnly = Boolean(params.gmOnly);
  await db
    .prepare(
      `INSERT INTO session_events (id, session_id, actor_name, actor_role, category, summary, gm_only, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      params.sessionId,
      params.actorName,
      params.actorRole,
      params.category,
      params.summary.slice(0, 300),
      gmOnly ? 1 : 0,
      createdAt
    )
    .run();

  return {
    id,
    sessionId: params.sessionId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    category: params.category,
    summary: params.summary.slice(0, 300),
    gmOnly,
    createdAt,
  };
}

/* -------------------------------------------------------------------------- */
/* Roteador principal da API                                                  */
/* -------------------------------------------------------------------------- */

async function handleApiRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  // Diagnóstico seguro (verifica conexão real com o D1 sem expor chaves ou credenciais)
  if (method === 'GET' && pathname === '/api/health') {
    let dbConnected = false;
    let usersTableReady = false;

    if (env.DB) {
      try {
        await ensureD1Schema(env.DB);
        const probe = await env.DB.prepare(
          `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'`
        ).first<{ name: string }>();
        dbConnected = true;
        usersTableReady = probe?.name === 'users';
      } catch (err) {
        console.error('[grimorio-vtt] Falha ao verificar banco D1 em /api/health:', err);
      }
    }

    return jsonResponse({
      status: dbConnected && usersTableReady ? 'ok' : 'degraded',
      runtime: 'cloudflare-workers',
      bindings: {
        db: Boolean(env.DB),
        dbConnected,
        usersTableReady,
        staticAssets: Boolean(env.ASSETS),
        geminiConfigured: isGeminiConfigured(env),
      },
    });
  }

  if (!env.DB) {
    return errorResponse(
      'Binding D1 (DB) não configurado neste Worker. Configure o banco grimorio-db no wrangler.jsonc.',
      503
    );
  }

  await ensureD1Schema(env.DB);

  // ------------------------- AUTENTICAÇÃO -------------------------
  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await parseJsonBody<{
      name?: string;
      email?: string;
      password?: string;
      role?: string;
    }>(request);
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const rawRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'player';

    if (name.length < 2 || name.length > 60) {
      return errorResponse('Informe um nome entre 2 e 60 caracteres.', 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
      return errorResponse('Informe um e-mail válido.', 400);
    }
    if (password.length < 8 || password.length > 128) {
      return errorResponse('A senha deve ter pelo menos 8 caracteres.', 400);
    }
    if (rawRole !== 'gm' && rawRole !== 'player') {
      return errorResponse('Tipo de usuário inválido. Selecione Mestre ou Jogador.', 400);
    }
    const role: CampaignRole = rawRole;

    const existing = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`)
      .bind(email)
      .first<{ id: string }>();
    if (existing) {
      return errorResponse('Já existe uma conta cadastrada com este e-mail.', 409);
    }

    const id = generateId('usr');
    const createdAt = new Date().toISOString();
    const passwordHash = await hashPassword(password);

    try {
      await env.DB.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(id, name, email, passwordHash, role, createdAt)
        .run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/unique/i.test(msg)) {
        return errorResponse('Já existe uma conta cadastrada com este e-mail.', 409);
      }
      throw err;
    }

    const token = await createAuthSession(env.DB, id);
    return jsonResponse(
      {
        token,
        user: { id, name, email, role, createdAt },
      },
      201
    );
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await parseJsonBody<{ email?: string; password?: string }>(request);
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');

    if (!email || !password) {
      return errorResponse('Informe e-mail e senha.', 400);
    }

    const row = await env.DB.prepare(
      `SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = ?`
    )
      .bind(email)
      .first<{
        id: string;
        name: string;
        email: string;
        password_hash: string;
        role?: string;
        created_at: string;
      }>();

    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return errorResponse('E-mail ou senha incorretos.', 401);
    }

    const token = await createAuthSession(env.DB, row.id);
    return jsonResponse({
      token,
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role === 'gm' ? 'gm' : 'player',
        createdAt: row.created_at,
      },
    });
  }

  // Leitura pública do catálogo de ativos da biblioteca (sem permitir mutação)
  if (method === 'GET' && pathname === '/api/library/assets') {
    await ensureD1LibrarySeeded(env.DB);
    const rows = await env.DB.prepare(
      `SELECT * FROM grimoire_library_assets
       ORDER BY CASE WHEN status = 'completed' THEN 0 ELSE 1 END,
                CASE category
                  WHEN 'map' THEN 1
                  WHEN 'character' THEN 2
                  WHEN 'monster' THEN 3
                  WHEN 'dragon' THEN 4
                  WHEN 'boss' THEN 5
                  WHEN 'npc' THEN 6
                  ELSE 7
                END,
                updated_at DESC`
    ).all<LibraryAssetRow>();
    return jsonResponse({
      assets: rows.results.map(mapLibraryAssetRow),
      aiConfigured: isGeminiConfigured(env),
      artDirection: ART_DIRECTION_ID,
      availableModels: AVAILABLE_AI_MODELS,
    });
  }

  // A partir daqui, TODAS as rotas exigem autenticação Bearer válida no D1
  const auth = await authenticateRequest(request, env.DB);
  if (!auth) {
    return errorResponse('Autenticação necessária. Faça login novamente.', 401);
  }
  const { user, tokenHash } = auth;

  if (method === 'POST' && pathname === '/api/auth/logout') {
    await revokeAuthSession(env.DB, tokenHash);
    return jsonResponse({ ok: true });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    return jsonResponse({ user });
  }

  // ------------------------- CAMPANHAS -------------------------
  if (method === 'GET' && pathname === '/api/campaigns') {
    const rows = await env.DB.prepare(
      `SELECT c.id, c.title, c.description, c.system_id, c.gm_id, c.invite_code,
              c.rules_json, c.created_at, c.updated_at,
              gm.name AS gm_name,
              cm.role AS user_role,
              (SELECT COUNT(*) FROM campaign_members m WHERE m.campaign_id = c.id) AS member_count,
              (SELECT COUNT(*) FROM sessions s WHERE s.campaign_id = c.id AND s.status = 'active') AS active_session_count
       FROM campaigns c
       INNER JOIN campaign_members cm ON cm.campaign_id = c.id AND cm.user_id = ?
       INNER JOIN users gm ON gm.id = c.gm_id
       ORDER BY c.updated_at DESC`
    )
      .bind(user.id)
      .all<{
        id: string;
        title: string;
        description: string;
        system_id: RuleSystemId;
        gm_id: string;
        gm_name: string;
        invite_code: string;
        rules_json: string;
        created_at: string;
        updated_at: string;
        user_role: CampaignRole;
        member_count: number;
        active_session_count: number;
      }>();

    const campaigns: Campaign[] = rows.results.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      systemId: r.system_id,
      gmId: r.gm_id,
      gmName: r.gm_name,
      inviteCode: r.invite_code,
      role: r.user_role,
      memberCount: Number(r.member_count) || 1,
      activeSessionCount: Number(r.active_session_count) || 0,
      rules: parseCampaignRules(r.rules_json),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    return jsonResponse({ campaigns });
  }

  if (method === 'POST' && pathname === '/api/campaigns') {
    const body = await parseJsonBody<{
      title?: string;
      description?: string;
      systemId?: string;
    }>(request);

    const title = String(body.title ?? '').trim();
    const description = String(body.description ?? '').trim().slice(0, 1000);
    const systemId = String(body.systemId ?? 'dnd5e');

    if (title.length < 3 || title.length > 80) {
      return errorResponse('O título da campanha deve ter entre 3 e 80 caracteres.', 400);
    }
    if (!isValidRuleSystemId(systemId)) {
      return errorResponse('Sistema de regras inválido.', 400);
    }

    const campaignId = generateId('cmp');
    const sessionId = generateId('ses');
    const now = new Date().toISOString();
    const inviteCode = generateInviteCode();
    const defaultMap = createEmptyMapState(48, true);
    const rulesJson = JSON.stringify(DEFAULT_CAMPAIGN_DND5E_RULES);

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO campaigns (id, title, description, system_id, gm_id, invite_code, rules_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(campaignId, title, description, systemId, user.id, inviteCode, rulesJson, now, now),
      env.DB.prepare(
        `INSERT INTO campaign_members (campaign_id, user_id, role, joined_at) VALUES (?, ?, 'gm', ?)`
      ).bind(campaignId, user.id, now),
      env.DB.prepare(
        `INSERT INTO sessions (id, campaign_id, title, scene_title, scene_description, gm_notes, status, allow_player_movement, grid_visible, grid_size_px, map_json, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, '', 'active', 1, 1, 48, ?, ?, ?, ?)`
      ).bind(
        sessionId,
        campaignId,
        'Sessão 1',
        'Cena Inicial',
        'Sala inicial da campanha preparada pelo Mestre.',
        JSON.stringify(defaultMap),
        user.id,
        now,
        now
      ),
    ]);

    await syncMapNormalizedTables(env.DB, sessionId, defaultMap, now);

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
      activeSessionCount: 1,
      rules: DEFAULT_CAMPAIGN_DND5E_RULES,
      createdAt: now,
      updatedAt: now,
    };

    return jsonResponse({ campaign }, 201);
  }

  if (method === 'POST' && pathname === '/api/campaigns/join') {
    const body = await parseJsonBody<{ inviteCode?: string }>(request);
    const inviteCode = String(body.inviteCode ?? '').trim().toUpperCase();
    if (!inviteCode || inviteCode.length > 20) {
      return errorResponse('Informe um código de convite válido.', 400);
    }

    const camp = await env.DB.prepare(`SELECT id FROM campaigns WHERE invite_code = ?`)
      .bind(inviteCode)
      .first<{ id: string }>();

    if (!camp) {
      return errorResponse('Campanha não encontrada para este código de convite.', 404);
    }

    const existingRole = await getMemberRole(env.DB, camp.id, user.id);
    if (existingRole) {
      return jsonResponse({ campaignId: camp.id, role: existingRole });
    }

    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO campaign_members (campaign_id, user_id, role, joined_at) VALUES (?, ?, 'player', ?)`
    )
      .bind(camp.id, user.id, now)
      .run();

    return jsonResponse({ campaignId: camp.id, role: 'player' as CampaignRole }, 201);
  }

  // Matches /api/campaigns/:campaignId
  const campMatch = /^\/api\/campaigns\/([^/]+)$/.exec(pathname);
  if (method === 'GET' && campMatch) {
    const campaignId = campMatch[1];
    const role = await getMemberRole(env.DB, campaignId, user.id);
    if (!role) {
      return errorResponse('Você não tem acesso a esta campanha.', 403);
    }

    const campRow = await env.DB.prepare(
      `SELECT c.id, c.title, c.description, c.system_id, c.gm_id, c.invite_code,
              c.rules_json, c.created_at, c.updated_at, gm.name AS gm_name
       FROM campaigns c
       INNER JOIN users gm ON gm.id = c.gm_id
       WHERE c.id = ?`
    )
      .bind(campaignId)
      .first<{
        id: string;
        title: string;
        description: string;
        system_id: RuleSystemId;
        gm_id: string;
        gm_name: string;
        invite_code: string;
        rules_json: string;
        created_at: string;
        updated_at: string;
      }>();

    if (!campRow) {
      return errorResponse('Campanha não encontrada.', 404);
    }

    const [membersRes, sessionsRes] = await Promise.all([
      env.DB.prepare(
        `SELECT cm.user_id, u.name, u.email, cm.role, cm.joined_at
         FROM campaign_members cm
         INNER JOIN users u ON u.id = cm.user_id
         WHERE cm.campaign_id = ?
         ORDER BY cm.role ASC, u.name ASC`
      )
        .bind(campaignId)
        .all<{
          user_id: string;
          name: string;
          email: string;
          role: CampaignRole;
          joined_at: string;
        }>(),
      env.DB.prepare(
        `SELECT * FROM sessions WHERE campaign_id = ? ORDER BY created_at DESC`
      )
        .bind(campaignId)
        .all<SessionRow>(),
    ]);

    const members: CampaignMember[] = membersRes.results.map((m) => ({
      userId: m.user_id,
      name: m.name,
      email: role === 'gm' || m.user_id === user.id ? m.email : '',
      role: m.role,
      joinedAt: m.joined_at,
    }));

    const sessions = sessionsRes.results.map((s) => mapSessionRow(s, role));
    const detail: CampaignDetailData = {
      id: campRow.id,
      title: campRow.title,
      description: campRow.description,
      systemId: campRow.system_id,
      gmId: campRow.gm_id,
      gmName: campRow.gm_name,
      inviteCode: campRow.invite_code,
      role,
      memberCount: members.length,
      activeSessionCount: sessions.filter((s) => s.status === 'active').length,
      rules: parseCampaignRules(campRow.rules_json),
      createdAt: campRow.created_at,
      updatedAt: campRow.updated_at,
      members,
      sessions,
    };

    return jsonResponse({ campaign: detail });
  }

  // PATCH /api/campaigns/:campaignId/rules (Somente Mestre)
  const campRulesMatch = /^\/api\/campaigns\/([^/]+)\/rules$/.exec(pathname);
  if (method === 'PATCH' && campRulesMatch) {
    const campaignId = campRulesMatch[1];
    const role = await getMemberRole(env.DB, campaignId, user.id);
    if (role !== 'gm') {
      return errorResponse('Apenas o Mestre pode alterar as regras da campanha.', 403);
    }

    const body = await parseJsonBody<{ rules?: unknown }>(request);
    const sanitized = sanitizeCampaignDnd5eRules(body.rules ?? body);
    const now = new Date().toISOString();

    await env.DB.prepare(
      `UPDATE campaigns SET rules_json = ?, updated_at = ? WHERE id = ?`
    )
      .bind(JSON.stringify(sanitized), now, campaignId)
      .run();

    return jsonResponse({ rules: sanitized });
  }

  // POST /api/campaigns/:campaignId/sessions (Somente Mestre)
  const campSessionsMatch = /^\/api\/campaigns\/([^/]+)\/sessions$/.exec(pathname);
  if (method === 'POST' && campSessionsMatch) {
    const campaignId = campSessionsMatch[1];
    const role = await getMemberRole(env.DB, campaignId, user.id);
    if (role !== 'gm') {
      return errorResponse('Apenas o Mestre pode criar salas de sessão.', 403);
    }

    const body = await parseJsonBody<{
      title?: string;
      sceneTitle?: string;
      sceneDescription?: string;
    }>(request);

    const title = String(body.title ?? '').trim();
    const sceneTitle = String(body.sceneTitle ?? 'Cena Inicial').trim().slice(0, 120) || 'Cena Inicial';
    const sceneDescription = String(body.sceneDescription ?? '').trim().slice(0, 1500);

    if (title.length < 3 || title.length > 80) {
      return errorResponse('O título da sessão deve ter entre 3 e 80 caracteres.', 400);
    }

    const sessionId = generateId('ses');
    const now = new Date().toISOString();
    const defaultMap = createEmptyMapState(48, true);

    await env.DB.prepare(
      `INSERT INTO sessions (id, campaign_id, title, scene_title, scene_description, gm_notes, status, allow_player_movement, grid_visible, grid_size_px, map_json, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, '', 'active', 1, 1, 48, ?, ?, ?, ?)`
    )
      .bind(
        sessionId,
        campaignId,
        title,
        sceneTitle,
        sceneDescription,
        JSON.stringify(defaultMap),
        user.id,
        now,
        now
      )
      .run();

    await syncMapNormalizedTables(env.DB, sessionId, defaultMap, now);

    const session: SessionRoom = {
      id: sessionId,
      campaignId,
      title,
      sceneTitle,
      sceneDescription,
      gmNotes: '',
      status: 'active',
      allowPlayerMovement: true,
      gridVisible: true,
      gridSizePx: 48,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    };

    return jsonResponse({ session }, 201);
  }

  // ------------------------- PERSONAGENS / FICHAS / INVENTÁRIOS -------------------------
  const campCharsMatch = /^\/api\/campaigns\/([^/]+)\/characters$/.exec(pathname);
  if (campCharsMatch) {
    const campaignId = campCharsMatch[1];
    const role = await getMemberRole(env.DB, campaignId, user.id);
    if (!role) {
      return errorResponse('Você não tem acesso a esta campanha.', 403);
    }

    if (method === 'GET') {
      const rows = await env.DB.prepare(
        `SELECT ch.*, u.name AS owner_name
         FROM characters ch
         INNER JOIN users u ON u.id = ch.owner_user_id
         WHERE ch.campaign_id = ?
         ORDER BY ch.is_npc ASC, ch.updated_at DESC`
      )
        .bind(campaignId)
        .all<CharacterRow>();

      return jsonResponse({ characters: rows.results.map(mapCharacterRow) });
    }

    if (method === 'POST') {
      const campRow = await env.DB.prepare(`SELECT system_id FROM campaigns WHERE id = ?`)
        .bind(campaignId)
        .first<{ system_id: RuleSystemId }>();
      if (!campRow) {
        return errorResponse('Campanha não encontrada.', 404);
      }

      const body = await parseJsonBody<{
        name?: string;
        isNpc?: boolean;
        sheet?: CharacterSheetData;
      }>(request);

      const name = String(body.name ?? '').trim();
      if (name.length < 1 || name.length > 60) {
        return errorResponse('O nome do personagem deve ter entre 1 e 60 caracteres.', 400);
      }

      // Somente o Mestre pode criar NPCs/Monstros
      const isNpc = role === 'gm' ? Boolean(body.isNpc) : false;
      const sheet = sanitizeSheet(body.sheet, campRow.system_id);
      const characterId = generateId('chr');
      const now = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO characters (id, campaign_id, owner_user_id, name, is_npc, sheet_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(characterId, campaignId, user.id, name, isNpc ? 1 : 0, JSON.stringify(sheet), now, now)
        .run();

      await syncCharacterNormalizedTables(env.DB, characterId, campRow.system_id, sheet, now);

      const character: Character = {
        id: characterId,
        campaignId,
        ownerUserId: user.id,
        ownerName: user.name,
        name,
        isNpc,
        sheet,
        createdAt: now,
        updatedAt: now,
      };

      return jsonResponse({ character }, 201);
    }
  }

  const charMatch = /^\/api\/characters\/([^/]+)$/.exec(pathname);
  if (charMatch) {
    const characterId = charMatch[1];
    const existing = await env.DB.prepare(
      `SELECT ch.*, u.name AS owner_name, c.system_id, c.rules_json
       FROM characters ch
       INNER JOIN users u ON u.id = ch.owner_user_id
       INNER JOIN campaigns c ON c.id = ch.campaign_id
       WHERE ch.id = ?`
    )
      .bind(characterId)
      .first<CharacterRow & { system_id: RuleSystemId; rules_json: string }>();

    if (!existing) {
      return errorResponse('Personagem não encontrado.', 404);
    }

    const role = await getMemberRole(env.DB, existing.campaign_id, user.id);
    if (!role) {
      return errorResponse('Você não tem acesso a esta campanha.', 403);
    }

    const canEdit = role === 'gm' || (existing.owner_user_id === user.id && !existing.is_npc);
    if (!canEdit) {
      return errorResponse('Você não tem permissão para modificar este personagem.', 403);
    }

    if (method === 'PUT') {
      const body = await parseJsonBody<{ name?: string; sheet?: CharacterSheetData }>(request);
      const name = String(body.name ?? existing.name).trim();
      if (name.length < 1 || name.length > 60) {
        return errorResponse('O nome do personagem deve ter entre 1 e 60 caracteres.', 400);
      }

      const nextSheet = sanitizeSheet(body.sheet, existing.system_id);

      // Validação server-side: impede jogador de subir de nível quando Mestre desativou allowPlayerLevelUp
      if (role !== 'gm' && nextSheet.dnd5e) {
        const rules = parseCampaignRules(existing.rules_json);
        let prevLevel = 1;
        try {
          const parsedPrev = JSON.parse(existing.sheet_json) as CharacterSheetData;
          prevLevel = parsedPrev.dnd5e?.level ?? 1;
        } catch {
          prevLevel = 1;
        }
        if (!rules.allowPlayerLevelUp && nextSheet.dnd5e.level > prevLevel) {
          return errorResponse(
            'A subida de nível automática está desativada pelo Mestre nesta campanha.',
            403
          );
        }
      }

      const now = new Date().toISOString();
      await env.DB.prepare(
        `UPDATE characters SET name = ?, sheet_json = ?, updated_at = ? WHERE id = ?`
      )
        .bind(name, JSON.stringify(nextSheet), now, characterId)
        .run();

      await syncCharacterNormalizedTables(env.DB, characterId, existing.system_id, nextSheet, now);

      const character: Character = {
        id: characterId,
        campaignId: existing.campaign_id,
        ownerUserId: existing.owner_user_id,
        ownerName: existing.owner_name,
        name,
        isNpc: Boolean(existing.is_npc),
        sheet: nextSheet,
        createdAt: existing.created_at,
        updatedAt: now,
      };

      return jsonResponse({ character });
    }

    if (method === 'DELETE') {
      await env.DB.prepare(`DELETE FROM characters WHERE id = ?`).bind(characterId).run();
      return jsonResponse({ ok: true });
    }
  }

  // ------------------------- SESSÕES, MAPAS, MINIATURAS, CHAT & DADOS -------------------------
  const sessionBaseMatch = /^\/api\/sessions\/([^/]+)$/.exec(pathname);
  if (sessionBaseMatch) {
    const sessionId = sessionBaseMatch[1];
    const sessionRow = await env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
      .bind(sessionId)
      .first<SessionRow>();
    if (!sessionRow) {
      return errorResponse('Sessão não encontrada.', 404);
    }

    const role = await getMemberRole(env.DB, sessionRow.campaign_id, user.id);
    if (!role) {
      return errorResponse('Você não é participante desta campanha.', 403);
    }

    if (method === 'GET') {
      const now = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO session_participants (session_id, user_id, role, last_seen_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(session_id, user_id) DO UPDATE SET role = excluded.role, last_seen_at = excluded.last_seen_at`
      )
        .bind(sessionId, user.id, role, now)
        .run();

      const [participantsRes, messagesRes, eventsRes, rollsRes] = await Promise.all([
        env.DB.prepare(
          `SELECT sp.user_id, u.name, sp.role, sp.last_seen_at
           FROM session_participants sp
           INNER JOIN users u ON u.id = sp.user_id
           WHERE sp.session_id = ?
           ORDER BY sp.role ASC, u.name ASC`
        )
          .bind(sessionId)
          .all<{ user_id: string; name: string; role: CampaignRole; last_seen_at: string }>(),
        env.DB.prepare(
          `SELECT id, session_id, sender_id, sender_name, sender_role, content, created_at
           FROM chat_messages
           WHERE session_id = ?
           ORDER BY created_at ASC
           LIMIT 200`
        )
          .bind(sessionId)
          .all<{
            id: string;
            session_id: string;
            sender_id: string;
            sender_name: string;
            sender_role: CampaignRole;
            content: string;
            created_at: string;
          }>(),
        env.DB.prepare(
          `SELECT id, session_id, actor_name, actor_role, category, summary, gm_only, created_at
           FROM session_events
           WHERE session_id = ?
           ORDER BY created_at DESC
           LIMIT 120`
        )
          .bind(sessionId)
          .all<{
            id: string;
            session_id: string;
            actor_name: string;
            actor_role: CampaignRole;
            category: SessionEventCategory;
            summary: string;
            gm_only: number;
            created_at: string;
          }>(),
        env.DB.prepare(
          role === 'gm'
            ? `SELECT * FROM dice_rolls WHERE session_id = ? ORDER BY rolled_at DESC LIMIT 80`
            : `SELECT * FROM dice_rolls WHERE session_id = ? AND is_secret_gm_roll = 0 ORDER BY rolled_at DESC LIMIT 80`
        )
          .bind(sessionId)
          .all<{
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
          }>(),
      ]);

      const rawMap = parseSessionMap(sessionRow);
      const mapState = role === 'gm' ? rawMap : sanitizeMapStateForPlayer(rawMap, user.id);

      const allEvents: SessionEventRecord[] = eventsRes.results.map((e) => ({
        id: e.id,
        sessionId: e.session_id,
        actorName: e.actor_name,
        actorRole: e.actor_role,
        category: e.category,
        summary: e.summary,
        gmOnly: Boolean(e.gm_only),
        createdAt: e.created_at,
      }));
      const events = role === 'gm' ? allEvents : sanitizeEventsForPlayer(allEvents);

      const participants: RoomParticipant[] = participantsRes.results.map((p) => ({
        userId: p.user_id,
        name: p.name,
        role: p.role,
        connectedAt: p.last_seen_at,
      }));

      const messages: ChatMessage[] = messagesRes.results.map((m) => ({
        id: m.id,
        sessionId: m.session_id,
        senderId: m.sender_id,
        senderName: m.sender_name,
        senderRole: m.sender_role,
        content: m.content,
        createdAt: m.created_at,
      }));

      const diceRolls: DiceRollRecord[] = rollsRes.results.map((r) => {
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
          label: r.label,
          isSecretGmRoll: Boolean(r.is_secret_gm_roll),
          rolledAt: r.rolled_at,
        };
      });

      return jsonResponse({
        session: mapSessionRow(sessionRow, role),
        role,
        participants,
        messages,
        mapState,
        events,
        diceRolls,
      });
    }

    if (method === 'PATCH') {
      if (role !== 'gm') {
        return errorResponse('Apenas o Mestre pode alterar os dados da sessão.', 403);
      }

      const body = await parseJsonBody<
        Partial<{
          title: string;
          sceneTitle: string;
          sceneDescription: string;
          gmNotes: string;
          status: SessionStatus;
          allowPlayerMovement: boolean;
          gridVisible: boolean;
          gridSizePx: number;
        }>
      >(request);

      const nextTitle =
        typeof body.title === 'string' && body.title.trim().length >= 2
          ? body.title.trim().slice(0, 80)
          : sessionRow.title;
      const nextSceneTitle =
        typeof body.sceneTitle === 'string'
          ? body.sceneTitle.trim().slice(0, 120) || 'Cena Inicial'
          : sessionRow.scene_title;
      const nextSceneDesc =
        typeof body.sceneDescription === 'string'
          ? body.sceneDescription.trim().slice(0, 2000)
          : sessionRow.scene_description;
      const nextGmNotes =
        typeof body.gmNotes === 'string'
          ? body.gmNotes.slice(0, 6000)
          : sessionRow.gm_notes;
      const nextStatus: SessionStatus =
        body.status === 'active' || body.status === 'paused' || body.status === 'ended'
          ? body.status
          : sessionRow.status;
      const nextAllowMove =
        typeof body.allowPlayerMovement === 'boolean'
          ? body.allowPlayerMovement
            ? 1
            : 0
          : sessionRow.allow_player_movement;
      const nextGridVisible =
        typeof body.gridVisible === 'boolean'
          ? body.gridVisible
            ? 1
            : 0
          : sessionRow.grid_visible;
      const nextGridSize =
        typeof body.gridSizePx === 'number' && Number.isFinite(body.gridSizePx)
          ? Math.max(24, Math.min(128, Math.round(body.gridSizePx)))
          : sessionRow.grid_size_px;

      const now = new Date().toISOString();
      await env.DB.prepare(
        `UPDATE sessions
         SET title = ?, scene_title = ?, scene_description = ?, gm_notes = ?,
             status = ?, allow_player_movement = ?, grid_visible = ?, grid_size_px = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(
          nextTitle,
          nextSceneTitle,
          nextSceneDesc,
          nextGmNotes,
          nextStatus,
          nextAllowMove,
          nextGridVisible,
          nextGridSize,
          now,
          sessionId
        )
        .run();

      const updated: SessionRoom = {
        id: sessionId,
        campaignId: sessionRow.campaign_id,
        title: nextTitle,
        sceneTitle: nextSceneTitle,
        sceneDescription: nextSceneDesc,
        gmNotes: nextGmNotes,
        status: nextStatus,
        allowPlayerMovement: Boolean(nextAllowMove),
        gridVisible: Boolean(nextGridVisible),
        gridSizePx: nextGridSize,
        createdBy: sessionRow.created_by,
        createdAt: sessionRow.created_at,
        updatedAt: now,
      };

      return jsonResponse({ session: updated });
    }
  }

  // PUT /api/sessions/:sessionId/map (Somente Mestre)
  const mapPutMatch = /^\/api\/sessions\/([^/]+)\/map$/.exec(pathname);
  if (method === 'PUT' && mapPutMatch) {
    const sessionId = mapPutMatch[1];
    const sessionRow = await env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
      .bind(sessionId)
      .first<SessionRow>();
    if (!sessionRow) return errorResponse('Sessão não encontrada.', 404);

    const role = await getMemberRole(env.DB, sessionRow.campaign_id, user.id);
    if (role !== 'gm') {
      return errorResponse('Apenas o Mestre pode alterar o estado completo do mapa.', 403);
    }

    const body = await parseJsonBody<{
      mapState?: MapState;
      eventSummary?: string;
      eventCategory?: SessionEventCategory;
      gmOnly?: boolean;
    }>(request);

    const currentMap = parseSessionMap(sessionRow);
    const sanitized = sanitizeIncomingMapState(body.mapState, currentMap.gridSizePx || 48);
    const now = new Date().toISOString();
    sanitized.updatedAt = now;

    await env.DB.prepare(
      `UPDATE sessions SET map_json = ?, grid_visible = ?, grid_size_px = ?, updated_at = ? WHERE id = ?`
    )
      .bind(
        JSON.stringify(sanitized),
        sanitized.gridVisible ? 1 : 0,
        sanitized.gridSizePx,
        now,
        sessionId
      )
      .run();

    await syncMapNormalizedTables(env.DB, sessionId, sanitized, now);

    let event: SessionEventRecord | undefined;
    if (body.eventSummary && body.eventSummary.trim()) {
      event = await logSessionEvent(env.DB, {
        sessionId,
        actorName: user.name,
        actorRole: 'gm',
        category: body.eventCategory ?? 'map',
        summary: body.eventSummary.trim(),
        gmOnly: Boolean(body.gmOnly),
      });
    }

    return jsonResponse({ mapState: sanitized, event });
  }

  // POST /api/sessions/:sessionId/map/move-token (Mestre ou Jogador dono do token quando permitido)
  const moveTokenMatch = /^\/api\/sessions\/([^/]+)\/map\/move-token$/.exec(pathname);
  if (method === 'POST' && moveTokenMatch) {
    const sessionId = moveTokenMatch[1];
    const sessionRow = await env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
      .bind(sessionId)
      .first<SessionRow>();
    if (!sessionRow) return errorResponse('Sessão não encontrada.', 404);

    const role = await getMemberRole(env.DB, sessionRow.campaign_id, user.id);
    if (!role) return errorResponse('Você não participa desta campanha.', 403);

    const body = await parseJsonBody<{
      tokenId?: string;
      x?: number;
      y?: number;
      facingAngle?: number;
    }>(request);

    const tokenId = String(body.tokenId ?? '').trim();
    const x = Number(body.x);
    const y = Number(body.y);
    if (!tokenId || !Number.isFinite(x) || !Number.isFinite(y)) {
      return errorResponse('Coordenadas ou identificador de miniatura inválidos.', 400);
    }

    const mapState = parseSessionMap(sessionRow);
    const tokenIdx = mapState.tokens.findIndex((t) => t.id === tokenId);
    if (tokenIdx === -1) {
      return errorResponse('Miniatura não encontrada no mapa.', 404);
    }

    const token = mapState.tokens[tokenIdx];
    if (role !== 'gm') {
      if (!sessionRow.allow_player_movement) {
        return errorResponse('O Mestre desativou a movimentação livre dos jogadores.', 403);
      }
      if (token.kind !== 'pc' || token.ownerUserId !== user.id) {
        return errorResponse('Você só pode movimentar sua própria miniatura de personagem.', 403);
      }
    }

    const clampedX = Math.max(0, Math.min(mapState.width, Math.round(x)));
    const clampedY = Math.max(0, Math.min(mapState.height, Math.round(y)));
    const nextFacing =
      typeof body.facingAngle === 'number' && Number.isFinite(body.facingAngle)
        ? body.facingAngle
        : token.facingAngle;

    const now = new Date().toISOString();
    mapState.tokens[tokenIdx] = {
      ...token,
      x: clampedX,
      y: clampedY,
      facingAngle: nextFacing,
    };
    mapState.updatedAt = now;

    await env.DB.prepare(`UPDATE sessions SET map_json = ?, updated_at = ? WHERE id = ?`)
      .bind(JSON.stringify(mapState), now, sessionId)
      .run();

    await env.DB.prepare(
      `UPDATE map_tokens SET x = ?, y = ?, facing_angle = ?, updated_at = ? WHERE id = ? AND session_id = ?`
    )
      .bind(clampedX, clampedY, nextFacing ?? 0, now, token.id, sessionId)
      .run();

    const event = await logSessionEvent(env.DB, {
      sessionId,
      actorName: user.name,
      actorRole: role,
      category: 'token',
      summary: `Moveu ${token.name} no tabuleiro.`,
      gmOnly: !token.visibleToPlayers,
    });

    return jsonResponse({
      mapState: role === 'gm' ? mapState : sanitizeMapStateForPlayer(mapState, user.id),
      event: role === 'gm' || !event.gmOnly ? event : undefined,
    });
  }

  // POST /api/sessions/:sessionId/chat
  const chatMatch = /^\/api\/sessions\/([^/]+)\/chat$/.exec(pathname);
  if (method === 'POST' && chatMatch) {
    const sessionId = chatMatch[1];
    const sessionRow = await env.DB.prepare(`SELECT campaign_id FROM sessions WHERE id = ?`)
      .bind(sessionId)
      .first<{ campaign_id: string }>();
    if (!sessionRow) return errorResponse('Sessão não encontrada.', 404);

    const role = await getMemberRole(env.DB, sessionRow.campaign_id, user.id);
    if (!role) return errorResponse('Você não participa desta campanha.', 403);

    const body = await parseJsonBody<{ content?: string }>(request);
    const content = String(body.content ?? '').trim();
    if (!content || content.length > 1000) {
      return errorResponse('A mensagem deve ter entre 1 e 1000 caracteres.', 400);
    }

    const id = generateId('msg');
    const createdAt = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO chat_messages (id, session_id, sender_id, sender_name, sender_role, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, sessionId, user.id, user.name, role, content, createdAt)
      .run();

    const message: ChatMessage = {
      id,
      sessionId,
      senderId: user.id,
      senderName: user.name,
      senderRole: role,
      content,
      createdAt,
    };

    return jsonResponse({ message }, 201);
  }

  // POST /api/sessions/:sessionId/combat-action (Ação de combate 3D sincronizada via D1)
  const combatActionMatch = /^\/api\/sessions\/([^/]+)\/combat-action$/.exec(pathname);
  if (method === 'POST' && combatActionMatch) {
    const sessionId = combatActionMatch[1];
    const sessionRow = await env.DB.prepare(`SELECT * FROM sessions WHERE id = ?`)
      .bind(sessionId)
      .first<SessionRow>();
    if (!sessionRow) return errorResponse('Sessão não encontrada.', 404);

    const role = await getMemberRole(env.DB, sessionRow.campaign_id, user.id);
    if (!role) return errorResponse('Você não participa desta campanha.', 403);

    const body = await parseJsonBody<Partial<CombatActionPayload>>(request);
    const validActionTypes: CombatActionKind[] = [
      'sword_attack',
      'spell_cast',
      'shield_defend',
      'monster_attack',
      'damage_reaction',
    ];
    const actionType = String(body.actionType ?? '') as CombatActionKind;
    if (!validActionTypes.includes(actionType)) {
      return errorResponse('Tipo de ação de combate inválido.', 400);
    }

    const attackerTokenId = String(body.attackerTokenId ?? '').trim();
    if (!attackerTokenId) {
      return errorResponse('Miniatura de origem obrigatória.', 400);
    }

    const fullMap = parseSessionMap(sessionRow);
    const attackerToken = fullMap.tokens.find((t) => t.id === attackerTokenId);
    if (!attackerToken) {
      return errorResponse('Miniatura de origem não encontrada no tabuleiro.', 404);
    }

    if (role !== 'gm') {
      if (actionType === 'damage_reaction' || actionType === 'monster_attack') {
        return errorResponse('Apenas o Mestre pode executar esta ação de combate.', 403);
      }
      if (attackerToken.kind !== 'pc' || attackerToken.ownerUserId !== user.id) {
        return errorResponse(
          'Você só pode executar ações de combate com seu próprio personagem.',
          403
        );
      }
    }

    const charRowsResult = await env.DB.prepare(
      `SELECT c.*, u.name AS owner_name
       FROM characters c
       JOIN users u ON u.id = c.owner_user_id
       WHERE c.campaign_id = ?`
    )
      .bind(sessionRow.campaign_id)
      .all<CharacterRow>();
    const characters = (charRowsResult.results ?? []).map(mapCharacterRow);

    const validWeaponStyles: CombatWeaponStyle[] = [
      'sword',
      'dual_daggers',
      'axe',
      'spear',
      'magic',
      'shield',
    ];
    const rawWeaponStyle =
      typeof body.weaponStyle === 'string' &&
      validWeaponStyles.includes(body.weaponStyle as CombatWeaponStyle)
        ? (body.weaponStyle as CombatWeaponStyle)
        : undefined;

    const payload: CombatActionPayload = {
      attackerTokenId,
      targetTokenId:
        typeof body.targetTokenId === 'string' ? body.targetTokenId.trim() : undefined,
      actionType,
      weaponStyle: rawWeaponStyle,
      attackBonus: Number.isFinite(Number(body.attackBonus))
        ? Number(body.attackBonus)
        : undefined,
      damageDiceCount: Number.isFinite(Number(body.damageDiceCount))
        ? Number(body.damageDiceCount)
        : undefined,
      damageDieSides: Number.isFinite(Number(body.damageDieSides))
        ? Number(body.damageDieSides)
        : undefined,
      damageBonus: Number.isFinite(Number(body.damageBonus))
        ? Number(body.damageBonus)
        : undefined,
      forcedDamage: Number.isFinite(Number(body.forcedDamage))
        ? Number(body.forcedDamage)
        : undefined,
      label: typeof body.label === 'string' ? body.label.trim().slice(0, 64) : undefined,
      vfxColor:
        typeof body.vfxColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.vfxColor.trim())
          ? body.vfxColor.trim()
          : undefined,
    };

    const now = new Date().toISOString();
    const actionId = generateId('cmb');
    const resolved = resolveCombatAction({
      sessionId,
      actionId,
      nowIso: now,
      payload,
      tokens: fullMap.tokens,
      characters,
      rollDie: (sides) => rollCryptographicDie(Math.max(2, sides)),
    });

    if (!resolved.ok) {
      return errorResponse(resolved.error, resolved.status);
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

    await env.DB.prepare(`UPDATE sessions SET map_json = ?, updated_at = ? WHERE id = ?`)
      .bind(JSON.stringify(updatedMap), now, sessionId)
      .run();
    await syncMapNormalizedTables(env.DB, sessionId, updatedMap, now);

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
        await env.DB.prepare(`UPDATE characters SET sheet_json = ?, updated_at = ? WHERE id = ?`)
          .bind(JSON.stringify(nextSheet), now, existingChar.id)
          .run();
        updatedCharacter = {
          ...existingChar,
          sheet: nextSheet,
          updatedAt: now,
        };
      }
    }

    let roll: DiceRollRecord | undefined;
    if (diceRoll) {
      const rollId = generateId('rol');
      await env.DB.prepare(
        `INSERT INTO dice_rolls (id, session_id, roller_id, roller_name, roller_role, die, count, modifier, results_json, total, label, is_secret_gm_roll, rolled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          rollId,
          sessionId,
          user.id,
          combatAction.attackerName,
          role,
          diceRoll.die,
          diceRoll.count,
          diceRoll.modifier,
          JSON.stringify(diceRoll.individualResults),
          diceRoll.total,
          diceRoll.label,
          gmOnly ? 1 : 0,
          now
        )
        .run();
      roll = {
        id: rollId,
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
    }

    let message: ChatMessage | undefined;
    if (!gmOnly && chatContent) {
      const msgId = generateId('msg');
      await env.DB.prepare(
        `INSERT INTO chat_messages (id, session_id, sender_id, sender_name, sender_role, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(msgId, sessionId, user.id, combatAction.attackerName, role, chatContent, now)
        .run();
      message = {
        id: msgId,
        sessionId,
        senderId: user.id,
        senderName: combatAction.attackerName,
        senderRole: role,
        content: chatContent,
        createdAt: now,
      };
    }

    const event = await logSessionEvent(env.DB, {
      sessionId,
      actorName: user.name,
      actorRole: role,
      category: 'combat',
      summary: eventSummary,
      gmOnly,
    });

    const safeMap = role === 'gm' ? updatedMap : sanitizeMapStateForPlayer(updatedMap, user.id);
    return jsonResponse(
      {
        combatAction,
        mapState: safeMap,
        roll,
        message,
        event: role === 'gm' || !event.gmOnly ? event : undefined,
        updatedCharacter:
          updatedCharacter && (role === 'gm' || !updatedCharacter.isNpc)
            ? updatedCharacter
            : undefined,
      },
      201
    );
  }

  // POST /api/sessions/:sessionId/rolls
  const rollMatch = /^\/api\/sessions\/([^/]+)\/rolls$/.exec(pathname);
  if (method === 'POST' && rollMatch) {
    const sessionId = rollMatch[1];
    const sessionRow = await env.DB.prepare(`SELECT campaign_id FROM sessions WHERE id = ?`)
      .bind(sessionId)
      .first<{ campaign_id: string }>();
    if (!sessionRow) return errorResponse('Sessão não encontrada.', 404);

    const role = await getMemberRole(env.DB, sessionRow.campaign_id, user.id);
    if (!role) return errorResponse('Você não participa desta campanha.', 403);

    const body = await parseJsonBody<{
      die?: DieType;
      count?: number;
      modifier?: number;
      label?: string;
      rollerName?: string;
      isSecretGmRoll?: boolean;
    }>(request);

    const die = body.die;
    if (!die || !(die in VALID_DICE)) {
      return errorResponse('Tipo de dado inválido.', 400);
    }
    const sides = VALID_DICE[die];
    const count = Math.max(1, Math.min(20, Math.round(Number(body.count) || 1)));
    const modifier = Math.max(-50, Math.min(50, Math.round(Number(body.modifier) || 0)));
    const label = String(body.label ?? '').trim().slice(0, 80);
    const rollerName =
      String(body.rollerName ?? user.name).trim().slice(0, 60) || user.name;
    // Apenas o Mestre pode fazer rolagem secreta
    const isSecretGmRoll = role === 'gm' ? Boolean(body.isSecretGmRoll) : false;

    const individualResults: number[] = [];
    for (let i = 0; i < count; i += 1) {
      individualResults.push(rollCryptographicDie(sides));
    }
    const total = individualResults.reduce((sum, v) => sum + v, 0) + modifier;
    const id = generateId('rol');
    const rolledAt = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO dice_rolls (id, session_id, roller_id, roller_name, roller_role, die, count, modifier, results_json, total, label, is_secret_gm_roll, rolled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        sessionId,
        user.id,
        rollerName,
        role,
        die,
        count,
        modifier,
        JSON.stringify(individualResults),
        total,
        label,
        isSecretGmRoll ? 1 : 0,
        rolledAt
      )
      .run();

    const roll: DiceRollRecord = {
      id,
      sessionId,
      rollerId: user.id,
      rollerName,
      rollerRole: role,
      die,
      count,
      modifier,
      individualResults,
      total,
      label,
      isSecretGmRoll,
      rolledAt,
    };

    return jsonResponse({ roll }, 201);
  }

  // ------------------------- BIBLIOTECA DO GRIMÓRIO (ATIVOS ESTÁTICOS + D1 + GEMINI) -------------------------
  if (method === 'POST' && pathname === '/api/library/assets') {
    await ensureD1LibrarySeeded(env.DB);
    const body = await parseJsonBody<{
      name?: string;
      category?: GrimoireAssetCategory;
      description?: string;
      promptDetail?: string;
      recommendedSizeCells?: number;
    }>(request);

    const name = String(body.name ?? '').trim();
    const category = body.category;
    if (name.length < 2 || name.length > 80) {
      return errorResponse('Informe um nome entre 2 e 80 caracteres.', 400);
    }
    if (!category || !VALID_LIBRARY_CATEGORIES.has(category)) {
      return errorResponse('Categoria de ativo inválida.', 400);
    }

    const id = generateId(category);
    const now = new Date().toISOString();
    const description = String(body.description ?? '').trim().slice(0, 500);
    const promptDetail = String(body.promptDetail ?? '').trim().slice(0, 800);
    const recommendedSizeCells = Math.max(
      1,
      Math.min(4, Math.round(Number(body.recommendedSizeCells) || (category === 'dragon' ? 3 : 1)))
    );
    const aspectRatio = category === 'map' ? '16:9' : '1:1';
    const transparentBackground = category === 'map' ? 0 : 1;

    await env.DB.prepare(
      `INSERT INTO grimoire_library_assets (
         id, name, category, description, prompt_detail, art_direction,
         status, generated_by_ai, aspect_ratio, recommended_size_cells,
         native_facing, transparent_background, created_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, 1, ?, ?, ?, ?)`
    )
      .bind(
        id,
        name,
        category,
        description,
        promptDetail,
        ART_DIRECTION_ID,
        aspectRatio,
        recommendedSizeCells,
        transparentBackground,
        user.id,
        now,
        now
      )
      .run();

    const asset: GrimoireLibraryAsset = {
      id,
      name,
      category,
      description,
      promptDetail,
      artDirection: ART_DIRECTION_ID,
      status: 'pending',
      generatedByAi: false,
      aiModel: null,
      fileUrl: null,
      aspectRatio,
      width: null,
      height: null,
      recommendedSizeCells,
      nativeFacing: 1,
      transparentBackground: Boolean(transparentBackground),
      createdAt: now,
      updatedAt: now,
    };

    return jsonResponse({ asset }, 201);
  }

  const genOneMatch = /^\/api\/library\/assets\/([^/]+)\/generate$/.exec(pathname);
  if (method === 'POST' && genOneMatch) {
    await ensureD1LibrarySeeded(env.DB);
    if (!isGeminiConfigured(env)) {
      return errorResponse(
        'GEMINI_API_KEY não configurada no Cloudflare Worker. Cadastre o secret antes de gerar imagens.',
        503
      );
    }

    const assetId = genOneMatch[1];
    const row = await env.DB.prepare(`SELECT * FROM grimoire_library_assets WHERE id = ?`)
      .bind(assetId)
      .first<LibraryAssetRow>();
    if (!row) return errorResponse('Ativo não encontrado na biblioteca.', 404);

    const body = await parseJsonBody<{ model?: GrimoireAiModelId }>(request);
    const updated = await generateLibraryAssetWithGemini(env, mapLibraryAssetRow(row), body.model);
    return jsonResponse({ asset: updated });
  }

  if (method === 'POST' && pathname === '/api/library/generate-batch') {
    await ensureD1LibrarySeeded(env.DB);
    if (!isGeminiConfigured(env)) {
      return errorResponse(
        'GEMINI_API_KEY não configurada no Cloudflare Worker. Cadastre o secret antes de gerar imagens.',
        503
      );
    }

    const body = await parseJsonBody<{ assetIds?: string[]; model?: GrimoireAiModelId }>(request);
    const ids = Array.isArray(body.assetIds)
      ? body.assetIds.slice(0, 10).map((id) => String(id).trim()).filter(Boolean)
      : [];
    if (ids.length === 0) {
      return errorResponse('Selecione ao menos um ativo para geração em lote.', 400);
    }

    const results: GrimoireBatchItemResult[] = [];
    for (const id of ids) {
      const row = await env.DB.prepare(`SELECT * FROM grimoire_library_assets WHERE id = ?`)
        .bind(id)
        .first<LibraryAssetRow>();
      if (!row) {
        results.push({ assetId: id, name: id, ok: false, error: 'Ativo não encontrado.' });
        continue;
      }
      try {
        const updated = await generateLibraryAssetWithGemini(
          env,
          mapLibraryAssetRow(row),
          body.model
        );
        results.push({ assetId: id, name: updated.name, ok: true, asset: updated });
      } catch (err) {
        results.push({
          assetId: id,
          name: row.name,
          ok: false,
          error: err instanceof Error ? err.message : 'Falha na geração por IA.',
        });
      }
    }

    const allRows = await env.DB.prepare(
      `SELECT * FROM grimoire_library_assets
       ORDER BY CASE WHEN status = 'completed' THEN 0 ELSE 1 END, updated_at DESC`
    ).all<LibraryAssetRow>();

    return jsonResponse({
      results,
      assets: allRows.results.map(mapLibraryAssetRow),
    });
  }

  const delAssetMatch = /^\/api\/library\/assets\/([^/]+)$/.exec(pathname);
  if (method === 'DELETE' && delAssetMatch) {
    const assetId = delAssetMatch[1];
    if (PROTECTED_CORE_ASSET_IDS.has(assetId)) {
      return errorResponse(
        'Os ativos estáticos centrais da Biblioteca do Grimório não podem ser excluídos.',
        403
      );
    }

    const row = await env.DB.prepare(`SELECT id FROM grimoire_library_assets WHERE id = ?`)
      .bind(assetId)
      .first<{ id: string }>();
    if (!row) return errorResponse('Ativo não encontrado.', 404);

    await env.DB.prepare(`DELETE FROM grimoire_library_assets WHERE id = ?`).bind(assetId).run();
    return jsonResponse({ ok: true });
  }

  // ------------------------- VALIDAÇÃO DE IMAGEM INLINE (SEM R2) -------------------------
  if (method === 'POST' && pathname === '/api/assets/upload') {
    const body = await parseJsonBody<{
      category?: GrimoireAssetCategory | 'portrait';
      name?: string;
      dataUrl?: string;
    }>(request, 1_500_000);

    const category = body.category ?? 'prop';
    if (category !== 'portrait' && !VALID_LIBRARY_CATEGORIES.has(category)) {
      return errorResponse('Categoria de imagem inválida.', 400);
    }
    if (!body.dataUrl) {
      return errorResponse('Imagem em base64 obrigatória.', 400);
    }

    const { dataUrl } = validateInlineImageDataUrl(body.dataUrl);
    return jsonResponse({ fileUrl: dataUrl }, 201);
  }

  // ------------------------- ASSISTENTE GEMINI DO MESTRE -------------------------
  if (method === 'POST' && pathname === '/api/ai/assist') {
    if (!isGeminiConfigured(env)) {
      return errorResponse(
        'GEMINI_API_KEY não configurada no Cloudflare Worker.',
        503
      );
    }

    const body = await parseJsonBody<{
      campaignId?: string;
      prompt?: string;
    }>(request);

    const campaignId = String(body.campaignId ?? '').trim();
    const prompt = String(body.prompt ?? '').trim();
    if (!campaignId || prompt.length < 3 || prompt.length > 2000) {
      return errorResponse('Informe campaignId e um prompt entre 3 e 2000 caracteres.', 400);
    }

    const role = await getMemberRole(env.DB, campaignId, user.id);
    if (role !== 'gm') {
      return errorResponse('Apenas o Mestre da campanha pode utilizar o assistente de campanha.', 403);
    }

    const camp = await env.DB.prepare(
      `SELECT title, description, system_id FROM campaigns WHERE id = ?`
    )
      .bind(campaignId)
      .first<{ title: string; description: string; system_id: string }>();
    if (!camp) return errorResponse('Campanha não encontrada.', 404);

    const text = await generateGmNarrativeAssist(
      env,
      prompt,
      `Campanha: ${camp.title}\nSistema: ${camp.system_id}\nDescrição: ${camp.description}`
    );

    return jsonResponse({ text });
  }

  return errorResponse('Endpoint da API não encontrado.', 404);
}

/* -------------------------------------------------------------------------- */
/* Handler padrão do Cloudflare Worker                                        */
/* -------------------------------------------------------------------------- */

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    _ctx: WorkerExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);

    // 1. Rotas de backend REST (/api/*)
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request, env);
      } catch (err) {
        console.error('[grimorio-vtt] Erro na rota da API:', url.pathname, err);
        const rawMessage = err instanceof Error ? err.message : '';
        const isClientValidationError =
          rawMessage.includes('JSON') ||
          rawMessage.includes('inválid') ||
          rawMessage.includes('limite') ||
          rawMessage.includes('Imagem');
        if (isClientValidationError) {
          return errorResponse(rawMessage, 400);
        }
        return errorResponse(
          'Erro interno ao processar a solicitação no banco de dados. Tente novamente.',
          500
        );
      }
    }

    // 2. Frontend React/Vite + ativos estáticos (mapas, monstros, personagens, dragões) servidos pelo binding ASSETS
    if (env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      const contentType = assetResponse.headers.get('content-type') || '';
      const isTextAsset =
        /^(text\/(html|css|plain|javascript)|application\/(javascript|json))/i.test(contentType);

      if (isTextAsset && !/charset=/i.test(contentType)) {
        const headers = new Headers(assetResponse.headers);
        headers.set('content-type', `${contentType}; charset=utf-8`);
        return new Response(assetResponse.body, {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers,
        });
      }

      return assetResponse;
    }

    return new Response('Frontend estático não vinculado (binding ASSETS ausente).', {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
      },
    });
  },
};
