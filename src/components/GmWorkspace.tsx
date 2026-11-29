import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  BookOpen,
  Check,
  Copy,
  Crown,
  Dices,
  DoorOpen,
  Eye,
  EyeOff,
  Grid3X3,
  Hand,
  Heart,
  Hourglass,
  ImagePlus,
  Lock,
  LogOut,
  Map as MapIcon,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreVertical,
  MousePointer2,
  Pencil,
  Plus,
  Send,
  Settings,
  ShieldAlert,
  Skull,
  Sparkles,
  Square,
  Swords,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import campaignBannerCitadel from '../assets/images/campaign_banner_citadel_1795803441568.jpg';
import { api } from '../services/api';
import { isSafeImageUrl } from '../shared/mapUtils';
import { getRuleSystem } from '../systems';
import { CharacterPortrait } from './CharacterPortrait';
import { CharacterSheetEditor } from './CharacterSheetEditor';
import {
  DEFAULT_CAMPAIGN_DND5E_RULES,
  SRD_521_ATTRIBUTION_TEXT,
  type AbilityGenerationMethod,
  type CampaignDnd5eRules,
  type HpGainMode,
  type ProgressionMode,
} from '../rules/dnd5e2024';
import { Dnd5eCharacterCreatorModal } from './Dnd5eCharacterCreatorModal';
import { Dice3DOverlay } from './Dice3DOverlay';
import { DiceHistoryPanel } from './DiceHistoryPanel';
import { DiceRollerBar } from './DiceRollerBar';
import { GrimoireLibraryPanel } from './GrimoireLibraryPanel';
import { SessionEventLog } from './SessionEventLog';
import { TacticalMap3D } from './TacticalMap3D';
import { TokenModal } from './TokenModal';
import {
  findBestCombatTarget,
  isTokenDefeated,
  resolveEquippedWeaponStyle,
} from '../shared/combatUtils';
import type {
  CampaignDetailData,
  CampaignRole,
  Character,
  CharacterSheetData,
  ChatMessage,
  CombatActionEvent,
  CombatActionPayload,
  DiceRollRecord,
  DieType,
  GrimoireAssetCategory,
  GrimoireLibraryAsset,
  MapState,
  MapToken,
  MapToolId,
  RoomParticipant,
  SessionEventCategory,
  SessionEventRecord,
  SessionRoom,
  SessionStatus,
  User,
} from '../shared/types';

export interface GmWorkspaceProps {
  user: User;
  campaign: CampaignDetailData;
  session: SessionRoom;
  mapState: MapState;
  events: SessionEventRecord[];
  participants: RoomParticipant[];
  characters: Character[];
  messages: ChatMessage[];
  diceRolls: DiceRollRecord[];
  activeRollAnimation?: DiceRollRecord | null;
  onDismissRollAnimation?: () => void;
  activeCombatAction?: CombatActionEvent | null;
  onCombatAction?: (payload: CombatActionPayload) => Promise<CombatActionEvent | null>;
  socketConnected: boolean;
  isDemoMode?: boolean;
  onSwitchRole?: (nextRole: CampaignRole) => void;
  onLeaveRoom: () => void;
  onLogout: () => void;
  onUpdateSession: (
    patch: Partial<{
      sceneTitle: string;
      sceneDescription: string;
      gmNotes: string;
      status: SessionStatus;
      allowPlayerMovement: boolean;
      gridVisible: boolean;
      gridSizePx: number;
    }>
  ) => Promise<void>;
  onCommitMap: (
    nextMap: MapState,
    meta?: { eventSummary?: string; eventCategory?: SessionEventCategory; gmOnly?: boolean }
  ) => Promise<void>;
  onMoveToken: (tokenId: string, x: number, y: number, facingAngle?: number) => Promise<void>;
  onCreateCharacter: (
    name: string,
    isNpc: boolean,
    sheet?: CharacterSheetData
  ) => Promise<Character>;
  onSaveCharacter: (characterId: string, name: string, sheet: CharacterSheetData) => Promise<void>;
  onDeleteCharacter: (characterId: string) => Promise<void>;
  onUpdateCampaignRules?: (rules: CampaignDnd5eRules) => Promise<void>;
  onSendMessage: (content: string) => Promise<void>;
  onRollDice: (payload: {
    die: DieType;
    count: number;
    modifier: number;
    label?: string;
    isSecretGmRoll?: boolean;
  }) => Promise<void>;
}

type GmTopTab = 'mesa' | 'campanha' | 'personagens' | 'mapas' | 'recursos' | 'configuracoes';
type CenterSubTab = 'mapa' | 'narrativa' | 'cena' | 'combate';
type RightTopTab = 'npcs' | 'mapas' | 'anotacoes';

const PRESET_CONDITIONS = [
  'Abençoado',
  'Fúria',
  'Envenenado',
  'Atordoado',
  'Flanqueando',
  'Defendendo',
  'Caído',
];

