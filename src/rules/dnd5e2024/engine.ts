/**
 * Motor centralizado de cálculos e progressão do D&D 5ª Edição (Revisão 2024 · SRD 5.2.1).
 *
 * Única fonte de verdade usada pela criação de personagem, ficha automática,
 * combate tático, rolagens, equipamentos, magias e progressão de nível 1 ao 20.
 */

import type { CharacterSheetData, InventoryItem } from '../../shared/types';
import { getBackgroundById } from './backgrounds';
import { getClassById } from './classes';
import {
  getEquipmentById,
  isArmorCategory,
  isWeaponCategory,
} from './equipment';
import { getFeatById } from './feats';
import { getSpeciesById } from './species';
import {
  FULL_CASTER_SLOTS,
  HALF_CASTER_SLOTS_2024,
  WARLOCK_PACT_SLOTS,
  getSpellsForClass,
} from './spells';
import type {
  AbilityGenerationMethod,
  AbilityKey,
  BackgroundAbilityAllocation,
  BackgroundId,
  CampaignDnd5eRules,
  CharacterEquipmentEntry,
  ClassId,
  ComputedAttack,
  ComputedDnd5eSheet,
  ComputedSavingThrow,
  ComputedSkill,
  ComputedSpellSlots,
  Dnd5eCharacterState,
  LevelUpLogEntry,
  SkillDefinition,
  SkillId,
  SpeciesId,
} from './types';

export const ABILITY_KEYS: AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const ABILITY_META: Record<
  AbilityKey,
  { key: AbilityKey; label: string; shortLabel: string }
> = {
  str: { key: 'str', label: 'Força', shortLabel: 'FOR' },
  dex: { key: 'dex', label: 'Destreza', shortLabel: 'DES' },
  con: { key: 'con', label: 'Constituição', shortLabel: 'CON' },
  int: { key: 'int', label: 'Inteligência', shortLabel: 'INT' },
  wis: { key: 'wis', label: 'Sabedoria', shortLabel: 'SAB' },
  cha: { key: 'cha', label: 'Carisma', shortLabel: 'CAR' },
};

export const SRD_SKILLS: SkillDefinition[] = [
  { id: 'acrobatics', name: 'Acrobacia', ability: 'dex' },
  { id: 'animal_handling', name: 'Adestrar Animais', ability: 'wis' },
  { id: 'arcana', name: 'Arcanismo', ability: 'int' },
  { id: 'athletics', name: 'Atletismo', ability: 'str' },
  { id: 'performance', name: 'Atuação', ability: 'cha' },
  { id: 'deception', name: 'Enganação', ability: 'cha' },
  { id: 'stealth', name: 'Furtividade', ability: 'dex' },
  { id: 'history', name: 'História', ability: 'int' },
  { id: 'intimidation', name: 'Intimidação', ability: 'cha' },
  { id: 'insight', name: 'Intuição', ability: 'wis' },
  { id: 'investigation', name: 'Investigação', ability: 'int' },
  { id: 'medicine', name: 'Medicina', ability: 'wis' },
  { id: 'nature', name: 'Natureza', ability: 'int' },
  { id: 'perception', name: 'Percepção', ability: 'wis' },
  { id: 'persuasion', name: 'Persuasão', ability: 'cha' },
  { id: 'sleight_of_hand', name: 'Prestidigitação', ability: 'dex' },
  { id: 'religion', name: 'Religião', ability: 'int' },
  { id: 'survival', name: 'Sobrevivência', ability: 'wis' },
];

export const SRD_SKILLS_MAP: Record<SkillId, SkillDefinition> = Object.fromEntries(
  SRD_SKILLS.map((s) => [s.id, s])
) as Record<SkillId, SkillDefinition>;

/** Tabela oficial de XP de D&D 5e (Níveis 1 a 20) */
export const XP_THRESHOLDS: number[] = [
  0, // L1
  300, // L2
  900, // L3
  2700, // L4
  6500, // L5
  14000, // L6
  23000, // L7
  34000, // L8
  48000, // L9
  64000, // L10
  85000, // L11
  100000, // L12
  120000, // L13
  140000, // L14
  165000, // L15
  195000, // L16
  225000, // L17
  265000, // L18
  305000, // L19
  355000, // L20
];

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

export const POINT_BUY_BUDGET = 27;

export const POINT_BUY_COSTS: Record<number, number> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9,
};

export const DEFAULT_CAMPAIGN_DND5E_RULES: CampaignDnd5eRules = {
  allowedAbilityMethods: ['standard_array', 'point_buy', 'roll_4d6'],
  hpGainMode: 'player_choice',
  allowPlayerLevelUp: true,
  progressionMode: 'xp',
  startingLevel: 1,
  allowMagicItemsCatalog: true,
};

export function sanitizeCampaignDnd5eRules(raw: unknown): CampaignDnd5eRules {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CAMPAIGN_DND5E_RULES };
  const input = raw as Partial<CampaignDnd5eRules>;
  const validMethods: AbilityGenerationMethod[] = ['standard_array', 'point_buy', 'roll_4d6'];
  const allowedAbilityMethods = Array.isArray(input.allowedAbilityMethods)
    ? input.allowedAbilityMethods.filter((m): m is AbilityGenerationMethod =>
        validMethods.includes(m as AbilityGenerationMethod)
      )
    : DEFAULT_CAMPAIGN_DND5E_RULES.allowedAbilityMethods;

  return {
    allowedAbilityMethods:
      allowedAbilityMethods.length > 0 ? allowedAbilityMethods : ['standard_array'],
    hpGainMode:
      input.hpGainMode === 'average' ||
      input.hpGainMode === 'roll' ||
      input.hpGainMode === 'player_choice'
        ? input.hpGainMode
        : DEFAULT_CAMPAIGN_DND5E_RULES.hpGainMode,
    allowPlayerLevelUp:
      typeof input.allowPlayerLevelUp === 'boolean'
        ? input.allowPlayerLevelUp
        : DEFAULT_CAMPAIGN_DND5E_RULES.allowPlayerLevelUp,
    progressionMode:
      input.progressionMode === 'xp' || input.progressionMode === 'milestone'
        ? input.progressionMode
        : DEFAULT_CAMPAIGN_DND5E_RULES.progressionMode,
    startingLevel:
      Number.isFinite(Number(input.startingLevel))
        ? Math.max(1, Math.min(20, Math.round(Number(input.startingLevel))))
        : 1,
    allowMagicItemsCatalog:
      typeof input.allowMagicItemsCatalog === 'boolean'
        ? input.allowMagicItemsCatalog
        : true,
  };
}

