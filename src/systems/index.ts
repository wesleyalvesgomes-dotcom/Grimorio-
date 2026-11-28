/**
 * Registro Modular de Sistemas de Regras.
 *
 * Nenhuma regra de D&D fica fixa no núcleo da plataforma: cada sistema declara
 * seus atributos, recursos vitais, campos específicos, cálculo derivado e
 * modelo inicial de ficha. Novos sistemas podem ser acoplados adicionando uma
 * entrada em RULE_SYSTEMS.
 */

import type {
  CharacterAttribute,
  CharacterResource,
  CharacterSheetData,
  CharacterSkill,
  RuleSystemId,
} from '../shared/types.ts';

export interface SystemMetadataField {
  key: string;
  label: string;
  placeholder: string;
}

export interface RuleSystemDefinition {
  id: RuleSystemId;
  name: string;
  shortName: string;
  tagline: string;
  diceNotation: string;
  levelLabel: string;
  defaultLevelValue: string;
  conceptPlaceholder: string;
  attributeScale: { min: number; max: number; defaultValue: number };
  attributes: Array<{ key: string; label: string; shortLabel: string; defaultValue: number }>;
  resources: Array<{ key: string; label: string; defaultMax: number }>;
  defaultSkills: Array<{ name: string; attributeKey: string }>;
  metadataFields: SystemMetadataField[];
  formatAttributeDerived?: (value: number) => string;
}

