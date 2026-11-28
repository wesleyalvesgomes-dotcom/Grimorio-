/**
 * Tipos centrais do motor oficial de regras D&D 5ª Edição (Revisão 2024 · SRD 5.2.1).
 * Camada pura e desacoplada de interface.
 */

export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

export type SkillId =
  | 'acrobatics'
  | 'animal_handling'
  | 'arcana'
  | 'athletics'
  | 'deception'
  | 'history'
  | 'insight'
  | 'intimidation'
  | 'investigation'
  | 'medicine'
  | 'nature'
  | 'perception'
  | 'performance'
  | 'persuasion'
  | 'religion'
  | 'sleight_of_hand'
  | 'stealth'
  | 'survival';

export type ClassId =
  | 'barbarian'
  | 'bard'
  | 'warlock'
  | 'cleric'
  | 'druid'
  | 'sorcerer'
  | 'fighter'
  | 'rogue'
  | 'wizard'
  | 'monk'
  | 'paladin'
  | 'ranger';

export type SpeciesId =
  | 'dwarf'
  | 'dragonborn'
  | 'elf'
  | 'gnome'
  | 'goliath'
  | 'halfling'
  | 'human'
  | 'orc'
  | 'tiefling';

export type BackgroundId = 'acolyte' | 'criminal' | 'sage' | 'soldier';

export type AbilityGenerationMethod = 'standard_array' | 'point_buy' | 'roll_4d6';

export type HpGainMode = 'average' | 'roll' | 'player_choice';

export type ProgressionMode = 'xp' | 'milestone';

export type SpellcastingProgression = 'none' | 'full' | 'half' | 'pact';

export type WeaponMasteryId =
  | 'cleave'
  | 'graze'
  | 'nick'
  | 'push'
  | 'sap'
  | 'slow'
  | 'topple'
  | 'vex';

export type EquipmentCategory =
  | 'weapon_simple_melee'
  | 'weapon_simple_ranged'
  | 'weapon_martial_melee'
  | 'weapon_martial_ranged'
  | 'armor_light'
  | 'armor_medium'
  | 'armor_heavy'
  | 'shield'
  | 'tool'
  | 'gear'
  | 'magic_item';

export type FeatCategory = 'origin' | 'general' | 'fighting_style' | 'epic_boon';

export interface SkillDefinition {
  id: SkillId;
  name: string;
  ability: AbilityKey;
}

export interface ClassFeatureDefinition {
  level: number;
  name: string;
  summary: string;
  isSubclassFeature?: boolean;
}

export interface SubclassDefinition {
  id: string;
  name: string;
  englishName: string;
  summary: string;
  features: ClassFeatureDefinition[];
}

export interface ClassDefinition {
  id: ClassId;
  name: string;
  englishName: string;
  description: string;
  primaryAbilities: AbilityKey[];
  hitDie: 6 | 8 | 10 | 12;
  savingThrows: [AbilityKey, AbilityKey];
  armorProficiencies: string[];
  weaponProficiencies: string[];
  toolProficiencies: string[];
  skillChoiceCount: number;
  skillChoices: SkillId[];
  startingEquipmentIds: string[];
  startingGoldGp: number;
  spellcastingProgression: SpellcastingProgression;
  spellcastingAbility?: AbilityKey;
  cantripsByLevel?: number[]; // index 0 = level 1 .. index 19 = level 20
  preparedSpellsByLevel?: number[]; // index 0 = level 1 .. index 19 = level 20
  weaponMasteryByLevel?: number[];
  asiLevels: number[];
  combatFeatures: string[];
  features: ClassFeatureDefinition[];
  subclass: SubclassDefinition;
}

export interface SpeciesSuboption {
  id: string;
  name: string;
  summary: string;
  speedBonusFt?: number;
  darkvisionFt?: number;
  damageResistance?: string;
  innateSpellIds?: string[];
}

export interface SpeciesTrait {
  name: string;
  summary: string;
  minLevel?: number;
}

export interface SpeciesDefinition {
  id: SpeciesId;
  name: string;
  englishName: string;
  description: string;
  creatureType: 'Humanoide';
  sizeOptions: Array<'Médio' | 'Pequeno'>;
  defaultSize: 'Médio' | 'Pequeno';
  speedFt: number;
  darkvisionFt: number;
  resistances: string[];
  traits: SpeciesTrait[];
  suboptionLabel?: string;
  suboptions?: SpeciesSuboption[];
  extraOriginFeat?: boolean;
  extraSkillProficiency?: boolean;
  hpBonusPerLevel?: number;
  doubleCarryingCapacity?: boolean;
}

export interface BackgroundDefinition {
  id: BackgroundId;
  name: string;
  englishName: string;
  description: string;
  allowedAbilities: [AbilityKey, AbilityKey, AbilityKey];
  originFeatId: string;
  skillProficiencies: [SkillId, SkillId];
  toolProficiency: string;
  startingEquipmentIds: string[];
  startingGoldGp: number;
}

export interface FeatDefinition {
  id: string;
  name: string;
  englishName: string;
  category: FeatCategory;
  minLevel: number;
  prerequisite?: string;
  summary: string;
  mechanicalNote?: string;
  grantsSpellList?: ClassId;
  hpPerLevelBonus?: number;
  initiativeAddProficiency?: boolean;
  acBonusWithArmor?: number;
  rangedAttackBonus?: number;
  duelingDamageBonus?: number;
  extraSkillCount?: number;
}