export function computeModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

export function computeProficiencyBonus(level: number): number {
  const clamped = Math.max(1, Math.min(20, Math.floor(level)));
  return Math.floor((clamped - 1) / 4) + 2;
}

export function getAverageHitDieRoll(hitDie: 6 | 8 | 10 | 12): number {
  return hitDie / 2 + 1;
}

export function computePointBuySpent(abilities: Record<AbilityKey, number>): {
  spent: number;
  remaining: number;
  valid: boolean;
} {
  let spent = 0;
  let valid = true;
  for (const key of ABILITY_KEYS) {
    const val = abilities[key];
    if (val < 8 || val > 15 || !(val in POINT_BUY_COSTS)) {
      valid = false;
    } else {
      spent += POINT_BUY_COSTS[val];
    }
  }
  const remaining = POINT_BUY_BUDGET - spent;
  if (spent > POINT_BUY_BUDGET) valid = false;
  return { spent, remaining, valid };
}

export function roll4d6DropLowestSet(rng: () => number = Math.random): Array<{
  total: number;
  rolls: number[];
  dropped: number;
}> {
  const results: Array<{ total: number; rolls: number[]; dropped: number }> = [];
  for (let i = 0; i < 6; i += 1) {
    const rolls = Array.from({ length: 4 }, () => Math.floor(rng() * 6) + 1);
    const sorted = [...rolls].sort((a, b) => a - b);
    const dropped = sorted[0];
    const total = sorted[1] + sorted[2] + sorted[3];
    results.push({ total, rolls, dropped });
  }
  return results;
}

export function computeBackgroundAbilityBonuses(
  backgroundId: BackgroundId,
  allocation: BackgroundAbilityAllocation
): Record<AbilityKey, number> {
  const bonuses: Record<AbilityKey, number> = {
    str: 0,
    dex: 0,
    con: 0,
    int: 0,
    wis: 0,
    cha: 0,
  };
  const bg = getBackgroundById(backgroundId);
  if (allocation.mode === '1-1-1') {
    for (const ability of bg.allowedAbilities) {
      bonuses[ability] = 1;
    }
    return bonuses;
  }

  const plusTwo =
    allocation.plusTwo && bg.allowedAbilities.includes(allocation.plusTwo)
      ? allocation.plusTwo
      : bg.allowedAbilities[0];
  const plusOne =
    allocation.plusOne &&
    allocation.plusOne !== plusTwo &&
    bg.allowedAbilities.includes(allocation.plusOne)
      ? allocation.plusOne
      : bg.allowedAbilities.find((a) => a !== plusTwo) ?? bg.allowedAbilities[1];

  bonuses[plusTwo] = 2;
  bonuses[plusOne] = 1;
  return bonuses;
}

export function computeSpellSlotsForClass(
  classId: ClassId,
  level: number
): ComputedSpellSlots {
  const cls = getClassById(classId);
  const idx = Math.max(0, Math.min(19, Math.floor(level) - 1));
  const standard: Record<number, number> = {};

  if (cls.spellcastingProgression === 'full') {
    const row = FULL_CASTER_SLOTS[idx];
    row.forEach((count, i) => {
      if (count > 0) standard[i + 1] = count;
    });
    return { standard, pactSlots: 0, pactSlotLevel: 0 };
  }

  if (cls.spellcastingProgression === 'half') {
    const row = HALF_CASTER_SLOTS_2024[idx];
    row.forEach((count, i) => {
      if (count > 0) standard[i + 1] = count;
    });
    return { standard, pactSlots: 0, pactSlotLevel: 0 };
  }

  if (cls.spellcastingProgression === 'pact') {
    const [pactSlots, pactSlotLevel] = WARLOCK_PACT_SLOTS[idx];
    return { standard, pactSlots, pactSlotLevel };
  }

  return { standard, pactSlots: 0, pactSlotLevel: 0 };
}

function getMartialArtsDie(level: number): string {
  if (level >= 17) return '1d12';
  if (level >= 11) return '1d10';
  if (level >= 5) return '1d8';
  return '1d6';
}

function getMonkUnarmoredMovementFt(level: number): number {
  if (level >= 18) return 30;
  if (level >= 14) return 25;
  if (level >= 10) return 20;
  if (level >= 6) return 15;
  if (level >= 2) return 10;
  return 0;
}

function isProficientWithWeapon(
  classId: ClassId,
  itemCategory: string,
  properties: string[] = []
): boolean {
  const cls = getClassById(classId);
  if (itemCategory.startsWith('weapon_simple')) {
    return cls.weaponProficiencies.some((p) => p.includes('Simples'));
  }
  if (itemCategory.startsWith('weapon_martial')) {
    if (cls.weaponProficiencies.some((p) => p === 'Armas Marciais')) return true;
    if (classId === 'rogue') {
      return properties.includes('Acuidade') || properties.includes('Leve');
    }
    if (classId === 'monk') {
      return properties.includes('Leve');
    }
  }
  return false;
}