export const RULE_SYSTEMS: Record<RuleSystemId, RuleSystemDefinition> = {
  dnd5e: {
    id: 'dnd5e',
    name: 'D&D 5ª Edição (2024 · SRD 5.2.1)',
    shortName: 'D&D 2024',
    tagline: 'Regras oficiais de 2024 (SRD 5.2.1): 12 classes, 9 espécies, 4 antecedentes, maestrias com armas e progressão 1–20.',
    diceNotation: '1d20 + Modificador + Proficiência',
    levelLabel: 'Nível',
    defaultLevelValue: 'Nível 1',
    conceptPlaceholder: 'Ex.: Humano · Guerreiro · Soldado',
    attributeScale: { min: 1, max: 30, defaultValue: 10 },
    attributes: [
      { key: 'str', label: 'Força', shortLabel: 'FOR', defaultValue: 10 },
      { key: 'dex', label: 'Destreza', shortLabel: 'DES', defaultValue: 10 },
      { key: 'con', label: 'Constituição', shortLabel: 'CON', defaultValue: 10 },
      { key: 'int', label: 'Inteligência', shortLabel: 'INT', defaultValue: 10 },
      { key: 'wis', label: 'Sabedoria', shortLabel: 'SAB', defaultValue: 10 },
      { key: 'cha', label: 'Carisma', shortLabel: 'CAR', defaultValue: 10 },
    ],
    resources: [
      { key: 'hp', label: 'Pontos de Vida', defaultMax: 12 },
      { key: 'ac', label: 'Classe de Armadura', defaultMax: 12 },
      { key: 'spell_slots', label: 'Espaços de Magia', defaultMax: 2 },
    ],
    defaultSkills: [
      { name: 'Atletismo', attributeKey: 'str' },
      { name: 'Furtividade', attributeKey: 'dex' },
      { name: 'Arcanismo', attributeKey: 'int' },
      { name: 'Percepção', attributeKey: 'wis' },
      { name: 'Persuasão', attributeKey: 'cha' },
    ],
    metadataFields: [
      { key: 'species', label: 'Espécie', placeholder: 'Ex.: Humano, Elfo, Anão' },
      { key: 'class', label: 'Classe', placeholder: 'Ex.: Guerreiro' },
      { key: 'background', label: 'Antecedente', placeholder: 'Ex.: Soldado' },
    ],
    formatAttributeDerived: (value: number) => {
      const mod = Math.floor((value - 10) / 2);
      return mod >= 0 ? `+${mod}` : `${mod}`;
    },
  },

  gurps: {
    id: 'gurps',
    name: 'GURPS 4ª Edição',
    shortName: 'GURPS',
    tagline: 'Sistema genérico baseado em 3d6 com pontos de personagem e realismo tático.',
    diceNotation: '3d6 ≤ Nível Efetivo',
    levelLabel: 'Pontos',
    defaultLevelValue: '150 pts',
    conceptPlaceholder: 'Ex.: Espadachim Mercenário, Investigador Arcano',
    attributeScale: { min: 1, max: 30, defaultValue: 10 },
    attributes: [
      { key: 'st', label: 'Força (ST)', shortLabel: 'ST', defaultValue: 10 },
      { key: 'dx', label: 'Destreza (DX)', shortLabel: 'DX', defaultValue: 10 },
      { key: 'iq', label: 'Inteligência (IQ)', shortLabel: 'IQ', defaultValue: 10 },
      { key: 'ht', label: 'Vitalidade (HT)', shortLabel: 'HT', defaultValue: 10 },
      { key: 'will', label: 'Vontade', shortLabel: 'VON', defaultValue: 10 },
      { key: 'per', label: 'Percepção', shortLabel: 'PER', defaultValue: 10 },
    ],
    resources: [
      { key: 'hp', label: 'Pontos de Vida (PV)', defaultMax: 10 },
      { key: 'fp', label: 'Pontos de Fadiga (PF)', defaultMax: 10 },
      { key: 'dodge', label: 'Esquiva Básica', defaultMax: 8 },
    ],
    defaultSkills: [
      { name: 'Espadas Largas', attributeKey: 'dx' },
      { name: 'Furtividade', attributeKey: 'dx' },
      { name: 'Ocultismo', attributeKey: 'iq' },
      { name: 'Diplomacia', attributeKey: 'iq' },
      { name: 'Sobrevivência', attributeKey: 'per' },
    ],
    metadataFields: [
      { key: 'techLevel', label: 'Nível Tecnológico (NT)', placeholder: 'Ex.: NT 3 (Medieval)' },
      { key: 'advantages', label: 'Vantagens Principais', placeholder: 'Ex.: Reflexos em Combate' },
      { key: 'disadvantages', label: 'Desvantagens', placeholder: 'Ex.: Código de Honra' },
    ],
    formatAttributeDerived: (value: number) => `Alvo ${value}`,
  },

  vtm5: {
    id: 'vtm5',
    name: 'Vampiro: A Máscara (V5)',
    shortName: 'Vampiro V5',
    tagline: 'Horror pessoal e intriga noturna com paradas de D10, Fome e Disciplinas.',
    diceNotation: 'Parada de D10 (Sucesso 6+)',
    levelLabel: 'Geração',
    defaultLevelValue: '13ª Geração',
    conceptPlaceholder: 'Ex.: Diplomata Toreador, Detetive Nosferatu',
    attributeScale: { min: 1, max: 5, defaultValue: 2 },
    attributes: [
      { key: 'str', label: 'Força', shortLabel: 'FOR', defaultValue: 2 },
      { key: 'dex', label: 'Destreza', shortLabel: 'DES', defaultValue: 2 },
      { key: 'sta', label: 'Vigor', shortLabel: 'VIG', defaultValue: 2 },
      { key: 'cha', label: 'Carisma', shortLabel: 'CAR', defaultValue: 2 },
      { key: 'man', label: 'Manipulação', shortLabel: 'MAN', defaultValue: 2 },
      { key: 'com', label: 'Autocontrole', shortLabel: 'AUT', defaultValue: 2 },
      { key: 'int', label: 'Inteligência', shortLabel: 'INT', defaultValue: 2 },
      { key: 'wit', label: 'Raciocínio', shortLabel: 'RAC', defaultValue: 2 },
      { key: 'res', label: 'Determinação', shortLabel: 'DET', defaultValue: 2 },
    ],
    resources: [
      { key: 'health', label: 'Vitalidade', defaultMax: 6 },
      { key: 'willpower', label: 'Força de Vontade', defaultMax: 5 },
      { key: 'hunger', label: 'Fome', defaultMax: 5 },
      { key: 'humanity', label: 'Humanidade', defaultMax: 10 },
    ],
    defaultSkills: [
      { name: 'Briga', attributeKey: 'str' },
      { name: 'Furtividade', attributeKey: 'dex' },
      { name: 'Persuasão', attributeKey: 'cha' },
      { name: 'Subterfúgio', attributeKey: 'man' },
      { name: 'Ocultismo', attributeKey: 'int' },
    ],
    metadataFields: [
      { key: 'clan', label: 'Clã', placeholder: 'Ex.: Ventrue, Tremere, Brujah' },
      { key: 'predatorType', label: 'Tipo de Predador', placeholder: 'Ex.: Sereia, Beco' },
      { key: 'sire', label: 'Senhor (Sire)', placeholder: 'Ex.: Helena de Praga' },
    ],
    formatAttributeDerived: (value: number) => `${value}d10`,
  },

  d20generic: {
    id: 'd20generic',
    name: 'Sistema D20 Genérico',
    shortName: 'D20',
    tagline: 'Estrutura modular e personalizável para cenários autorais baseados em D20.',
    diceNotation: '1d20 + Bônus',
    levelLabel: 'Patamar',
    defaultLevelValue: 'Nível 1',
    conceptPlaceholder: 'Ex.: Patrulheiro das Cinzas, Alquimista',
    attributeScale: { min: 1, max: 30, defaultValue: 10 },
    attributes: [
      { key: 'body', label: 'Corpo', shortLabel: 'COR', defaultValue: 10 },
      { key: 'agility', label: 'Agilidade', shortLabel: 'AGI', defaultValue: 10 },
      { key: 'mind', label: 'Mente', shortLabel: 'MEN', defaultValue: 10 },
      { key: 'spirit', label: 'Espírito', shortLabel: 'ESP', defaultValue: 10 },
      { key: 'presence', label: 'Presença', shortLabel: 'PRE', defaultValue: 10 },
    ],
    resources: [
      { key: 'hp', label: 'Vitalidade', defaultMax: 15 },
      { key: 'energy', label: 'Energia / Mana', defaultMax: 10 },
      { key: 'defense', label: 'Defesa', defaultMax: 12 },
    ],
    defaultSkills: [
      { name: 'Combate', attributeKey: 'body' },
      { name: 'Acrobacia', attributeKey: 'agility' },
      { name: 'Investigação', attributeKey: 'mind' },
      { name: 'Misticismo', attributeKey: 'spirit' },
      { name: 'Liderança', attributeKey: 'presence' },
    ],
    metadataFields: [
      { key: 'origin', label: 'Origem', placeholder: 'Ex.: Cidadela do Norte' },
      { key: 'archetype', label: 'Arquétipo', placeholder: 'Ex.: Guardião' },
    ],
    formatAttributeDerived: (value: number) => {
      const mod = Math.floor((value - 10) / 2);
      return mod >= 0 ? `+${mod}` : `${mod}`;
    },
  },
};

