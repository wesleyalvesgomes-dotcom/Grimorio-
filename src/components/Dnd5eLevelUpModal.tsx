import React, { useMemo, useState } from 'react';
import { ArrowUpCircle, Dices, Sparkles, X } from 'lucide-react';
import {
  ABILITY_KEYS,
  ABILITY_META,
  DEFAULT_CAMPAIGN_DND5E_RULES,
  SRD_FEATS,
  applyDnd5eLevelUp,
  computeCharacterSheet,
  computeProficiencyBonus,
  computeSpellSlotsForClass,
  formatSigned,
  getAverageHitDieRoll,
  getClassById,
} from '../rules/dnd5e2024';
import type {
  AbilityKey,
  CampaignDnd5eRules,
  Dnd5eCharacterState,
  LevelUpDecision,
} from '../rules/dnd5e2024';

interface Dnd5eLevelUpModalProps {
  characterName: string;
  state: Dnd5eCharacterState;
  campaignRules?: CampaignDnd5eRules;
  onClose: () => void;
  onConfirm: (nextState: Dnd5eCharacterState) => Promise<void> | void;
}

export function Dnd5eLevelUpModal({
  characterName,
  state,
  campaignRules,
  onClose,
  onConfirm,
}: Dnd5eLevelUpModalProps) {
  const rules = campaignRules ?? DEFAULT_CAMPAIGN_DND5E_RULES;
  const cls = getClassById(state.classId);
  const nextLevel = Math.min(20, state.level + 1);
  const avgRoll = getAverageHitDieRoll(cls.hitDie);

  const defaultHpMethod: 'average' | 'roll' =
    rules.hpGainMode === 'roll' ? 'roll' : 'average';

  const [hpMethod, setHpMethod] = useState<'average' | 'roll'>(defaultHpMethod);
  const [rolledValue, setRolledValue] = useState<number>(avgRoll);
  const [hasRolled, setHasRolled] = useState(false);

  const isAsiLevel = cls.asiLevels.includes(nextLevel);
  const isEpicBoonLevel = nextLevel === 19;
  const isSubclassLevel = nextLevel === 3;
  const needsFightingStyle =
    nextLevel === 2 && (cls.id === 'paladin' || cls.id === 'ranger') && !state.fightingStyleId;

  const [asiMode, setAsiMode] = useState<'asi' | 'feat'>(isEpicBoonLevel ? 'feat' : 'asi');
  const [asiFirst, setAsiFirst] = useState<AbilityKey>(cls.primaryAbilities[0] ?? 'str');
  const [asiSecond, setAsiSecond] = useState<AbilityKey>(cls.primaryAbilities[0] ?? 'str');
  const [selectedFeatId, setSelectedFeatId] = useState<string>(
    isEpicBoonLevel ? 'boon_of_combat_prowess' : 'tough'
  );
  const [epicExtraAbility, setEpicExtraAbility] = useState<AbilityKey>(
    cls.primaryAbilities[0] ?? 'str'
  );
  const [fightingStyleId, setFightingStyleId] = useState<string>(
    cls.id === 'ranger' ? 'fighting_style_archery' : 'fighting_style_dueling'
  );
  const [saving, setSaving] = useState(false);

  const eligibleFeats = useMemo(
    () =>
      SRD_FEATS.filter((f) => {
        if (isEpicBoonLevel) return f.category === 'epic_boon' || f.category === 'general';
        return (
          (f.category === 'origin' || f.category === 'general') &&
          f.id !== 'ability_score_improvement' &&
          f.minLevel <= nextLevel
        );
      }),
    [isEpicBoonLevel, nextLevel]
  );

  const fightingStyles = useMemo(
    () => SRD_FEATS.filter((f) => f.category === 'fighting_style'),
    []
  );

  const decision: LevelUpDecision = useMemo(() => {
    let asiChoice: LevelUpDecision['asiChoice'];
    if (isAsiLevel) {
      if (asiMode === 'asi') {
        const increases: Partial<Record<AbilityKey, number>> = {};
        if (asiFirst === asiSecond) {
          increases[asiFirst] = 2;
        } else {
          increases[asiFirst] = 1;
          increases[asiSecond] = 1;
        }
        asiChoice = { type: 'asi', increases };
      } else {
        asiChoice = {
          type: 'feat',
          featId: selectedFeatId,
          extraAbilityIncrease: selectedFeatId.startsWith('boon_of_')
            ? epicExtraAbility
            : undefined,
        };
      }
    }
    return {
      hpMethod,
      rolledHitDieValue: hpMethod === 'roll' ? rolledValue : avgRoll,
      selectSubclass: isSubclassLevel,
      asiChoice,
      fightingStyleId: needsFightingStyle ? fightingStyleId : undefined,
    };
  }, [
    isAsiLevel,
    asiMode,
    asiFirst,
    asiSecond,
    selectedFeatId,
    epicExtraAbility,
    hpMethod,
    rolledValue,
    avgRoll,
    isSubclassLevel,
    needsFightingStyle,
    fightingStyleId,
  ]);

  const prevComputed = useMemo(() => computeCharacterSheet(state), [state]);
  const nextState = useMemo(() => applyDnd5eLevelUp(state, decision), [state, decision]);
  const nextComputed = useMemo(() => computeCharacterSheet(nextState), [nextState]);

  const newlyUnlockedFeatures = useMemo(() => {
    return [
      ...cls.features.filter((f) => f.level === nextLevel),
      ...(nextLevel >= 3
        ? cls.subclass.features.filter((f) => f.level === nextLevel)
        : []),
    ];
  }, [cls, nextLevel]);

  const prevPb = computeProficiencyBonus(state.level);
  const nextPb = computeProficiencyBonus(nextLevel);
  const nextSlots = computeSpellSlotsForClass(cls.id, nextLevel);

  const handleRollHitDie = () => {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    const val = (buf[0] % cls.hitDie) + 1;
    setRolledValue(val);
    setHasRolled(true);
  };

  const handleConfirm = async () => {
    setSaving(true);
    try {
      await onConfirm(nextState);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="vtt-gold-panel flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#C9A24B]/60 bg-[#120E1F] text-[#ECE4D4] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#C9A24B]/30 bg-gradient-to-r from-[#231742] to-[#17112A] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ArrowUpCircle className="h-5 w-5 text-[#F4D58D]" />
            <div>
              <h3 className="font-serif text-base font-bold text-[#F4D58D]">
                Evoluir Personagem: {characterName}
              </h3>
              <p className="text-xs text-[#BEB3D4]">
                {cls.name} · Nível {state.level} → Nível {nextLevel}
                {nextPb > prevPb ? ` · Proficiência +${prevPb} → +${nextPb}!` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Pontos de Vida */}
          <div className="rounded-xl border border-[#C9A24B]/30 bg-[#18132B]/90 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-serif text-sm font-bold text-[#F4D58D]">
                Ganho de Pontos de Vida (Dado d{cls.hitDie})
              </span>
              <span className="font-bold text-emerald-300">
                PV Máx: {prevComputed.maxHp} → {nextComputed.maxHp} (+
                {nextComputed.maxHp - prevComputed.maxHp})
              </span>
            </div>

            {rules.hpGainMode === 'player_choice' && (
              <div className="mb-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setHpMethod('average')}
                  className={`flex-1 rounded-lg border px-3 py-1.5 font-semibold ${
                    hpMethod === 'average'
                      ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                      : 'border-white/10 bg-black/30 text-zinc-300'
                  }`}
                >
                  Valor Fixo Oficial ({avgRoll} + CON)
                </button>
                <button
                  type="button"
                  onClick={() => setHpMethod('roll')}
                  className={`flex-1 rounded-lg border px-3 py-1.5 font-semibold ${
                    hpMethod === 'roll'
                      ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                      : 'border-white/10 bg-black/30 text-zinc-300'
                  }`}
                >
                  Rolar 1d{cls.hitDie} + CON
                </button>
              </div>
            )}

            {hpMethod === 'roll' ? (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-black/30 px-3 py-2">
                <div>
                  Resultado em 1d{cls.hitDie}:{' '}
                  <strong className="text-base text-[#F4D58D]">{rolledValue}</strong>{' '}
                  {formatSigned(nextComputed.modifiers.con)} CON
                </div>
                <button
                  type="button"
                  onClick={handleRollHitDie}
                  disabled={hasRolled}
                  className="vtt-purple-btn flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold disabled:opacity-45"
                >
                  <Dices className="h-3.5 w-3.5" />
                  {hasRolled ? 'Dado Rolado' : `Rolar 1d${cls.hitDie}`}
                </button>
              </div>
            ) : (
              <p className="text-zinc-300">
                Regra média SRD 5.2.1: <strong>{avgRoll}</strong> + modificador de CON (
                {formatSigned(nextComputed.modifiers.con)}).
              </p>
            )}
          </div>

          {/* Subclasse no Nível 3 */}
          {isSubclassLevel && (
            <div className="rounded-xl border border-purple-400/45 bg-purple-950/30 p-3.5">
              <div className="flex items-center gap-1.5 font-serif text-sm font-bold text-[#F4D58D]">
                <Sparkles className="h-4 w-4" />
                Subclasse Desbloqueada (Nível 3): {cls.subclass.name}
              </div>
              <p className="mt-1 text-zinc-200">{cls.subclass.summary}</p>
            </div>
          )}

          {/* Estilo de Luta Nv. 2 (Paladino/Patrulheiro) */}
          {needsFightingStyle && (
            <div className="rounded-xl border border-[#C9A24B]/30 bg-[#18132B]/90 p-3.5">
              <label className="mb-1.5 block font-serif text-sm font-bold text-[#F4D58D]">
                Escolha seu Estilo de Luta (Nível 2)
              </label>
              <select
                value={fightingStyleId}
                onChange={(e) => setFightingStyleId(e.target.value)}
                className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-3 py-2 text-xs text-white"
              >
                {fightingStyles.map((st) => (
                  <option key={st.id} value={st.id} className="bg-[#181229]">
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Melhoria de Atributo / Talento / Dádiva Épica */}
          {isAsiLevel && (
            <div className="rounded-xl border border-[#C9A24B]/35 bg-[#18132B]/90 p-3.5">
              <div className="mb-2 font-serif text-sm font-bold text-[#F4D58D]">
                {isEpicBoonLevel
                  ? 'Dádiva Épica (Nível 19) ou Melhoria de Atributo'
                  : 'Melhoria de Atributo ou Talento'}
              </div>
              <div className="mb-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAsiMode('asi')}
                  className={`flex-1 rounded-lg border px-3 py-1.5 font-semibold ${
                    asiMode === 'asi'
                      ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                      : 'border-white/10 bg-black/30 text-zinc-300'
                  }`}
                >
                  Melhoria de Atributo (+2 ou +1/+1)
                </button>
                <button
                  type="button"
                  onClick={() => setAsiMode('feat')}
                  className={`flex-1 rounded-lg border px-3 py-1.5 font-semibold ${
                    asiMode === 'feat'
                      ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                      : 'border-white/10 bg-black/30 text-zinc-300'
                  }`}
                >
                  {isEpicBoonLevel ? 'Dádiva Épica / Talento' : 'Escolher Talento'}
                </button>
              </div>

              {asiMode === 'asi' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#C9A24B]">+1º Ponto</label>
                    <select
                      value={asiFirst}
                      onChange={(e) => setAsiFirst(e.target.value as AbilityKey)}
                      className="w-full rounded border border-[#C9A24B]/40 bg-black/40 px-2.5 py-1.5 text-white"
                    >
                      {ABILITY_KEYS.map((ab) => (
                        <option key={ab} value={ab} className="bg-[#181229]">
                          {ABILITY_META[ab].label} (atual {prevComputed.finalAbilities[ab]})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[#C9A24B]">+2º Ponto</label>
                    <select
                      value={asiSecond}
                      onChange={(e) => setAsiSecond(e.target.value as AbilityKey)}
                      className="w-full rounded border border-[#C9A24B]/40 bg-black/40 px-2.5 py-1.5 text-white"
                    >
                      {ABILITY_KEYS.map((ab) => (
                        <option key={ab} value={ab} className="bg-[#181229]">
                          {ABILITY_META[ab].label} (atual {prevComputed.finalAbilities[ab]})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <select
                    value={selectedFeatId}
                    onChange={(e) => setSelectedFeatId(e.target.value)}
                    className="w-full rounded border border-[#C9A24B]/40 bg-black/40 px-2.5 py-2 text-white"
                  >
                    {eligibleFeats.map((f) => (
                      <option key={f.id} value={f.id} className="bg-[#181229]">
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-zinc-300">
                    {eligibleFeats.find((f) => f.id === selectedFeatId)?.summary}
                  </p>
                  {selectedFeatId.startsWith('boon_of_') && (
                    <div>
                      <label className="mb-1 block text-[11px] text-[#C9A24B]">
                        Atributo +1 da Dádiva Épica (até 30)
                      </label>
                      <select
                        value={epicExtraAbility}
                        onChange={(e) => setEpicExtraAbility(e.target.value as AbilityKey)}
                        className="w-full rounded border border-[#C9A24B]/40 bg-black/40 px-2.5 py-1.5 text-white"
                      >
                        {ABILITY_KEYS.map((ab) => (
                          <option key={ab} value={ab} className="bg-[#181229]">
                            {ABILITY_META[ab].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Habilidades Desbloqueadas */}
          <div className="rounded-xl border border-white/10 bg-[#18132B]/90 p-3.5">
            <div className="mb-2 font-serif text-sm font-bold text-[#F4D58D]">
              Novidades no Nível {nextLevel}
            </div>
            <div className="space-y-1.5">
              {newlyUnlockedFeatures.length > 0 ? (
                newlyUnlockedFeatures.map((feat, idx) => (
                  <div key={`${feat.name}-${idx}`} className="rounded bg-black/30 px-2.5 py-1.5">
                    <span className="font-bold text-[#F4D58D]">
                      {feat.isSubclassFeature ? '[Subclasse] ' : ''}
                      {feat.name}:{' '}
                    </span>
                    <span className="text-zinc-300">{feat.summary}</span>
                  </div>
                ))
              ) : (
                <p className="text-zinc-400">
                  Aumento de Pontos de Vida e progressão de espaços de magia / dados de classe.
                </p>
              )}
            </div>

            {(Object.keys(nextSlots.standard).length > 0 || nextSlots.pactSlots > 0) && (
              <div className="mt-2.5 border-t border-white/10 pt-2 text-[11px] text-purple-200">
                <strong>Espaços de Magia no Nível {nextLevel}: </strong>
                {nextSlots.pactSlots > 0
                  ? `${nextSlots.pactSlots} espaços de Pacto (${nextSlots.pactSlotLevel}º círculo)`
                  : Object.entries(nextSlots.standard)
                      .map(([lvl, qty]) => `${lvl}º: ${qty}`)
                      .join(' · ')}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#C9A24B]/30 bg-[#171228] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-black/30 px-4 py-2 text-xs font-semibold text-zinc-200"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || (hpMethod === 'roll' && !hasRolled)}
            onClick={() => void handleConfirm()}
            className="vtt-purple-btn flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-bold disabled:opacity-45"
          >
            <ArrowUpCircle className="h-4 w-4" />
            {saving ? 'Aplicando...' : `Confirmar Nível ${nextLevel}`}
          </button>
        </div>
      </div>
    </div>
  );
}
