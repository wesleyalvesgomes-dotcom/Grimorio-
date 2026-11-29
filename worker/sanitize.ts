/**
 * Validação, sanitização e sincronização das tabelas normalizadas no D1
 * (fichas, inventários, mapas e miniaturas).
 */

import {
  ABILITY_KEYS,
  DEFAULT_CAMPAIGN_DND5E_RULES,
  SRD_BACKGROUNDS_MAP,
  SRD_CLASSES_MAP,
  SRD_SKILLS_MAP,
  SRD_SPECIES_MAP,
  sanitizeCampaignDnd5eRules,
  syncSheetFromDnd5e,
} from '../src/rules/dnd5e2024';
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
} from '../src/rules/dnd5e2024';
import { createDefaultCharacterSheet } from '../src/systems';
import type {
  CharacterSheetData,
  MapState,
  RuleSystemId,
} from '../src/shared/types';
import type { D1Database } from './types';

export function parseCampaignRules(raw: string | null | undefined): CampaignDnd5eRules {
  if (!raw) return DEFAULT_CAMPAIGN_DND5E_RULES;
  try {
    return sanitizeCampaignDnd5eRules(JSON.parse(raw));
  } catch {
    return DEFAULT_CAMPAIGN_DND5E_RULES;
  }
}

export function sanitizeDnd5eState(raw: unknown): Dnd5eCharacterState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<Dnd5eCharacterState>;
  if (r.version !== 'srd-5.2.1') return undefined;

  const classId: ClassId =
    r.classId && r.classId in SRD_CLASSES_MAP ? r.classId : 'fighter';
  const speciesId: SpeciesId =
    r.speciesId && r.speciesId in SRD_SPECIES_MAP ? r.speciesId : 'human';
  const backgroundId: BackgroundId =
    r.backgroundId && r.backgroundId in SRD_BACKGROUNDS_MAP
      ? r.backgroundId
      : 'soldier';

  const level = Math.max(1, Math.min(20, Math.round(Number(r.level) || 1)));
  const xp = Math.max(0, Math.min(1_000_000, Math.round(Number(r.xp) || 0)));

  const sanitizeAbilities = (
    input: Partial<Record<AbilityKey, number>> | undefined,
    fallback: number,
    min: number,
    max: number
  ): Record<AbilityKey, number> => {
    const out = {} as Record<AbilityKey, number>;
    for (const k of ABILITY_KEYS) {
      const val = Number(input?.[k]);
      out[k] = Number.isFinite(val) ? Math.max(min, Math.min(max, Math.round(val))) : fallback;
    }
    return out;
  };

  const validMethods: AbilityGenerationMethod[] = ['standard_array', 'point_buy', 'roll_4d6'];
  const abilityMethod: AbilityGenerationMethod =
    r.abilityMethod && validMethods.includes(r.abilityMethod)
      ? r.abilityMethod
      : 'standard_array';

  const bgAlloc = r.backgroundAbilities;
  const backgroundAbilities =
    bgAlloc && bgAlloc.mode === '1-1-1' && Array.isArray(bgAlloc.plusOneAll)
      ? {
          mode: '1-1-1' as const,
          plusOneAll: bgAlloc.plusOneAll.slice(0, 3) as [AbilityKey, AbilityKey, AbilityKey],
        }
      : {
          mode: '2-1' as const,
          plusTwo:
            bgAlloc?.plusTwo && ABILITY_KEYS.includes(bgAlloc.plusTwo)
              ? bgAlloc.plusTwo
              : SRD_BACKGROUNDS_MAP[backgroundId].allowedAbilities[0],
          plusOne:
            bgAlloc?.plusOne && ABILITY_KEYS.includes(bgAlloc.plusOne)
              ? bgAlloc.plusOne
              : SRD_BACKGROUNDS_MAP[backgroundId].allowedAbilities[1],
        };

  const skillProficiencies = Array.isArray(r.skillProficiencies)
    ? Array.from(
        new Set(r.skillProficiencies.filter((s): s is SkillId => typeof s === 'string' && s in SRD_SKILLS_MAP))
      ).slice(0, 18)
    : [];

  const skillExpertise = Array.isArray(r.skillExpertise)
    ? Array.from(
        new Set(r.skillExpertise.filter((s): s is SkillId => typeof s === 'string' && s in SRD_SKILLS_MAP))
      ).slice(0, 18)
    : [];

  const featIds = Array.isArray(r.featIds)
    ? Array.from(new Set(r.featIds.map((id) => String(id).slice(0, 64)))).slice(0, 20)
    : [];

  const weaponMasteryIds = Array.isArray(r.weaponMasteryIds)
    ? Array.from(new Set(r.weaponMasteryIds.map((id) => String(id).slice(0, 64)))).slice(0, 10)
    : [];

  const hpRollsByLevel: Record<number, number> = {};
  if (r.hpRollsByLevel && typeof r.hpRollsByLevel === 'object') {
    for (const [lvlKey, val] of Object.entries(r.hpRollsByLevel)) {
      const lvl = Number(lvlKey);
      const roll = Number(val);
      if (lvl >= 2 && lvl <= 20 && Number.isFinite(roll)) {
        hpRollsByLevel[lvl] = Math.max(1, Math.min(12, Math.round(roll)));
      }
    }
  }

  const spellSlotsUsed: Record<number, number> = {};
  if (r.spellSlotsUsed && typeof r.spellSlotsUsed === 'object') {
    for (const [lvlKey, val] of Object.entries(r.spellSlotsUsed)) {
      const lvl = Number(lvlKey);
      const used = Number(val);
      if (lvl >= 1 && lvl <= 9 && Number.isFinite(used)) {
        spellSlotsUsed[lvl] = Math.max(0, Math.min(10, Math.round(used)));
      }
    }
  }

  const equipment = Array.isArray(r.equipment)
    ? r.equipment.slice(0, 120).map((e, idx) => ({
        instanceId: String(e?.instanceId ?? `eq-${idx + 1}`).slice(0, 64),
        itemId: e?.itemId ? String(e.itemId).slice(0, 64) : undefined,
        name: String(e?.name ?? 'Equipamento').slice(0, 80),
        category: String(e?.category ?? 'gear').slice(0, 32) as EquipmentCategory,
        quantity: Number.isFinite(Number(e?.quantity))
          ? Math.max(0, Math.min(9999, Math.round(Number(e?.quantity))))
          : 1,
        weightLb: Number.isFinite(Number(e?.weightLb))
          ? Math.max(0, Math.min(5000, Number(e?.weightLb)))
          : 0,
        equipped: Boolean(e?.equipped),
        attuned: Boolean(e?.attuned),
        notes: e?.notes ? String(e.notes).slice(0, 240) : '',
      }))
    : [];

  const preparedSpellIds = Array.isArray(r.preparedSpellIds)
    ? Array.from(new Set(r.preparedSpellIds.map((id) => String(id).slice(0, 64)))).slice(0, 40)
    : [];

  const cantripIds = Array.isArray(r.cantripIds)
    ? Array.from(new Set(r.cantripIds.map((id) => String(id).slice(0, 64)))).slice(0, 12)
    : [];

  const levelUpHistory = Array.isArray(r.levelUpHistory)
    ? r.levelUpHistory.slice(0, 25).map((entry) => ({
        level: Math.max(1, Math.min(20, Math.round(Number(entry?.level) || 1))),
        hpGained: Math.max(0, Math.min(50, Math.round(Number(entry?.hpGained) || 0))),
        hpMethod:
          entry?.hpMethod === 'max' || entry?.hpMethod === 'roll'
            ? entry.hpMethod
            : ('average' as const),
        subclassSelected: entry?.subclassSelected
          ? String(entry.subclassSelected).slice(0, 80)
          : undefined,
        featSelected: entry?.featSelected ? String(entry.featSelected).slice(0, 80) : undefined,
        timestamp: String(entry?.timestamp ?? new Date().toISOString()).slice(0, 40),
      }))
    : [];

  return {
    version: 'srd-5.2.1',
    classId,
    subclassId: r.subclassId ? String(r.subclassId).slice(0, 64) : undefined,
    speciesId,
    speciesSuboptionId: r.speciesSuboptionId ? String(r.speciesSuboptionId).slice(0, 64) : undefined,
    size: r.size === 'Pequeno' ? 'Pequeno' : 'Médio',
    backgroundId,
    level,
    xp,
    abilityMethod,
    baseAbilities: sanitizeAbilities(r.baseAbilities, 10, 3, 20),
    backgroundAbilities,
    asiBonuses: sanitizeAbilities(r.asiBonuses, 0, 0, 12),
    skillProficiencies,
    skillExpertise,
    featIds,
    fightingStyleId: r.fightingStyleId ? String(r.fightingStyleId).slice(0, 64) : undefined,
    weaponMasteryIds,
    hpRollsByLevel,
    currentHp: Math.max(0, Math.min(9999, Math.round(Number(r.currentHp) || 1))),
    tempHp: Math.max(0, Math.min(999, Math.round(Number(r.tempHp) || 0))),
    hitDiceUsed: Math.max(0, Math.min(20, Math.round(Number(r.hitDiceUsed) || 0))),
    heroicInspiration: Boolean(r.heroicInspiration),
    goldGp: Math.max(0, Math.min(10_000_000, Math.round(Number(r.goldGp) || 0))),
    equipment,
    preparedSpellIds,
    cantripIds,
    spellSlotsUsed,
    pactSlotsUsed: Math.max(0, Math.min(10, Math.round(Number(r.pactSlotsUsed) || 0))),
    levelUpHistory,
    alignment: r.alignment ? String(r.alignment).slice(0, 60) : undefined,
    appearance: r.appearance ? String(r.appearance).slice(0, 500) : undefined,
    traits: r.traits ? String(r.traits).slice(0, 500) : undefined,
  };
}