function getChatSenderColor(name: string, role: CampaignRole): string {
  const lower = name.toLowerCase();
  if (role === 'gm' || lower.includes('mestre')) return 'text-[#38BDF8]';
  if (lower.includes('paladin')) return 'text-[#FACC15]';
  if (lower.includes('mag')) return 'text-[#60A5FA]';
  if (lower.includes('ladin')) return 'text-[#4ADE80]';
  if (lower.includes('guerreir')) return 'text-[#2DD4BF]';
  return 'text-[#C4B5FD]';
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function GmWorkspace({
  user,
  campaign,
  session,
  mapState,
  events,
  participants,
  characters,
  messages,
  diceRolls,
  activeRollAnimation = null,
  onDismissRollAnimation,
  activeCombatAction = null,
  onCombatAction,
  isDemoMode = false,
  onSwitchRole,
  onLeaveRoom,
  onLogout,
  onUpdateSession,
  onCommitMap,
  onMoveToken,
  onCreateCharacter,
  onSaveCharacter,
  onDeleteCharacter,
  onUpdateCampaignRules,
  onSendMessage,
  onRollDice,
}: GmWorkspaceProps) {
  const system = getRuleSystem(campaign.systemId);
  const effectiveRules: CampaignDnd5eRules = campaign.rules ?? DEFAULT_CAMPAIGN_DND5E_RULES;

  const [topTab, setTopTab] = useState<GmTopTab>('mesa');
  const [centerTab, setCenterTab] = useState<CenterSubTab>('mapa');
  const [rightTab, setRightTab] = useState<RightTopTab>('npcs');
  const [recursosSubTab, setRecursosSubTab] = useState<'biblioteca' | 'registros'>('biblioteca');
  const [libraryInitialCategory, setLibraryInitialCategory] = useState<
    GrimoireAssetCategory | 'all'
  >('all');

  const [activeTool, setActiveTool] = useState<MapToolId>('select');
  const [previewAsPlayer, setPreviewAsPlayer] = useState(false);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ tokenId: string; nonce: number } | null>(null);
  const [attackPulseTokenId, setAttackPulseTokenId] = useState<string | null>(null);

  const [tokenModalCoords, setTokenModalCoords] = useState<{ x: number; y: number } | null>(null);
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null);
  const [showDndCreator, setShowDndCreator] = useState(false);
  const [savingRules, setSavingRules] = useState(false);
  const [rulesSavedNotice, setRulesSavedNotice] = useState(false);
  const [activeModal, setActiveModal] = useState<
    'initiative' | 'conditions' | 'players' | null
  >(null);
  const [npcMenuId, setNpcMenuId] = useState<string | null>(null);

  const handlePatchCampaignRules = async (patch: Partial<CampaignDnd5eRules>) => {
    if (!onUpdateCampaignRules) return;
    setSavingRules(true);
    try {
      await onUpdateCampaignRules({ ...effectiveRules, ...patch });
      setRulesSavedNotice(true);
      window.setTimeout(() => setRulesSavedNotice(false), 1800);
    } finally {
      setSavingRules(false);
    }
  };

  const handleToggleAbilityMethod = (method: AbilityGenerationMethod) => {
    const current = effectiveRules.allowedAbilityMethods;
    const exists = current.includes(method);
    if (exists && current.length <= 1) return; // Mantém ao menos 1 método ativo
    const next = exists ? current.filter((m) => m !== method) : [...current, method];
    void handlePatchCampaignRules({ allowedAbilityMethods: next });
  };

  // Estados editáveis de narrativa / notas / chat
  const [sceneTitle, setSceneTitle] = useState(session.sceneTitle);
  const [sceneDescription, setSceneDescription] = useState(session.sceneDescription);
  const [gmNotes, setGmNotes] = useState(session.gmNotes ?? '');
  const [savingNotes, setSavingNotes] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [libraryCompletedAssets, setLibraryCompletedAssets] = useState<GrimoireLibraryAsset[]>([]);

  useEffect(() => {
    let active = true;
    void api.library
      .list()
      .then((res) => {
        if (!active) return;
        setLibraryCompletedAssets(
          res.assets.filter((a) => a.status === 'completed' && a.generatedByAi && Boolean(a.fileUrl))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [topTab]);

  const completedLibraryMaps = useMemo(
    () => libraryCompletedAssets.filter((a) => a.category === 'map'),
    [libraryCompletedAssets]
  );

  const completedLibraryCreatures = useMemo(
    () => libraryCompletedAssets.filter((a) => a.category !== 'map'),
    [libraryCompletedAssets]
  );

  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  const playerCharacters = useMemo(() => characters.filter((c) => !c.isNpc), [characters]);
  const npcCharacters = useMemo(() => characters.filter((c) => c.isNpc), [characters]);

  const sortedCombatTokens = useMemo(() => {
    return [...mapState.tokens]
      .filter((t) => t.kind !== 'marker')
      .sort((a, b) => (b.initiative ?? 10) - (a.initiative ?? 10));
  }, [mapState.tokens]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleSaveGmNotes = async () => {
    setSavingNotes(true);
    try {
      await onUpdateSession({ gmNotes });
    } finally {
      setSavingNotes(false);
    }
  };

  const handleSaveScene = async () => {
    await onUpdateSession({ sceneTitle, sceneDescription });
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = chatInput.trim();
    if (!content || sendingChat) return;
    setSendingChat(true);
    try {
      await onSendMessage(content);
      setChatInput('');
    } finally {
      setSendingChat(false);
    }
  };

  const handleRoll = async (payload: {
    die: DieType;
    count: number;
    modifier: number;
    label?: string;
    isSecretGmRoll?: boolean;
  }) => {
    setRolling(true);
    try {
      await onRollDice(payload);
    } finally {
      setRolling(false);
    }
  };

  // Avança turno / encerra rodada no controle de combate
  const handleEndRound = async () => {
    const nextRound = (mapState.combatRound ?? 1) + 1;
    const firstToken = sortedCombatTokens[0]?.id ?? null;
    await onCommitMap(
      {
        ...mapState,
        combatRound: nextRound,
        activeTurnTokenId: firstToken,
        updatedAt: new Date().toISOString(),
      },
      {
        eventSummary: `Encerrou a rodada e iniciou a Rodada ${nextRound}.`,
        eventCategory: 'combat',
      }
    );
    await onSendMessage(`⚔️ Rodada ${nextRound} iniciada!`);
  };

  const handleNextTurn = async () => {
    if (sortedCombatTokens.length === 0) return;
    const idx = sortedCombatTokens.findIndex((t) => t.id === mapState.activeTurnTokenId);
    const nextIdx = (idx + 1) % sortedCombatTokens.length;
    const wrapped = nextIdx === 0;
    const nextTok = sortedCombatTokens[nextIdx];
    const nextRound = wrapped ? (mapState.combatRound ?? 1) + 1 : (mapState.combatRound ?? 1);
    await onCommitMap(
      {
        ...mapState,
        combatRound: nextRound,
        activeTurnTokenId: nextTok.id,
        updatedAt: new Date().toISOString(),
      },
      {
        eventSummary: `Turno passado para ${nextTok.name} (Rodada ${nextRound}).`,
        eventCategory: 'combat',
      }
    );
    setSelectedTokenId(nextTok.id);
    setFocusRequest({ tokenId: nextTok.id, nonce: Date.now() });
  };

  const handleRollAllInitiative = async () => {
    const nextTokens = mapState.tokens.map((t) => {
      if (t.kind === 'marker') return t;
      const roll = Math.floor(Math.random() * 20) + 1;
      return { ...t, initiative: roll };
    });
    const ordered = [...nextTokens]
      .filter((t) => t.kind !== 'marker')
      .sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0));
    await onCommitMap(
      {
        ...mapState,
        tokens: nextTokens,
        combatRound: 1,
        activeTurnTokenId: ordered[0]?.id ?? null,
        updatedAt: new Date().toISOString(),
      },
      { eventSummary: 'Rolou iniciativa para todos os combatentes.', eventCategory: 'combat' }
    );
  };

  const handleToggleCondition = async (tokenId: string, cond: string) => {
    const nextTokens = mapState.tokens.map((t) => {
      if (t.id !== tokenId) return t;
      const list = t.conditions ?? [];
      const next = list.includes(cond) ? list.filter((c) => c !== cond) : [...list, cond];
      return { ...t, conditions: next };
    });
    await onCommitMap(
      { ...mapState, tokens: nextTokens, updatedAt: new Date().toISOString() },
      { eventSummary: `Atualizou condição "${cond}" na mesa.`, eventCategory: 'combat' }
    );
  };

  const handleAdjustCharacterHp = async (char: Character, delta: number) => {
    const linkedToken = mapState.tokens.find(
      (t) =>
        (t.characterId && t.characterId === char.id) ||
        t.name.toLowerCase() === char.name.toLowerCase()
    );

    if (delta < 0 && linkedToken && onCombatAction) {
      await onCombatAction({
        attackerTokenId: linkedToken.id,
        actionType: 'damage_reaction',
        forcedDamage: Math.abs(delta),
        label: `Dano em ${char.name}`,
      });
      return;
    }

    const nextResources = char.sheet.resources.map((r) =>
      r.key === 'hp'
        ? { ...r, current: Math.max(0, Math.min(r.max, r.current + delta)) }
        : r
    );
    await onSaveCharacter(char.id, char.name, { ...char.sheet, resources: nextResources });

    // Se o personagem foi curado acima de 0 PV, remove estado Derrotado da miniatura no tabuleiro
    const updatedHp = nextResources.find((r) => r.key === 'hp');
    if (linkedToken && updatedHp) {
      const stillDefeated = updatedHp.current <= 0;
      const nextTokens = mapState.tokens.map((t) => {
        if (t.id !== linkedToken.id) return t;
        const nextConds = stillDefeated
          ? t.conditions
          : (t.conditions ?? []).filter((c) => c !== 'Derrotado');
        return {
          ...t,
          hpCurrent: updatedHp.current,
          hpMax: updatedHp.max,
          defeated: stillDefeated,
          conditions: nextConds,
        };
      });
      await onCommitMap({
        ...mapState,
        tokens: nextTokens,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleCreateTokenFromModal = async (draft: Omit<MapToken, 'id'>) => {
    const created: MapToken = {
      ...draft,
      id: `tok-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    await onCommitMap(
      {
        ...mapState,
        tokens: [...mapState.tokens, created],
        updatedAt: new Date().toISOString(),
      },
      {
        eventSummary: `Posicionou a miniatura 3D "${created.name}" no tabuleiro.`,
        eventCategory: 'token',
        gmOnly: !created.visibleToPlayers,
      }
    );
    setSelectedTokenId(created.id);
    setActiveTool('select');
  };

  const handleQuickSpawnNpc = async (npc: Character) => {
    const lower = npc.name.toLowerCase();
    const archetype = lower.includes('drakar') || lower.includes('necromant')
      ? 'necromancer'
      : lower.includes('goblin')
        ? 'goblin'
        : lower.includes('roderic') || lower.includes('capit')
          ? 'captain'
          : 'boss';
    const isAlly = lower.includes('roderic') || lower.includes('capit');
    const created: MapToken = {
      id: `tok-${Date.now()}`,
      name: npc.name,
      kind: isAlly ? 'npc' : 'monster',
      archetype,
      characterId: npc.id,
      ownerUserId: user.id,
      ownerName: user.name,
      color: isAlly ? '#EAB848' : '#EF4444',
      x: 480 + Math.floor(Math.random() * 96 - 48),
      y: 288 + Math.floor(Math.random() * 96 - 48),
      sizeCells: archetype === 'boss' ? 2 : 1,
      visibleToPlayers: true,
    };
    await onCommitMap(
      { ...mapState, tokens: [...mapState.tokens, created], updatedAt: new Date().toISOString() },
      { eventSummary: `Inseriu ${npc.name} no mapa tático.`, eventCategory: 'token' }
    );
    setSelectedTokenId(created.id);
    setFocusRequest({ tokenId: created.id, nonce: Date.now() });
    setNpcMenuId(null);
  };

  const handleToggleGrid = async () => {
    const next = !mapState.gridVisible;
    await onCommitMap({ ...mapState, gridVisible: next, updatedAt: new Date().toISOString() });
    await onUpdateSession({ gridVisible: next });
  };

  const handleRevealAllFog = async () => {
    await onCommitMap(
      {
        ...mapState,
        revealedZones: [{ id: `fog-all-${Date.now()}`, x: 0, y: 0, width: mapState.width, height: mapState.height }],
        updatedAt: new Date().toISOString(),
      },
      { eventSummary: 'Revelou todo o mapa aos jogadores.', eventCategory: 'fog' }
    );
  };

  const handleHideAllFog = async () => {
    await onCommitMap(
      { ...mapState, revealedZones: [], updatedAt: new Date().toISOString() },
      { eventSummary: 'Cobriu o mapa inteiro sob a névoa de guerra.', eventCategory: 'fog' }
    );
  };

  const handleBackgroundUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 4_000_000) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (isSafeImageUrl(dataUrl)) {
        void onCommitMap(
          { ...mapState, backgroundImageUrl: dataUrl, updatedAt: new Date().toISOString() },
          { eventSummary: 'Importou um novo cenário de fundo no mapa.', eventCategory: 'map' }
        );
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDeleteSelection = async () => {
    if (selectedTokenId) {
      const tok = mapState.tokens.find((t) => t.id === selectedTokenId);
      await onCommitMap(
        {
          ...mapState,
          tokens: mapState.tokens.filter((t) => t.id !== selectedTokenId),
          updatedAt: new Date().toISOString(),
        },
        { eventSummary: `Removeu ${tok?.name ?? 'miniatura'} do tabuleiro.`, eventCategory: 'token' }
      );
      setSelectedTokenId(null);
    } else if (selectedElementId) {
      await onCommitMap(
        {
          ...mapState,
          elements: mapState.elements.filter((el) => el.id !== selectedElementId),
          updatedAt: new Date().toISOString(),
        },
        { eventSummary: 'Removeu um elemento do mapa.', eventCategory: 'map' }
      );
      setSelectedElementId(null);
    }
  };

  const handleCopyInvite = () => {
    void navigator.clipboard?.writeText(campaign.inviteCode).catch(() => {});
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleApplyLibraryMap = async (asset: GrimoireLibraryAsset) => {
    if (!asset.fileUrl || !isSafeImageUrl(asset.fileUrl)) return;
    const nextMap: MapState = {
      ...mapState,
      backgroundImageUrl: asset.fileUrl,
      backgroundOpacity: 1,
      updatedAt: new Date().toISOString(),
    };
    setSceneTitle(asset.name);
    await onCommitMap(nextMap, {
      eventSummary: `Aplicou o cenário IA "${asset.name}" (Mark of the Deep) no tabuleiro 3D.`,
      eventCategory: 'map',
    });
    await onUpdateSession({ sceneTitle: asset.name });
    setTopTab('mesa');
    setCenterTab('mapa');
  };

  const handleSummonLibraryAsset = async (asset: GrimoireLibraryAsset) => {
    if (!asset.fileUrl || !isSafeImageUrl(asset.fileUrl)) return;

    const kind: MapToken['kind'] =
      asset.category === 'character'
        ? 'pc'
        : asset.category === 'npc'
          ? 'npc'
          : asset.category === 'prop'
            ? 'marker'
            : 'monster';

    const color =
      kind === 'monster'
        ? '#EF4444'
        : kind === 'pc'
          ? '#2DD4BF'
          : kind === 'npc'
            ? '#F4D58D'
            : '#A855F7';

    // Posiciona na área central da arena com pequeno deslocamento para evitar sobreposição exata
    const offsetIndex = mapState.tokens.length % 5;
    const baseX = Math.round(mapState.width * (kind === 'monster' ? 0.36 : 0.56)) + offsetIndex * 34;
    const baseY = Math.round(mapState.height * 0.48) + ((offsetIndex % 2 === 0 ? -1 : 1) * offsetIndex * 20);
    const clampedX = Math.max(80, Math.min(mapState.width - 80, baseX));
    const clampedY = Math.max(80, Math.min(mapState.height - 80, baseY));

    const aspect =
      asset.width && asset.height && asset.height > 0 ? asset.width / asset.height : 1;

    const newToken: MapToken = {
      id: `lib-${asset.id}-${Date.now().toString(36)}`,
      name: asset.name,
      kind,
      archetype: asset.category === 'boss' || asset.category === 'dragon' ? 'boss' : undefined,
      color,
      x: clampedX,
      y: clampedY,
      sizeCells: asset.recommendedSizeCells || 1,
      customImageUrl: asset.fileUrl,
      customImageAspect: Number(aspect.toFixed(4)),
      customNativeFacing: asset.nativeFacing,
      isProp: asset.category === 'prop',
      initiative: kind === 'marker' ? undefined : 14,
      visibleToPlayers: true,
    };

    const nextMap: MapState = {
      ...mapState,
      tokens: [...mapState.tokens, newToken],
      updatedAt: new Date().toISOString(),
    };

    await onCommitMap(nextMap, {
      eventSummary: `Invocou "${asset.name}" da Biblioteca do Grimório no tabuleiro 3D.`,
      eventCategory: 'token',
    });
    setSelectedTokenId(newToken.id);
    setFocusRequest({ tokenId: newToken.id, nonce: Date.now() });
    setTopTab('mesa');
    setCenterTab('mapa');
  };

  const topNavItems: Array<{ id: GmTopTab; label: string; icon: React.ReactNode }> = [
    { id: 'mesa', label: 'Mesa', icon: <Dices className="w-5 h-5" /> },
    { id: 'campanha', label: 'Campanha', icon: <BookOpen className="w-5 h-5" /> },
    { id: 'personagens', label: 'Personagens', icon: <Users className="w-5 h-5" /> },
    { id: 'mapas', label: 'Mapas', icon: <MapIcon className="w-5 h-5" /> },
    { id: 'recursos', label: 'Recursos', icon: <Archive className="w-5 h-5" /> },
    { id: 'configuracoes', label: 'Configurações', icon: <Settings className="w-5 h-5" /> },
  ];

  const toolbarButtons: Array<{
    id: MapToolId | 'gridToggle' | 'deleteSelected';
    title: string;
    icon: React.ReactNode;
    active?: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'select',
      title: 'Selecionar e mover miniaturas',
      icon: <MousePointer2 className="w-4 h-4" />,
      active: activeTool === 'select',
      onClick: () => setActiveTool('select'),
    },
    {
      id: 'pan',
      title: 'Mover câmera do tabuleiro',
      icon: <Hand className="w-4 h-4" />,
      active: activeTool === 'pan',
      onClick: () => setActiveTool('pan'),
    },
    {
      id: 'wall',
      title: 'Desenhar parede de pedra',
      icon: <Pencil className="w-4 h-4" />,
      active: activeTool === 'wall',
      onClick: () => setActiveTool('wall'),
    },
    {
      id: 'gridToggle',
      title: mapState.gridVisible ? 'Ocultar grade tática' : 'Mostrar grade tática',
      icon: <Grid3X3 className="w-4 h-4" />,
      active: mapState.gridVisible,
      onClick: () => void handleToggleGrid(),
    },
    {
      id: 'room',
      title: 'Criar sala retangular',
      icon: <Square className="w-4 h-4" />,
      active: activeTool === 'room',
      onClick: () => setActiveTool('room'),
    },
    {
      id: 'door',
      title: 'Adicionar porta interativa',
      icon: <DoorOpen className="w-4 h-4" />,
      active: activeTool === 'door',
      onClick: () => setActiveTool('door'),
    },
    {
      id: 'token',
      title: 'Posicionar nova miniatura 3D',
      icon: <UserPlus className="w-4 h-4" />,
      active: activeTool === 'token',
      onClick: () => setActiveTool('token'),
    },
    {
      id: 'obstacle',
      title: 'Adicionar obstáculo / pilar (Shift: armadilha)',
      icon: <ShieldAlert className="w-4 h-4" />,
      active: activeTool === 'obstacle' || activeTool === 'trap',
      onClick: () => setActiveTool(activeTool === 'obstacle' ? 'trap' : 'obstacle'),
    },
    {
      id: 'fogReveal',
      title: 'Revelar / Ocultar Névoa de Guerra (clique alterna)',
      icon: activeTool === 'fogHide' ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />,
      active: activeTool === 'fogReveal' || activeTool === 'fogHide',
      onClick: () => setActiveTool(activeTool === 'fogReveal' ? 'fogHide' : 'fogReveal'),
    },
    {
      id: 'deleteSelected',
      title: 'Excluir miniatura ou elemento selecionado',
      icon: <Trash2 className="w-4 h-4" />,
      onClick: () => void handleDeleteSelection(),
    },
  ];

  return (
    <div className="min-h-[100dvh] xl:h-[100dvh] xl:max-h-[100dvh] w-full max-w-[100vw] xl:overflow-hidden bg-[#08070F] text-[#EAE4F4] flex flex-col">
      {/* =================================================================== */}
      {/* BARRA SUPERIOR DO MESTRE (idêntica à Referência 1)                  */}
      {/* =================================================================== */}
      <header className="shrink-0 sticky top-0 z-30 bg-[#0D0A18]/96 border-b border-[#D4A84A]/55 shadow-[0_6px_28px_rgba(0,0,0,0.65)]">
        <div className="max-w-[1920px] mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-3">
          {/* Logo Grimório VTT */}
          <button
            type="button"
            onClick={onLeaveRoom}
            title="Voltar para a Campanha"
            className="flex items-center gap-2 text-left shrink-0 group cursor-pointer"
          >
            <div className="w-9 h-9 rounded-lg bg-gradient-to-b from-[#2A1C12] to-[#130D1E] border border-[#D4A84A]/70 flex items-center justify-center shadow-[0_0_16px_rgba(234,179,8,0.28)]">
              <BookOpen className="w-5 h-5 text-[#F5CB69]" />
            </div>
            <div className="leading-tight">
              <div className="font-display text-base font-bold tracking-wide text-[#F4D58D] group-hover:text-[#FFF1C2] transition-colors">
                Grimório VTT
              </div>
              <div className="text-[10px] text-[#C8B98E] tracking-wider">Mesa Virtual RPG</div>
            </div>
          </button>

          {/* Navegação Central (6 abas) */}
          <nav
            aria-label="Navegação do Mestre"
            className="hidden md:flex items-center gap-1 lg:gap-1.5"
          >
            {topNavItems.map((item) => {
              const active = topTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTopTab(item.id)}
                  className={`px-3 lg:px-3.5 py-1 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-all cursor-pointer ${
                    active
                      ? 'vtt-purple-tab text-white'
                      : 'text-[#D6CEE8] hover:text-[#F4D58D] hover:bg-[#19132B]'
                  }`}
                >
                  <span className={active ? 'text-white' : 'text-[#E6BE68]'}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Identificação do Mestre + Controles Rápidos */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#2A194B] to-[#1D1336] border border-[#A855F7]/65 shadow-[0_0_14px_rgba(147,51,234,0.35)]">
              <Crown className="w-4 h-4 text-[#F5CB69]" />
              <span className="text-xs sm:text-sm font-semibold text-[#F6F1E6] whitespace-nowrap">
                Mestre: {user.name}
              </span>
              <span className="w-2 h-2 rounded-full bg-[#4ADE80]" aria-hidden="true" />
            </div>

            {isDemoMode && onSwitchRole && (
              <button
                type="button"
                onClick={() => onSwitchRole('player')}
                title="Alternar para Interface do Jogador"
                className="px-2.5 py-1.5 rounded-lg bg-[#18132A] border border-[#3E3261] text-[11px] font-semibold text-[#F4D58D] hover:border-[#D4A84A] flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#C084FC]" />
                <span className="hidden sm:inline">Jogador</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
              aria-label="Tela cheia"
              className="w-9 h-9 rounded-lg bg-[#151024] border border-[#3A2E56] flex items-center justify-center text-[#E6BE68] hover:border-[#D4A84A] cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onLogout}
              title={isDemoMode ? 'Voltar à Tela Inicial' : 'Sair'}
              aria-label="Sair"
              className="w-9 h-9 rounded-lg bg-[#151024] border border-[#3A2E56] flex items-center justify-center text-[#D8D1E2] hover:text-[#FCA5A5] hover:border-[#7F1D1D] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* =================================================================== */}
      {/* ABA PRINCIPAL: MESA (Composição exata da Referência 1)              */}
      {/* =================================================================== */}
      {topTab === 'mesa' && (
        <div className="flex-1 min-h-0 max-w-[1920px] w-full mx-auto p-2 grid grid-cols-1 xl:grid-cols-[clamp(224px,16.8vw,258px)_minmax(0,1fr)_clamp(270px,20.4vw,308px)] gap-2.5 xl:overflow-hidden">
          {/* ---------------- PAINEL ESQUERDO ---------------- */}
          <aside className="flex flex-col gap-2.5 min-w-0 min-h-0 xl:h-full">
            {/* Card MESA DA CAMPANHA + Jogadores */}
            <section className="vtt-gold-panel rounded-xl p-3 flex flex-col gap-2.5 flex-1 min-h-0 overflow-hidden">
              <div className="font-display text-xs font-bold tracking-[0.14em] text-[#F4D58D] uppercase border-b border-[#2D2446] pb-1.5 shrink-0">
                MESA DA CAMPANHA
              </div>

              {/* Miniatura da Campanha */}
              <div className="flex items-center gap-2.5 shrink-0">
                <img
                  src={campaignBannerCitadel}
                  alt={campaign.title}
                  className="w-12 h-10 rounded-lg object-cover border border-[#D4A84A]/65 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#FAF6EE] truncate">{campaign.title}</div>
                  <div className="flex items-center gap-1.5 text-xs text-[#C7BED8] mt-0.5">
                    <span className="w-2 h-2 rounded-full bg-[#4ADE80] shrink-0" />
                    <span>Sessão ao vivo</span>
                  </div>
                </div>
              </div>

              {/* Lista de Jogadores */}
              <div className="pt-1.5 border-t border-[#282040] flex-1 min-h-0 flex flex-col">
                <div className="flex items-center justify-between mb-1.5 shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4D58D]">
                    <Users className="w-3.5 h-3.5" />
                    <span>Jogadores ({playerCharacters.length})</span>
                  </div>
                  <span className="text-[10px] text-[#9E93B8]">Rodada {mapState.combatRound ?? 1}</span>
                </div>

                <div className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pr-0.5">
                  {playerCharacters.map((char) => {
                    const hp = char.sheet.resources.find((r) => r.key === 'hp') ?? {
                      current: 100,
                      max: 100,
                    };
                    const pct = hp.max > 0 ? Math.round((hp.current / hp.max) * 100) : 0;
                    const linkedToken = mapState.tokens.find(
                      (t) =>
                        t.characterId === char.id ||
                        t.name.toLowerCase() === char.name.toLowerCase()
                    );
                    const isSelected = linkedToken && selectedTokenId === linkedToken.id;

                    return (
                      <div
                        key={char.id}
                        onClick={() => {
                          if (linkedToken) {
                            setSelectedTokenId(linkedToken.id);
                            setFocusRequest({ tokenId: linkedToken.id, nonce: Date.now() });
                          }
                        }}
                        className={`group flex items-center gap-2.5 p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#241B3D] border-[#A855F7]/75'
                            : 'bg-[#120E20]/70 border-transparent hover:border-[#3A2E5C]'
                        }`}
                      >
                        <CharacterPortrait name={char.name} sheet={char.sheet} size="sm" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-[#F8F4EC] truncate">
                              {char.name}
                            </span>
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                title="Aplicar -5 PV"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleAdjustCharacterHp(char, -5);
                                }}
                                className="w-4 h-4 rounded bg-[#3B1723] text-[10px] text-[#FCA5A5] hover:bg-[#581C2E] flex items-center justify-center cursor-pointer"
                              >
                                -
                              </button>
                              <button
                                type="button"
                                title="Curar +5 PV"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleAdjustCharacterHp(char, 5);
                                }}
                                className="w-4 h-4 rounded bg-[#143625] text-[10px] text-[#86EFAC] hover:bg-[#1C4D35] flex items-center justify-center cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>
                          <div className="text-[11px] text-[#C8BED8] tabular-nums">
                            {hp.current} / {hp.max} PV
                          </div>
                          <div className="mt-1 h-1.5 w-full rounded-full bg-[#241E38] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                pct > 50
                                  ? 'bg-[#4ADE80]'
                                  : pct > 25
                                    ? 'bg-[#FACC15]'
                                    : 'bg-[#EF4444]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Card Controles da Mesa */}
            <section className="vtt-gold-panel rounded-xl p-3 flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F4D58D] pb-1 border-b border-[#2A2242]">
                <Settings className="w-3.5 h-3.5" />
                <span>Controles da Mesa</span>
              </div>

              <button
                type="button"
                onClick={() => void handleEndRound()}
                className="vtt-purple-btn w-full py-2 px-3 rounded-lg text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <Hourglass className="w-3.5 h-3.5" />
                <span>Encerrar Rodada</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('initiative')}
                className="w-full py-1.5 px-3 rounded-lg bg-[#161226] border border-[#342A52] hover:border-[#D4A84A]/70 text-xs font-medium text-[#EAE4F4] flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5 text-[#D8D1E2]" />
                <span>Iniciativa</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('conditions')}
                className="w-full py-1.5 px-3 rounded-lg bg-[#161226] border border-[#342A52] hover:border-[#D4A84A]/70 text-xs font-medium text-[#EAE4F4] flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Skull className="w-3.5 h-3.5 text-[#D8D1E2]" />
                <span>Condições</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveTool((prev) => (prev === 'fogReveal' ? 'fogHide' : 'fogReveal'))
                }
                className={`w-full py-1.5 px-3 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                  activeTool === 'fogReveal' || activeTool === 'fogHide'
                    ? 'bg-[#2C1B4E] border-[#A855F7] text-[#F3E8FF]'
                    : 'bg-[#161226] border-[#342A52] hover:border-[#D4A84A]/70 text-[#EAE4F4]'
                }`}
              >
                {activeTool === 'fogHide' ? (
                  <EyeOff className="w-3.5 h-3.5 text-[#C084FC]" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-[#D8D1E2]" />
                )}
                <span>
                  {activeTool === 'fogHide'
                    ? 'Ocultar Área (Ativo)'
                    : activeTool === 'fogReveal'
                      ? 'Revelar Área (Ativo)'
                      : 'Revelar / Ocultar Área'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('players')}
                className="w-full py-1.5 px-3 rounded-lg bg-[#161226] border border-[#342A52] hover:border-[#D4A84A]/70 text-xs font-medium text-[#EAE4F4] flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-[#D8D1E2]" />
                <span>Gerenciar Jogadores</span>
              </button>
            </section>
          </aside>

          {/* ---------------- ÁREA CENTRAL (MAPA 3D + DADOS) ---------------- */}
          <section className="flex flex-col gap-2.5 min-w-0 min-h-0 xl:h-full">
            {/* Moldura Dourada do Mapa Tático */}
            <div className="vtt-gold-panel rounded-xl p-2 flex flex-col gap-1.5 flex-1 min-h-[340px] xl:min-h-0 overflow-hidden">
              {/* Sub-abas da Área Central */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#2A2242]">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'mapa', label: 'Mapa Tático' },
                      { id: 'narrativa', label: 'Narrativa' },
                      { id: 'cena', label: 'Cena' },
                      { id: 'combate', label: 'Combate' },
                    ] as Array<{ id: CenterSubTab; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCenterTab(tab.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        centerTab === tab.id
                          ? 'vtt-purple-tab text-white'
                          : 'bg-[#151125] border border-[#2F264A] text-[#C8BED8] hover:text-white hover:border-[#53437D]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Toggle Visão do Mestre / Visão do Jogador */}
                <div className="flex items-center rounded-lg bg-[#120E20] border border-[#3A2E5C] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewAsPlayer(false)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      !previewAsPlayer
                        ? 'vtt-purple-tab text-white'
                        : 'text-[#B8AED0] hover:text-white'
                    }`}
                  >
                    <Crown className="w-3.5 h-3.5 text-[#F5CB69]" />
                    <span>Visão do Mestre</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewAsPlayer(true)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                      previewAsPlayer
                        ? 'vtt-purple-tab text-white'
                        : 'text-[#B8AED0] hover:text-white'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Visão do Jogador</span>
                  </button>
                </div>
              </div>

              {/* Barra de Ferramentas do Mapa Tático */}
              {centerTab === 'mapa' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center flex-wrap gap-1">
                      {toolbarButtons.map((btn) => (
                        <button
                          key={btn.id}
                          type="button"
                          title={btn.title}
                          aria-label={btn.title}
                          onClick={btn.onClick}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-all cursor-pointer ${
                            btn.active
                              ? 'vtt-purple-tab text-white'
                              : 'bg-[#151125] border-[#31284D] text-[#D8D1E2] hover:border-[#D4A84A] hover:text-[#F4D58D]'
                          }`}
                        >
                          {btn.icon}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-[#B8AED0]">
                      {activeTool === 'fogReveal' && (
                        <span className="text-[#86EFAC]">Arraste no mapa para revelar área</span>
                      )}
                      {activeTool === 'fogHide' && (
                        <span className="text-[#C4B5FD]">Arraste no mapa para cobrir com névoa</span>
                      )}
                      {activeTool === 'token' && (
                        <span className="text-[#F4D58D]">Clique no tabuleiro para adicionar miniatura 3D</span>
                      )}
                      {activeTool === 'trap' && (
                        <span className="text-[#FCA5A5]">Arraste para posicionar armadilha secreta</span>
                      )}
                    </div>
                  </div>

                  {/* Palco 3D Isométrico */}
                  <div className="relative flex-1 min-h-[260px] xl:min-h-0 rounded-lg overflow-hidden border border-[#3B2E58]">
                    <TacticalMap3D
                      mapState={mapState}
                      mode={previewAsPlayer ? 'player' : 'gm'}
                      currentUserId={user.id}
                      allowPlayerMovement={session.allowPlayerMovement}
                      activeTool={previewAsPlayer ? 'select' : activeTool}
                      characters={characters}
                      selectedTokenId={selectedTokenId}
                      onSelectToken={setSelectedTokenId}
                      selectedElementId={selectedElementId}
                      onSelectElement={setSelectedElementId}
                      attackPulseTokenId={attackPulseTokenId}
                      combatAction={activeCombatAction}
                      focusRequest={focusRequest}
                      onCommitMap={previewAsPlayer ? undefined : (m, meta) => void onCommitMap(m, meta)}
                      onMoveToken={(id, x, y, f) => void onMoveToken(id, x, y, f)}
                      onRequestTokenModal={(x, y) => setTokenModalCoords({ x, y })}
                    />
                    <Dice3DOverlay
                      roll={activeRollAnimation}
                      onDismiss={() => onDismissRollAnimation?.()}
                    />
                  </div>
                </>
              )}

              {/* Sub-aba Narrativa */}
              {centerTab === 'narrativa' && (
                <div className="flex-1 p-4 space-y-4 overflow-y-auto">
                  <div>
                    <label className="block text-xs font-semibold text-[#F4D58D] mb-1.5">
                      Título da Cena Atual
                    </label>
                    <input
                      type="text"
                      value={sceneTitle}
                      onChange={(e) => setSceneTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#120E20] border border-[#342A52] text-sm text-white focus:border-[#D4A84A] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#F4D58D] mb-1.5">
                      Descrição Narrativa (Visível aos Jogadores)
                    </label>
                    <textarea
                      rows={6}
                      value={sceneDescription}
                      onChange={(e) => setSceneDescription(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#120E20] border border-[#342A52] text-sm text-[#EAE4F4] focus:border-[#D4A84A] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleSaveScene()}
                      className="vtt-purple-btn px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
                    >
                      Publicar Cena na Mesa
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void onSendMessage(`📜 [${sceneTitle}] ${sceneDescription}`);
                      }}
                      className="px-4 py-2 rounded-lg bg-[#18132B] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
                    >
                      Narrar no Chat da Mesa
                    </button>
                  </div>
                </div>
              )}

              {/* Sub-aba Cena (Iluminação, Grade, Cenário de Fundo, Névoa) */}
              {centerTab === 'cena' && (
                <div className="flex-1 p-4 grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto">
                  <div className="p-4 rounded-xl bg-[#120E20] border border-[#2F264A] space-y-3">
                    <h4 className="text-sm font-semibold text-[#F4D58D]">Grade e Alinhamento</h4>
                    <label className="flex items-center justify-between text-xs text-[#D8D1E2]">
                      <span>Exibir Grade Tática</span>
                      <input
                        type="checkbox"
                        checked={mapState.gridVisible}
                        onChange={() => void handleToggleGrid()}
                        className="accent-[#9333EA] w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs text-[#D8D1E2]">
                      <span>Encaixar Miniaturas na Grade</span>
                      <input
                        type="checkbox"
                        checked={mapState.snapToGrid}
                        onChange={() =>
                          void onCommitMap({
                            ...mapState,
                            snapToGrid: !mapState.snapToGrid,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="accent-[#9333EA] w-4 h-4"
                      />
                    </label>
                    <div>
                      <div className="flex justify-between text-xs text-[#C8BED8] mb-1">
                        <span>Tamanho da Célula</span>
                        <span className="tabular-nums font-semibold">{mapState.gridSizePx}px</span>
                      </div>
                      <input
                        type="range"
                        min={32}
                        max={72}
                        step={4}
                        value={mapState.gridSizePx}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          void onCommitMap({
                            ...mapState,
                            gridSizePx: next,
                            updatedAt: new Date().toISOString(),
                          });
                        }}
                        className="w-full accent-[#9333EA]"
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-[#120E20] border border-[#2F264A] space-y-3">
                    <h4 className="text-sm font-semibold text-[#F4D58D]">Névoa de Guerra & Fundo</h4>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRevealAllFog()}
                        className="px-3 py-1.5 rounded-lg bg-[#163626] border border-[#22C55E]/50 text-xs font-medium text-[#86EFAC] hover:bg-[#1C4A33] cursor-pointer"
                      >
                        Revelar Tudo
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleHideAllFog()}
                        className="px-3 py-1.5 rounded-lg bg-[#2A1948] border border-[#8B5CF6]/60 text-xs font-medium text-[#E9D5FF] hover:bg-[#3A2264] cursor-pointer"
                      >
                        Ocultar Tudo
                      </button>
                    </div>
                    <div className="pt-2 border-t border-[#261E3C]">
                      <input
                        ref={bgFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleBackgroundUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => bgFileInputRef.current?.click()}
                        className="px-3 py-2 rounded-lg bg-[#1C1630] border border-[#3E3261] text-xs font-medium text-[#F4D58D] hover:border-[#D4A84A] flex items-center gap-2 cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4" />
                        <span>Importar Imagem de Cenário</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-aba Combate (Ordem de Turno & Ataques Rápidos do Mestre) */}
              {centerTab === 'combate' && (
                <div className="flex-1 p-4 space-y-3 overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[#F4D58D]">
                      Ordem de Combate — Rodada {mapState.combatRound ?? 1}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRollAllInitiative()}
                        className="px-3 py-1.5 rounded-lg bg-[#1B1530] border border-[#3E3261] text-xs text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
                      >
                        Rolar Iniciativas
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleNextTurn()}
                        className="vtt-purple-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer"
                      >
                        Próximo Turno
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {sortedCombatTokens.map((tok) => {
                      const active = tok.id === mapState.activeTurnTokenId;
                      const linkedChar = characters.find(
                        (c) =>
                          (tok.characterId && c.id === tok.characterId) ||
                          c.name.toLowerCase() === tok.name.toLowerCase()
                      );
                      return (
                        <div
                          key={tok.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border ${
                            active
                              ? 'bg-[#281C46] border-[#A855F7]'
                              : 'bg-[#120E20] border-[#2B2244]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-md bg-[#1D1633] border border-[#493A73] flex items-center justify-center text-xs font-bold tabular-nums text-[#F4D58D]">
                              {tok.initiative ?? 10}
                            </span>
                            <CharacterPortrait
                              name={tok.name}
                              archetype={tok.archetype}
                              avatarUrl={tok.avatarUrl}
                              sheet={linkedChar?.sheet}
                              size="sm"
                            />
                            <div>
                              <div className="text-xs font-bold text-white">{tok.name}</div>
                              <div className="text-[11px] text-[#A99EC0]">
                                {tok.kind === 'monster'
                                  ? 'Inimigo'
                                  : tok.kind === 'pc'
                                    ? 'Herói'
                                    : 'Aliado'}
                                {tok.conditions && tok.conditions.length > 0
                                  ? ` · ${tok.conditions.join(', ')}`
                                  : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isTokenDefeated(tok, linkedChar)}
                              onClick={async () => {
                                setCenterTab('mapa');
                                setSelectedTokenId(tok.id);
                                setFocusRequest({ tokenId: tok.id, nonce: Date.now() });
                                if (onCombatAction) {
                                  const target = findBestCombatTarget(
                                    tok,
                                    mapState.tokens,
                                    selectedTokenId && selectedTokenId !== tok.id
                                      ? selectedTokenId
                                      : null,
                                    characters
                                  );
                                  const weaponStyle = resolveEquippedWeaponStyle(tok, linkedChar);
                                  const actionType =
                                    weaponStyle === 'magic'
                                      ? 'spell_cast'
                                      : tok.kind === 'monster'
                                        ? 'monster_attack'
                                        : 'sword_attack';
                                  const weaponActionLabels: Record<typeof weaponStyle, string> = {
                                    sword: `Golpe de Espada de ${tok.name}`,
                                    dual_daggers: `Golpe Duplo de Adagas de ${tok.name}`,
                                    axe: `Machadada de ${tok.name}`,
                                    spear: `Estocada de Lança de ${tok.name}`,
                                    magic: `Magia de ${tok.name}`,
                                    shield: `Defesa de ${tok.name}`,
                                  };
                                  await onCombatAction({
                                    attackerTokenId: tok.id,
                                    targetTokenId: target?.id,
                                    actionType,
                                    weaponStyle,
                                    label: weaponActionLabels[weaponStyle],
                                  });
                                  return;
                                }
                                setAttackPulseTokenId(tok.id);
                                void handleRoll({
                                  die: 'd20',
                                  count: 1,
                                  modifier: tok.kind === 'monster' ? 5 : 4,
                                  label: `Ataque de ${tok.name}`,
                                });
                              }}
                              className="px-2.5 py-1 rounded bg-[#2B1726] border border-[#9F1239] text-[11px] font-semibold text-[#FDA4AF] hover:bg-[#3F1C35] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              Atacar
                            </button>
                            <button
                              type="button"
                              disabled={isTokenDefeated(tok, linkedChar)}
                              onClick={async () => {
                                if (!onCombatAction) return;
                                setCenterTab('mapa');
                                setSelectedTokenId(tok.id);
                                setFocusRequest({ tokenId: tok.id, nonce: Date.now() });
                                await onCombatAction({
                                  attackerTokenId: tok.id,
                                  actionType: 'shield_defend',
                                  weaponStyle: 'shield',
                                  label: `Defesa de ${tok.name}`,
                                });
                              }}
                              className="px-2.5 py-1 rounded bg-[#14233B] border border-[#3B82F6]/60 text-[11px] font-semibold text-[#93C5FD] hover:bg-[#1C3254] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              Defender
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Faixa Inferior: Rolagem de Dados + Histórico de Rolagens (lado a lado, Referência 1) */}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)] gap-2.5 shrink-0">
              <DiceRollerBar isGm rolling={rolling} onRoll={handleRoll} />
              <DiceHistoryPanel rolls={diceRolls} variant="compact" />
            </div>
          </section>

          {/* ---------------- PAINEL DIREITO ---------------- */}
          <aside className="flex flex-col gap-2.5 min-w-0 min-h-0 xl:h-full">
            {/* Card Superior com Abas: NPCs | Mapas | Anotações */}
            <section className="vtt-gold-panel rounded-xl p-2.5 flex flex-col gap-2 shrink-0">
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#110D1E] border border-[#2C2446]">
                {(
                  [
                    { id: 'npcs', label: 'NPCs' },
                    { id: 'mapas', label: 'Mapas' },
                    { id: 'anotacoes', label: 'Anotações' },
                  ] as Array<{ id: RightTopTab; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRightTab(t.id)}
                    className={`py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      rightTab === t.id
                        ? 'vtt-purple-tab text-white'
                        : 'text-[#C2B8D6] hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {rightTab === 'npcs' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F4D58D]">
                      NPCs da Sessão ({npcCharacters.length})
                    </span>
                    <button
                      type="button"
                      title="Adicionar novo NPC / Criatura"
                      onClick={() => {
                        void onCreateCharacter(`Criatura ${npcCharacters.length + 1}`, true).then(
                          (created) => setEditingCharacter(created)
                        );
                      }}
                      className="w-6 h-6 rounded-md vtt-purple-tab text-white flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-[178px] overflow-y-auto pr-0.5">
                    {npcCharacters.map((npc) => (
                      <div
                        key={npc.id}
                        className="relative flex items-center gap-2.5 p-1.5 rounded-lg bg-[#130F22] border border-[#2C2344] hover:border-[#D4A84A]/55 transition-colors"
                      >
                        <CharacterPortrait name={npc.name} sheet={npc.sheet} size="sm" />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-[#FAF6EE] truncate">{npc.name}</div>
                          <div className="text-[11px] text-[#ABA0C4] truncate">
                            {npc.sheet.concept || 'NPC'} • {npc.sheet.levelOrRank || 'Nível 1'}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Opções de ${npc.name}`}
                          onClick={() => setNpcMenuId((prev) => (prev === npc.id ? null : npc.id))}
                          className="p-1 text-[#A99EC0] hover:text-[#F4D58D] cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {npcMenuId === npc.id && (
                          <div className="absolute right-2 top-11 z-30 w-44 rounded-lg bg-[#171229] border border-[#D4A84A]/60 shadow-xl py-1 text-xs">
                            <button
                              type="button"
                              onClick={() => void handleQuickSpawnNpc(npc)}
                              className="w-full px-3 py-1.5 text-left text-[#EAE4F4] hover:bg-[#2A2046] cursor-pointer"
                            >
                              Posicionar Miniatura 3D
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCharacter(npc);
                                setNpcMenuId(null);
                              }}
                              className="w-full px-3 py-1.5 text-left text-[#EAE4F4] hover:bg-[#2A2046] cursor-pointer"
                            >
                              Editar Ficha
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void onDeleteCharacter(npc.id);
                                setNpcMenuId(null);
                              }}
                              className="w-full px-3 py-1.5 text-left text-[#FCA5A5] hover:bg-[#3A1622] cursor-pointer"
                            >
                              Remover NPC
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* Acesso direto na Mesa para invocar monstros, dragões e chefes da Biblioteca IA */}
                  {completedLibraryCreatures.length > 0 && (
                    <div className="pt-2 border-t border-[#282040] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#67E8F9] flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-[#F4D58D]" />
                          <span>Biblioteca IA ({completedLibraryCreatures.length})</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setLibraryInitialCategory('all');
                            setRecursosSubTab('biblioteca');
                            setTopTab('recursos');
                          }}
                          className="text-[10px] font-semibold text-[#F4D58D] hover:underline cursor-pointer"
                        >
                          Ver todos
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 max-h-[108px] overflow-y-auto pr-0.5">
                        {completedLibraryCreatures.map((asset) => (
                          <button
                            key={asset.id}
                            type="button"
                            title={`Invocar ${asset.name} no Tabuleiro 3D`}
                            onClick={() => void handleSummonLibraryAsset(asset)}
                            className="group rounded-lg bg-[#110D1E] border border-[#2E2549] hover:border-[#D4A84A] p-1 flex flex-col items-center gap-0.5 cursor-pointer"
                          >
                            {asset.fileUrl && (
                              <img
                                src={asset.fileUrl}
                                alt={asset.name}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 object-contain group-hover:scale-105 transition-transform"
                              />
                            )}
                            <span className="text-[9px] text-[#D8CCF0] truncate w-full text-center">
                              {asset.name.split(',')[0]}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {rightTab === 'mapas' && (
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between text-[#D8D1E2]">
                    <span>Névoa de Guerra</span>
                    <button
                      type="button"
                      onClick={() =>
                        void onCommitMap({
                          ...mapState,
                          fogOfWarEnabled: !mapState.fogOfWarEnabled,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                        mapState.fogOfWarEnabled
                          ? 'bg-[#3B1D6E] text-[#F3E8FF]'
                          : 'bg-[#1D1830] text-[#9E93B8]'
                      }`}
                    >
                      {mapState.fogOfWarEnabled ? 'Ativa' : 'Desativada'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRevealAllFog()}
                      className="py-1.5 rounded-lg bg-[#163626] border border-[#22C55E]/40 text-[#86EFAC] font-medium cursor-pointer"
                    >
                      Revelar Tudo
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleHideAllFog()}
                      className="py-1.5 rounded-lg bg-[#281845] border border-[#8B5CF6]/50 text-[#E9D5FF] font-medium cursor-pointer"
                    >
                      Ocultar Tudo
                    </button>
                  </div>

                  {/* Mapas Ilustrados Mark of the Deep prontos para troca em 1 clique */}
                  {completedLibraryMaps.length > 0 && (
                    <div className="pt-1.5 border-t border-[#282040] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#F4D58D]">
                          Mapas IA ({completedLibraryMaps.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setTopTab('mapas')}
                          className="text-[10px] font-semibold text-[#67E8F9] hover:underline cursor-pointer"
                        >
                          Galeria completa
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 max-h-[126px] overflow-y-auto pr-0.5">
                        {completedLibraryMaps.map((m) => {
                          const active = mapState.backgroundImageUrl === m.fileUrl;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => void handleApplyLibraryMap(m)}
                              className={`relative rounded-lg overflow-hidden border text-left cursor-pointer ${
                                active
                                  ? 'border-[#2DD4BF] ring-1 ring-[#2DD4BF]'
                                  : 'border-[#312650] hover:border-[#D4A84A]'
                              }`}
                            >
                              {m.fileUrl && (
                                <img
                                  src={m.fileUrl}
                                  alt={m.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-12 object-cover"
                                />
                              )}
                              <div className="px-1.5 py-0.5 bg-[#0D0A17]/95 text-[10px] text-[#EDE7F6] truncate">
                                {m.name.replace(/^[^:]+:\s*/, '')}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setTokenModalCoords({ x: 528, y: 312 })}
                    className="w-full py-2 rounded-lg bg-[#1B1530] border border-[#3F3363] text-[#F4D58D] hover:border-[#D4A84A] font-medium cursor-pointer"
                  >
                    + Adicionar Miniatura no Centro
                  </button>
                </div>
              )}

              {rightTab === 'anotacoes' && (
                <div className="max-h-[210px] overflow-y-auto">
                  <SessionEventLog events={events} />
                </div>
              )}
            </section>

            {/* Card Intermediário: Anotações do Mestre (Cabeçalho roxo + Cadeado, Referência 1) */}
            <section className="vtt-gold-panel rounded-xl overflow-hidden flex flex-col shrink-0">
              <div className="px-3 py-1.5 bg-gradient-to-r from-[#3B1F6E] to-[#231442] border-b border-[#8B5CF6]/45 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4D58D]">
                  <Lock className="w-3.5 h-3.5 text-[#F4D58D]" />
                  <span>Anotações do Mestre</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveGmNotes()}
                  disabled={savingNotes}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#18102B]/80 text-[#E9D5FF] hover:text-white cursor-pointer"
                >
                  {savingNotes ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
              <div className="p-2.5">
                <textarea
                  rows={4}
                  value={gmNotes}
                  onChange={(e) => setGmNotes(e.target.value)}
                  onBlur={() => void handleSaveGmNotes()}
                  placeholder="• Segredos da sala, recompensas e planos privados..."
                  className="w-full bg-transparent text-xs leading-snug text-[#EAE4F4] placeholder-[#7B7196] focus:outline-none resize-none"
                />
              </div>
            </section>

            {/* Card Inferior: Chat da Mesa */}
            <section className="vtt-gold-panel rounded-xl p-2.5 flex flex-col flex-1 min-h-[170px] xl:min-h-0 overflow-hidden">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4D58D] pb-1.5 border-b border-[#2A2242] shrink-0">
                <MessageCircle className="w-4 h-4 text-[#E6BE68]" />
                <span>Chat da Mesa</span>
              </div>

              <div className="flex-1 min-h-0 my-1.5 space-y-1.5 overflow-y-auto pr-1">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className="flex items-start justify-between gap-2 text-xs leading-snug"
                  >
                    <p className="min-w-0 text-[#EAE4F4]">
                      <span
                        className={`font-bold mr-1.5 ${getChatSenderColor(
                          msg.senderName,
                          msg.senderRole
                        )}`}
                      >
                        {msg.senderName}:
                      </span>
                      <span>{msg.content}</span>
                    </p>
                    <span className="text-[10px] text-[#8E84A8] tabular-nums shrink-0 mt-0.5">
                      {formatTime(msg.createdAt)}
                    </span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendChat} className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Digite uma mensagem..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[#120D22] border border-[#8B5CF6]/65 text-xs text-white placeholder-[#8B81A6] focus:outline-none focus:border-[#C084FC]"
                />
                <button
                  type="submit"
                  disabled={sendingChat}
                  aria-label="Enviar mensagem"
                  className="vtt-purple-btn w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </section>
          </aside>
        </div>
      )}

      {/* =================================================================== */}
      {/* ABAS SECUNDÁRIAS DA BARRA SUPERIOR DO MESTRE                        */}
      {/* =================================================================== */}
      {topTab === 'campanha' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-5xl w-full mx-auto p-6 space-y-5">
          <div className="vtt-gold-panel rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#F4D58D]">{campaign.title}</h2>
                <p className="text-sm text-[#C8BED8] mt-1">{campaign.description}</p>
              </div>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-4 py-2 rounded-lg bg-[#1A142D] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
              >
                Abrir Painel Completo da Campanha
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="p-4 rounded-lg bg-[#120E20] border border-[#2C2446]">
                <div className="text-xs text-[#9E93B8]">Sistema de Regras</div>
                <div className="text-sm font-bold text-white mt-1">{system.name}</div>
              </div>
              <div className="p-4 rounded-lg bg-[#120E20] border border-[#2C2446]">
                <div className="text-xs text-[#9E93B8]">Código de Convite</div>
                <div className="flex items-center justify-between mt-1">
                  <span className="font-mono text-sm font-bold text-[#F4D58D]">
                    {campaign.inviteCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="text-xs text-[#C084FC] hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedInvite ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
              <div className="p-4 rounded-lg bg-[#120E20] border border-[#2C2446]">
                <div className="text-xs text-[#9E93B8]">Participantes Conectados</div>
                <div className="text-sm font-bold text-[#4ADE80] mt-1">
                  {participants.length} online na mesa
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {topTab === 'personagens' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-6xl w-full mx-auto p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-[#F4D58D]">
              Fichas de Personagens & NPCs ({characters.length})
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (campaign.systemId === 'dnd5e') {
                    setShowDndCreator(true);
                  } else {
                    void onCreateCharacter('Novo Personagem', false).then((c) =>
                      setEditingCharacter(c)
                    );
                  }
                }}
                className="px-3.5 py-2 rounded-lg bg-[#1A142D] border border-[#D4A84A]/65 text-xs font-semibold text-[#F4D58D] hover:border-[#F4D58D] cursor-pointer"
              >
                {campaign.systemId === 'dnd5e' ? '+ Novo Herói (D&D 2024)' : '+ Novo Herói'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void onCreateCharacter('Novo NPC', true).then((c) => setEditingCharacter(c))
                }
                className="vtt-purple-btn px-3.5 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
              >
                + Novo NPC / Monstro
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {characters.map((ch) => {
              const hp = ch.sheet.resources.find((r) => r.key === 'hp');
              return (
                <div
                  key={ch.id}
                  className="vtt-gold-panel rounded-xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CharacterPortrait name={ch.name} sheet={ch.sheet} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{ch.name}</div>
                      <div className="text-xs text-[#ABA0C4] truncate">
                        {ch.isNpc ? 'NPC / Monstro' : `Jogador: ${ch.ownerName}`} ·{' '}
                        {ch.sheet.levelOrRank}
                      </div>
                      {hp && (
                        <div className="text-xs text-[#4ADE80] mt-0.5 flex items-center gap-1">
                          <Heart className="w-3 h-3" />
                          <span>
                            {hp.current}/{hp.max} PV
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingCharacter(ch)}
                    className="px-3 py-1.5 rounded-lg bg-[#1B1530] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
                  >
                    Abrir Ficha
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {topTab === 'mapas' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-7xl w-full mx-auto p-5 sm:p-6 space-y-5">
          <div className="vtt-gold-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#F4D58D]">
                Mapas Táticos &amp; Controles do Tabuleiro 3D
              </h2>
              <p className="text-xs text-[#C8BED8] mt-1">
                Selecione qualquer cenário ilustrado gerado por IA abaixo para aplicar imediatamente
                no Tabuleiro 3D ou ajuste a Névoa de Guerra.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setTopTab('mesa')}
                className="vtt-purple-btn px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
              >
                Voltar ao Mapa Tático 3D
              </button>
              <button
                type="button"
                onClick={() => void handleRevealAllFog()}
                className="px-3.5 py-2 rounded-lg bg-[#163626] border border-[#22C55E]/50 text-xs font-semibold text-[#86EFAC] cursor-pointer"
              >
                Revelar Todo o Mapa
              </button>
              <button
                type="button"
                onClick={() => void handleHideAllFog()}
                className="px-3.5 py-2 rounded-lg bg-[#281845] border border-[#8B5CF6]/50 text-xs font-semibold text-[#E9D5FF] cursor-pointer"
              >
                Cobrir Tudo com Névoa
              </button>
            </div>
          </div>

          <GrimoireLibraryPanel
            initialCategory="map"
            activeMapBackgroundUrl={mapState.backgroundImageUrl}
            onApplyMap={handleApplyLibraryMap}
            onSummonAsset={handleSummonLibraryAsset}
          />
        </div>
      )}

      {topTab === 'recursos' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-7xl w-full mx-auto p-5 sm:p-6 space-y-5">
          {/* Sub-navegação interna da aba Recursos */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-[#120E20] border border-[#2E2549]">
              <button
                type="button"
                onClick={() => setRecursosSubTab('biblioteca')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                  recursosSubTab === 'biblioteca'
                    ? 'vtt-purple-btn text-white'
                    : 'text-[#B8AED0] hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F4D58D]" />
                <span>Biblioteca do Grimório (IA)</span>
              </button>
              <button
                type="button"
                onClick={() => setRecursosSubTab('registros')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                  recursosSubTab === 'registros'
                    ? 'vtt-purple-btn text-white'
                    : 'text-[#B8AED0] hover:text-white'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Registro &amp; Rolagens</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTopTab('mesa')}
              className="px-3.5 py-2 rounded-lg bg-[#1A142D] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
            >
              Voltar ao Mapa Tático 3D
            </button>
          </div>

          {recursosSubTab === 'biblioteca' ? (
            <GrimoireLibraryPanel
              initialCategory={libraryInitialCategory}
              activeMapBackgroundUrl={mapState.backgroundImageUrl}
              onApplyMap={handleApplyLibraryMap}
              onSummonAsset={handleSummonLibraryAsset}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="vtt-gold-panel rounded-xl p-5">
                <h3 className="font-display text-base font-bold text-[#F4D58D] mb-3">
                  Registro Completo da Sessão
                </h3>
                <SessionEventLog events={events} />
              </div>
              <div className="vtt-gold-panel rounded-xl p-5">
                <h3 className="font-display text-base font-bold text-[#F4D58D] mb-3">
                  Histórico Completo de Rolagens (Incluindo Secretas)
                </h3>
                <DiceHistoryPanel rolls={diceRolls} variant="sidebar" />
              </div>
            </div>
          )}
        </div>
      )}

      {topTab === 'configuracoes' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-3xl w-full mx-auto p-6 space-y-5">
          <div className="vtt-gold-panel rounded-xl p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#F4D58D]">
              Configurações da Mesa
            </h2>
            <label className="flex items-center justify-between p-3 rounded-lg bg-[#120E20] border border-[#2C2446] text-sm cursor-pointer">
              <span>Permitir que jogadores movam suas próprias miniaturas</span>
              <input
                type="checkbox"
                checked={session.allowPlayerMovement}
                onChange={() =>
                  void onUpdateSession({ allowPlayerMovement: !session.allowPlayerMovement })
                }
                className="accent-[#9333EA] w-4 h-4"
              />
            </label>
            <div className="flex flex-wrap gap-3 pt-2">
              {isDemoMode && onSwitchRole && (
                <button
                  type="button"
                  onClick={() => onSwitchRole('player')}
                  className="vtt-purple-btn px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
                >
                  Testar Interface do Jogador
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveRoom}
                className="px-4 py-2 rounded-lg bg-[#1B1530] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] cursor-pointer"
              >
                Voltar à Campanha
              </button>
            </div>
          </div>

          {campaign.systemId === 'dnd5e' && (
            <div className="vtt-gold-panel rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#F4D58D]">
                    Regras de D&amp;D 2024 (SRD 5.2.1) — Controle do Mestre
                  </h3>
                  <p className="text-xs text-[#ABA0C4] mt-0.5">
                    Define os métodos permitidos de criação de ficha, ganho de PV e permissão de evolução dos jogadores.
                  </p>
                </div>
                {rulesSavedNotice && (
                  <span className="text-xs font-semibold text-[#4ADE80] shrink-0">
                    Salvo ✓
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#F4D58D]">
                  Métodos Permitidos de Geração de Atributos
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'standard_array', label: 'Array Padrão (15..8)' },
                      { id: 'point_buy', label: 'Compra por Pontos (27)' },
                      { id: 'roll_4d6', label: 'Rolagem 4d6 (desc. menor)' },
                    ] as const
                  ).map((m) => {
                    const checked = effectiveRules.allowedAbilityMethods.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`flex items-center gap-2.5 p-3 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#1D1536] border-[#A855F7] text-white'
                            : 'bg-[#120E20] border-[#2C2446] text-[#9E93B8]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={savingRules}
                          checked={checked}
                          onChange={() => handleToggleAbilityMethod(m.id)}
                          className="accent-[#9333EA] w-4 h-4 shrink-0"
                        />
                        <span>{m.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-[#120E20] border border-[#2C2446] space-y-1.5">
                  <label className="block text-xs text-[#ABA0C4]">
                    Ganho de PV ao Subir de Nível
                  </label>
                  <select
                    disabled={savingRules}
                    value={effectiveRules.hpGainMode}
                    onChange={(e) =>
                      void handlePatchCampaignRules({ hpGainMode: e.target.value as HpGainMode })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#0D0A18] border border-[#362C54] text-xs text-white focus:outline-none focus:border-[#D4A84A]"
                  >
                    <option value="player_choice">Escolha do Jogador</option>
                    <option value="average">Sempre Média Fixa (SRD)</option>
                    <option value="roll">Sempre Rolagem do Dado</option>
                  </select>
                </div>

                <div className="p-3 rounded-lg bg-[#120E20] border border-[#2C2446] space-y-1.5">
                  <label className="block text-xs text-[#ABA0C4]">Modo de Progressão</label>
                  <select
                    disabled={savingRules}
                    value={effectiveRules.progressionMode}
                    onChange={(e) =>
                      void handlePatchCampaignRules({
                        progressionMode: e.target.value as ProgressionMode,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#0D0A18] border border-[#362C54] text-xs text-white focus:outline-none focus:border-[#D4A84A]"
                  >
                    <option value="milestone">Marco Narrativo (Milestone)</option>
                    <option value="xp">Pontos de Experiência (XP)</option>
                  </select>
                </div>

                <div className="p-3 rounded-lg bg-[#120E20] border border-[#2C2446] space-y-1.5">
                  <label className="block text-xs text-[#ABA0C4]">Nível Inicial da Campanha</label>
                  <select
                    disabled={savingRules}
                    value={effectiveRules.startingLevel}
                    onChange={(e) =>
                      void handlePatchCampaignRules({ startingLevel: Number(e.target.value) || 1 })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-[#0D0A18] border border-[#362C54] text-xs text-white focus:outline-none focus:border-[#D4A84A]"
                  >
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Nível {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="flex items-center justify-between p-3 rounded-lg bg-[#120E20] border border-[#2C2446] text-xs sm:text-sm cursor-pointer">
                  <span>Permitir que jogadores subam de nível por conta própria</span>
                  <input
                    type="checkbox"
                    disabled={savingRules}
                    checked={effectiveRules.allowPlayerLevelUp}
                    onChange={() =>
                      void handlePatchCampaignRules({
                        allowPlayerLevelUp: !effectiveRules.allowPlayerLevelUp,
                      })
                    }
                    className="accent-[#9333EA] w-4 h-4 shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-lg bg-[#120E20] border border-[#2C2446] text-xs sm:text-sm cursor-pointer">
                  <span>Liberar catálogo de Itens Mágicos do SRD 5.2.1 no inventário</span>
                  <input
                    type="checkbox"
                    disabled={savingRules}
                    checked={effectiveRules.allowMagicItemsCatalog}
                    onChange={() =>
                      void handlePatchCampaignRules({
                        allowMagicItemsCatalog: !effectiveRules.allowMagicItemsCatalog,
                      })
                    }
                    className="accent-[#9333EA] w-4 h-4 shrink-0"
                  />
                </label>
              </div>

              <p className="text-[10px] leading-relaxed text-[#7E7494] pt-2 border-t border-[#241E3A]">
                {SRD_521_ATTRIBUTION_TEXT}
              </p>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAIS DO MESTRE (Token, Ficha, Iniciativa, Condições, Jogadores)   */}
      {/* =================================================================== */}
      {tokenModalCoords && (
        <TokenModal
          characters={characters}
          members={campaign.members}
          initialX={tokenModalCoords.x}
          initialY={tokenModalCoords.y}
          onClose={() => setTokenModalCoords(null)}
          onCreateToken={(draft) => void handleCreateTokenFromModal(draft)}
        />
      )}

      {showDndCreator && (
        <Dnd5eCharacterCreatorModal
          campaignRules={effectiveRules}
          onClose={() => setShowDndCreator(false)}
          onComplete={async ({ name, sheet }) => {
            const created = await onCreateCharacter(name, false, sheet);
            setShowDndCreator(false);
            setEditingCharacter(created);
          }}
        />
      )}

      {editingCharacter && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-xl bg-[#131021] border border-[#D4A84A]/65 p-5">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#2A2242]">
              <h3 className="font-display text-lg font-bold text-[#F4D58D]">
                Ficha: {editingCharacter.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCharacter(null)}
                className="p-1.5 rounded-lg text-[#B8AED0] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <CharacterSheetEditor
              character={editingCharacter}
              systemId={campaign.systemId}
              readOnly={false}
              isGm={true}
              campaignRules={effectiveRules}
              onSave={async (id, name, sheet) => {
                await onSaveCharacter(id, name, sheet);
                setEditingCharacter((prev) =>
                  prev && prev.id === id
                    ? { ...prev, name, sheet, updatedAt: new Date().toISOString() }
                    : prev
                );
              }}
              onDelete={async (id) => {
                await onDeleteCharacter(id);
                setEditingCharacter(null);
              }}
              onRollDice={(payload) => onRollDice(payload)}
            />
          </div>
        </div>
      )}

      {activeModal === 'initiative' && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="vtt-gold-panel w-full max-w-lg rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#2A2242] pb-3">
              <h3 className="font-display text-lg font-bold text-[#F4D58D]">
                Ordem de Iniciativa — Rodada {mapState.combatRound ?? 1}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1 text-[#B8AED0] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {sortedCombatTokens.map((tok) => {
                const linkedChar = characters.find(
                  (c) =>
                    (tok.characterId && c.id === tok.characterId) ||
                    c.name.toLowerCase() === tok.name.toLowerCase()
                );
                return (
                  <div
                    key={tok.id}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                      tok.id === mapState.activeTurnTokenId
                        ? 'bg-[#2A1C4A] border-[#A855F7]'
                        : 'bg-[#120E20] border-[#2A2242]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <CharacterPortrait
                        name={tok.name}
                        archetype={tok.archetype}
                        avatarUrl={tok.avatarUrl}
                        sheet={linkedChar?.sheet}
                        size="sm"
                      />
                      <span className="text-xs font-semibold text-white">{tok.name}</span>
                    </div>
                    <input
                      type="number"
                      value={tok.initiative ?? 10}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        void onCommitMap({
                          ...mapState,
                          tokens: mapState.tokens.map((t) =>
                            t.id === tok.id ? { ...t, initiative: val } : t
                          ),
                          updatedAt: new Date().toISOString(),
                        });
                      }}
                      className="w-16 px-2 py-1 rounded bg-[#0D0A18] border border-[#3B305C] text-xs text-center font-bold text-[#F4D58D]"
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => void handleRollAllInitiative()}
                className="px-3.5 py-2 rounded-lg bg-[#1A142D] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] cursor-pointer"
              >
                Rolar Todas
              </button>
              <button
                type="button"
                onClick={() => void handleNextTurn()}
                className="vtt-purple-btn px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
              >
                Avançar Turno
              </button>
            </div>
          </div>
        </div>
      )}

      {activeModal === 'conditions' && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="vtt-gold-panel w-full max-w-lg rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#2A2242] pb-3">
              <h3 className="font-display text-lg font-bold text-[#F4D58D]">
                Condições de Combate
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1 text-[#B8AED0] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {sortedCombatTokens.map((tok) => (
                <div key={tok.id} className="p-3 rounded-lg bg-[#120E20] border border-[#2B2244]">
                  <div className="text-xs font-bold text-white mb-2">{tok.name}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_CONDITIONS.map((cond) => {
                      const has = (tok.conditions ?? []).includes(cond);
                      return (
                        <button
                          key={cond}
                          type="button"
                          onClick={() => void handleToggleCondition(tok.id, cond)}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
                            has
                              ? 'bg-[#3B1D6E] border-[#A855F7] text-[#F3E8FF]'
                              : 'bg-[#19142B] border-[#342A52] text-[#A99EC0] hover:text-white'
                          }`}
                        >
                          {cond}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeModal === 'players' && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="vtt-gold-panel w-full max-w-md rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#2A2242] pb-3">
              <h3 className="font-display text-lg font-bold text-[#F4D58D]">
                Gerenciar Jogadores
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1 text-[#B8AED0] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="flex items-center justify-between p-3 rounded-lg bg-[#120E20] border border-[#2C2446] text-xs cursor-pointer">
              <span>Permitir movimentação livre dos jogadores</span>
              <input
                type="checkbox"
                checked={session.allowPlayerMovement}
                onChange={() =>
                  void onUpdateSession({ allowPlayerMovement: !session.allowPlayerMovement })
                }
                className="accent-[#9333EA] w-4 h-4"
              />
            </label>
            <div className="space-y-2">
              {participants.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#120E20] border border-[#2A2242] text-xs"
                >
                  <span className="font-semibold text-white">{p.name}</span>
                  <span className="text-[11px] text-[#4ADE80]">
                    {p.role === 'gm' ? 'Mestre' : 'Online'}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[#2A2242] text-xs">
              <span className="text-[#ABA0C4]">Convite: {campaign.inviteCode}</span>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="text-[#F4D58D] hover:underline cursor-pointer"
              >
                {copiedInvite ? 'Copiado!' : 'Copiar código'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
