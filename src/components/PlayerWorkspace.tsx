import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Backpack,
  BookMarked,
  BookOpen,
  Brain,
  Camera,
  Compass,
  Crosshair,
  Eye,
  Flame,
  Footprints,
  Grid3X3,
  Heart,
  LogOut,
  Maximize2,
  MessageCircle,
  Minimize2,
  MousePointer2,
  NotebookPen,
  Pencil,
  Send,
  Settings,
  Shield,
  Sparkles,
  Swords,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import campaignBannerCitadel from '../assets/images/campaign_banner_citadel_1795803441568.jpg';
import {
  DEFAULT_CAMPAIGN_DND5E_RULES,
  WEAPON_MASTERIES,
  computeCharacterSheet,
  formatSigned,
  getSpellById,
  syncSheetFromDnd5e,
} from '../rules/dnd5e2024';
import { CharacterPortrait } from './CharacterPortrait';
import { CharacterPortraitModal } from './CharacterPortraitModal';
import { CharacterSheetEditor } from './CharacterSheetEditor';
import { Dnd5eCharacterCreatorModal } from './Dnd5eCharacterCreatorModal';
import { Dice3DOverlay } from './Dice3DOverlay';
import { DiceHistoryPanel } from './DiceHistoryPanel';
import { DiceRollerBar } from './DiceRollerBar';
import { SessionEventLog } from './SessionEventLog';
import { TacticalMap3D } from './TacticalMap3D';
import {
  findBestCombatTarget,
  isTokenDefeated,
  parseDamageFormula,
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
  MapState,
  MapToolId,
  RoomParticipant,
  SessionEventRecord,
  SessionRoom,
  User,
} from '../shared/types';

export interface PlayerWorkspaceProps {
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
  onMoveToken: (tokenId: string, x: number, y: number, facingAngle?: number) => Promise<void>;
  onCreateCharacter: (
    name: string,
    isNpc: boolean,
    sheet?: CharacterSheetData
  ) => Promise<Character>;
  onSaveCharacter: (characterId: string, name: string, sheet: CharacterSheetData) => Promise<void>;
  onDeleteCharacter: (characterId: string) => Promise<void>;
  onSendMessage: (content: string) => Promise<void>;
  onRollDice: (payload: {
    die: DieType;
    count: number;
    modifier: number;
    label?: string;
    isSecretGmRoll?: boolean;
  }) => Promise<void>;
}

type PlayerTopTab = 'jogador' | 'ficha' | 'inventario' | 'pericias' | 'magias' | 'diario';

function computeDndMod(val: number): number {
  return Math.floor((val - 10) / 2);
}

function formatMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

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

function getAttrIcon(key: string) {
  switch (key) {
    case 'str':
      return <Swords className="w-3.5 h-3.5 text-[#E6BE68]" />;
    case 'dex':
      return <Footprints className="w-3.5 h-3.5 text-[#E6BE68]" />;
    case 'con':
      return <Heart className="w-3.5 h-3.5 text-[#E6BE68]" />;
    case 'int':
      return <Brain className="w-3.5 h-3.5 text-[#E6BE68]" />;
    case 'wis':
      return <Eye className="w-3.5 h-3.5 text-[#E6BE68]" />;
    default:
      return <Sparkles className="w-3.5 h-3.5 text-[#E6BE68]" />;
  }
}

function getSkillIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes('atlet')) return <Flame className="w-3.5 h-3.5 text-[#E6BE68]" />;
  if (lower.includes('intimid')) return <Zap className="w-3.5 h-3.5 text-[#E6BE68]" />;
  if (lower.includes('percep')) return <Eye className="w-3.5 h-3.5 text-[#E6BE68]" />;
  return <Compass className="w-3.5 h-3.5 text-[#E6BE68]" />;
}