const MAX_CHARACTER_AVATAR_DATA_URL_CHARS = 600_000;

export function sanitizeCharacterAvatarUrl(raw: unknown): string | undefined {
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

export function sanitizeSheet(raw: unknown, fallbackSystem: RuleSystemId): CharacterSheetData {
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
        category: item?.category
          ? (String(item.category).slice(0, 32) as EquipmentCategory)
          : undefined,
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
    dnd5e: sanitizedDnd5e,
  };

  if (sanitizedDnd5e && fallbackSystem === 'dnd5e') {
    return syncSheetFromDnd5e(sanitizedDnd5e, result);
  }

  return result;
}

/**
 * Mantém as tabelas normalizadas `character_sheets` e `character_inventory_items`
 * sincronizadas com a ficha do personagem no D1 usando batch transacional parametrizado.
 */
export async function syncCharacterNormalizedTables(
  db: D1Database,
  characterId: string,
  systemId: RuleSystemId,
  sheet: CharacterSheetData,
  now: string
): Promise<void> {
  const hp = sheet.resources.find((r) => r.key === 'hp');
  const ac = sheet.resources.find((r) => r.key === 'ac');

  const statements = [
    db
      .prepare(
        `INSERT INTO character_sheets (
           character_id, system_id, concept, level_or_rank,
           dnd5e_class_id, dnd5e_species_id, dnd5e_background_id, dnd5e_level,
           hp_current, hp_max, armor_class,
           attributes_json, resources_json, skills_json, metadata_json, dnd5e_json,
           biography, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(character_id) DO UPDATE SET
           system_id = excluded.system_id,
           concept = excluded.concept,
           level_or_rank = excluded.level_or_rank,
           dnd5e_class_id = excluded.dnd5e_class_id,
           dnd5e_species_id = excluded.dnd5e_species_id,
           dnd5e_background_id = excluded.dnd5e_background_id,
           dnd5e_level = excluded.dnd5e_level,
           hp_current = excluded.hp_current,
           hp_max = excluded.hp_max,
           armor_class = excluded.armor_class,
           attributes_json = excluded.attributes_json,
           resources_json = excluded.resources_json,
           skills_json = excluded.skills_json,
           metadata_json = excluded.metadata_json,
           dnd5e_json = excluded.dnd5e_json,
           biography = excluded.biography,
           updated_at = excluded.updated_at`
      )
      .bind(
        characterId,
        systemId,
        sheet.concept,
        sheet.levelOrRank,
        sheet.dnd5e?.classId ?? null,
        sheet.dnd5e?.speciesId ?? null,
        sheet.dnd5e?.backgroundId ?? null,
        sheet.dnd5e?.level ?? null,
        hp?.current ?? 10,
        hp?.max ?? 10,
        ac?.current ?? 10,
        JSON.stringify(sheet.attributes),
        JSON.stringify(sheet.resources),
        JSON.stringify(sheet.skills),
        JSON.stringify(sheet.systemMetadata),
        sheet.dnd5e ? JSON.stringify(sheet.dnd5e) : null,
        sheet.biography,
        now
      ),
    db
      .prepare(`DELETE FROM character_inventory_items WHERE character_id = ?`)
      .bind(characterId),
  ];

  for (let i = 0; i < sheet.inventory.length; i += 1) {
    const item = sheet.inventory[i];
    statements.push(
      db
        .prepare(
          `INSERT INTO character_inventory_items (
             id, character_id, item_id, name, category, quantity,
             weight_label, weight_lb, equipped, attuned, notes, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `${characterId}:${item.id || `item-${i + 1}`}`,
          characterId,
          item.itemId ?? null,
          item.name,
          item.category ?? null,
          item.quantity,
          item.weight ?? '',
          typeof item.weightLb === 'number' ? item.weightLb : null,
          item.equipped ? 1 : 0,
          item.attuned ? 1 : 0,
          item.notes ?? '',
          now
        )
    );
  }

  await db.batch(statements);
}

/**
 * Mantém as tabelas normalizadas `session_maps` e `map_tokens`
 * sincronizadas com o estado tático da sessão no D1.
 */
export async function syncMapNormalizedTables(
  db: D1Database,
  sessionId: string,
  mapState: MapState,
  now: string
): Promise<void> {
  const statements = [
    db
      .prepare(
        `INSERT INTO session_maps (
           session_id, width, height, background_image_url, background_opacity,
           grid_visible, grid_size_px, snap_to_grid, fog_of_war_enabled,
           revealed_zones_json, elements_json, combat_round, active_turn_token_id, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           width = excluded.width,
           height = excluded.height,
           background_image_url = excluded.background_image_url,
           background_opacity = excluded.background_opacity,
           grid_visible = excluded.grid_visible,
           grid_size_px = excluded.grid_size_px,
           snap_to_grid = excluded.snap_to_grid,
           fog_of_war_enabled = excluded.fog_of_war_enabled,
           revealed_zones_json = excluded.revealed_zones_json,
           elements_json = excluded.elements_json,
           combat_round = excluded.combat_round,
           active_turn_token_id = excluded.active_turn_token_id,
           updated_at = excluded.updated_at`
      )
      .bind(
        sessionId,
        mapState.width,
        mapState.height,
        mapState.backgroundImageUrl,
        mapState.backgroundOpacity,
        mapState.gridVisible ? 1 : 0,
        mapState.gridSizePx,
        mapState.snapToGrid ? 1 : 0,
        mapState.fogOfWarEnabled ? 1 : 0,
        JSON.stringify(mapState.revealedZones),
        JSON.stringify(mapState.elements),
        mapState.combatRound ?? 1,
        mapState.activeTurnTokenId ?? null,
        now
      ),
    db.prepare(`DELETE FROM map_tokens WHERE session_id = ?`).bind(sessionId),
  ];

  for (const token of mapState.tokens) {
    statements.push(
      db
        .prepare(
          `INSERT INTO map_tokens (
             id, session_id, name, kind, archetype, x, y, facing_angle, size_cells,
             color, image_url, character_id, owner_user_id, initiative,
             conditions_json, visible_to_players, gm_note, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          token.id,
          sessionId,
          token.name,
          token.kind,
          token.archetype ?? null,
          token.x,
          token.y,
          token.facingAngle ?? 0,
          token.sizeCells,
          token.color,
          token.customImageUrl ?? token.avatarUrl ?? null,
          token.characterId ?? null,
          token.ownerUserId ?? null,
          token.initiative ?? null,
          JSON.stringify(token.conditions ?? []),
          token.visibleToPlayers ? 1 : 0,
          token.gmNote ?? '',
          now
        )
    );
  }

  await db.batch(statements);
}