export interface EquipmentItemDefinition {
  id: string;
  name: string;
  category: EquipmentCategory;
  weightLb: number;
  costGp: number;
  description: string;
  // Weapon fields
  damageDice?: string;
  damageType?: string;
  properties?: string[];
  mastery?: WeaponMasteryId;
  rangeNormalFt?: number;
  rangeLongFt?: number;
  versatileDice?: string;
  // Armor / Shield fields
  baseAc?: number;
  dexBonusCap?: number | null; // null = unlimited, 0 = none, 2 = medium
  minStrength?: number;
  stealthDisadvantage?: boolean;
  acBonus?: number;
  // Magic item modifiers
  attackBonus?: number;
  damageBonus?: number;
  saveBonus?: number;
  setAbilityScore?: Partial<Record<AbilityKey, number>>;
  extraCarryingCapacityLb?: number;
  requiresAttunement?: boolean;
}

export interface SpellDefinition {
  id: string;
  name: string;
  englishName: string;
  level: number; // 0 = Truque, 1..9 = Círculo
  school: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  classes: ClassId[];
  attackType?: 'melee' | 'ranged';
  saveAbility?: AbilityKey;
  damageDice?: string;
  damageType?: string;
  description: string;
}

export interface CharacterEquipmentEntry {
  instanceId: string;
  itemId?: string;
  name: string;
  category: EquipmentCategory;
  quantity: number;
  weightLb: number;
  equipped: boolean;
  attuned: boolean;
  notes?: string;
}

export interface LevelUpLogEntry {
  level: number;
  hpGained: number;
  hpMethod: 'max' | 'average' | 'roll';
  subclassSelected?: string;
  featSelected?: string;
  asiIncreases?: Partial<Record<AbilityKey, number>>;
  timestamp: string;
}

export interface BackgroundAbilityAllocation {
  mode: '2-1' | '1-1-1';
  plusTwo?: AbilityKey;
  plusOne?: AbilityKey;
  plusOneAll?: [AbilityKey, AbilityKey, AbilityKey];
}

export interface Dnd5eCharacterState {
  version: 'srd-5.2.1';
  classId: ClassId;
  subclassId?: string;
  speciesId: SpeciesId;
  speciesSuboptionId?: string;
  size: 'Médio' | 'Pequeno';
  backgroundId: BackgroundId;
  level: number;
  xp: number;
  abilityMethod: AbilityGenerationMethod;
  baseAbilities: Record<AbilityKey, number>;
  backgroundAbilities: BackgroundAbilityAllocation;
  asiBonuses: Record<AbilityKey, number>;
  skillProficiencies: SkillId[];
  skillExpertise: SkillId[];
  featIds: string[];
  fightingStyleId?: string;
  weaponMasteryIds: string[]; // Equipment itemIds mastered
  hpRollsByLevel: Record<number, number>; // level (2..20) -> raw die/average roll before CON
  currentHp: number;
  tempHp: number;
  hitDiceUsed: number;
  heroicInspiration: boolean;
  goldGp: number;
  equipment: CharacterEquipmentEntry[];
  preparedSpellIds: string[];
  cantripIds: string[];
  spellSlotsUsed: Record<number, number>; // spell level (1..9) -> used count
  pactSlotsUsed: number;
  levelUpHistory: LevelUpLogEntry[];
  alignment?: string;
  appearance?: string;
  traits?: string;
}

export interface ComputedAttack {
  id: string;
  name: string;
  attackBonus: number;
  damageFormula: string;
  damageDice: string;
  damageModifier: number;
  damageType: string;
  abilityUsed: AbilityKey;
  proficient: boolean;
  rangeLabel: string;
  properties: string[];
  mastery?: WeaponMasteryId;
  masteryUnlocked: boolean;
}

export interface ComputedSkill {
  id: SkillId;
  name: string;
  ability: AbilityKey;
  proficient: boolean;
  expertise: boolean;
  halfProficient: boolean;
  bonus: number;
}

export interface ComputedSavingThrow {
  ability: AbilityKey;
  label: string;
  proficient: boolean;
  bonus: number;
}

export interface ComputedSpellSlots {
  /** Slots padrão por círculo (1..9) */
  standard: Record<number, number>;
  /** Slots de Magia de Pacto (Bruxo) */
  pactSlots: number;
  pactSlotLevel: number;
}

export interface ComputedDnd5eSheet {
  finalAbilities: Record<AbilityKey, number>;
  modifiers: Record<AbilityKey, number>;
  proficiencyBonus: number;
  maxHp: number;
  currentHp: number;
  tempHp: number;
  armorClass: number;
  armorClassFormula: string;
  initiativeBonus: number;
  speedFt: number;
  speedMeters: number;
  passivePerception: number;
  darkvisionFt: number;
  resistances: string[];
  savingThrows: ComputedSavingThrow[];
  skills: ComputedSkill[];
  attacks: ComputedAttack[];
  spellcastingAbility: AbilityKey | null;
  spellSaveDc: number | null;
  spellAttackBonus: number | null;
  spellSlots: ComputedSpellSlots;
  maxCantrips: number;
  maxPreparedSpells: number;
  totalWeightLb: number;
  carryingCapacityLb: number;
  encumbered: boolean;
  nextLevelXp: number | null;
  unlockedClassFeatures: ClassFeatureDefinition[];
  unlockedSpeciesTraits: SpeciesTrait[];
  unlockedFeats: FeatDefinition[];
  proficiencies: {
    armor: string[];
    weapons: string[];
    tools: string[];
    savingThrows: AbilityKey[];
  };
  maxWeaponMasteries: number;
  sneakAttackDice: string | null;
  rageBonusDamage: number | null;
  martialArtsDie: string | null;
}

export interface CampaignDnd5eRules {
  allowedAbilityMethods: AbilityGenerationMethod[];
  hpGainMode: HpGainMode;
  allowPlayerLevelUp: boolean;
  progressionMode: ProgressionMode;
  startingLevel: number;
  allowMagicItemsCatalog: boolean;
}