export function PlayerWorkspace({
  user,
  campaign,
  session,
  mapState,
  events,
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
  onMoveToken,
  onCreateCharacter,
  onSaveCharacter,
  onDeleteCharacter,
  onSendMessage,
  onRollDice,
}: PlayerWorkspaceProps) {
  const [topTab, setTopTab] = useState<PlayerTopTab>('jogador');
  const [activeTool, setActiveTool] = useState<MapToolId>('select');
  const [localGridOverride, setLocalGridOverride] = useState<boolean | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ tokenId: string; nonce: number } | null>(null);
  const [attackPulseTokenId, setAttackPulseTokenId] = useState<string | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showDndCreator, setShowDndCreator] = useState(false);
  const [showPortraitModal, setShowPortraitModal] = useState(false);
  const [journalText, setJournalText] = useState(
    '• Avançar pela ponte de pedra mantendo a linha de frente.\n• Verificar a parede leste após derrotar o Guardião Chifrudo.'
  );

  // Personagem principal do jogador
  const myCharacter = useMemo(() => {
    return (
      characters.find((c) => !c.isNpc && c.ownerUserId === user.id) ??
      characters.find((c) => !c.isNpc) ??
      null
    );
  }, [characters, user.id]);

  // Cálculos oficiais D&D 2024 (SRD 5.2.1) quando a ficha usa o motor 2024
  const myComputedDnd5e = useMemo(() => {
    if (!myCharacter?.sheet.dnd5e) return null;
    return computeCharacterSheet(myCharacter.sheet.dnd5e);
  }, [myCharacter]);

  // Miniatura 3D do personagem do jogador no tabuleiro
  const myToken = useMemo(() => {
    return (
      mapState.tokens.find((t) => t.kind === 'pc' && t.ownerUserId === user.id) ??
      (myCharacter
        ? mapState.tokens.find(
            (t) =>
              t.characterId === myCharacter.id ||
              t.name.toLowerCase() === myCharacter.name.toLowerCase()
          )
        : undefined) ??
      null
    );
  }, [mapState.tokens, user.id, myCharacter]);

  // Garante que apenas rolagens não-secretas apareçam ao jogador
  const visibleRolls = useMemo(
    () => diceRolls.filter((r) => !r.isSecretGmRoll),
    [diceRolls]
  );

  const effectiveMapState = useMemo(() => {
    if (localGridOverride === null) return mapState;
    return { ...mapState, gridVisible: localGridOverride };
  }, [mapState, localGridOverride]);

  const hpResource = myCharacter?.sheet.resources.find((r) => r.key === 'hp') ?? {
    current: 100,
    max: 100,
  };
  const acResource = myCharacter?.sheet.resources.find((r) => r.key === 'ac') ?? {
    current: 18,
    max: 18,
  };
  const hpPct =
    hpResource.max > 0 ? Math.max(0, Math.min(100, Math.round((hpResource.current / hpResource.max) * 100))) : 100;

  const showQuickFeedback = (text: string) => {
    setActionToast(text);
    window.setTimeout(() => setActionToast((cur) => (cur === text ? null : cur)), 2600);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleRoll = async (payload: {
    die: DieType;
    count: number;
    modifier: number;
    label?: string;
  }) => {
    setRolling(true);
    try {
      await onRollDice({ ...payload, isSecretGmRoll: false });
    } finally {
      setRolling(false);
    }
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

  // Ações Rápidas da Referência 2: Atacar, Defender, Deslocar, Usar Item
  const handleQuickAttack = async () => {
    const primaryAttack = myComputedDnd5e?.attacks[0];
    const strAttr = myCharacter?.sheet.attributes.find((a) => a.key === 'str');
    const mod = primaryAttack ? primaryAttack.attackBonus : strAttr ? computeDndMod(strAttr.value) + 2 : 4;
    const resolvedWeaponStyle = myToken
      ? resolveEquippedWeaponStyle(myToken, myCharacter ?? undefined, undefined, primaryAttack?.name)
      : 'sword';
    const fallbackWeaponLabels: Record<typeof resolvedWeaponStyle, string> = {
      sword: 'Ataque com Espada',
      dual_daggers: 'Golpe Duplo de Adagas',
      axe: 'Machadada Pesada',
      spear: 'Estocada de Lança',
      magic: 'Disparo Arcano',
      shield: 'Defesa com Escudo',
    };
    const attackLabel = primaryAttack ? primaryAttack.name : fallbackWeaponLabels[resolvedWeaponStyle];

    if (myToken && onCombatAction) {
      if (isTokenDefeated(myToken, myCharacter ?? undefined)) {
        showQuickFeedback('Seu personagem está derrotado (0 PV) e precisa recuperar vida antes de agir.');
        return;
      }
      const target = findBestCombatTarget(
        myToken,
        effectiveMapState.tokens,
        selectedTokenId && selectedTokenId !== myToken.id ? selectedTokenId : null,
        characters
      );
      const actionType = resolvedWeaponStyle === 'magic' ? 'spell_cast' : 'sword_attack';
      const parsedDmg = parseDamageFormula(primaryAttack?.damageFormula);
      setFocusRequest({ tokenId: myToken.id, nonce: Date.now() });
      try {
        const res = await onCombatAction({
          attackerTokenId: myToken.id,
          targetTokenId: target?.id,
          actionType,
          weaponStyle: resolvedWeaponStyle,
          attackBonus: mod,
          damageDiceCount: parsedDmg.count,
          damageDieSides: parsedDmg.sides,
          damageBonus: parsedDmg.bonus,
          label: attackLabel,
        });
        if (res?.outcome === 'defeated') {
          showQuickFeedback(`Golpe decisivo! ${res.targetName ?? 'Alvo'} foi derrotado!`);
        } else if (res?.outcome === 'hit') {
          showQuickFeedback(`Acertou ${res.targetName ?? 'alvo'} (${res.damage ?? 0} de dano)!`);
        } else if (res?.outcome === 'blocked') {
          showQuickFeedback(`${res.targetName ?? 'Alvo'} bloqueou o golpe com o escudo!`);
        } else {
          showQuickFeedback(`Ataque errou ${res?.targetName ? res.targetName : 'o alvo'} (0 de dano).`);
        }
        return;
      } catch (err) {
        showQuickFeedback(err instanceof Error ? err.message : 'Não foi possível executar o ataque.');
        return;
      }
    }

    if (myToken) {
      setAttackPulseTokenId(myToken.id);
      setSelectedTokenId(myToken.id);
      setFocusRequest({ tokenId: myToken.id, nonce: Date.now() });
    }
    await handleRoll({ die: 'd20', count: 1, modifier: mod, label: `Ataque: ${attackLabel}` });
    const masteryNote =
      primaryAttack?.mastery && primaryAttack.masteryUnlocked
        ? ` [Maestria: ${WEAPON_MASTERIES[primaryAttack.mastery].name}]`
        : '';
    await onSendMessage(
      `⚔️ ${myCharacter?.name ?? user.name} ataca com ${primaryAttack?.name ?? 'sua arma'} (${formatSigned(mod)} · ${primaryAttack?.damageFormula ?? 'dano corpo a corpo'})${masteryNote}!`
    );
    showQuickFeedback('Ataque rolado e enviado ao histórico!');
  };

  const handleQuickDefend = async () => {
    if (myToken && onCombatAction) {
      if (isTokenDefeated(myToken, myCharacter ?? undefined)) {
        showQuickFeedback('Seu personagem está derrotado (0 PV) e não pode defender.');
        return;
      }
      setSelectedTokenId(myToken.id);
      try {
        await onCombatAction({
          attackerTokenId: myToken.id,
          actionType: 'shield_defend',
          weaponStyle: 'shield',
          label: 'Defesa com Escudo',
        });
        showQuickFeedback('Escudo erguido! Postura defensiva (+2 CA) ativada.');
        return;
      } catch (err) {
        showQuickFeedback(err instanceof Error ? err.message : 'Não foi possível defender.');
        return;
      }
    }
    if (myToken) {
      setSelectedTokenId(myToken.id);
    }
    await onSendMessage(
      `🛡️ ${myCharacter?.name ?? user.name} ergue o escudo e assume postura defensiva (+2 CA até o próximo turno)!`
    );
    showQuickFeedback('Postura defensiva ativada!');
  };

  const handleQuickMove = () => {
    setActiveTool('select');
    if (myToken) {
      setSelectedTokenId(myToken.id);
      setFocusRequest({ tokenId: myToken.id, nonce: Date.now() });
      showQuickFeedback(
        session.allowPlayerMovement
          ? `Arraste a miniatura ${myToken.name} no tabuleiro 3D para se deslocar.`
          : 'Aguardando o Mestre liberar a movimentação.'
      );
    } else {
      showQuickFeedback('Sua miniatura ainda não foi posicionada pelo Mestre.');
    }
  };

  const handleQuickUseItem = async () => {
    if (!myCharacter) return;
    const potion = myCharacter.sheet.inventory.find(
      (it) => it.quantity > 0 && it.name.toLowerCase().includes('poção')
    );
    if (!potion) {
      setTopTab('inventario');
      showQuickFeedback('Selecione um item no seu inventário.');
      return;
    }
    const nextInv = myCharacter.sheet.inventory.map((it) =>
      it.id === potion.id ? { ...it, quantity: Math.max(0, it.quantity - 1) } : it
    );
    const nextRes = myCharacter.sheet.resources.map((r) =>
      r.key === 'hp' ? { ...r, current: Math.min(r.max, r.current + 12) } : r
    );
    await onSaveCharacter(myCharacter.id, myCharacter.name, {
      ...myCharacter.sheet,
      inventory: nextInv,
      resources: nextRes,
    });
    await onSendMessage(`🧪 ${myCharacter.name} utilizou ${potion.name} (+12 PV)!`);
    showQuickFeedback(`${potion.name} utilizada (+12 PV)!`);
  };

  const topNavItems: Array<{ id: PlayerTopTab; label: string; icon: React.ReactNode }> = [
    { id: 'jogador', label: 'Jogador', icon: <UserIcon className="w-5 h-5" /> },
    { id: 'ficha', label: 'Ficha', icon: <BookOpen className="w-5 h-5" /> },
    { id: 'inventario', label: 'Inventário', icon: <Backpack className="w-5 h-5" /> },
    { id: 'pericias', label: 'Perícias', icon: <Award className="w-5 h-5" /> },
    { id: 'magias', label: 'Magias', icon: <BookMarked className="w-5 h-5" /> },
    { id: 'diario', label: 'Diário', icon: <NotebookPen className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-[100dvh] xl:h-[100dvh] xl:max-h-[100dvh] w-full max-w-[100vw] xl:overflow-hidden bg-[#08070F] text-[#EAE4F4] flex flex-col">
      {/* =================================================================== */}
      {/* BARRA SUPERIOR DO JOGADOR (idêntica à Referência 2)                 */}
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

          {/* Navegação Central do Jogador (6 abas) */}
          <nav
            aria-label="Navegação do Jogador"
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

          {/* Badge da Campanha + Controles */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="px-4 py-1.5 rounded-xl bg-[#130F22] border border-[#D4A84A]/60 text-center hidden sm:block">
              <div className="text-xs font-bold text-[#FAF6EE] leading-tight">
                {campaign.title}
              </div>
              <div className="flex items-center justify-center gap-1.5 text-[10px] text-[#C8BED8]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#4ADE80]" />
                <span>Sessão ao vivo</span>
              </div>
            </div>

            {isDemoMode && onSwitchRole && (
              <button
                type="button"
                onClick={() => onSwitchRole('gm')}
                title="Alternar para Interface do Mestre"
                className="px-2.5 py-1.5 rounded-lg bg-[#18132A] border border-[#3E3261] text-[11px] font-semibold text-[#F4D58D] hover:border-[#D4A84A] flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#C084FC]" />
                <span className="hidden sm:inline">Mestre</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTopTab('ficha')}
              title="Configurações / Ficha do Personagem"
              aria-label="Configurações da ficha"
              className="w-9 h-9 rounded-lg bg-[#151024] border border-[#3A2E56] flex items-center justify-center text-[#E6BE68] hover:border-[#D4A84A] cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>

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
      {/* ABA PRINCIPAL: JOGADOR (Composição exata da Referência 2)           */}
      {/* =================================================================== */}
      {topTab === 'jogador' && (
        <div className="flex-1 min-h-0 max-w-[1920px] w-full mx-auto p-2 grid grid-cols-1 xl:grid-cols-[clamp(220px,16.4vw,248px)_minmax(0,1fr)_clamp(270px,20.4vw,308px)] gap-2.5 xl:overflow-hidden">
          {/* ---------------- PAINEL ESQUERDO (FICHA RESUMIDA) ---------------- */}
          <aside className="flex flex-col gap-2.5 min-w-0 min-h-0 xl:h-full">
            {/* Card Principal: Retrato + CA + PV + Atributos */}
            <section className="vtt-gold-panel rounded-xl p-3 flex flex-col gap-2 shrink-0">
              {myCharacter ? (
                <>
                  <div className="flex items-start gap-3">
                    {/* Retrato com Badge CA acoplado na base */}
                    <div className="relative shrink-0 pb-3">
                      <CharacterPortrait
                        name={myCharacter.name}
                        sheet={myCharacter.sheet}
                        size="lg"
                      />
                      {myCharacter.ownerUserId === user.id && (
                        <button
                          type="button"
                          onClick={() => setShowPortraitModal(true)}
                          title={
                            myCharacter.sheet.avatarIsCustom
                              ? 'Trocar foto do personagem'
                              : 'Alterar foto do personagem'
                          }
                          aria-label="Alterar foto do personagem"
                          className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-[#2B1C54] border border-[#E6C56F] text-[#F4D58D] hover:bg-[#3D2875] flex items-center justify-center shadow-md cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <div className="absolute left-1/2 -translate-x-1/2 bottom-0 px-2.5 py-0.5 rounded-full bg-[#120E20] border border-[#D4A84A]/80 shadow-md flex items-center gap-1 whitespace-nowrap">
                        <Shield className="w-3 h-3 text-[#F5CB69]" />
                        <span className="text-[11px] font-bold text-[#FAF6EE] tabular-nums">
                          CA {acResource.current}
                        </span>
                      </div>
                    </div>

                    {/* Nome, Nível e Barra de PV */}
                    <div className="flex-1 min-w-0 pt-0.5">
                      <h2 className="text-lg font-bold text-[#FAF6EE] leading-tight truncate">
                        {myCharacter.name}
                      </h2>
                      <div className="text-xs text-[#C8BED8] mt-0.5">
                        {myCharacter.sheet.levelOrRank || 'Nível 1'}
                      </div>

                      <div className="mt-3">
                        <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                          <span className="text-[#C8BED8]">PV</span>
                          <span className="text-[#FAF6EE]">
                            {hpResource.current} / {hpResource.max}
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full rounded-full bg-[#241E38] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              hpPct > 50
                                ? 'bg-[#4ADE80]'
                                : hpPct > 25
                                  ? 'bg-[#FACC15]'
                                  : 'bg-[#EF4444]'
                            }`}
                            style={{ width: `${hpPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Atributos (clicáveis para rolar 1d20 + mod!) */}
                  <div className="pt-2 border-t border-[#2A2242]">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4D58D]">
                        <UserIcon className="w-3.5 h-3.5" />
                        <span>Atributos</span>
                      </div>
                      <span className="text-[10px] text-[#8E84A8]">Clique p/ rolar</span>
                    </div>

                    <div className="space-y-1">
                      {myCharacter.sheet.attributes.map((attr) => {
                        const mod = computeDndMod(attr.value);
                        return (
                          <button
                            key={attr.key}
                            type="button"
                            onClick={() =>
                              void handleRoll({
                                die: 'd20',
                                count: 1,
                                modifier: mod,
                                label: attr.label,
                              })
                            }
                            title={`Rolar teste de ${attr.label} (1d20${formatMod(mod)})`}
                            className="w-full flex items-center justify-between px-2 py-1 rounded-lg hover:bg-[#1E1736] transition-colors text-xs cursor-pointer"
                          >
                            <span className="flex items-center gap-2 font-semibold text-[#EAE4F4]">
                              {getAttrIcon(attr.key)}
                              <span>{attr.shortLabel}</span>
                            </span>
                            <span className="tabular-nums font-semibold text-[#D8D1E2]">
                              {attr.value}
                            </span>
                            <span
                              className={`tabular-nums font-bold w-8 text-right ${
                                mod > 0 ? 'text-[#4ADE80]' : 'text-[#C8BED8]'
                              }`}
                            >
                              {formatMod(mod)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-4 text-center space-y-3">
                  <p className="text-xs text-[#C8BED8]">Nenhum personagem vinculado ainda.</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (campaign.systemId === 'dnd5e') {
                        setShowDndCreator(true);
                      } else {
                        void onCreateCharacter(user.name, false).then(() => setTopTab('ficha'));
                      }
                    }}
                    className="vtt-purple-btn px-3.5 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
                  >
                    Criar Meu Personagem
                  </button>
                </div>
              )}
            </section>

            {/* Card Perícias (Principais) */}
            <section className="vtt-gold-panel rounded-xl p-3 flex flex-col gap-1.5 flex-1 min-h-0 overflow-hidden">
              <div className="flex items-center justify-between pb-1.5 border-b border-[#2A2242] shrink-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F4D58D]">
                  <Award className="w-3.5 h-3.5" />
                  <span>
                    Perícias <span className="font-normal text-[#C8B98E]">(Principais)</span>
                  </span>
                </div>
              </div>

              <div className="space-y-1 flex-1 min-h-0 overflow-y-auto pr-0.5">
                {(myCharacter?.sheet.skills ?? []).slice(0, 4).map((skill) => (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() =>
                      void handleRoll({
                        die: 'd20',
                        count: 1,
                        modifier: skill.rank,
                        label: skill.name,
                      })
                    }
                    title={`Rolar ${skill.name} (1d20+${skill.rank})`}
                    className="w-full flex items-center justify-between px-2 py-1 rounded-lg hover:bg-[#1E1736] transition-colors text-xs cursor-pointer"
                  >
                    <span className="flex items-center gap-2 text-[#EAE4F4]">
                      {getSkillIcon(skill.name)}
                      <span>{skill.name}</span>
                    </span>
                    <span className="font-bold tabular-nums text-[#4ADE80]">
                      +{skill.rank}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </aside>

          {/* ---------------- ÁREA CENTRAL (MAPA 3D + DADOS + AÇÕES RÁPIDAS) ---------------- */}
          <section className="flex flex-col gap-2.5 min-w-0 min-h-0 xl:h-full">
            <div className="vtt-gold-panel rounded-xl p-2 flex flex-col gap-1.5 flex-1 min-h-[340px] xl:min-h-0 overflow-hidden">
              {/* Cabeçalho do Mapa do Jogador (idêntico à Referência 2) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#2A2242]">
                <div className="flex items-center gap-2.5">
                  <img
                    src={campaignBannerCitadel}
                    alt={campaign.title}
                    className="w-10 h-8 rounded-md object-cover border border-[#D4A84A]/65 shrink-0"
                  />
                  <div>
                    <div className="text-sm font-bold text-[#FAF6EE] leading-tight">
                      {campaign.title}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#C8BED8]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#4ADE80]" />
                      <span>Sessão ao vivo</span>
                      {!session.allowPlayerMovement && (
                        <span className="text-[#F4D58D] ml-1">· Movimento aguardando Mestre</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Ferramentas do Jogador no Mapa */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    title="Selecionar e mover minha miniatura"
                    onClick={() => setActiveTool('select')}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center border cursor-pointer ${
                      activeTool === 'select'
                        ? 'vtt-purple-tab text-white'
                        : 'bg-[#151125] border-[#31284D] text-[#D8D1E2] hover:border-[#D4A84A]'
                    }`}
                  >
                    <MousePointer2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Alternar grade tática"
                    onClick={() =>
                      setLocalGridOverride((prev) =>
                        prev === null ? !mapState.gridVisible : !prev
                      )
                    }
                    className={`w-8 h-8 rounded-lg flex items-center justify-center border cursor-pointer ${
                      effectiveMapState.gridVisible
                        ? 'bg-[#231A3D] border-[#8B5CF6] text-[#E9D5FF]'
                        : 'bg-[#151125] border-[#31284D] text-[#D8D1E2] hover:border-[#D4A84A]'
                    }`}
                  >
                    <Grid3X3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Sinalizar ponto tático no mapa (ping)"
                    onClick={() =>
                      setActiveTool((prev) => (prev === 'freeArea' ? 'select' : 'freeArea'))
                    }
                    className={`w-8 h-8 rounded-lg flex items-center justify-center border cursor-pointer ${
                      activeTool === 'freeArea'
                        ? 'vtt-purple-tab text-white'
                        : 'bg-[#151125] border-[#31284D] text-[#D8D1E2] hover:border-[#D4A84A]'
                    }`}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Centralizar câmera no meu personagem"
                    onClick={() => {
                      if (myToken) {
                        setSelectedTokenId(myToken.id);
                        setFocusRequest({ tokenId: myToken.id, nonce: Date.now() });
                      }
                    }}
                    className="w-8 h-8 rounded-lg bg-[#151125] border border-[#31284D] text-[#D8D1E2] hover:border-[#D4A84A] hover:text-[#F4D58D] flex items-center justify-center cursor-pointer"
                  >
                    <Crosshair className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Tela cheia"
                    onClick={toggleFullscreen}
                    className="w-8 h-8 rounded-lg bg-[#151125] border border-[#31284D] text-[#D8D1E2] hover:border-[#D4A84A] hover:text-[#F4D58D] flex items-center justify-center cursor-pointer"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Palco 3D Compartilhado (Apenas áreas reveladas e tokens permitidos!) */}
              <div className="relative flex-1 min-h-[260px] xl:min-h-0 rounded-lg overflow-hidden border border-[#3B2E58]">
                <TacticalMap3D
                  mapState={effectiveMapState}
                  mode="player"
                  currentUserId={user.id}
                  allowPlayerMovement={session.allowPlayerMovement}
                  activeTool={activeTool}
                  characters={characters}
                  selectedTokenId={selectedTokenId}
                  onSelectToken={setSelectedTokenId}
                  selectedElementId={null}
                  onSelectElement={() => {}}
                  attackPulseTokenId={attackPulseTokenId}
                  combatAction={activeCombatAction}
                  focusRequest={focusRequest}
                  onMoveToken={(id, x, y, f) => void onMoveToken(id, x, y, f)}
                  onMapPing={() => showQuickFeedback('Sinal tático marcado no mapa!')}
                />

                <Dice3DOverlay
                  roll={
                    activeRollAnimation && !activeRollAnimation.isSecretGmRoll
                      ? activeRollAnimation
                      : null
                  }
                  onDismiss={() => onDismissRollAnimation?.()}
                />

                {actionToast && (
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-lg bg-[#161028]/95 border border-[#D4A84A]/70 text-xs font-medium text-[#F4D58D] shadow-lg">
                    {actionToast}
                  </div>
                )}
              </div>
            </div>

            {/* Faixa Inferior: Rolagem de Dados + Ações Rápidas (lado a lado, Referência 2) */}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)] gap-2.5 shrink-0">
              <DiceRollerBar isGm={false} rolling={rolling} onRoll={handleRoll} />

              <div className="vtt-gold-panel rounded-xl px-3 py-2 flex flex-col justify-between gap-1.5 h-full">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#E6BE68]" />
                  <h3 className="text-xs sm:text-sm font-semibold text-[#F4D58D] tracking-wide">
                    Ações Rápidas
                  </h3>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleQuickAttack()}
                    className="py-2 px-1.5 rounded-lg bg-[#1A152C] border border-[#3B305E] hover:border-[#D4A84A] hover:bg-[#251D42] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#F6F1E6] transition-all cursor-pointer"
                  >
                    <Swords className="w-4 h-4 text-[#EAE4F4]" />
                    <span>Atacar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleQuickDefend()}
                    className="py-2 px-1.5 rounded-lg bg-[#1A152C] border border-[#3B305E] hover:border-[#D4A84A] hover:bg-[#251D42] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#F6F1E6] transition-all cursor-pointer"
                  >
                    <Shield className="w-4 h-4 text-[#EAE4F4]" />
                    <span>Defender</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleQuickMove}
                    className="py-2 px-1.5 rounded-lg bg-[#1A152C] border border-[#3B305E] hover:border-[#D4A84A] hover:bg-[#251D42] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#F6F1E6] transition-all cursor-pointer"
                  >
                    <Footprints className="w-4 h-4 text-[#EAE4F4]" />
                    <span>Deslocar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleQuickUseItem()}
                    className="py-2 px-1.5 rounded-lg bg-[#1A152C] border border-[#3B305E] hover:border-[#D4A84A] hover:bg-[#251D42] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-[#F6F1E6] transition-all cursor-pointer"
                  >
                    <Backpack className="w-4 h-4 text-[#EAE4F4]" />
                    <span>Usar Item</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* ---------------- PAINEL DIREITO (CHAT + HISTÓRICO DE ROLAGENS) ---------------- */}
          <aside className="flex flex-col gap-2.5 min-w-0 min-h-0 xl:h-full">
            {/* Chat da Mesa */}
            <section className="vtt-gold-panel rounded-xl p-3 flex flex-col flex-[1.25] min-h-[200px] xl:min-h-0 overflow-hidden">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4D58D] pb-1.5 border-b border-[#2A2242] shrink-0">
                <MessageCircle className="w-4 h-4 text-[#E6BE68]" />
                <span>Chat da Mesa</span>
              </div>

              <div className="flex-1 min-h-0 my-2 space-y-2 overflow-y-auto pr-1">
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

              <form onSubmit={handleSendChat} className="flex items-center gap-1.5 pt-1 shrink-0">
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

            {/* Histórico de Rolagens (somente públicas) */}
            <div className="flex-1 min-h-[160px] xl:min-h-0">
              <DiceHistoryPanel rolls={visibleRolls} variant="sidebar" />
            </div>
          </aside>
        </div>
      )}

      {/* =================================================================== */}
      {/* ABAS SECUNDÁRIAS DO JOGADOR (Ficha, Inventário, Perícias, Magias, Diário) */}
      {/* =================================================================== */}
      {topTab === 'ficha' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-5xl w-full mx-auto p-6">
          <div className="vtt-gold-panel rounded-xl p-6">
            {myCharacter ? (
              <CharacterSheetEditor
                character={myCharacter}
                systemId={campaign.systemId}
                readOnly={myCharacter.ownerUserId !== user.id}
                isGm={false}
                campaignRules={campaign.rules ?? DEFAULT_CAMPAIGN_DND5E_RULES}
                onSave={onSaveCharacter}
                onDelete={onDeleteCharacter}
                onRollDice={(payload) => handleRoll(payload)}
              />
            ) : (
              <div className="text-center py-8 space-y-3">
                <p className="text-sm text-[#C8BED8]">Você ainda não possui ficha nesta campanha.</p>
                <button
                  type="button"
                  onClick={() => {
                    if (campaign.systemId === 'dnd5e') {
                      setShowDndCreator(true);
                    } else {
                      void onCreateCharacter(user.name, false);
                    }
                  }}
                  className="vtt-purple-btn px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
                >
                  {campaign.systemId === 'dnd5e'
                    ? 'Criar Personagem D&D 2024 (SRD 5.2.1)'
                    : 'Criar Ficha de Personagem'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {showDndCreator && (
        <Dnd5eCharacterCreatorModal
          campaignRules={campaign.rules ?? DEFAULT_CAMPAIGN_DND5E_RULES}
          initialName={user.name}
          onClose={() => setShowDndCreator(false)}
          onComplete={async ({ name, sheet }) => {
            await onCreateCharacter(name, false, sheet);
            setShowDndCreator(false);
          }}
        />
      )}

      {showPortraitModal && myCharacter && (
        <CharacterPortraitModal
          characterName={myCharacter.name}
          sheet={myCharacter.sheet}
          onClose={() => setShowPortraitModal(false)}
          onSave={async ({ avatarUrl, avatarIsCustom }) => {
            const nextSheet: CharacterSheetData = {
              ...myCharacter.sheet,
              avatarUrl,
              avatarIsCustom,
            };
            await onSaveCharacter(myCharacter.id, myCharacter.name, nextSheet);
            showQuickFeedback(
              avatarIsCustom
                ? 'Foto do personagem salva!'
                : 'Retrato automático (Raça + Classe) restaurado!'
            );
          }}
        />
      )}

      {topTab === 'inventario' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-4xl w-full mx-auto p-6">
          <div className="vtt-gold-panel rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#F4D58D]">
                  Inventário de {myCharacter?.name ?? user.name}
                </h2>
                {myComputedDnd5e && myCharacter?.sheet.dnd5e && (
                  <p className="text-xs text-[#ABA0C4] mt-0.5">
                    Carga: <strong className={myComputedDnd5e.encumbered ? 'text-[#F87171]' : 'text-white'}>{myComputedDnd5e.totalWeightLb.toFixed(1)} lb</strong> /{' '}
                    {myComputedDnd5e.carryingCapacityLb} lb · Ouro:{' '}
                    <strong className="text-[#F4D58D]">{myCharacter.sheet.dnd5e.goldGp} PO</strong>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setTopTab('ficha')}
                className="px-3 py-1.5 rounded-lg bg-[#1A142D] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] cursor-pointer"
              >
                Gerenciar na Ficha
              </button>
            </div>
            <div className="space-y-2">
              {(myCharacter?.sheet.inventory ?? []).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-3 rounded-lg bg-[#120E20] border border-[#2C2446]"
                >
                  <div>
                    <div className="text-sm font-semibold text-white flex items-center gap-2">
                      <span>{item.name}</span>
                      <span className="text-xs text-[#F4D58D]">×{item.quantity}</span>
                      {item.equipped && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#163626] border border-[#22C55E]/50 text-[#86EFAC]">
                          Equipado
                        </span>
                      )}
                    </div>
                    {item.notes && <div className="text-xs text-[#ABA0C4]">{item.notes}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    {item.weight && <span className="text-xs text-[#8E84A8]">{item.weight}</span>}
                    <button
                      type="button"
                      onClick={() =>
                        void onSendMessage(`🎒 ${myCharacter?.name} usa ${item.name}.`)
                      }
                      className="px-2.5 py-1 rounded bg-[#23193E] border border-[#6D28D9] text-xs text-[#E9D5FF] cursor-pointer"
                    >
                      Usar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {topTab === 'pericias' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-4xl w-full mx-auto p-6">
          <div className="vtt-gold-panel rounded-xl p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#F4D58D]">
              Perícias & Testes de {myCharacter?.name ?? user.name}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(myCharacter?.sheet.skills ?? []).map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  onClick={() =>
                    void handleRoll({
                      die: 'd20',
                      count: 1,
                      modifier: sk.rank,
                      label: sk.name,
                    })
                  }
                  className="flex items-center justify-between p-3 rounded-lg bg-[#120E20] border border-[#2C2446] hover:border-[#D4A84A] text-left cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-white">{sk.name}</div>
                    <div className="text-[11px] text-[#9E93B8]">
                      {sk.proficient ? 'Proficiente' : 'Sem proficiência'}
                    </div>
                  </div>
                  <span className="text-sm font-bold text-[#4ADE80] tabular-nums">
                    {formatMod(sk.rank)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {topTab === 'magias' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-4xl w-full mx-auto p-6">
          <div className="vtt-gold-panel rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#F4D58D]">
                  Grimório de Magias &amp; Recursos
                </h2>
                {myComputedDnd5e?.spellcastingAbility && (
                  <p className="text-xs text-[#C8BED8] mt-0.5">
                    CD de Resistência:{' '}
                    <strong className="text-[#F4D58D]">{myComputedDnd5e.spellSaveDc}</strong> · Ataque
                    Mágico:{' '}
                    <strong className="text-[#4ADE80]">
                      {formatSigned(myComputedDnd5e.spellAttackBonus ?? 0)}
                    </strong>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setTopTab('ficha')}
                className="px-3 py-1.5 rounded-lg bg-[#1A142D] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] cursor-pointer"
              >
                Preparar Magias na Ficha
              </button>
            </div>

            {myComputedDnd5e && myCharacter?.sheet.dnd5e && myComputedDnd5e.spellcastingAbility ? (
              <div className="space-y-4">
                {/* Espaços de Magia */}
                <div className="flex flex-wrap gap-2">
                  {Object.entries(myComputedDnd5e.spellSlots.standard)
                    .filter(([, max]) => max > 0)
                    .map(([circleStr, max]) => {
                      const circle = Number(circleStr);
                      const used = myCharacter.sheet.dnd5e!.spellSlotsUsed[circle] ?? 0;
                      const rem = Math.max(0, max - used);
                      return (
                        <div
                          key={circle}
                          className="px-3 py-2 rounded-lg bg-[#120E20] border border-[#3B2E63] text-xs"
                        >
                          <div className="text-[#ABA0C4]">{circle}º Círculo</div>
                          <div className="font-mono font-bold text-[#F4D58D] tabular-nums">
                            {rem} / {max}
                          </div>
                        </div>
                      );
                    })}
                  {myComputedDnd5e.spellSlots.pactSlots > 0 && (
                    <div className="px-3 py-2 rounded-lg bg-[#1C1232] border border-[#9333EA] text-xs">
                      <div className="text-[#D8B4FE]">
                        Pacto ({myComputedDnd5e.spellSlots.pactSlotLevel}º Círculo)
                      </div>
                      <div className="font-mono font-bold text-[#F4D58D] tabular-nums">
                        {Math.max(
                          0,
                          myComputedDnd5e.spellSlots.pactSlots -
                            myCharacter.sheet.dnd5e.pactSlotsUsed
                        )}{' '}
                        / {myComputedDnd5e.spellSlots.pactSlots}
                      </div>
                    </div>
                  )}
                </div>

                {/* Truques e Magias Preparadas */}
                <div className="space-y-2">
                  {[
                    ...myCharacter.sheet.dnd5e.cantripIds,
                    ...myCharacter.sheet.dnd5e.preparedSpellIds,
                  ]
                    .map((id) => getSpellById(id))
                    .filter((sp): sp is NonNullable<typeof sp> => Boolean(sp))
                    .map((sp) => (
                      <div
                        key={sp.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-[#120E20] border border-[#2C2446]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-white">
                            {sp.name}{' '}
                            <span className="text-xs text-[#C084FC]">
                              ({sp.level === 0 ? 'Truque' : `${sp.level}º Círculo`} · {sp.school})
                            </span>
                          </div>
                          <div className="text-xs text-[#ABA0C4] mt-0.5">
                            {sp.castingTime} · Alcance: {sp.range} · {sp.duration}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (sp.level > 0 && myCharacter.sheet.dnd5e && myCharacter.ownerUserId === user.id) {
                              const prevState = myCharacter.sheet.dnd5e;
                              const maxStd = myComputedDnd5e.spellSlots.standard[sp.level] ?? 0;
                              const usedStd = prevState.spellSlotsUsed[sp.level] ?? 0;
                              if (maxStd > usedStd) {
                                const nextState = {
                                  ...prevState,
                                  spellSlotsUsed: {
                                    ...prevState.spellSlotsUsed,
                                    [sp.level]: usedStd + 1,
                                  },
                                };
                                await onSaveCharacter(
                                  myCharacter.id,
                                  myCharacter.name,
                                  syncSheetFromDnd5e(nextState, myCharacter.sheet)
                                );
                              }
                            }
                            if (myToken && onCombatAction && !isTokenDefeated(myToken, myCharacter)) {
                              const target = findBestCombatTarget(
                                myToken,
                                effectiveMapState.tokens,
                                selectedTokenId && selectedTokenId !== myToken.id
                                  ? selectedTokenId
                                  : null,
                                characters
                              );
                              setTopTab('jogador');
                              setFocusRequest({ tokenId: myToken.id, nonce: Date.now() });
                              try {
                                await onCombatAction({
                                  attackerTokenId: myToken.id,
                                  targetTokenId: target?.id,
                                  actionType: 'spell_cast',
                                  weaponStyle: 'magic',
                                  attackBonus: myComputedDnd5e.spellAttackBonus ?? 5,
                                  damageDiceCount: sp.level === 0 ? 1 : Math.min(4, sp.level + 1),
                                  damageDieSides: sp.level === 0 ? 10 : 8,
                                  damageBonus: 0,
                                  label: sp.name,
                                  vfxColor: '#38BDF8',
                                });
                                showQuickFeedback(`${sp.name} lançada no tabuleiro 3D!`);
                                return;
                              } catch {
                                // Continua com fallback narrativo abaixo
                              }
                            }
                            if (sp.attackType && myComputedDnd5e.spellAttackBonus !== null) {
                              await handleRoll({
                                die: 'd20',
                                count: 1,
                                modifier: myComputedDnd5e.spellAttackBonus,
                                label: `Magia: ${sp.name}`,
                              });
                            }
                            await onSendMessage(
                              `✨ ${myCharacter.name} conjura ${sp.name}${
                                sp.saveAbility && myComputedDnd5e.spellSaveDc
                                  ? ` (CD ${myComputedDnd5e.spellSaveDc})`
                                  : ''
                              }!`
                            );
                            showQuickFeedback(`${sp.name} conjurada!`);
                          }}
                          className="px-3 py-1.5 rounded-lg vtt-purple-btn text-xs font-semibold text-white cursor-pointer shrink-0"
                        >
                          Conjurar
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(myCharacter?.sheet.resources ?? []).map((res) => (
                  <div
                    key={res.key}
                    className="p-4 rounded-lg bg-[#120E20] border border-[#2C2446]"
                  >
                    <div className="text-xs text-[#ABA0C4]">{res.label}</div>
                    <div className="text-xl font-bold text-[#F4D58D] tabular-nums mt-1">
                      {res.current} / {res.max}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {topTab === 'diario' && (
        <div className="flex-1 min-h-0 overflow-y-auto max-w-5xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="vtt-gold-panel rounded-xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#F4D58D]">
              Cena Atual: {session.sceneTitle}
            </h3>
            <p className="text-xs leading-relaxed text-[#D8D1E2]">{session.sceneDescription}</p>
            <h4 className="text-xs font-semibold text-[#F4D58D] pt-2">
              Anotações Pessoais do Jogador
            </h4>
            <textarea
              rows={7}
              value={journalText}
              onChange={(e) => setJournalText(e.target.value)}
              className="w-full p-3 rounded-lg bg-[#120E20] border border-[#2C2446] text-xs text-[#EAE4F4] focus:outline-none focus:border-[#D4A84A]"
            />
          </div>
          <div className="vtt-gold-panel rounded-xl p-5">
            <h3 className="font-display text-base font-bold text-[#F4D58D] mb-3">
              Acontecimentos da Sessão
            </h3>
            <SessionEventLog events={events} />
          </div>
        </div>
      )}
    </div>
  );
}