export const RULE_SYSTEM_LIST: RuleSystemDefinition[] = Object.values(RULE_SYSTEMS);

export function getRuleSystem(systemId: string): RuleSystemDefinition {
  if (systemId in RULE_SYSTEMS) {
    return RULE_SYSTEMS[systemId as RuleSystemId];
  }
  return RULE_SYSTEMS.d20generic;
}

export function isValidRuleSystemId(value: string): value is RuleSystemId {
  return value in RULE_SYSTEMS;
}

export function createDefaultCharacterSheet(systemId: RuleSystemId): CharacterSheetData {
  const system = getRuleSystem(systemId);

  const attributes: CharacterAttribute[] = system.attributes.map((attr) => ({
    key: attr.key,
    label: attr.label,
    shortLabel: attr.shortLabel,
    value: attr.defaultValue,
  }));

  const resources: CharacterResource[] = system.resources.map((res) => ({
    key: res.key,
    label: res.label,
    current: res.key === 'hunger' ? 1 : res.defaultMax,
    max: res.defaultMax,
  }));

  const skills: CharacterSkill[] = system.defaultSkills.map((skill, idx) => ({
    id: `skill-${idx + 1}`,
    name: skill.name,
    attributeKey: skill.attributeKey,
    rank: 0,
    proficient: false,
  }));

  const systemMetadata: Record<string, string> = {};
  for (const field of system.metadataFields) {
    systemMetadata[field.key] = '';
  }

  return {
    concept: '',
    levelOrRank: system.defaultLevelValue,
    attributes,
    resources,
    skills,
    inventory: [],
    biography: '',
    systemMetadata,
  };
}