export function computeCharacterSheet(state: Dnd5eCharacterState): ComputedDnd5eSheet {
  const level = Math.max(1, Math.min(20, Math.floor(state.level)));
  const cls = getClassById(state.classId);
  const species = getSpeciesById(state.speciesId);
  const background = getBackgroundById(state.backgroundId);
  const suboption = species.suboptions?.find((s) => s.id === state.speciesSuboptionId);
  const pb = computeProficiencyBonus(level);

  // 1. Atributos Finais (Base + Antecedente + ASIs + Capstones Nv.20 + Itens Mágicos equipados)
  const bgBonuses = computeBackgroundAbilityBonuses(state.backgroundId, state.backgroundAbilities);
  const finalAbilities: Record<AbilityKey, number> = {
    str: 10,
    dex: 10,
    con: 10,
    int: 10,
    wis: 10,
    cha: 10,
  };

  for (const key of ABILITY_KEYS) {
    let score =
      (state.baseAbilities[key] ?? 10) +
      (bgBonuses[key] ?? 0) +
      (state.asiBonuses?.[key] ?? 0);

    // Capstones oficiais Nível 20 (SRD 5.2.1)
    let maxCap = level >= 19 && state.featIds.some((id) => id.startsWith('boon_of_')) ? 30 : 20;
    if (cls.id === 'barbarian' && level >= 20 && (key === 'str' || key === 'con')) {
      score += 4;
      maxCap = Math.max(maxCap, 25);
    }
    if (cls.id === 'monk' && level >= 20 && (key === 'dex' || key === 'wis')) {
      score += 4;
      maxCap = Math.max(maxCap, 25);
    }

    finalAbilities[key] = Math.max(1, Math.min(maxCap, score));
  }

  // Aplicar itens mágicos equipados/sintonizados que definem atributos mínimos (ex: Amuleto de Saúde CON 19)
  let magicAcBonus = 0;
  let magicSaveBonus = 0;
  let extraCarryingCapacityLb = 0;

  for (const entry of state.equipment) {
    if (!entry.equipped) continue;
    const def = getEquipmentById(entry.itemId);
    if (!def) continue;
    if (def.category === 'magic_item') {
      if (def.acBonus) magicAcBonus += def.acBonus;
      if (def.saveBonus) magicSaveBonus += def.saveBonus;
      if (def.setAbilityScore) {
        for (const [k, minScore] of Object.entries(def.setAbilityScore)) {
          const ab = k as AbilityKey;
          if (typeof minScore === 'number' && finalAbilities[ab] < minScore) {
            finalAbilities[ab] = minScore;
          }
        }
      }
    }
    if (def.extraCarryingCapacityLb) {
      extraCarryingCapacityLb += def.extraCarryingCapacityLb;
    }
  }

  const modifiers: Record<AbilityKey, number> = {
    str: computeModifier(finalAbilities.str),
    dex: computeModifier(finalAbilities.dex),
    con: computeModifier(finalAbilities.con),
    int: computeModifier(finalAbilities.int),
    wis: computeModifier(finalAbilities.wis),
    cha: computeModifier(finalAbilities.cha),
  };

  // 2. Talentos desbloqueados
  const allFeatIds = Array.from(
    new Set([
      ...state.featIds,
      ...(state.fightingStyleId ? [state.fightingStyleId] : []),
    ])
  );
  const unlockedFeats = allFeatIds
    .map((id) => getFeatById(id))
    .filter((f): f is NonNullable<typeof f> => Boolean(f));

  const hasTough = unlockedFeats.some((f) => f.id === 'tough');
  const hasAlert = unlockedFeats.some((f) => f.initiativeAddProficiency);
  const hasDefenseStyle = unlockedFeats.some((f) => f.acBonusWithArmor);
  const hasArcheryStyle = unlockedFeats.some((f) => f.rangedAttackBonus);
  const hasDuelingStyle = unlockedFeats.some((f) => f.duelingDamageBonus);

  // 3. Pontos de Vida Máximos (Regra oficial 2024: Nv1 = Dado Máx + CON; Nv2+ = média ou rolado + CON; mín 1/nível)
  let maxHp = Math.max(1, cls.hitDie + modifiers.con);
  const avgPerLevel = getAverageHitDieRoll(cls.hitDie);
  for (let lvl = 2; lvl <= level; lvl += 1) {
    const rawRoll = state.hpRollsByLevel?.[lvl] ?? avgPerLevel;
    maxHp += Math.max(1, rawRoll + modifiers.con);
  }
  if (species.hpBonusPerLevel) {
    maxHp += species.hpBonusPerLevel * level;
  }
  if (hasTough) {
    maxHp += 2 * level;
  }
  if (cls.id === 'sorcerer' && level >= 3 && state.subclassId === 'draconic') {
    maxHp += level;
  }

  const currentHp = Math.max(0, Math.min(maxHp, state.currentHp ?? maxHp));
  const tempHp = Math.max(0, state.tempHp ?? 0);

  // 4. Classe de Armadura (Armadura equipada, Escudo, Defesa sem Armadura, Estilo Defesa, Itens Mágicos)
  const equippedArmorEntry = state.equipment.find(
    (e) => e.equipped && isArmorCategory(e.category)
  );
  const equippedArmorDef = equippedArmorEntry ? getEquipmentById(equippedArmorEntry.itemId) : undefined;
  const equippedShieldEntry = state.equipment.find(
    (e) => e.equipped && e.category === 'shield'
  );
  const equippedShieldDef = equippedShieldEntry ? getEquipmentById(equippedShieldEntry.itemId) : undefined;

  let baseAc = 10 + modifiers.dex;
  let formulaParts: string[] = [`10 + DES (${formatSigned(modifiers.dex)})`];

  if (equippedArmorDef && typeof equippedArmorDef.baseAc === 'number') {
    const dexContribution =
      equippedArmorDef.dexBonusCap === 0
        ? 0
        : equippedArmorDef.dexBonusCap === null || equippedArmorDef.dexBonusCap === undefined
          ? modifiers.dex
          : Math.min(modifiers.dex, equippedArmorDef.dexBonusCap);
    baseAc = equippedArmorDef.baseAc + dexContribution;
    formulaParts = [
      `${equippedArmorDef.name} (${equippedArmorDef.baseAc})${
        equippedArmorDef.dexBonusCap === 0 ? '' : ` + DES (${formatSigned(dexContribution)})`
      }`,
    ];
  } else {
    // Sem armadura — verificar Defesas sem Armadura oficiais
    if (cls.id === 'barbarian') {
      const barbAc = 10 + modifiers.dex + modifiers.con;
      if (barbAc > baseAc) {
        baseAc = barbAc;
        formulaParts = [
          `Defesa sem Armadura (10 + DES ${formatSigned(modifiers.dex)} + CON ${formatSigned(modifiers.con)})`,
        ];
      }
    } else if (cls.id === 'monk' && !equippedShieldDef) {
      const monkAc = 10 + modifiers.dex + modifiers.wis;
      if (monkAc > baseAc) {
        baseAc = monkAc;
        formulaParts = [
          `Defesa sem Armadura (10 + DES ${formatSigned(modifiers.dex)} + SAB ${formatSigned(modifiers.wis)})`,
        ];
      }
    } else if (cls.id === 'sorcerer' && level >= 3 && state.subclassId === 'draconic') {
      const dracAc = 10 + modifiers.dex + modifiers.cha;
      if (dracAc > baseAc) {
        baseAc = dracAc;
        formulaParts = [
          `Resiliência Dracônica (10 + DES ${formatSigned(modifiers.dex)} + CAR ${formatSigned(modifiers.cha)})`,
        ];
      }
    }
  }

  let armorClass = baseAc;
  if (equippedShieldDef?.acBonus) {
    armorClass += equippedShieldDef.acBonus;
    formulaParts.push(`${equippedShieldDef.name} (+${equippedShieldDef.acBonus})`);
  }
  if (equippedArmorDef && hasDefenseStyle) {
    armorClass += 1;
    formulaParts.push('Estilo Defesa (+1)');
  }
  if (magicAcBonus > 0) {
    armorClass += magicAcBonus;
    formulaParts.push(`Itens Mágicos (+${magicAcBonus})`);
  }

  // 5. Iniciativa & Deslocamento
  const initiativeBonus = modifiers.dex + (hasAlert ? pb : 0);

  let speedFt = species.speedFt + (suboption?.speedBonusFt ?? 0);
  const wearingHeavyArmor = equippedArmorDef?.category === 'armor_heavy';
  if (cls.id === 'barbarian' && level >= 5 && !wearingHeavyArmor) {
    speedFt += 10;
  }
  if (cls.id === 'monk' && !equippedArmorDef && !equippedShieldDef) {
    speedFt += getMonkUnarmoredMovementFt(level);
  }
  if (cls.id === 'ranger' && level >= 6 && !wearingHeavyArmor) {
    speedFt += 10;
  }
  const speedMeters = Math.round((speedFt * 0.3) * 10) / 10;

  // 6. Salvaguardas
  const proficientSaves = new Set<AbilityKey>(cls.savingThrows);
  if (cls.id === 'rogue' && level >= 15) {
    proficientSaves.add('wis');
    proficientSaves.add('cha');
  }
  if (cls.id === 'monk' && level >= 14) {
    ABILITY_KEYS.forEach((k) => proficientSaves.add(k));
  }
  const paladinAuraBonus =
    cls.id === 'paladin' && level >= 6 ? Math.max(1, modifiers.cha) : 0;

  const savingThrows: ComputedSavingThrow[] = ABILITY_KEYS.map((ab) => {
    const proficient = proficientSaves.has(ab);
    const bonus =
      modifiers[ab] + (proficient ? pb : 0) + paladinAuraBonus + magicSaveBonus;
    return {
      ability: ab,
      label: ABILITY_META[ab].label,
      proficient,
      bonus,
    };
  });

  // 7. Todas as 18 Perícias
  const profSkillSet = new Set<SkillId>(state.skillProficiencies);
  const expertiseSkillSet = new Set<SkillId>(state.skillExpertise ?? []);
  const hasJackOfAllTrades = cls.id === 'bard' && level >= 2;

  const skills: ComputedSkill[] = SRD_SKILLS.map((skill) => {
    const proficient = profSkillSet.has(skill.id);
    const expertise = proficient && expertiseSkillSet.has(skill.id);
    const halfProficient = !proficient && hasJackOfAllTrades;
    const bonus =
      modifiers[skill.ability] +
      (expertise ? pb * 2 : proficient ? pb : halfProficient ? Math.floor(pb / 2) : 0);

    return {
      id: skill.id,
      name: skill.name,
      ability: skill.ability,
      proficient,
      expertise,
      halfProficient,
      bonus,
    };
  });

  const perceptionSkill = skills.find((s) => s.id === 'perception');
  const passivePerception = 10 + (perceptionSkill?.bonus ?? modifiers.wis);

  // 8. Ataques com Armas Equipadas (+ Golpe Desarmado)
  const equippedWeapons = state.equipment.filter(
    (e) => e.equipped && isWeaponCategory(e.category)
  );
  const meleeOneHandedWeapons = equippedWeapons.filter((e) => {
    const def = getEquipmentById(e.itemId);
    return (
      def &&
      (def.category === 'weapon_simple_melee' || def.category === 'weapon_martial_melee') &&
      !def.properties?.includes('Duas Mãos')
    );
  });

  const maxWeaponMasteries = cls.weaponMasteryByLevel
    ? cls.weaponMasteryByLevel[level - 1] ?? 0
    : 0;
  const masteredSet = new Set(state.weaponMasteryIds ?? []);

  const attacks: ComputedAttack[] = equippedWeapons.map((entry) => {
    const def = getEquipmentById(entry.itemId);
    const isRanged =
      def?.category === 'weapon_simple_ranged' ||
      def?.category === 'weapon_martial_ranged';
    const props = def?.properties ?? [];
    const isFinesse = props.includes('Acuidade');
    const isMonkWeapon =
      cls.id === 'monk' &&
      (def?.category === 'weapon_simple_melee' || props.includes('Leve'));

    let abilityUsed: AbilityKey = isRanged ? 'dex' : 'str';
    if (isFinesse || isMonkWeapon) {
      abilityUsed = modifiers.dex >= modifiers.str ? 'dex' : 'str';
    }

    const proficient = def
      ? isProficientWithWeapon(cls.id, def.category, props)
      : true;
    const magicAtk = def?.attackBonus ?? 0;
    const magicDmg = def?.damageBonus ?? 0;
    const archeryBonus = isRanged && hasArcheryStyle ? 2 : 0;
    const duelingBonus =
      !isRanged &&
      hasDuelingStyle &&
      meleeOneHandedWeapons.length === 1 &&
      !props.includes('Duas Mãos')
        ? 2
        : 0;

    const attackBonus =
      modifiers[abilityUsed] + (proficient ? pb : 0) + magicAtk + archeryBonus;
    const damageModifier = modifiers[abilityUsed] + magicDmg + duelingBonus;

    let damageDice = def?.damageDice ?? '1d6';
    if (isMonkWeapon) {
      const maDie = getMartialArtsDie(level);
      const maMax = Number(maDie.replace('1d', ''));
      const wMax = Number(damageDice.split('d')[1] ?? 4);
      if (maMax > wMax) damageDice = maDie;
    }

    const damageFormula =
      damageModifier === 0
        ? damageDice
        : `${damageDice} ${damageModifier > 0 ? '+' : '-'} ${Math.abs(damageModifier)}`;

    const rangeLabel = def?.rangeNormalFt
      ? `${Math.round(def.rangeNormalFt * 0.3)}/${Math.round((def.rangeLongFt ?? def.rangeNormalFt) * 0.3)} m`
      : props.includes('Alcance')
        ? '3 m'
        : '1,5 m';

    return {
      id: entry.instanceId,
      name: entry.name,
      attackBonus,
      damageFormula,
      damageDice,
      damageModifier,
      damageType: def?.damageType ?? 'Contundente',
      abilityUsed,
      proficient,
      rangeLabel,
      properties: props,
      mastery: def?.mastery,
      masteryUnlocked:
        Boolean(def?.mastery) &&
        maxWeaponMasteries > 0 &&
        (masteredSet.size === 0 || (entry.itemId ? masteredSet.has(entry.itemId) : false)),
    };
  });

  // Sempre disponibilizar Golpe Desarmado (especialmente importante para Monge / Briguento)
  const unarmedAbility: AbilityKey =
    cls.id === 'monk' && modifiers.dex >= modifiers.str ? 'dex' : 'str';
  const unarmedDice =
    cls.id === 'monk'
      ? getMartialArtsDie(level)
      : unlockedFeats.some((f) => f.id === 'tavern_brawler')
        ? '1d4'
        : '1';
  const unarmedMod = modifiers[unarmedAbility];
  const unarmedDamageFormula =
    unarmedDice === '1'
      ? `${Math.max(1, 1 + unarmedMod)}`
      : `${unarmedDice} ${unarmedMod >= 0 ? '+' : '-'} ${Math.abs(unarmedMod)}`;
  attacks.push({
    id: 'unarmed-strike',
    name: cls.id === 'monk' ? 'Golpe Desarmado (Artes Marciais)' : 'Golpe Desarmado',
    attackBonus: modifiers[unarmedAbility] + pb,
    damageFormula: unarmedDamageFormula,
    damageDice: unarmedDice,
    damageModifier: unarmedMod,
    damageType: cls.id === 'monk' && level >= 6 ? 'Energia / Contundente' : 'Contundente',
    abilityUsed: unarmedAbility,
    proficient: true,
    rangeLabel: '1,5 m',
    properties: cls.id === 'monk' ? ['Artes Marciais'] : ['Corpo a Corpo'],
    masteryUnlocked: false,
  });

  // 9. Conjuração
  const spellcastingAbility = cls.spellcastingAbility ?? null;
  const spellSaveDc = spellcastingAbility
    ? 8 + pb + modifiers[spellcastingAbility]
    : null;
  const spellAttackBonus = spellcastingAbility
    ? pb + modifiers[spellcastingAbility]
    : null;
  const spellSlots = computeSpellSlotsForClass(cls.id, level);
  const maxCantrips = cls.cantripsByLevel ? cls.cantripsByLevel[level - 1] ?? 0 : 0;
  const maxPreparedSpells = cls.preparedSpellsByLevel
    ? cls.preparedSpellsByLevel[level - 1] ?? 0
    : 0;

  // 10. Peso e Capacidade de Carga (15 × FOR lb; ×2 para Golias)
  const totalWeightLb =
    Math.round(
      state.equipment.reduce(
        (sum, item) => sum + Math.max(0, item.weightLb) * Math.max(1, item.quantity),
        0
      ) * 10
    ) / 10;
  const carryingCapacityLb =
    finalAbilities.str * 15 * (species.doubleCarryingCapacity ? 2 : 1) +
    extraCarryingCapacityLb;

  // 11. Habilidades de Classe, Subclasse e Espécie desbloqueadas até o nível atual
  const unlockedClassFeatures = [
    ...cls.features.filter((f) => f.level <= level),
    ...(level >= 3 && state.subclassId === cls.subclass.id
      ? cls.subclass.features.filter((f) => f.level <= level)
      : []),
  ].sort((a, b) => a.level - b.level);

  const unlockedSpeciesTraits = species.traits.filter(
    (t) => !t.minLevel || t.minLevel <= level
  );

  // 12. Sentidos & Resistências
  const darkvisionFt = Math.max(species.darkvisionFt, suboption?.darkvisionFt ?? 0);
  const resistances = Array.from(
    new Set([
      ...species.resistances,
      ...(suboption?.damageResistance ? [suboption.damageResistance] : []),
    ])
  );

  const sneakAttackDice =
    cls.id === 'rogue' ? `${Math.ceil(level / 2)}d6` : null;
  const rageBonusDamage =
    cls.id === 'barbarian' ? (level >= 16 ? 4 : level >= 9 ? 3 : 2) : null;
  const martialArtsDie = cls.id === 'monk' ? getMartialArtsDie(level) : null;

  return {
    finalAbilities,
    modifiers,
    proficiencyBonus: pb,
    maxHp,
    currentHp,
    tempHp,
    armorClass,
    armorClassFormula: formulaParts.join(' + '),
    initiativeBonus,
    speedFt,
    speedMeters,
    passivePerception,
    darkvisionFt,
    resistances,
    savingThrows,
    skills,
    attacks,
    spellcastingAbility,
    spellSaveDc,
    spellAttackBonus,
    spellSlots,
    maxCantrips,
    maxPreparedSpells,
    totalWeightLb,
    carryingCapacityLb,
    encumbered: totalWeightLb > carryingCapacityLb,
    nextLevelXp: level < 20 ? XP_THRESHOLDS[level] : null,
    unlockedClassFeatures,
    unlockedSpeciesTraits,
    unlockedFeats,
    proficiencies: {
      armor: cls.armorProficiencies,
      weapons: cls.weaponProficiencies,
      tools: Array.from(new Set([...cls.toolProficiencies, background.toolProficiency])),
      savingThrows: Array.from(proficientSaves),
    },
    maxWeaponMasteries,
    sneakAttackDice,
    rageBonusDamage,
    martialArtsDie,
  };
}

