import React, { useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Backpack,
  BookOpen,
  Camera,
  CheckCircle2,
  Dices,
  Heart,
  Moon,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Trash2,
} from 'lucide-react';
import {
  ABILITY_KEYS,
  ABILITY_META,
  DEFAULT_CAMPAIGN_DND5E_RULES,
  SRD_521_ATTRIBUTION_TEXT,
  SRD_EQUIPMENT,
  WEAPON_MASTERIES,
  applyDnd5eRest,
  computeCharacterSheet,
  formatSigned,
  getBackgroundById,
  getClassById,
  getSpeciesById,
  getSpellById,
  getSpellsForClass,
  isArmorCategory,
  syncSheetFromDnd5e,
} from '../rules/dnd5e2024';
import type {
  CampaignDnd5eRules,
  CharacterEquipmentEntry,
  Dnd5eCharacterState,
} from '../rules/dnd5e2024';
import type { Character, CharacterSheetData, DieType } from '../shared/types';
import { CharacterPortrait } from './CharacterPortrait';
import { CharacterPortraitModal } from './CharacterPortraitModal';
import { Dnd5eCharacterCreatorModal } from './Dnd5eCharacterCreatorModal';
import { Dnd5eLevelUpModal } from './Dnd5eLevelUpModal';

export interface SheetRollPayload {
  die: DieType;
  count: number;
  modifier: number;
  label: string;
}

interface Dnd5eCharacterSheetViewProps {
  character: Character;
  dnd5eState: Dnd5eCharacterState;
  canEdit: boolean;
  isGm?: boolean;
  campaignRules?: CampaignDnd5eRules;
  onSave: (characterId: string, name: string, sheet: CharacterSheetData) => Promise<void>;
  onDelete?: (characterId: string) => Promise<void>;
  onRollDice?: (payload: SheetRollPayload) => Promise<void> | void;
}

type SheetTab = 'atributos' | 'combate' | 'magias' | 'habilidades' | 'equipamento' | 'biografia';

function parseDiceExpression(expr: string): { count: number; die: DieType } | null {
  const match = expr.trim().toLowerCase().match(/^(\d+)d(4|6|8|10|12|20)/);
  if (!match) return null;
  return {
    count: Math.max(1, Math.min(10, Number(match[1]))),
    die: `d${match[2]}` as DieType,
  };
}

