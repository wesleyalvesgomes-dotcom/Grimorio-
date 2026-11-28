/**
 * Estado inicial local para o modo de avaliação rápida do Grimório VTT.
 * Todos os heróis de demonstração utilizam o motor oficial D&D 2024 (SRD 5.2.1)
 * para cálculo automático de PV, CA, atributos, perícias, ataques e magias.
 */

import {
  DEFAULT_CAMPAIGN_DND5E_RULES,
  createDnd5eCharacterState,
  syncSheetFromDnd5e,
} from '../rules/dnd5e2024';
import { createDefaultCharacterSheet } from '../systems';
import type {
  CampaignDetailData,
  CampaignRole,
  Character,
  ChatMessage,
  DiceRollRecord,
  MapState,
  RoomParticipant,
  RuleSystemId,
  SessionEventRecord,
  User,
} from '../shared/types';

export const DEMO_DEFAULT_CAMPAIGN_ID = 'demo-camp-fortaleza';
export const DEMO_DEFAULT_SESSION_ID = 'demo-sess-fortaleza-1';

export const DEMO_GM_USER: User = {
  id: 'demo-user-gm',
  name: 'Wesley',
  email: 'mestre@grimoriovtt.local',
  createdAt: '2026-01-01T12:00:00.000Z',
};

export const DEMO_PLAYER_USER: User = {
  id: 'demo-user-player',
  name: 'Guerreiro',
  email: 'jogador@grimoriovtt.local',
  createdAt: '2026-01-01T12:00:00.000Z',
};

export function getDemoUserForRole(role: CampaignRole): User {
  return role === 'gm' ? DEMO_GM_USER : DEMO_PLAYER_USER;
}

export interface DemoState {
  campaigns: CampaignDetailData[];
  charactersByCampaign: Record<string, Character[]>;
  mapsBySession: Record<string, MapState>;
  messagesBySession: Record<string, ChatMessage[]>;
  eventsBySession: Record<string, SessionEventRecord[]>;
  rollsBySession: Record<string, DiceRollRecord[]>;
  participantsBySession: Record<string, RoomParticipant[]>;
}

