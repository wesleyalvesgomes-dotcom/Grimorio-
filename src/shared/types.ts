/**
 * Modelos de domínio compartilhados da plataforma Grimório VTT.
 * Projetados para suportar múltiplos sistemas de regras de forma agnóstica,
 * editor tático de mapas com névoa de guerra e expansão incremental.
 */

import type {
  CampaignDnd5eRules,
  Dnd5eCharacterState,
  EquipmentCategory,
} from '../rules/dnd5e2024/types';

export type CampaignRole = 'gm' | 'player';

export type RuleSystemId = 'dnd5e' | 'gurps' | 'vtm5' | 'd20generic';

export type SessionStatus = 'active' | 'paused' | 'ended';

export interface User {
  id: string;
  name: string;
  email: string;
  role?: CampaignRole;
  createdAt: string;
}

export interface CampaignMember {
  userId: string;
  name: string;
  email: string;
  role: CampaignRole;
  joinedAt: string;
}

export interface Campaign {
  id: string;
  title: string;
  description: string;
  systemId: RuleSystemId;
  gmId: string;
  gmName: string;
  inviteCode: string;
  role: CampaignRole;
  memberCount: number;
  activeSessionCount: number;
  /** Regras de criação e progressão controladas pelo Mestre (D&D 2024 · SRD 5.2.1) */
  rules?: CampaignDnd5eRules;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignDetailData extends Campaign {
  members: CampaignMember[];
  sessions: SessionRoom[];
}

export interface SessionRoom {
  id: string;
  campaignId: string;
  title: string;
  sceneTitle: string;
  sceneDescription: string;
  /** Notas exclusivas do Mestre — nunca enviadas para clientes com papel 'player'. */
  gmNotes?: string;
  status: SessionStatus;
  allowPlayerMovement: boolean;
  gridVisible: boolean;
  gridSizePx: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CharacterAttribute {
  key: string;
  label: string;
  shortLabel: string;
  value: number;
}

export interface CharacterResource {
  key: string;
  label: string;
  current: number;
  max: number;
}

export interface CharacterSkill {
  id: string;
  name: string;
  attributeKey: string;
  rank: number;
  proficient: boolean;
}

export interface InventoryItem {
  id: string;
  itemId?: string;
  category?: EquipmentCategory;
  name: string;
  quantity: number;
  weight?: string;
  weightLb?: number;
  equipped?: boolean;
  attuned?: boolean;
  notes?: string;
}

export interface CharacterSheetData {
  concept: string;
  levelOrRank: string;
  attributes: CharacterAttribute[];
  resources: CharacterResource[];
  skills: CharacterSkill[];
  inventory: InventoryItem[];
  biography: string;
  /** Foto personalizada do personagem (Data URL comprimida ou ativo local) persistida na ficha. */
  avatarUrl?: string;
  /** Indica que o jogador enviou uma foto própria; impede sobrescrita automática ao mudar raça/classe. */
  avatarIsCustom?: boolean;
  /** Campo livre para extensões específicas de cada sistema (ex: Clã em Vampiro, Vantagens em GURPS). */
  systemMetadata: Record<string, string>;
  /** Estado estruturado oficial D&D 5ª Edição (Revisão 2024 · SRD 5.2.1). */
  dnd5e?: Dnd5eCharacterState;
}

export interface Character {
  id: string;
  campaignId: string;
  ownerUserId: string;
  ownerName: string;
  name: string;
  isNpc: boolean;
  sheet: CharacterSheetData;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  senderId: string;
  senderName: string;
  senderRole: CampaignRole;
  content: string;
  createdAt: string;
}

export interface RoomParticipant {
  userId: string;
  name: string;
  role: CampaignRole;
  connectedAt: string;
}

/* -------------------------------------------------------------------------- */
/* Etapa 2 — Editor de Mapas Interativo, Tokens, Névoa de Guerra & Eventos    */
/* -------------------------------------------------------------------------- */

export type MapElementType =
  | 'room'
  | 'corridor'
  | 'wall'
  | 'obstacle'
  | 'door'
  | 'freeArea'
  | 'trap';

export type MapToolId =
  | 'select'
  | 'pan'
  | 'room'
  | 'corridor'
  | 'wall'
  | 'obstacle'
  | 'door'
  | 'freeArea'
  | 'trap'
  | 'token'
  | 'fogReveal'
  | 'fogHide';

export interface MapPoint {
  x: number;
  y: number;
}

export interface MapElement {
  id: string;
  type: MapElementType;
  /** Coordenadas para sala, corredor, obstáculo e armadilha */
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  /** Coordenadas para paredes e portas */
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  /** Polígono livre para áreas irregulares */
  points?: MapPoint[];
  /** Estado específico de portas */
  doorOpen?: boolean;
  label?: string;
  color?: string;
  /** Elementos ocultos nunca são enviados ao cliente do jogador */
  hiddenFromPlayers?: boolean;
  /** Notas exclusivas do Mestre — removidas antes de enviar ao jogador */
  gmNote?: string;
}

export type MapTokenKind = 'pc' | 'npc' | 'monster' | 'marker';

export type MiniatureArchetype =
  | 'warrior'
  | 'mage'
  | 'rogue'
  | 'archer'
  | 'paladin'
  | 'boss'
  | 'goblin'
  | 'necromancer'
  | 'captain'
  | 'npc'
  | 'marker';

export interface MapToken {
  id: string;
  name: string;
  kind: MapTokenKind;
  archetype?: MiniatureArchetype;
  characterId?: string;
  ownerUserId?: string;
  ownerName?: string;
  color: string;
  avatarUrl?: string;
  x: number;
  y: number;
  /** Orientação da miniatura 3D em radianos (voltada para o adversário em combate) */
  facingAngle?: number;
  /** Tamanho em células da grade (1 = médio, 2 = grande, 3 = enorme) */
  sizeCells: number;
  /** Condições ativas na miniatura (ex.: Abençoado, Envenenado, Defendendo) */
  conditions?: string[];
  /** Valor de iniciativa no combate atual */
  initiative?: number;
  /** URL de asset individual gerado por IA na Biblioteca do Grimório */
  customImageUrl?: string;
  /** Proporção largura/altura do PNG recortado para preservar silhueta sem distorção */
  customImageAspect?: number;
  /** Direção natural da arte (+1 direita, -1 esquerda) */
  customNativeFacing?: 1 | -1;
  /** Indica objeto de cenário (prop) sem anel tático de combate */
  isProp?: boolean;
  /** Pontos de vida sincronizados na miniatura (útil para monstros e heróis) */
  hpCurrent?: number;
  hpMax?: number;
  /** Classe de Armadura usada para resolução real de ataques */
  armorClass?: number;
  /** Indica miniatura derrotada (0 PV) — permanece caída no tabuleiro até ser curada */
  defeated?: boolean;
  /** Controle explícito do Mestre sobre visibilidade aos jogadores */
  visibleToPlayers: boolean;
  /** Nota privada do Mestre — removida antes de enviar ao jogador */
  gmNote?: string;
}

export type CombatActionKind =
  | 'sword_attack'
  | 'spell_cast'
  | 'shield_defend'
  | 'monster_attack'
  | 'damage_reaction';

export type CombatAnimationType =
  | 'sword_attack'
  | 'spell_cast'
  | 'shield_defend'
  | 'take_damage'
  | 'monster_attack'
  | 'defeated';

export type CombatOutcome =
  | 'hit'
  | 'miss'
  | 'blocked'
  | 'defend'
  | 'defeated'
  | 'damage';

export type CombatWeaponStyle =
  | 'sword'
  | 'dual_daggers'
  | 'axe'
  | 'spear'
  | 'magic'
  | 'shield';

export interface CombatActionPayload {
  attackerTokenId: string;
  targetTokenId?: string;
  actionType: CombatActionKind;
  /** Estilo de arma equipado na ficha para selecionar o movimento específico de ataque/defesa */
  weaponStyle?: CombatWeaponStyle;
  attackBonus?: number;
  damageDiceCount?: number;
  damageDieSides?: number;
  damageBonus?: number;
  /** Dano direto aplicado pelo Mestre (usado apenas em damage_reaction) */
  forcedDamage?: number;
  label?: string;
  vfxColor?: string;
}

export interface CombatActionEvent {
  id: string;
  sessionId: string;
  createdAt: string;
  attackerTokenId: string;
  attackerName: string;
  attackerAnimation: CombatAnimationType;
  /** Estilo de arma sincronizado (espada, duas adagas, machado, lança, magia ou escudo) */
  weaponStyle?: CombatWeaponStyle;
  targetTokenId?: string;
  targetName?: string;
  targetAnimation?: 'take_damage' | 'shield_defend' | 'defeated';
  outcome: CombatOutcome;
  attackRoll?: number;
  attackTotal?: number;
  targetAc?: number;
  damage?: number;
  targetHpAfter?: number;
  targetHpMax?: number;
  label: string;
  vfxColor?: string;
  gmOnly?: boolean;
}

export interface FogRevealZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MapState {
  width: number;
  height: number;
  backgroundImageUrl: string | null;
  backgroundOpacity: number;
  gridVisible: boolean;
  gridSizePx: number;
  snapToGrid: boolean;
  fogOfWarEnabled: boolean;
  revealedZones: FogRevealZone[];
  elements: MapElement[];
  tokens: MapToken[];
  /** Rodada atual de combate na mesa */
  combatRound?: number;
  /** ID do token com o turno ativo na ordem de iniciativa */
  activeTurnTokenId?: string | null;
  /** Última ação de combate resolvida e sincronizada para reproduzir animação 3D em todos os clientes */
  lastCombatAction?: CombatActionEvent | null;
  updatedAt: string;
}

export type SessionEventCategory = 'map' | 'token' | 'fog' | 'scene' | 'combat' | 'dice';

export interface SessionEventRecord {
  id: string;
  sessionId: string;
  actorName: string;
  actorRole: CampaignRole;
  category: SessionEventCategory;
  summary: string;
  /** Eventos secretos do Mestre não são enviados aos jogadores */
  gmOnly: boolean;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Sistema de Dados Virtuais (Processados no Servidor) & IA Futura            */
/* -------------------------------------------------------------------------- */

export type DieType = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20';

/** Registro imutável de rolagem processada no servidor. */
export interface DiceRollRecord {
  id: string;
  sessionId: string;
  rollerId: string;
  rollerName: string;
  rollerRole: CampaignRole;
  die: DieType;
  count: number;
  modifier: number;
  individualResults: number[];
  total: number;
  label?: string;
  isSecretGmRoll: boolean;
  rolledAt: string;
}

/** Interface desacoplada para futura integração de geração de mapas por IA. */
export interface AiMapGeneratorAdapter {
  readonly providerId: string;
  generateMapBlueprint(params: {
    prompt: string;
    theme: string;
    gridColumns: number;
    gridRows: number;
  }): Promise<{
    imageUrl: string;
    suggestedObstacles: Array<{ x: number; y: number; width: number; height: number }>;
  }>;
}

/* -------------------------------------------------------------------------- */
/* Biblioteca do Grimório — Geração Visual Individual por IA (Mark of Deep)   */
/* -------------------------------------------------------------------------- */

export type GrimoireAssetCategory =
  | 'map'
  | 'character'
  | 'monster'
  | 'dragon'
  | 'boss'
  | 'npc'
  | 'prop';

export type GrimoireAssetStatus = 'pending' | 'completed';

export type GrimoireAiModelId =
  | 'gemini-3.1-flash-lite-image'
  | 'gemini-nano-banana-2.1';

export interface GrimoireLibraryAsset {
  id: string;
  name: string;
  category: GrimoireAssetCategory;
  description: string;
  promptDetail: string;
  artDirection: string;
  /** Somente 'completed' pode ser tratado como recurso finalizado do Grimório */
  status: GrimoireAssetStatus;
  generatedByAi: boolean;
  aiModel: string | null;
  /** Caminho público individual (/library-assets/...) quando concluído */
  fileUrl: string | null;
  aspectRatio: string;
  width: number | null;
  height: number | null;
  recommendedSizeCells: number;
  nativeFacing: 1 | -1;
  transparentBackground: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GrimoireBatchItemResult {
  assetId: string;
  name: string;
  ok: boolean;
  asset?: GrimoireLibraryAsset;
  error?: string;
}