export interface CreateDnd5eCharacterInput {
  classId: ClassId;
  speciesId: SpeciesId;
  speciesSuboptionId?: string;
  size?: 'Médio' | 'Pequeno';
  backgroundId: BackgroundId;
  level?: number;
  abilityMethod: AbilityGenerationMethod;
  baseAbilities: Record<AbilityKey, number>;
  backgroundAbilities: BackgroundAbilityAllocation;
  selectedClassSkills: SkillId[];
  extraHumanSkill?: SkillId;
  extraHumanOriginFeatId?: string;
  fightingStyleId?: string;
  cantripIds?: string[];
  preparedSpellIds?: string[];
  equipmentIds?: string[];
  biography?: string;
  alignment?: string;
}

export function createEquipmentEntriesFromIds(itemIds: string[]): CharacterEquipmentEntry[] {
  const counts = new Map<string, number>();
  for (const id of itemIds) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  let hasEquippedArmor = false;
  let hasEquippedShield = false;
  let equippedWeaponCount = 0;

  const entries: CharacterEquipmentEntry[] = [];
  let idx = 0;
  for (const [itemId, quantity] of counts.entries()) {
    const def = getEquipmentById(itemId);
    if (!def) continue;
    idx += 1;

    let equipped = false;
    if (isArmorCategory(def.category) && !hasEquippedArmor) {
      equipped = true;
      hasEquippedArmor = true;
    } else if (def.category === 'shield' && !hasEquippedShield) {
      equipped = true;
      hasEquippedShield = true;
    } else if (isWeaponCategory(def.category) && equippedWeaponCount < 2) {
      equipped = true;
      equippedWeaponCount += 1;
    }

    entries.push({
      instanceId: `eq-${itemId}-${idx}`,
      itemId: def.id,
      name: def.name,
      category: def.category,
      quantity,
      weightLb: def.weightLb,
      equipped,
      attuned: false,
      notes: def.description,
    });
  }
  return entries;
}