export function Dnd5eCharacterSheetView({
  character,
  dnd5eState,
  canEdit,
  isGm = false,
  campaignRules,
  onSave,
  onDelete,
  onRollDice,
}: Dnd5eCharacterSheetViewProps) {
  const rules = campaignRules ?? DEFAULT_CAMPAIGN_DND5E_RULES;
  const [name, setName] = useState(character.name);
  const [state, setState] = useState<Dnd5eCharacterState>(dnd5eState);
  const [biography, setBiography] = useState(character.sheet.biography ?? '');
  const [portraitState, setPortraitState] = useState<{
    avatarUrl?: string;
    avatarIsCustom?: boolean;
  }>({
    avatarUrl: character.sheet.avatarUrl,
    avatarIsCustom: character.sheet.avatarIsCustom,
  });
  const [activeTab, setActiveTab] = useState<SheetTab>('atributos');
  const [showLevelUp, setShowLevelUp] = useState(false);
  const [showRecreate, setShowRecreate] = useState(false);
  const [showPortraitModal, setShowPortraitModal] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState<string>('all');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('longsword');
  const [showSpellPicker, setShowSpellPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const computed = useMemo(() => computeCharacterSheet(state), [state]);
  const cls = getClassById(state.classId);
  const species = getSpeciesById(state.speciesId);
  const bg = getBackgroundById(state.backgroundId);
  const canLevelUp = canEdit && state.level < 20 && (isGm || rules.allowPlayerLevelUp);

  const classMaxSpellCircle = useMemo(() => {
    if (computed.spellSlots.pactSlotLevel > 0) return computed.spellSlots.pactSlotLevel;
    const circles = Object.keys(computed.spellSlots.standard).map(Number);
    return circles.length > 0 ? Math.max(...circles) : 0;
  }, [computed.spellSlots]);

  const classSpellList = useMemo(
    () => getSpellsForClass(state.classId, Math.max(1, classMaxSpellCircle)),
    [state.classId, classMaxSpellCircle]
  );

  const filteredEquipmentCatalog = useMemo(() => {
    return SRD_EQUIPMENT.filter((item) => {
      if (item.category === 'magic_item' && !rules.allowMagicItemsCatalog && !isGm) {
        return false;
      }
      if (catalogFilter === 'all') return true;
      if (catalogFilter === 'weapons') return item.category.startsWith('weapon_');
      if (catalogFilter === 'armor')
        return item.category.startsWith('armor_') || item.category === 'shield';
      if (catalogFilter === 'magic') return item.category === 'magic_item' || Boolean(item.attackBonus);
      return item.category === 'tool' || item.category === 'gear';
    });
  }, [catalogFilter, rules.allowMagicItemsCatalog, isGm]);

  const persistState = async (
    nextState: Dnd5eCharacterState,
    nextName = name,
    nextBio = biography,
    toast?: string,
    nextPortrait = portraitState
  ) => {
    setState(nextState);
    if (!canEdit) return;
    setSaving(true);
    try {
      const synced = syncSheetFromDnd5e(nextState, {
        ...character.sheet,
        biography: nextBio,
        avatarUrl: nextPortrait.avatarUrl,
        avatarIsCustom: nextPortrait.avatarIsCustom,
      });
      await onSave(character.id, nextName.trim() || character.name, synced);
      if (toast) {
        setFeedback(toast);
        setTimeout(() => setFeedback(null), 2600);
      }
    } finally {
      setSaving(false);
    }
  };

  const triggerRoll = (die: DieType, count: number, modifier: number, label: string) => {
    if (!onRollDice) return;
    void onRollDice({ die, count, modifier, label: `${name}: ${label}` });
    setFeedback(`Rolou ${count}${die}${modifier !== 0 ? formatSigned(modifier) : ''} (${label})`);
    setTimeout(() => setFeedback(null), 2200);
  };

  const adjustHp = (delta: number) => {
    const nextHp = Math.max(0, Math.min(computed.maxHp, computed.currentHp + delta));
    const next = { ...state, currentHp: nextHp };
    void persistState(next);
  };

  const handleRest = (type: 'short' | 'long') => {
    const rested = applyDnd5eRest(state, type);
    void persistState(
      rested,
      name,
      biography,
      type === 'long' ? 'Descanso Longo concluído (PV e espaços restaurados).' : 'Descanso Curto aplicado.'
    );
  };

  const handleToggleEquip = (instanceId: string) => {
    const target = state.equipment.find((e) => e.instanceId === instanceId);
    if (!target) return;
    const equipping = !target.equipped;

    const nextEquip: CharacterEquipmentEntry[] = state.equipment.map((item) => {
      if (item.instanceId === instanceId) {
        return { ...item, equipped: equipping };
      }
      // Se estiver equipando outra armadura ou escudo, desequipa o anterior do mesmo tipo
      if (equipping && isArmorCategory(target.category) && isArmorCategory(item.category)) {
        return { ...item, equipped: false };
      }
      if (equipping && target.category === 'shield' && item.category === 'shield') {
        return { ...item, equipped: false };
      }
      return item;
    });

    void persistState(
      { ...state, equipment: nextEquip },
      name,
      biography,
      `${target.name} ${equipping ? 'equipado' : 'desequipado'} (CA e ataques recalculados).`
    );
  };

  const handleAddEquipmentFromCatalog = () => {
    const def = SRD_EQUIPMENT.find((e) => e.id === selectedCatalogId);
    if (!def) return;
    const entry: CharacterEquipmentEntry = {
      instanceId: `eq-${def.id}-${Date.now()}`,
      itemId: def.id,
      name: def.name,
      category: def.category,
      quantity: 1,
      weightLb: def.weightLb,
      equipped: false,
      attuned: false,
      notes: def.description,
    };
    void persistState(
      { ...state, equipment: [...state.equipment, entry] },
      name,
      biography,
      `${def.name} adicionado ao inventário.`
    );
  };

  const handleRemoveEquipment = (instanceId: string) => {
    void persistState({
      ...state,
      equipment: state.equipment.filter((e) => e.instanceId !== instanceId),
    });
  };

  const handleSpendOrRestoreSlot = (circle: number, delta: number) => {
    const maxForCircle = computed.spellSlots.standard[circle] ?? 0;
    const used = state.spellSlotsUsed?.[circle] ?? 0;
    const nextUsed = Math.max(0, Math.min(maxForCircle, used + delta));
    void persistState({
      ...state,
      spellSlotsUsed: { ...(state.spellSlotsUsed ?? {}), [circle]: nextUsed },
    });
  };

  const handleCastSpell = (spellId: string) => {
    const spell = getSpellById(spellId);
    if (!spell) return;

    if (spell.level > 0 && canEdit) {
      if (computed.spellSlots.pactSlots > 0) {
        const availablePact = computed.spellSlots.pactSlots - (state.pactSlotsUsed ?? 0);
        if (availablePact > 0 && computed.spellSlots.pactSlotLevel >= spell.level) {
          void persistState({ ...state, pactSlotsUsed: (state.pactSlotsUsed ?? 0) + 1 });
        }
      } else {
        // Encontra o menor círculo disponível >= spell.level
        const circle = Object.keys(computed.spellSlots.standard)
          .map(Number)
          .sort((a, b) => a - b)
          .find(
            (c) =>
              c >= spell.level &&
              (state.spellSlotsUsed?.[c] ?? 0) < (computed.spellSlots.standard[c] ?? 0)
          );
        if (circle) {
          handleSpendOrRestoreSlot(circle, 1);
        }
      }
    }

    if (spell.attackType && computed.spellAttackBonus !== null) {
      triggerRoll('d20', 1, computed.spellAttackBonus, `${spell.name} (Ataque Mágico)`);
    } else if (spell.damageDice) {
      const parsed = parseDiceExpression(spell.damageDice);
      if (parsed) {
        triggerRoll(parsed.die, parsed.count, 0, `${spell.name} (${spell.damageType ?? 'Efeito'})`);
      }
    } else {
      setFeedback(`Conjurou ${spell.name}!`);
      setTimeout(() => setFeedback(null), 2200);
    }
  };

  const togglePreparedSpell = (spellId: string, isCantrip: boolean) => {
    if (isCantrip) {
      const exists = state.cantripIds.includes(spellId);
      const next = exists
        ? state.cantripIds.filter((id) => id !== spellId)
        : [...state.cantripIds, spellId];
      void persistState({ ...state, cantripIds: next });
    } else {
      const exists = state.preparedSpellIds.includes(spellId);
      const next = exists
        ? state.preparedSpellIds.filter((id) => id !== spellId)
        : [...state.preparedSpellIds, spellId];
      void persistState({ ...state, preparedSpellIds: next });
    }
  };

  const xpPercent = computed.nextLevelXp
    ? Math.min(100, Math.round((state.xp / computed.nextLevelXp) * 100))
    : 100;

  return (
    <div className="space-y-4 text-[#ECE4D4]">
      {/* Cabeçalho da Ficha D&D 2024 */}
      <div className="rounded-xl border border-[#C9A24B]/45 bg-gradient-to-r from-[#22173F] via-[#1B1332] to-[#161028] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3.5">
            <div className="relative shrink-0">
              <CharacterPortrait
                name={name}
                sheet={{
                  ...character.sheet,
                  avatarUrl: portraitState.avatarUrl,
                  avatarIsCustom: portraitState.avatarIsCustom,
                }}
                speciesId={state.speciesId}
                classId={state.classId}
                size="lg"
                className="!h-20 !w-20"
              />
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowPortraitModal(true)}
                  title={
                    portraitState.avatarIsCustom
                      ? 'Trocar foto do personagem'
                      : 'Alterar foto do personagem'
                  }
                  aria-label="Alterar foto do personagem"
                  className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-[#E6C56F] bg-[#2D1D58] text-[#F4D58D] shadow hover:bg-[#3F2978] cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {canEdit ? (
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="rounded border border-[#C9A24B]/35 bg-black/35 px-2.5 py-1 font-serif text-lg font-bold text-[#F4D58D] outline-none focus:border-[#E6C56F]"
                  />
                ) : (
                <h2 className="font-serif text-xl font-bold text-[#F4D58D]">{name}</h2>
              )}
              <span className="rounded-md border border-[#C9A24B]/45 bg-[#311F61] px-2.5 py-0.5 text-xs font-bold text-[#F4D58D]">
                Nível {state.level}
              </span>
              <span className="rounded-md border border-purple-400/35 bg-purple-950/50 px-2 py-0.5 text-[11px] text-purple-200">
                D&amp;D 2024 · SRD 5.2.1
              </span>
            </div>
            <p className="mt-1 text-xs text-[#D4C5A3]">
              <strong>{species.name}</strong> ({state.size}) · <strong>{cls.name}</strong>
              {state.level >= 3 && state.subclassId === cls.subclass.id
                ? ` (${cls.subclass.name})`
                : ''}{' '}
              · Antecedente <strong>{bg.name}</strong> · {state.alignment ?? 'Neutro e Bom'}
            </p>

            {/* Barra de XP */}
            <div className="mt-2.5 flex max-w-md items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/50">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-yellow-300"
                  style={{ width: `${xpPercent}%` }}
                />
              </div>
              <span className="text-[10px] font-semibold text-[#C9A24B]">
                {rules.progressionMode === 'milestone'
                  ? 'Progressão por Marco'
                  : computed.nextLevelXp
                    ? `XP ${state.xp.toLocaleString('pt-BR')} / ${computed.nextLevelXp.toLocaleString('pt-BR')}`
                    : 'Nível Máximo (20)'}
              </span>
            </div>
            </div>
          </div>

          {/* Ações Rápidas da Ficha */}
          <div className="flex flex-wrap items-center gap-1.5">
            {canLevelUp && (
              <button
                type="button"
                onClick={() => setShowLevelUp(true)}
                className="vtt-purple-btn flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold"
              >
                <ArrowUpCircle className="h-3.5 w-3.5" />
                Subir Nível
              </button>
            )}
            {canEdit && !canLevelUp && state.level < 20 && (
              <span className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-2.5 py-1 text-[11px] text-amber-200">
                Evolução controlada pelo Mestre
              </span>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setShowPortraitModal(true)}
                  className="flex items-center gap-1 rounded-lg border border-[#C9A24B]/45 bg-[#22173F] px-2.5 py-1.5 text-xs font-semibold text-[#F4D58D] hover:border-[#E6C56F] cursor-pointer"
                  title="Selecionar ou trocar foto do personagem"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {portraitState.avatarIsCustom ? 'Trocar Foto' : 'Alterar Foto'}
                </button>
                <button
                  type="button"
                  onClick={() => handleRest('short')}
                  className="flex items-center gap-1 rounded-lg border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-[#C9A24B]/50"
                  title="Descanso Curto"
                >
                  <Sun className="h-3.5 w-3.5 text-amber-300" />
                  Curto
                </button>
                <button
                  type="button"
                  onClick={() => handleRest('long')}
                  className="flex items-center gap-1 rounded-lg border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-[#C9A24B]/50"
                  title="Descanso Longo"
                >
                  <Moon className="h-3.5 w-3.5 text-indigo-300" />
                  Longo
                </button>
                <button
                  type="button"
                  onClick={() => setShowRecreate(true)}
                  className="flex items-center gap-1 rounded-lg border border-white/15 bg-black/35 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:border-[#C9A24B]/50"
                  title="Recriar com Assistente D&D 2024"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void persistState(state, name, biography, 'Ficha D&D 2024 salva!')}
                  className="flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-950/40 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-900/50 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? '...' : 'Salvar'}
                </button>
              </>
            )}
          </div>
        </div>

        {feedback && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-1.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {feedback}
          </div>
        )}
      </div>

      {/* Faixa de Resumo de Combate (Auto-calculada) */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {/* PV */}
        <div className="rounded-xl border border-emerald-500/35 bg-[#171229] p-2.5">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-emerald-300">
            <span className="flex items-center gap-1">
              <Heart className="h-3 w-3" /> Pontos de Vida
            </span>
            <span>d{cls.hitDie}</span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-lg font-bold text-white">
              {computed.currentHp} / {computed.maxHp}
            </span>
            {canEdit && (
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => adjustHp(-5)}
                  className="rounded border border-red-500/40 bg-red-950/40 px-1.5 py-0.5 text-[10px] font-bold text-red-200 hover:bg-red-900/50"
                >
                  -5
                </button>
                <button
                  type="button"
                  onClick={() => adjustHp(-1)}
                  className="rounded border border-red-500/40 bg-red-950/40 px-1.5 py-0.5 text-[10px] font-bold text-red-200"
                >
                  -1
                </button>
                <button
                  type="button"
                  onClick={() => adjustHp(5)}
                  className="rounded border border-emerald-500/40 bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200"
                >
                  +5
                </button>
              </div>
            )}
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/50">
            <div
              className="h-full bg-emerald-400 transition-all"
              style={{
                width: `${Math.min(100, Math.round((computed.currentHp / Math.max(1, computed.maxHp)) * 100))}%`,
              }}
            />
          </div>
        </div>

        {/* CA */}
        <div
          className="rounded-xl border border-[#C9A24B]/45 bg-[#171229] p-2.5"
          title={computed.armorClassFormula}
        >
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#C9A24B]">
            <Shield className="h-3 w-3" /> Classe de Armadura
          </div>
          <div className="mt-1 text-xl font-bold text-[#F4D58D]">{computed.armorClass}</div>
          <div className="truncate text-[10px] text-zinc-400">{computed.armorClassFormula}</div>
        </div>

        {/* Iniciativa clicável */}
        <button
          type="button"
          onClick={() => triggerRoll('d20', 1, computed.initiativeBonus, 'Iniciativa')}
          className="rounded-xl border border-purple-400/35 bg-[#171229] p-2.5 text-left transition hover:border-[#E6C56F]"
        >
          <div className="flex items-center justify-between text-[10px] font-bold uppercase text-purple-300">
            <span>Iniciativa</span>
            <Dices className="h-3 w-3" />
          </div>
          <div className="mt-1 text-xl font-bold text-white">
            {formatSigned(computed.initiativeBonus)}
          </div>
          <div className="text-[10px] text-zinc-400">Clique para rolar</div>
        </button>

        {/* Deslocamento */}
        <div className="rounded-xl border border-white/15 bg-[#171229] p-2.5">
          <div className="text-[10px] font-bold uppercase text-zinc-400">Deslocamento</div>
          <div className="mt-1 text-xl font-bold text-white">{computed.speedMeters} m</div>
          <div className="text-[10px] text-zinc-400">
            {computed.speedFt} pés · Perc. Pas. {computed.passivePerception}
          </div>
        </div>

        {/* Proficiência */}
        <div className="rounded-xl border border-white/15 bg-[#171229] p-2.5">
          <div className="text-[10px] font-bold uppercase text-zinc-400">Proficiência</div>
          <div className="mt-1 text-xl font-bold text-[#F4D58D]">
            +{computed.proficiencyBonus}
          </div>
          <div className="text-[10px] text-zinc-400">
            {computed.darkvisionFt > 0
              ? `Visão Escuro ${Math.round(computed.darkvisionFt * 0.3)} m`
              : 'Visão Normal'}
          </div>
        </div>

        {/* Magia ou Recurso de Classe */}
        <div className="rounded-xl border border-indigo-400/35 bg-[#171229] p-2.5">
          {computed.spellSaveDc ? (
            <>
              <div className="text-[10px] font-bold uppercase text-indigo-300">
                CD Magia / Ataque
              </div>
              <div className="mt-1 text-lg font-bold text-white">
                CD {computed.spellSaveDc} · {formatSigned(computed.spellAttackBonus ?? 0)}
              </div>
              <div className="text-[10px] text-zinc-400">
                Atributo: {ABILITY_META[computed.spellcastingAbility!].shortLabel}
              </div>
            </>
          ) : (
            <>
              <div className="text-[10px] font-bold uppercase text-amber-300">
                Recurso Marcial
              </div>
              <div className="mt-1 text-base font-bold text-white">
                {computed.sneakAttackDice
                  ? `Furtivo ${computed.sneakAttackDice}`
                  : computed.rageBonusDamage
                    ? `Fúria +${computed.rageBonusDamage}`
                    : computed.martialArtsDie
                      ? `Artes ${computed.martialArtsDie}`
                      : `Maestrias: ${computed.maxWeaponMasteries}`}
              </div>
              <div className="text-[10px] text-zinc-400">Calculado p/ Nv.{state.level}</div>
            </>
          )}
        </div>
      </div>

      {/* Abas da Ficha */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#C9A24B]/25 pb-2">
        {(
          [
            { id: 'atributos', label: 'Atributos & 18 Perícias', icon: Shield },
            { id: 'combate', label: 'Combate & Ataques', icon: Swords },
            { id: 'magias', label: 'Magias', icon: Sparkles },
            { id: 'habilidades', label: 'Habilidades & Evolução', icon: BookOpen },
            { id: 'equipamento', label: 'Equipamento & Carga', icon: Backpack },
            { id: 'biografia', label: 'Biografia & SRD', icon: BookOpen },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                active
                  ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                  : 'border-white/10 bg-black/30 text-zinc-300 hover:border-[#C9A24B]/40'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ABA 1: ATRIBUTOS, SALVAGUARDAS E 18 PERÍCIAS */}
      {activeTab === 'atributos' && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {ABILITY_KEYS.map((ab) => (
                <button
                  key={ab}
                  type="button"
                  onClick={() =>
                    triggerRoll('d20', 1, computed.modifiers[ab], `Teste de ${ABILITY_META[ab].label}`)
                  }
                  className="rounded-xl border border-[#C9A24B]/35 bg-[#18132B] p-2.5 text-center transition hover:border-[#E6C56F] hover:bg-[#231941]"
                >
                  <div className="text-[10px] font-bold uppercase text-[#C9A24B]">
                    {ABILITY_META[ab].shortLabel}
                  </div>
                  <div className="mt-0.5 text-2xl font-bold text-white">
                    {computed.finalAbilities[ab]}
                  </div>
                  <div className="text-xs font-bold text-[#F4D58D]">
                    {formatSigned(computed.modifiers[ab])}
                  </div>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-white/10 bg-[#18132B] p-3">
              <div className="mb-2 text-xs font-bold uppercase text-[#F4D58D]">
                Testes de Resistência (Salvaguardas)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {computed.savingThrows.map((save) => (
                  <button
                    key={save.ability}
                    type="button"
                    onClick={() =>
                      triggerRoll('d20', 1, save.bonus, `Salvaguarda de ${save.label}`)
                    }
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs transition hover:border-[#E6C56F]"
                  >
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          save.proficient ? 'bg-emerald-400' : 'bg-zinc-600'
                        }`}
                      />
                      {save.label}
                    </span>
                    <span className="font-bold text-[#F4D58D]">{formatSigned(save.bonus)}</span>
                  </button>
                ))}
              </div>
              {computed.resistances.length > 0 && (
                <div className="mt-2.5 border-t border-white/10 pt-2 text-[11px] text-emerald-300">
                  <strong>Resistências:</strong> {computed.resistances.join(', ')}
                </div>
              )}
            </div>
          </div>

          {/* 18 Perícias Oficiais */}
          <div className="rounded-xl border border-white/10 bg-[#18132B] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-[#F4D58D]">
                18 Perícias Oficiais (Clique para Rolar 1d20)
              </span>
              <span className="text-[10px] text-zinc-400">● Proficiente · ★ Especialização</span>
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {computed.skills.map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  onClick={() => triggerRoll('d20', 1, sk.bonus, `Perícia: ${sk.name}`)}
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition hover:border-[#E6C56F] ${
                    sk.proficient
                      ? 'border-emerald-500/35 bg-emerald-950/20 text-white'
                      : 'border-white/10 bg-black/25 text-zinc-300'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="text-[10px] text-emerald-400">
                      {sk.expertise ? '★' : sk.proficient ? '●' : sk.halfProficient ? '◐' : '○'}
                    </span>
                    <span className="truncate">{sk.name}</span>
                    <span className="text-[10px] text-zinc-500">
                      ({ABILITY_META[sk.ability].shortLabel})
                    </span>
                  </span>
                  <span className="font-bold text-[#F4D58D]">{formatSigned(sk.bonus)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: COMBATE & ATAQUES */}
      {activeTab === 'combate' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#C9A24B]/30 bg-[#18132B] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <h4 className="font-serif text-sm font-bold text-[#F4D58D]">
                Ataques Equipados &amp; Maestrias com Armas (2024)
              </h4>
              <span className="text-[11px] text-zinc-400">
                Equipa/desequipa armas na aba Equipamento para atualizar automaticamente
              </span>
            </div>

            <div className="space-y-2">
              {computed.attacks.map((atk) => {
                const mastery = atk.mastery ? WEAPON_MASTERIES[atk.mastery] : null;
                const parsedDice = parseDiceExpression(atk.damageDice);

                return (
                  <div
                    key={atk.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/30 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white">{atk.name}</span>
                        <span className="rounded bg-[#2C1E52] px-1.5 py-0.5 text-[10px] font-bold text-[#F4D58D]">
                          {ABILITY_META[atk.abilityUsed].shortLabel}
                        </span>
                        <span className="text-[11px] text-zinc-400">Alcance {atk.rangeLabel}</span>
                        {mastery && atk.masteryUnlocked && (
                          <span
                            className="rounded border border-amber-400/45 bg-amber-950/40 px-2 py-0.5 text-[10px] font-bold text-amber-200"
                            title={mastery.description}
                          >
                            Maestria: {mastery.name}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-zinc-300">
                        Acerto: <strong className="text-[#F4D58D]">{formatSigned(atk.attackBonus)}</strong> ·
                        Dano: <strong className="text-emerald-300">{atk.damageFormula}</strong> {atk.damageType}
                        {atk.properties.length > 0 ? ` · ${atk.properties.join(', ')}` : ''}
                      </div>
                      {mastery && atk.masteryUnlocked && (
                        <p className="mt-1 text-[11px] text-amber-200/80">{mastery.description}</p>
                      )}
                    </div>

                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => triggerRoll('d20', 1, atk.attackBonus, `${atk.name} (Ataque)`)}
                        className="vtt-purple-btn flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold"
                      >
                        <Swords className="h-3.5 w-3.5" />
                        Ataque {formatSigned(atk.attackBonus)}
                      </button>
                      {parsedDice && (
                        <button
                          type="button"
                          onClick={() =>
                            triggerRoll(
                              parsedDice.die,
                              parsedDice.count,
                              atk.damageModifier,
                              `${atk.name} (Dano ${atk.damageType})`
                            )
                          }
                          className="rounded-lg border border-emerald-500/45 bg-emerald-950/40 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-900/50"
                        >
                          Dano {atk.damageFormula}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ABA 3: MAGIAS */}
      {activeTab === 'magias' && (
        <div className="space-y-3">
          {cls.spellcastingProgression === 'none' &&
          state.cantripIds.length === 0 &&
          state.preparedSpellIds.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#18132B] p-5 text-center text-xs text-zinc-400">
              A classe <strong>{cls.name}</strong> não possui conjuração de classe no SRD 5.2.1.
              Talentos como <em>Iniciado em Magia</em> ou itens mágicos podem conceder magias.
            </div>
          ) : (
            <>
              {/* Espaços de Magia */}
              <div className="rounded-xl border border-[#C9A24B]/35 bg-[#18132B] p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-serif text-sm font-bold text-[#F4D58D]">
                      Espaços de Magia · CD {computed.spellSaveDc ?? '—'} · Ataque Mágico{' '}
                      {computed.spellAttackBonus !== null
                        ? formatSigned(computed.spellAttackBonus)
                        : '—'}
                    </h4>
                    <p className="text-[11px] text-zinc-400">
                      Truques: {state.cantripIds.length}/{computed.maxCantrips} · Preparadas:{' '}
                      {state.preparedSpellIds.length}/{computed.maxPreparedSpells}
                    </p>
                  </div>
                  {canEdit && cls.spellcastingProgression !== 'none' && (
                    <button
                      type="button"
                      onClick={() => setShowSpellPicker((v) => !v)}
                      className="vtt-purple-btn rounded-lg px-3 py-1.5 text-xs font-bold"
                    >
                      {showSpellPicker ? 'Fechar Grimório SRD' : '+ Preparar Magias'}
                    </button>
                  )}
                </div>

                {computed.spellSlots.pactSlots > 0 ? (
                  <div className="flex items-center justify-between rounded-lg border border-purple-400/35 bg-purple-950/35 px-3 py-2 text-xs">
                    <span>
                      <strong>Magia de Pacto ({computed.spellSlots.pactSlotLevel}º Círculo):</strong>{' '}
                      {computed.spellSlots.pactSlots - (state.pactSlotsUsed ?? 0)} /{' '}
                      {computed.spellSlots.pactSlots} disponíveis (recarrega em Descanso Curto)
                    </span>
                    {canEdit && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void persistState({
                              ...state,
                              pactSlotsUsed: Math.min(
                                computed.spellSlots.pactSlots,
                                (state.pactSlotsUsed ?? 0) + 1
                              ),
                            })
                          }
                          className="rounded border border-white/15 bg-black/40 px-2 py-0.5 text-[11px]"
                        >
                          Gastar
                        </button>
                        <button
                          type="button"
                          onClick={() => void persistState({ ...state, pactSlotsUsed: 0 })}
                          className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 text-[11px] text-emerald-200"
                        >
                          Restaurar
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(computed.spellSlots.standard).map(([circleStr, maxSlots]) => {
                      const circle = Number(circleStr);
                      const used = state.spellSlotsUsed?.[circle] ?? 0;
                      const avail = Math.max(0, maxSlots - used);
                      return (
                        <div
                          key={circle}
                          className="rounded-lg border border-indigo-400/35 bg-black/35 px-3 py-2 text-xs"
                        >
                          <div className="text-[10px] font-bold uppercase text-indigo-300">
                            {circle}º Círculo
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <span className="font-bold text-white">
                              {avail}/{maxSlots}
                            </span>
                            {canEdit && (
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  disabled={avail <= 0}
                                  onClick={() => handleSpendOrRestoreSlot(circle, 1)}
                                  className="rounded bg-purple-900/60 px-1.5 py-0.5 text-[10px] disabled:opacity-30"
                                >
                                  -1
                                </button>
                                <button
                                  type="button"
                                  disabled={used <= 0}
                                  onClick={() => handleSpendOrRestoreSlot(circle, -1)}
                                  className="rounded bg-emerald-900/60 px-1.5 py-0.5 text-[10px] disabled:opacity-30"
                                >
                                  +1
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Seletor de Magias SRD */}
              {showSpellPicker && (
                <div className="rounded-xl border border-purple-400/40 bg-[#1B1433] p-3.5">
                  <div className="mb-2 text-xs font-bold text-[#F4D58D]">
                    Lista Oficial SRD 5.2.1 de {cls.name} (até {classMaxSpellCircle}º Círculo)
                  </div>
                  <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {classSpellList.map((sp) => {
                      const isCantrip = sp.level === 0;
                      const active = isCantrip
                        ? state.cantripIds.includes(sp.id)
                        : state.preparedSpellIds.includes(sp.id);
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => togglePreparedSpell(sp.id, isCantrip)}
                          className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs ${
                            active
                              ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                              : 'border-white/10 bg-black/30 text-zinc-300'
                          }`}
                        >
                          <span>
                            <strong>{sp.name}</strong> ({isCantrip ? 'Truque' : `${sp.level}º`})
                          </span>
                          <span className="text-[10px]">{active ? 'Preparada ✓' : '+ Preparar'}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Lista de Magias Preparadas & Truques */}
              <div className="grid gap-2 sm:grid-cols-2">
                {[...state.cantripIds, ...state.preparedSpellIds]
                  .map((id) => getSpellById(id))
                  .filter((sp): sp is NonNullable<typeof sp> => Boolean(sp))
                  .map((sp) => (
                    <div
                      key={sp.id}
                      className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#18132B] p-3 text-xs"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-[#F4D58D]">{sp.name}</div>
                            <div className="text-[10px] text-purple-300">
                              {sp.level === 0 ? 'Truque' : `${sp.level}º Círculo`} · {sp.school}
                              {sp.concentration ? ' · Concentração' : ''}
                              {sp.ritual ? ' · Ritual' : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCastSpell(sp.id)}
                            className="vtt-purple-btn shrink-0 rounded px-2.5 py-1 text-[11px] font-bold"
                          >
                            Conjurar
                          </button>
                        </div>
                        <div className="mt-1.5 text-[11px] text-zinc-400">
                          {sp.castingTime} · Alcance: {sp.range} · Comp: {sp.components} · Duração:{' '}
                          {sp.duration}
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-300">
                          {sp.description}
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ABA 4: HABILIDADES, TALENTOS & EVOLUÇÃO */}
      {activeTab === 'habilidades' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-white/10 bg-[#18132B] p-3.5 text-xs">
            <h4 className="font-serif text-sm font-bold text-[#F4D58D]">
              Habilidades de Classe &amp; Subclasse (Nível 1–{state.level})
            </h4>
            <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
              {computed.unlockedClassFeatures.map((feat, idx) => (
                <div key={`${feat.name}-${idx}`} className="rounded-lg bg-black/30 p-2.5">
                  <div className="font-bold text-[#F4D58D]">
                    Nv.{feat.level} · {feat.isSubclassFeature ? `[${cls.subclass.name}] ` : ''}
                    {feat.name}
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-300">{feat.summary}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 bg-[#18132B] p-3.5 text-xs">
              <h4 className="mb-2 font-serif text-sm font-bold text-[#F4D58D]">
                Traços da Espécie ({species.name}) &amp; Talentos
              </h4>
              <div className="space-y-1.5">
                {computed.unlockedSpeciesTraits.map((tr) => (
                  <div key={tr.name} className="rounded bg-black/30 p-2">
                    <span className="font-bold text-purple-200">{tr.name}: </span>
                    <span className="text-zinc-300">{tr.summary}</span>
                  </div>
                ))}
                {computed.unlockedFeats.map((ft) => (
                  <div key={ft.id} className="rounded border border-[#C9A24B]/30 bg-[#251A42] p-2">
                    <span className="font-bold text-[#F4D58D]">Talento · {ft.name}: </span>
                    <span className="text-zinc-200">{ft.summary}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#18132B] p-3.5 text-xs">
              <h4 className="mb-1.5 font-serif text-sm font-bold text-[#F4D58D]">
                Proficiências &amp; Registro de Evolução
              </h4>
              <div className="space-y-1 text-[11px] text-zinc-300">
                <div>
                  <strong className="text-white">Armaduras:</strong>{' '}
                  {computed.proficiencies.armor.join(', ') || 'Nenhuma'}
                </div>
                <div>
                  <strong className="text-white">Armas:</strong>{' '}
                  {computed.proficiencies.weapons.join(', ')}
                </div>
                <div>
                  <strong className="text-white">Ferramentas:</strong>{' '}
                  {computed.proficiencies.tools.join(', ') || 'Nenhuma'}
                </div>
              </div>
              {state.levelUpHistory.length > 0 && (
                <div className="mt-2.5 border-t border-white/10 pt-2">
                  <div className="mb-1 text-[10px] font-bold uppercase text-[#C9A24B]">
                    Histórico de Subidas de Nível
                  </div>
                  <div className="max-h-28 space-y-1 overflow-y-auto text-[11px] text-zinc-300">
                    {state.levelUpHistory.map((h, i) => (
                      <div key={i}>
                        • <strong>Nível {h.level}</strong>: +{h.hpGained} PV ({h.hpMethod})
                        {h.subclassSelected ? ` · Subclasse: ${h.subclassSelected}` : ''}
                        {h.featSelected ? ` · Talento: ${h.featSelected}` : ''}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABA 5: EQUIPAMENTO & CARGA */}
      {activeTab === 'equipamento' && (
        <div className="space-y-3 text-xs">
          {/* Resumo de Carga & Ouro */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C9A24B]/30 bg-[#18132B] p-3.5">
            <div className="min-w-[220px] flex-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[#F4D58D]">
                  Capacidade de Carga (15 × FOR)
                </span>
                <span className={computed.encumbered ? 'font-bold text-red-400' : 'text-zinc-300'}>
                  {computed.totalWeightLb} / {computed.carryingCapacityLb} lb (
                  {(computed.totalWeightLb * 0.45).toFixed(1)} kg)
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/50">
                <div
                  className={`h-full ${computed.encumbered ? 'bg-red-500' : 'bg-amber-400'}`}
                  style={{
                    width: `${Math.min(100, Math.round((computed.totalWeightLb / Math.max(1, computed.carryingCapacityLb)) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-amber-400/35 bg-black/35 px-3 py-1.5">
              <span className="font-bold text-amber-300">Ouro (PO):</span>
              {canEdit ? (
                <input
                  type="number"
                  min={0}
                  value={state.goldGp}
                  onChange={(e) =>
                    setState((prev) => ({ ...prev, goldGp: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-20 bg-transparent text-right font-bold text-white outline-none"
                />
              ) : (
                <span className="font-bold text-white">{state.goldGp}</span>
              )}
            </div>
          </div>

          {/* Adicionar do Catálogo SRD */}
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#18132B] p-3">
              <select
                value={catalogFilter}
                onChange={(e) => setCatalogFilter(e.target.value)}
                className="rounded border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="all" className="bg-[#181229]">Todos os Itens SRD</option>
                <option value="weapons" className="bg-[#181229]">Armas</option>
                <option value="armor" className="bg-[#181229]">Armaduras e Escudos</option>
                <option value="gear" className="bg-[#181229]">Ferramentas e Mochila</option>
                {(rules.allowMagicItemsCatalog || isGm) && (
                  <option value="magic" className="bg-[#181229]">Itens Mágicos SRD</option>
                )}
              </select>

              <select
                value={selectedCatalogId}
                onChange={(e) => setSelectedCatalogId(e.target.value)}
                className="min-w-[200px] flex-1 rounded border border-[#C9A24B]/40 bg-black/40 px-2.5 py-1.5 text-xs text-white"
              >
                {filteredEquipmentCatalog.map((item) => (
                  <option key={item.id} value={item.id} className="bg-[#181229]">
                    {item.name} ({item.weightLb} lb · {item.costGp} po)
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleAddEquipmentFromCatalog}
                className="vtt-purple-btn flex items-center gap-1 rounded-lg px-3 py-1.5 font-bold"
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar Item
              </button>
            </div>
          )}

          {/* Lista de Itens */}
          <div className="space-y-1.5">
            {state.equipment.map((item) => (
              <div
                key={item.instanceId}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                  item.equipped
                    ? 'border-[#E6C56F]/60 bg-[#271C45]'
                    : 'border-white/10 bg-[#18132B]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">
                      {item.name} {item.quantity > 1 ? `×${item.quantity}` : ''}
                    </span>
                    {item.equipped && (
                      <span className="rounded bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        Equipado
                      </span>
                    )}
                    <span className="text-[10px] text-zinc-400">
                      {(item.weightLb * item.quantity).toFixed(1)} lb
                    </span>
                  </div>
                  {item.notes && <p className="mt-0.5 text-[11px] text-zinc-400">{item.notes}</p>}
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleEquip(item.instanceId)}
                      className={`rounded border px-2.5 py-1 text-[11px] font-bold transition ${
                        item.equipped
                          ? 'border-amber-400/50 bg-amber-950/40 text-amber-200'
                          : 'border-white/15 bg-black/35 text-zinc-200 hover:border-[#E6C56F]'
                      }`}
                    >
                      {item.equipped ? 'Desequipar' : 'Equipar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveEquipment(item.instanceId)}
                      className="rounded border border-red-500/30 bg-red-950/30 p-1 text-red-300 hover:bg-red-900/50"
                      title="Remover item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA 6: BIOGRAFIA & ATRIBUIÇÃO CC-BY-4.0 */}
      {activeTab === 'biografia' && (
        <div className="space-y-3 text-xs">
          <div className="rounded-xl border border-white/10 bg-[#18132B] p-3.5">
            <label className="mb-1.5 block font-serif text-sm font-bold text-[#F4D58D]">
              História, Personalidade &amp; Anotações
            </label>
            <textarea
              rows={5}
              readOnly={!canEdit}
              value={biography}
              onChange={(e) => setBiography(e.target.value)}
              placeholder="Descreva a história do personagem, laços, ideais e notas de campanha..."
              className="w-full rounded-lg border border-white/15 bg-black/35 p-3 text-xs text-zinc-200 outline-none focus:border-[#E6C56F]"
            />
            {canEdit && onDelete && (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => void onDelete(character.id)}
                  className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-900/50"
                >
                  Excluir Personagem
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#C9A24B]/30 bg-black/35 p-3 text-[11px] leading-relaxed text-zinc-400">
            <div className="mb-1 font-bold text-[#F4D58D]">
              Licença Oficial SRD 5.2.1 (Creative Commons CC-BY-4.0)
            </div>
            {SRD_521_ATTRIBUTION_TEXT}
          </div>
        </div>
      )}

      {/* Modal de Subir de Nível */}
      {showLevelUp && (
        <Dnd5eLevelUpModal
          characterName={name}
          state={state}
          campaignRules={rules}
          onClose={() => setShowLevelUp(false)}
          onConfirm={async (nextState) => {
            await persistState(
              nextState,
              name,
              biography,
              `Evoluído para o Nível ${nextState.level}!`
            );
          }}
        />
      )}

      {/* Modal de Alterar / Substituir Foto do Personagem */}
      {showPortraitModal && (
        <CharacterPortraitModal
          characterName={name}
          sheet={{
            ...character.sheet,
            avatarUrl: portraitState.avatarUrl,
            avatarIsCustom: portraitState.avatarIsCustom,
          }}
          speciesId={state.speciesId}
          classId={state.classId}
          onClose={() => setShowPortraitModal(false)}
          onSave={async ({ avatarUrl, avatarIsCustom }) => {
            const nextPortrait = { avatarUrl, avatarIsCustom };
            setPortraitState(nextPortrait);
            await persistState(
              state,
              name,
              biography,
              avatarIsCustom
                ? 'Foto personalizada salva no personagem!'
                : 'Retrato automático (Raça + Classe) restaurado!',
              nextPortrait
            );
          }}
        />
      )}

      {/* Modal de Recriação com Assistente */}
      {showRecreate && (
        <Dnd5eCharacterCreatorModal
          campaignRules={rules}
          initialName={name}
          initialClassId={state.classId}
          initialSpeciesId={state.speciesId}
          initialAvatarUrl={portraitState.avatarUrl}
          initialAvatarIsCustom={portraitState.avatarIsCustom}
          submitLabel="Atualizar Personagem com Assistente"
          onClose={() => setShowRecreate(false)}
          onComplete={async ({ name: nextName, sheet }) => {
            if (sheet.dnd5e) {
              setName(nextName);
              setState(sheet.dnd5e);
              setBiography(sheet.biography);
              setPortraitState({
                avatarUrl: sheet.avatarUrl,
                avatarIsCustom: sheet.avatarIsCustom,
              });
              await onSave(character.id, nextName, sheet);
              setFeedback('Personagem reconstruído com as regras D&D 2024!');
              setTimeout(() => setFeedback(null), 2600);
            }
          }}
        />
      )}
    </div>
  );
}