function buildDemoHeroes(now: string): Character[] {
  // Guerreiro (Humano · Campeão Nv. 4 · Soldado)
  const warriorState = createDnd5eCharacterState({
    classId: 'fighter',
    speciesId: 'human',
    backgroundId: 'soldier',
    level: 4,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 15, dex: 14, con: 13, int: 10, wis: 12, cha: 8 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'str', plusOne: 'con' },
    selectedClassSkills: ['perception', 'survival'],
    extraHumanSkill: 'acrobatics',
    extraHumanOriginFeatId: 'tough',
    fightingStyleId: 'fighting_style_defense',
    equipmentIds: ['chain_mail', 'longsword', 'shield', 'javelin', 'potion_of_healing', 'dungeoneers_pack'],
  });
  // ASI nível 4 (+1 FOR, +1 CON => FOR 18, CON 15)
  warriorState.asiBonuses = { str: 1, dex: 0, con: 1, int: 0, wis: 0, cha: 0 };

  // Mago (Alto Elfo · Evocador Nv. 4 · Sábio)
  const mageState = createDnd5eCharacterState({
    classId: 'wizard',
    speciesId: 'elf',
    speciesSuboptionId: 'high_elf',
    backgroundId: 'sage',
    level: 4,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'int', plusOne: 'con' },
    selectedClassSkills: ['investigation', 'insight'],
    cantripIds: ['fire_bolt', 'ray_of_frost', 'mage_hand', 'prestidigitation'],
    preparedSpellIds: ['magic_missile', 'shield_spell', 'mage_armor', 'burning_hands', 'misty_step', 'scorching_ray', 'detect_magic'],
    equipmentIds: ['quarterstaff', 'dagger', 'arcane_focus', 'spellbook', 'scholars_pack'],
  });
  mageState.asiBonuses = { str: 0, dex: 0, con: 0, int: 2, wis: 0, cha: 0 };

  // Ladino (Halfling · Ladrão Nv. 4 · Criminoso)
  const rogueState = createDnd5eCharacterState({
    classId: 'rogue',
    speciesId: 'halfling',
    backgroundId: 'criminal',
    level: 4,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 8, dex: 15, con: 13, int: 12, wis: 14, cha: 10 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'dex', plusOne: 'con' },
    selectedClassSkills: ['acrobatics', 'perception', 'investigation', 'deception'],
    equipmentIds: ['studded_leather', 'shortsword', 'dagger', 'dagger', 'shortbow', 'thieves_tools', 'burglars_pack'],
  });
  rogueState.asiBonuses = { str: 0, dex: 2, con: 0, int: 0, wis: 0, cha: 0 };

  // Paladino (Anão · Juramento da Devoção Nv. 4 · Acólito)
  const paladinState = createDnd5eCharacterState({
    classId: 'paladin',
    speciesId: 'dwarf',
    backgroundId: 'acolyte',
    level: 4,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 15, dex: 10, con: 14, int: 8, wis: 12, cha: 13 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'cha', plusOne: 'wis' },
    selectedClassSkills: ['athletics', 'persuasion'],
    fightingStyleId: 'fighting_style_dueling',
    preparedSpellIds: ['bless', 'cure_wounds', 'divine_smite', 'aid', 'detect_magic'],
    equipmentIds: ['chain_mail', 'longsword', 'shield', 'holy_symbol', 'priests_pack'],
  });
  paladinState.asiBonuses = { str: 2, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };

  const drakarSheet = createDefaultCharacterSheet('dnd5e');
  drakarSheet.concept = 'Boss · Humanoide · Necromante';
  drakarSheet.levelOrRank = 'ND 8';
  drakarSheet.resources = [
    { key: 'hp', label: 'Pontos de Vida', current: 118, max: 118 },
    { key: 'ac', label: 'Classe de Armadura', current: 16, max: 16 },
  ];

  const goblinSheet = createDefaultCharacterSheet('dnd5e');
  goblinSheet.concept = 'Criatura · Goblin Saqueador';
  goblinSheet.levelOrRank = 'ND 1/4';
  goblinSheet.resources = [
    { key: 'hp', label: 'Pontos de Vida', current: 14, max: 14 },
    { key: 'ac', label: 'Classe de Armadura', current: 15, max: 15 },
  ];

  const rodericSheet = createDefaultCharacterSheet('dnd5e');
  rodericSheet.concept = 'Aliado · Humano · Capitão da Guarda';
  rodericSheet.levelOrRank = 'Nível 5';
  rodericSheet.resources = [
    { key: 'hp', label: 'Pontos de Vida', current: 58, max: 58 },
    { key: 'ac', label: 'Classe de Armadura', current: 17, max: 17 },
  ];

  return [
    {
      id: 'demo-char-warrior',
      campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
      ownerUserId: DEMO_PLAYER_USER.id,
      ownerName: DEMO_PLAYER_USER.name,
      name: 'Guerreiro',
      isNpc: false,
      sheet: syncSheetFromDnd5e(warriorState, {
        biography:
          'Veterano da Guarda de Valdren empunhando espada longa e escudo na linha de frente contra as forças de Drakar.',
      }),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-char-mage',
      campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
      ownerUserId: 'demo-player-mage',
      ownerName: 'Mago',
      name: 'Mago',
      isNpc: false,
      sheet: syncSheetFromDnd5e(mageState, {
        biography: 'Alto Elfo evocador dedicado aos segredos arcanos da Fortaleza Perdida.',
      }),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-char-rogue',
      campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
      ownerUserId: 'demo-player-rogue',
      ownerName: 'Ladino',
      name: 'Ladino',
      isNpc: false,
      sheet: syncSheetFromDnd5e(rogueState, {
        biography: 'Batedor ágil especializado em flanqueamento e desarme de armadilhas.',
      }),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-char-paladin',
      campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
      ownerUserId: 'demo-player-paladin',
      ownerName: 'Paladino',
      name: 'Paladino',
      isNpc: false,
      sheet: syncSheetFromDnd5e(paladinState, {
        biography: 'Campeão anão do Juramento da Devoção que protege o grupo com luz radiante.',
      }),
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-npc-drakar',
      campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
      ownerUserId: DEMO_GM_USER.id,
      ownerName: DEMO_GM_USER.name,
      name: 'Drakar, o Necromante',
      isNpc: true,
      sheet: drakarSheet,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-npc-goblin',
      campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
      ownerUserId: DEMO_GM_USER.id,
      ownerName: DEMO_GM_USER.name,
      name: 'Goblin Saqueador',
      isNpc: true,
      sheet: goblinSheet,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-npc-roderic',
      campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
      ownerUserId: DEMO_GM_USER.id,
      ownerName: DEMO_GM_USER.name,
      name: 'Capitão Roderic',
      isNpc: true,
      sheet: rodericSheet,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createDemoCampaignRecord(
  payload: { title: string; description: string; systemId: RuleSystemId },
  gm: User
): CampaignDetailData {
  const now = new Date().toISOString();
  const id = `demo-camp-${Date.now()}`;
  const code = `GRM-${Math.floor(100 + Math.random() * 900)}`;

  return {
    id,
    title: payload.title.trim(),
    description: payload.description.trim(),
    systemId: payload.systemId,
    gmId: gm.id,
    gmName: gm.name,
    inviteCode: code,
    role: 'gm',
    memberCount: 1,
    activeSessionCount: 0,
    rules: { ...DEFAULT_CAMPAIGN_DND5E_RULES },
    createdAt: now,
    updatedAt: now,
    members: [
      {
        userId: gm.id,
        name: gm.name,
        email: gm.email,
        role: 'gm',
        joinedAt: now,
      },
    ],
    sessions: [],
  };
}

export function createInitialDemoState(): DemoState {
  const now = new Date().toISOString();
  const heroes = buildDemoHeroes(now);

  const initialMap: MapState = {
    width: 1440,
    height: 920,
    backgroundImageUrl: null,
    backgroundOpacity: 1,
    gridVisible: true,
    gridSizePx: 48,
    snapToGrid: true,
    fogOfWarEnabled: false,
    revealedZones: [],
    elements: [],
    combatRound: 1,
    activeTurnTokenId: 'tok-warrior',
    tokens: [
      {
        id: 'tok-boss',
        name: 'Minotauro Guardião',
        kind: 'monster',
        archetype: 'boss',
        characterId: 'demo-npc-drakar',
        color: '#ef4444',
        x: 340,
        y: 340,
        sizeCells: 2,
        initiative: 15,
        visibleToPlayers: true,
        gmNote: 'Guardião da cripta sob o comando de Drakar.',
      },
      {
        id: 'tok-goblin-1',
        name: 'Goblin Saqueador',
        kind: 'monster',
        archetype: 'goblin',
        characterId: 'demo-npc-goblin',
        color: '#ef4444',
        x: 560,
        y: 280,
        sizeCells: 1,
        initiative: 14,
        visibleToPlayers: true,
      },
      {
        id: 'tok-goblin-2',
        name: 'Goblin Arqueiro',
        kind: 'monster',
        archetype: 'goblin',
        characterId: 'demo-npc-goblin',
        color: '#ef4444',
        x: 500,
        y: 430,
        sizeCells: 1,
        initiative: 13,
        visibleToPlayers: true,
      },
      {
        id: 'tok-warrior',
        name: 'Guerreiro',
        kind: 'pc',
        archetype: 'warrior',
        characterId: 'demo-char-warrior',
        ownerUserId: DEMO_PLAYER_USER.id,
        ownerName: DEMO_PLAYER_USER.name,
        color: '#38bdf8',
        x: 780,
        y: 490,
        sizeCells: 1,
        initiative: 18,
        visibleToPlayers: true,
      },
      {
        id: 'tok-rogue',
        name: 'Ladino',
        kind: 'pc',
        archetype: 'rogue',
        characterId: 'demo-char-rogue',
        ownerUserId: 'demo-player-rogue',
        ownerName: 'Ladino',
        color: '#22c55e',
        x: 640,
        y: 590,
        sizeCells: 1,
        initiative: 17,
        visibleToPlayers: true,
      },
      {
        id: 'tok-paladin',
        name: 'Paladino',
        kind: 'pc',
        archetype: 'paladin',
        characterId: 'demo-char-paladin',
        ownerUserId: 'demo-player-paladin',
        ownerName: 'Paladino',
        color: '#facc15',
        x: 820,
        y: 660,
        sizeCells: 1,
        initiative: 12,
        visibleToPlayers: true,
      },
      {
        id: 'tok-mage',
        name: 'Mago',
        kind: 'pc',
        archetype: 'mage',
        characterId: 'demo-char-mage',
        ownerUserId: 'demo-player-mage',
        ownerName: 'Mago',
        color: '#a855f7',
        x: 960,
        y: 530,
        sizeCells: 1,
        initiative: 16,
        visibleToPlayers: true,
      },
    ],
    updatedAt: now,
  };

  const defaultCampaign: CampaignDetailData = {
    id: DEMO_DEFAULT_CAMPAIGN_ID,
    title: 'A Fortaleza Perdida',
    description:
      'Campanha oficial D&D 5ª Edição (Revisão 2024 · SRD 5.2.1): explore as catacumbas antigas sob a fortaleza de Drakar.',
    systemId: 'dnd5e',
    gmId: DEMO_GM_USER.id,
    gmName: DEMO_GM_USER.name,
    inviteCode: 'CIT-84K',
    role: 'gm',
    memberCount: 5,
    activeSessionCount: 1,
    rules: { ...DEFAULT_CAMPAIGN_DND5E_RULES },
    createdAt: now,
    updatedAt: now,
    members: [
      {
        userId: DEMO_GM_USER.id,
        name: DEMO_GM_USER.name,
        email: DEMO_GM_USER.email,
        role: 'gm',
        joinedAt: now,
      },
      {
        userId: DEMO_PLAYER_USER.id,
        name: DEMO_PLAYER_USER.name,
        email: DEMO_PLAYER_USER.email,
        role: 'player',
        joinedAt: now,
      },
    ],
    sessions: [
      {
        id: DEMO_DEFAULT_SESSION_ID,
        campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
        title: 'A Fortaleza Perdida',
        sceneTitle: 'A Fortaleza Perdida',
        sceneDescription:
          'Tochas flamejam nas paredes de pedra enquanto o Minotauro Guardião e os goblins avançam pelo salão das runas.',
        gmNotes:
          '• A sala secreta fica atrás da estante.\n• Drakar possui um amuleto de proteção.\n• Recompensa: Relíquia de Valdren.\n• Próxima sessão: A cripta inferior.',
        status: 'active',
        allowPlayerMovement: true,
        gridVisible: true,
        gridSizePx: 48,
        createdBy: DEMO_GM_USER.id,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };

  return {
    campaigns: [defaultCampaign],
    charactersByCampaign: {
      [DEMO_DEFAULT_CAMPAIGN_ID]: heroes,
    },
    mapsBySession: {
      [DEMO_DEFAULT_SESSION_ID]: initialMap,
    },
    messagesBySession: {
      [DEMO_DEFAULT_SESSION_ID]: [
        {
          id: 'demo-msg-1',
          sessionId: DEMO_DEFAULT_SESSION_ID,
          senderId: DEMO_GM_USER.id,
          senderName: 'Mestre',
          senderRole: 'gm',
          content: 'Os goblins avançam pela porta norte!',
          createdAt: now,
        },
        {
          id: 'demo-msg-2',
          sessionId: DEMO_DEFAULT_SESSION_ID,
          senderId: 'demo-player-paladin',
          senderName: 'Paladino',
          senderRole: 'player',
          content: 'Ativando Bênção no grupo!',
          createdAt: now,
        },
        {
          id: 'demo-msg-3',
          sessionId: DEMO_DEFAULT_SESSION_ID,
          senderId: DEMO_PLAYER_USER.id,
          senderName: 'Guerreiro',
          senderRole: 'player',
          content: 'Mantenho a linha de frente com espada e escudo!',
          createdAt: now,
        },
      ],
    },
    eventsBySession: {
      [DEMO_DEFAULT_SESSION_ID]: [
        {
          id: 'demo-ev-1',
          sessionId: DEMO_DEFAULT_SESSION_ID,
          actorName: 'Mestre',
          actorRole: 'gm',
          category: 'combat',
          summary: 'Iniciou o encontro tático na Fortaleza Perdida.',
          gmOnly: false,
          createdAt: now,
        },
      ],
    },
    rollsBySession: {
      [DEMO_DEFAULT_SESSION_ID]: [
        {
          id: 'demo-roll-1',
          sessionId: DEMO_DEFAULT_SESSION_ID,
          rollerId: DEMO_PLAYER_USER.id,
          rollerName: 'Guerreiro',
          rollerRole: 'player',
          die: 'd20',
          count: 1,
          modifier: 6,
          individualResults: [13],
          total: 19,
          label: 'Espada Longa (Ataque)',
          isSecretGmRoll: false,
          rolledAt: now,
        },
      ],
    },
    participantsBySession: {
      [DEMO_DEFAULT_SESSION_ID]: [
        { userId: DEMO_GM_USER.id, name: DEMO_GM_USER.name, role: 'gm', connectedAt: now },
        { userId: DEMO_PLAYER_USER.id, name: DEMO_PLAYER_USER.name, role: 'player', connectedAt: now },
      ],
    },
  };
}