export function createDnd5eCharacterState(
  input: CreateDnd5eCharacterInput
): Dnd5eCharacterState {
  const cls = getClassById(input.classId);
  const species = getSpeciesById(input.speciesId);
  const bg = getBackgroundById(input.backgroundId);
  const targetLevel = Math.max(1, Math.min(20, Math.floor(input.level ?? 1)));

  const skillProficiencies = Array.from(
    new Set<SkillId>([
      ...bg.skillProficiencies,
      ...input.selectedClassSkills,
      ...(species.extraSkillProficiency && input.extraHumanSkill
        ? [input.extraHumanSkill]
        : []),
    ])
  );

  // Expertise inicial automática para Ladino (2 perícias) e Bardo L2+ / Patrulheiro L2+
  const skillExpertise: SkillId[] = [];
  if (cls.id === 'rogue') {
    skillExpertise.push(...skillProficiencies.slice(0, 2));
  } else if (cls.id === 'bard' && targetLevel >= 2) {
    skillExpertise.push(...skillProficiencies.slice(0, 2));
  } else if (cls.id === 'ranger' && targetLevel >= 2) {
    skillExpertise.push(...skillProficiencies.slice(0, 1));
  }

  const featIds = Array.from(
    new Set([
      bg.originFeatId,
      ...(species.extraOriginFeat && input.extraHumanOriginFeatId
        ? [input.extraHumanOriginFeatId]
        : []),
    ])
  );

  const defaultEquipIds =
    input.equipmentIds && input.equipmentIds.length > 0
      ? input.equipmentIds
      : [...cls.startingEquipmentIds, ...bg.startingEquipmentIds];
  const equipment = createEquipmentEntriesFromIds(defaultEquipIds);

  const maxWeaponMasteries = cls.weaponMasteryByLevel
    ? cls.weaponMasteryByLevel[targetLevel - 1] ?? 0
    : 0;
  const weaponMasteryIds = equipment
    .filter((e) => isWeaponCategory(e.category) && e.itemId)
    .map((e) => e.itemId as string)
    .slice(0, maxWeaponMasteries);

  // Magias iniciais se conjurador
  const classSpells = getSpellsForClass(cls.id, 9);
  const maxCantrips = cls.cantripsByLevel ? cls.cantripsByLevel[targetLevel - 1] ?? 0 : 0;
  const maxPrepared = cls.preparedSpellsByLevel
    ? cls.preparedSpellsByLevel[targetLevel - 1] ?? 0
    : 0;
  const cantripIds =
    input.cantripIds && input.cantripIds.length > 0
      ? input.cantripIds
      : classSpells
          .filter((s) => s.level === 0)
          .slice(0, maxCantrips)
          .map((s) => s.id);
  const preparedSpellIds =
    input.preparedSpellIds && input.preparedSpellIds.length > 0
      ? input.preparedSpellIds
      : classSpells
          .filter((s) => s.level === 1)
          .slice(0, maxPrepared)
          .map((s) => s.id);

  // Preencher rolagens médias de PV caso criado acima do nível 1
  const hpRollsByLevel: Record<number, number> = {};
  const levelUpHistory: LevelUpLogEntry[] = [];
  const avg = getAverageHitDieRoll(cls.hitDie);
  for (let lvl = 2; lvl <= targetLevel; lvl += 1) {
    hpRollsByLevel[lvl] = avg;
    levelUpHistory.push({
      level: lvl,
      hpGained: avg,
      hpMethod: 'average',
      subclassSelected: lvl === 3 ? cls.subclass.name : undefined,
      timestamp: new Date().toISOString(),
    });
  }

  const fightingStyleId =
    input.fightingStyleId ??
    (cls.id === 'fighter'
      ? 'fighting_style_defense'
      : (cls.id === 'paladin' || cls.id === 'ranger') && targetLevel >= 2
        ? cls.id === 'paladin'
          ? 'fighting_style_dueling'
          : 'fighting_style_archery'
        : undefined);

  const draft: Dnd5eCharacterState = {
    version: 'srd-5.2.1',
    classId: cls.id,
    subclassId: targetLevel >= 3 ? cls.subclass.id : undefined,
    speciesId: species.id,
    speciesSuboptionId:
      input.speciesSuboptionId ?? species.suboptions?.[0]?.id,
    size: input.size ?? species.defaultSize,
    backgroundId: bg.id,
    level: targetLevel,
    xp: XP_THRESHOLDS[targetLevel - 1] ?? 0,
    abilityMethod: input.abilityMethod,
    baseAbilities: { ...input.baseAbilities },
    backgroundAbilities: { ...input.backgroundAbilities },
    asiBonuses: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
    skillProficiencies,
    skillExpertise,
    featIds,
    fightingStyleId,
    weaponMasteryIds,
    hpRollsByLevel,
    currentHp: 999, // corrigido logo abaixo pelo cálculo real
    tempHp: 0,
    hitDiceUsed: 0,
    heroicInspiration: species.id === 'human',
    goldGp: cls.startingGoldGp + bg.startingGoldGp,
    equipment,
    preparedSpellIds,
    cantripIds,
    spellSlotsUsed: {},
    pactSlotsUsed: 0,
    levelUpHistory,
    alignment: input.alignment ?? 'Neutro e Bom',
  };

  const computed = computeCharacterSheet(draft);
  draft.currentHp = computed.maxHp;
  return draft;
}

/**
 * Sincroniza um CharacterSheetData completo a partir do estado D&D 2024,
 * mantendo compatibilidade total com todas as telas do Grimório VTT
 * (miniaturas 3D, barra lateral do jogador, tabela de personagens, chat e dados).
 */
export function syncSheetFromDnd5e(
  dnd5e: Dnd5eCharacterState,
  existingSheet?: Partial<CharacterSheetData>
): CharacterSheetData {
  const computed = computeCharacterSheet(dnd5e);
  const cls = getClassById(dnd5e.classId);
  const species = getSpeciesById(dnd5e.speciesId);
  const bg = getBackgroundById(dnd5e.backgroundId);

  const subclassLabel =
    dnd5e.level >= 3 && dnd5e.subclassId === cls.subclass.id
      ? ` (${cls.subclass.name})`
      : '';

  const totalSpellSlots =
    Object.values(computed.spellSlots.standard).reduce((a, b) => a + b, 0) +
    computed.spellSlots.pactSlots;
  const usedSpellSlots =
    Object.values(dnd5e.spellSlotsUsed ?? {}).reduce((a, b) => a + b, 0) +
    (dnd5e.pactSlotsUsed ?? 0);

  const resources = [
    {
      key: 'hp',
      label: 'Pontos de Vida',
      current: computed.currentHp,
      max: computed.maxHp,
    },
    {
      key: 'ac',
      label: 'Classe de Armadura',
      current: computed.armorClass,
      max: computed.armorClass,
    },
    ...(totalSpellSlots > 0
      ? [
          {
            key: 'spell_slots',
            label: 'Espaços de Magia',
            current: Math.max(0, totalSpellSlots - usedSpellSlots),
            max: totalSpellSlots,
          },
        ]
      : []),
  ];

  const inventory: InventoryItem[] = dnd5e.equipment.map((eq) => ({
    id: eq.instanceId,
    itemId: eq.itemId,
    category: eq.category,
    name: eq.name,
    quantity: eq.quantity,
    weight: `${eq.weightLb} lb`,
    weightLb: eq.weightLb,
    equipped: eq.equipped,
    attuned: eq.attuned,
    notes: eq.notes ?? '',
  }));

  return {
    concept: `${species.name} · ${cls.name}${subclassLabel} · ${bg.name}`,
    levelOrRank: `Nível ${dnd5e.level}`,
    attributes: ABILITY_KEYS.map((key) => ({
      key,
      label: ABILITY_META[key].label,
      shortLabel: ABILITY_META[key].shortLabel,
      value: computed.finalAbilities[key],
    })),
    resources,
    skills: computed.skills.map((sk) => ({
      id: sk.id,
      name: sk.name,
      attributeKey: sk.ability,
      rank: sk.bonus,
      proficient: sk.proficient,
    })),
    inventory,
    biography: existingSheet?.biography ?? '',
    avatarUrl: existingSheet?.avatarUrl,
    avatarIsCustom: existingSheet?.avatarIsCustom,
    systemMetadata: {
      ...(existingSheet?.systemMetadata ?? {}),
      class: `${cls.name}${subclassLabel}`,
      species: species.name,
      background: bg.name,
      alignment: dnd5e.alignment ?? 'Neutro e Bom',
      proficiencyBonus: formatSigned(computed.proficiencyBonus),
      initiative: formatSigned(computed.initiativeBonus),
      speed: `${computed.speedMeters} m (${computed.speedFt} pés)`,
    },
    dnd5e,
  };
}

export interface LevelUpDecision {
  hpMethod: 'average' | 'roll';
  rolledHitDieValue?: number;
  selectSubclass?: boolean;
  asiChoice?:
    | { type: 'asi'; increases: Partial<Record<AbilityKey, number>> }
    | { type: 'feat'; featId: string; extraAbilityIncrease?: AbilityKey };
  fightingStyleId?: string;
}

export function applyDnd5eLevelUp(
  state: Dnd5eCharacterState,
  decision: LevelUpDecision
): Dnd5eCharacterState {
  if (state.level >= 20) return state;

  const nextLevel = state.level + 1;
  const cls = getClassById(state.classId);
  const avg = getAverageHitDieRoll(cls.hitDie);
  const rawRoll =
    decision.hpMethod === 'roll' && typeof decision.rolledHitDieValue === 'number'
      ? Math.max(1, Math.min(cls.hitDie, Math.round(decision.rolledHitDieValue)))
      : avg;

  const nextAsiBonuses = { ...state.asiBonuses };
  const nextFeatIds = [...state.featIds];
  let featSelectedName: string | undefined;
  let asiIncreasesRecord: Partial<Record<AbilityKey, number>> | undefined;

  if (cls.asiLevels.includes(nextLevel) && decision.asiChoice) {
    if (decision.asiChoice.type === 'asi') {
      asiIncreasesRecord = decision.asiChoice.increases;
      for (const [k, inc] of Object.entries(decision.asiChoice.increases)) {
        const ab = k as AbilityKey;
        if (typeof inc === 'number' && inc > 0) {
          nextAsiBonuses[ab] = (nextAsiBonuses[ab] ?? 0) + inc;
        }
      }
    } else if (decision.asiChoice.type === 'feat' && decision.asiChoice.featId) {
      if (!nextFeatIds.includes(decision.asiChoice.featId)) {
        nextFeatIds.push(decision.asiChoice.featId);
      }
      featSelectedName = getFeatById(decision.asiChoice.featId)?.name ?? decision.asiChoice.featId;
      if (decision.asiChoice.extraAbilityIncrease) {
        const ab = decision.asiChoice.extraAbilityIncrease;
        nextAsiBonuses[ab] = (nextAsiBonuses[ab] ?? 0) + 1;
        asiIncreasesRecord = { [ab]: 1 };
      }
    }
  }

  const nextSubclassId =
    nextLevel === 3 ? cls.subclass.id : state.subclassId;

  const prevComputed = computeCharacterSheet(state);
  const nextState: Dnd5eCharacterState = {
    ...state,
    level: nextLevel,
    xp: Math.max(state.xp, XP_THRESHOLDS[nextLevel - 1] ?? state.xp),
    subclassId: nextSubclassId,
    asiBonuses: nextAsiBonuses,
    featIds: nextFeatIds,
    fightingStyleId: decision.fightingStyleId ?? state.fightingStyleId,
    hpRollsByLevel: {
      ...(state.hpRollsByLevel ?? {}),
      [nextLevel]: rawRoll,
    },
    levelUpHistory: [
      ...(state.levelUpHistory ?? []),
      {
        level: nextLevel,
        hpGained: rawRoll,
        hpMethod: decision.hpMethod,
        subclassSelected: nextLevel === 3 ? cls.subclass.name : undefined,
        featSelected: featSelectedName,
        asiIncreases: asiIncreasesRecord,
        timestamp: new Date().toISOString(),
      },
    ],
  };

  const nextComputed = computeCharacterSheet(nextState);
  const hpDelta = Math.max(1, nextComputed.maxHp - prevComputed.maxHp);
  nextState.currentHp = Math.min(nextComputed.maxHp, state.currentHp + hpDelta);
  nextState.levelUpHistory[nextState.levelUpHistory.length - 1].hpGained = hpDelta;

  return nextState;
}

export function applyDnd5eRest(
  state: Dnd5eCharacterState,
  restType: 'short' | 'long'
): Dnd5eCharacterState {
  const computed = computeCharacterSheet(state);
  const cls = getClassById(state.classId);

  if (restType === 'long') {
    return {
      ...state,
      currentHp: computed.maxHp,
      tempHp: 0,
      hitDiceUsed: 0,
      spellSlotsUsed: {},
      pactSlotsUsed: 0,
      heroicInspiration: state.speciesId === 'human' ? true : state.heroicInspiration,
    };
  }

  // Descanso Curto: recupera Magia de Pacto (Bruxo) e gasta 1 Dado de Vida se ferido
  const canSpendHitDie = state.currentHp < computed.maxHp && state.hitDiceUsed < state.level;
  const healAmount = canSpendHitDie
    ? Math.max(1, getAverageHitDieRoll(cls.hitDie) + computed.modifiers.con)
    : 0;

  return {
    ...state,
    currentHp: Math.min(computed.maxHp, state.currentHp + healAmount),
    hitDiceUsed: canSpendHitDie ? state.hitDiceUsed + 1 : state.hitDiceUsed,
    pactSlotsUsed: cls.spellcastingProgression === 'pact' ? 0 : state.pactSlotsUsed,
  };
}
