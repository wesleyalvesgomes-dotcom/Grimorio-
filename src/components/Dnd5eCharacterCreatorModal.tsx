import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Dices,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ABILITY_KEYS,
  ABILITY_META,
  DEFAULT_CAMPAIGN_DND5E_RULES,
  POINT_BUY_BUDGET,
  POINT_BUY_COSTS,
  SRD_521_ATTRIBUTION_TEXT,
  SRD_BACKGROUNDS,
  SRD_CLASSES,
  SRD_FEATS,
  SRD_SKILLS,
  SRD_SPECIES,
  STANDARD_ARRAY,
  computeBackgroundAbilityBonuses,
  computeCharacterSheet,
  computeModifier,
  computePointBuySpent,
  createDnd5eCharacterState,
  formatSigned,
  getBackgroundById,
  getClassById,
  getFeatById,
  getSpeciesById,
  getSpellsForClass,
  roll4d6DropLowestSet,
  syncSheetFromDnd5e,
} from '../rules/dnd5e2024';
import type {
  AbilityGenerationMethod,
  AbilityKey,
  BackgroundAbilityAllocation,
  BackgroundId,
  CampaignDnd5eRules,
  ClassId,
  SkillId,
  SpeciesId,
} from '../rules/dnd5e2024';
import type { CharacterSheetData } from '../shared/types';
import { CharacterPortrait } from './CharacterPortrait';
import { processPortraitImageFile, resolveCharacterPortrait } from './characterPortraits';

interface Dnd5eCharacterCreatorModalProps {
  campaignRules?: CampaignDnd5eRules;
  initialName?: string;
  initialClassId?: ClassId;
  initialSpeciesId?: SpeciesId;
  initialAvatarUrl?: string;
  initialAvatarIsCustom?: boolean;
  submitLabel?: string;
  onClose: () => void;
  onComplete: (payload: { name: string; sheet: CharacterSheetData }) => Promise<void> | void;
}

const STEPS = [
  { id: 1, label: '1. Classe' },
  { id: 2, label: '2. Espécie' },
  { id: 3, label: '3. Antecedente' },
  { id: 4, label: '4. Atributos' },
  { id: 5, label: '5. Perícias & Magias' },
  { id: 6, label: '6. Revisão' },
];

const METHOD_LABELS: Record<AbilityGenerationMethod, { title: string; desc: string }> = {
  standard_array: {
    title: 'Array Padrão',
    desc: 'Distribua os valores oficiais 15, 14, 13, 12, 10 e 8 entre os 6 atributos.',
  },
  point_buy: {
    title: 'Compra por Pontos (27 pts)',
    desc: 'Personalize entre 8 e 15 usando exatamente até 27 pontos (escala oficial SRD).',
  },
  roll_4d6: {
    title: 'Rolagem de Dados (4d6 descarta menor)',
    desc: 'Role 6 conjuntos de 4d6 descartando o menor dado e atribua aos atributos.',
  },
};

export function Dnd5eCharacterCreatorModal({
  campaignRules,
  initialName = '',
  initialClassId = 'fighter',
  initialSpeciesId = 'human',
  initialAvatarUrl,
  initialAvatarIsCustom,
  submitLabel = 'Criar Personagem D&D 2024',
  onClose,
  onComplete,
}: Dnd5eCharacterCreatorModalProps) {
  const rules = campaignRules ?? DEFAULT_CAMPAIGN_DND5E_RULES;
  const allowedMethods =
    rules.allowedAbilityMethods.length > 0
      ? rules.allowedAbilityMethods
      : (['standard_array'] as AbilityGenerationMethod[]);

  const initialSpeciesDef = getSpeciesById(initialSpeciesId);
  const [step, setStep] = useState(1);
  const [name, setName] = useState(initialName);
  const [classId, setClassId] = useState<ClassId>(initialClassId);
  const [speciesId, setSpeciesId] = useState<SpeciesId>(initialSpeciesId);
  const [speciesSuboptionId, setSpeciesSuboptionId] = useState<string | undefined>(
    initialSpeciesDef.suboptions?.[0]?.id
  );
  const [size, setSize] = useState<'Médio' | 'Pequeno'>(initialSpeciesDef.defaultSize);
  const [backgroundId, setBackgroundId] = useState<BackgroundId>('soldier');
  const [level, setLevel] = useState<number>(rules.startingLevel || 1);

  const [bgAlloc, setBgAlloc] = useState<BackgroundAbilityAllocation>({
    mode: '2-1',
    plusTwo: 'str',
    plusOne: 'con',
  });

  const [abilityMethod, setAbilityMethod] = useState<AbilityGenerationMethod>(allowedMethods[0]);
  const [standardAssignment, setStandardAssignment] = useState<Record<AbilityKey, number>>({
    str: 15,
    dex: 14,
    con: 13,
    int: 10,
    wis: 12,
    cha: 8,
  });
  const [pointBuyScores, setPointBuyScores] = useState<Record<AbilityKey, number>>({
    str: 15,
    dex: 14,
    con: 13,
    int: 10,
    wis: 12,
    cha: 8,
  });
  const [rolledPool, setRolledPool] = useState(() => roll4d6DropLowestSet());
  const [rolledAssignment, setRolledAssignment] = useState<Record<AbilityKey, number>>(() => {
    const sorted = [...rolledPool].sort((a, b) => b.total - a.total);
    return {
      str: sorted[0].total,
      dex: sorted[1].total,
      con: sorted[2].total,
      wis: sorted[3].total,
      int: sorted[4].total,
      cha: sorted[5].total,
    };
  });

  const [selectedClassSkills, setSelectedClassSkills] = useState<SkillId[]>([
    'perception',
    'survival',
  ]);
  const [extraHumanSkill, setExtraHumanSkill] = useState<SkillId>('acrobatics');
  const [extraHumanOriginFeatId, setExtraHumanOriginFeatId] = useState<string>('tough');
  const [fightingStyleId, setFightingStyleId] = useState<string>('fighting_style_defense');
  const [selectedCantrips, setSelectedCantrips] = useState<string[]>([]);
  const [selectedPreparedSpells, setSelectedPreparedSpells] = useState<string[]>([]);
  const [alignment, setAlignment] = useState('Neutro e Bom');
  const [biography, setBiography] = useState('');
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | undefined>(
    initialAvatarIsCustom !== false ? initialAvatarUrl : undefined
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cls = getClassById(classId);
  const species = getSpeciesById(speciesId);
  const bg = getBackgroundById(backgroundId);

  const livePortrait = useMemo(
    () =>
      resolveCharacterPortrait({
        name: name.trim() || `${cls.name} ${species.name}`,
        speciesId,
        classId,
        avatarUrl: customAvatarUrl,
      }),
    [name, cls.name, species.name, speciesId, classId, customAvatarUrl]
  );

  const handleUploadCreatorPortrait = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      const processed = await processPortraitImageFile(file);
      setCustomAvatarUrl(processed);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : 'Não foi possível processar a imagem enviada.'
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const activeBaseAbilities =
    abilityMethod === 'point_buy'
      ? pointBuyScores
      : abilityMethod === 'roll_4d6'
        ? rolledAssignment
        : standardAssignment;

  const bgBonuses = useMemo(
    () => computeBackgroundAbilityBonuses(backgroundId, bgAlloc),
    [backgroundId, bgAlloc]
  );

  const pointBuyCheck = useMemo(
    () => computePointBuySpent(pointBuyScores),
    [pointBuyScores]
  );

  const standardArrayValid = useMemo(() => {
    const vals = ABILITY_KEYS.map((k) => standardAssignment[k]).sort((a, b) => b - a);
    return vals.every((v, i) => v === STANDARD_ARRAY[i]);
  }, [standardAssignment]);

  const classSpells = useMemo(() => getSpellsForClass(classId, 1), [classId]);
  const availableCantrips = useMemo(
    () => classSpells.filter((s) => s.level === 0),
    [classSpells]
  );
  const availableLevel1Spells = useMemo(
    () => classSpells.filter((s) => s.level === 1),
    [classSpells]
  );
  const maxCantrips = cls.cantripsByLevel ? cls.cantripsByLevel[level - 1] ?? 0 : 0;
  const maxPrepared = cls.preparedSpellsByLevel ? cls.preparedSpellsByLevel[level - 1] ?? 0 : 0;

  const originFeats = useMemo(
    () => SRD_FEATS.filter((f) => f.category === 'origin'),
    []
  );
  const fightingStyles = useMemo(
    () => SRD_FEATS.filter((f) => f.category === 'fighting_style'),
    []
  );

  const handleSelectClass = (nextClassId: ClassId) => {
    setClassId(nextClassId);
    const nextCls = getClassById(nextClassId);
    // Seleciona perícias sugeridas sem conflitar com o antecedente
    const nonOverlap = nextCls.skillChoices.filter(
      (sk) => !bg.skillProficiencies.includes(sk)
    );
    setSelectedClassSkills(nonOverlap.slice(0, nextCls.skillChoiceCount));
    // Auto-seleciona truques e magias iniciais padrão
    const nextSpells = getSpellsForClass(nextClassId, 1);
    const nextMaxC = nextCls.cantripsByLevel ? nextCls.cantripsByLevel[level - 1] ?? 0 : 0;
    const nextMaxP = nextCls.preparedSpellsByLevel ? nextCls.preparedSpellsByLevel[level - 1] ?? 0 : 0;
    setSelectedCantrips(
      nextSpells
        .filter((s) => s.level === 0)
        .slice(0, nextMaxC)
        .map((s) => s.id)
    );
    setSelectedPreparedSpells(
      nextSpells
        .filter((s) => s.level === 1)
        .slice(0, nextMaxP)
        .map((s) => s.id)
    );
  };

  const handleSelectSpecies = (nextSpeciesId: SpeciesId) => {
    setSpeciesId(nextSpeciesId);
    const sp = getSpeciesById(nextSpeciesId);
    setSpeciesSuboptionId(sp.suboptions?.[0]?.id);
    setSize(sp.defaultSize);
  };

  const handleSelectBackground = (nextBgId: BackgroundId) => {
    setBackgroundId(nextBgId);
    const nextBg = getBackgroundById(nextBgId);
    setBgAlloc({
      mode: '2-1',
      plusTwo: nextBg.allowedAbilities[0],
      plusOne: nextBg.allowedAbilities[1],
    });
    // Remover conflitos de perícia com antecedente
    setSelectedClassSkills((prev) => {
      const filtered = prev.filter((sk) => !nextBg.skillProficiencies.includes(sk));
      if (filtered.length >= cls.skillChoiceCount) return filtered.slice(0, cls.skillChoiceCount);
      const extras = cls.skillChoices.filter(
        (sk) => !nextBg.skillProficiencies.includes(sk) && !filtered.includes(sk)
      );
      return [...filtered, ...extras].slice(0, cls.skillChoiceCount);
    });
  };

  const handleSwapStandardArray = (targetKey: AbilityKey, newValue: number) => {
    setStandardAssignment((prev) => {
      const oldValue = prev[targetKey];
      const otherKey = ABILITY_KEYS.find((k) => k !== targetKey && prev[k] === newValue);
      if (!otherKey) return { ...prev, [targetKey]: newValue };
      return { ...prev, [targetKey]: newValue, [otherKey]: oldValue };
    });
  };

  const handleReroll4d6 = () => {
    const nextPool = roll4d6DropLowestSet();
    setRolledPool(nextPool);
    const sorted = [...nextPool].sort((a, b) => b.total - a.total);
    setRolledAssignment({
      str: sorted[0].total,
      dex: sorted[1].total,
      con: sorted[2].total,
      wis: sorted[3].total,
      int: sorted[4].total,
      cha: sorted[5].total,
    });
  };

  const toggleClassSkill = (skillId: SkillId) => {
    if (bg.skillProficiencies.includes(skillId)) return;
    setSelectedClassSkills((prev) => {
      if (prev.includes(skillId)) {
        return prev.filter((s) => s !== skillId);
      }
      if (prev.length >= cls.skillChoiceCount) {
        return [...prev.slice(1), skillId];
      }
      return [...prev, skillId];
    });
  };

  const previewState = useMemo(() => {
    return createDnd5eCharacterState({
      classId,
      speciesId,
      speciesSuboptionId: speciesSuboptionId ?? species.suboptions?.[0]?.id,
      size,
      backgroundId,
      level,
      abilityMethod,
      baseAbilities: activeBaseAbilities,
      backgroundAbilities: bgAlloc,
      selectedClassSkills,
      extraHumanSkill: species.extraSkillProficiency ? extraHumanSkill : undefined,
      extraHumanOriginFeatId: species.extraOriginFeat ? extraHumanOriginFeatId : undefined,
      fightingStyleId:
        classId === 'fighter' || ((classId === 'paladin' || classId === 'ranger') && level >= 2)
          ? fightingStyleId
          : undefined,
      cantripIds: selectedCantrips,
      preparedSpellIds: selectedPreparedSpells,
      alignment,
    });
  }, [
    classId,
    speciesId,
    speciesSuboptionId,
    species,
    size,
    backgroundId,
    level,
    abilityMethod,
    activeBaseAbilities,
    bgAlloc,
    selectedClassSkills,
    extraHumanSkill,
    extraHumanOriginFeatId,
    fightingStyleId,
    selectedCantrips,
    selectedPreparedSpells,
    alignment,
  ]);

  const previewComputed = useMemo(
    () => computeCharacterSheet(previewState),
    [previewState]
  );

  const canProceedFromStep = () => {
    if (step === 4) {
      if (abilityMethod === 'standard_array' && !standardArrayValid) return false;
      if (abilityMethod === 'point_buy' && !pointBuyCheck.valid) return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    const trimmedName = name.trim() || `${cls.name} ${species.name}`;
    if (trimmedName.length < 2) {
      setError('Informe um nome com pelo menos 2 caracteres.');
      return;
    }
    if (abilityMethod === 'point_buy' && !pointBuyCheck.valid) {
      setError('A distribuição de Compra por Pontos excede os 27 pontos permitidos.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const sheet = syncSheetFromDnd5e(previewState, {
        biography: biography.trim(),
        avatarUrl: customAvatarUrl,
        avatarIsCustom: Boolean(customAvatarUrl),
      });
      await onComplete({ name: trimmedName, sheet });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar personagem.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderPortraitPreview = () => (
    <div className="mb-3 flex items-center gap-3 rounded-xl border border-[#C9A24B]/35 bg-[#120E20]/90 p-2.5">
      <CharacterPortrait
        name={name.trim() || `${species.name} ${cls.name}`}
        speciesId={speciesId}
        classId={classId}
        avatarUrl={customAvatarUrl}
        size="lg"
        className="!h-24 !w-24"
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-[#F4D58D]">
            {customAvatarUrl ? 'Foto Personalizada' : `${species.name} · ${cls.name}`}
          </span>
          <span className="rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-purple-200">
            {customAvatarUrl ? 'Mantida ao trocar raça/classe' : 'Prévia 3D automática'}
          </span>
        </div>
        <p className="text-[11px] leading-snug text-[#BEB3D4]">
          {customAvatarUrl
            ? 'Sua foto personalizada será salva com o personagem. Você pode trocá-la ou voltar ao retrato de raça e classe.'
            : livePortrait.caption + ' — atualiza automaticamente ao alterar espécie ou classe.'}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <button
            type="button"
            disabled={uploadingAvatar}
            onClick={() => avatarInputRef.current?.click()}
            className="flex items-center gap-1 rounded-md border border-[#C9A24B]/50 bg-[#231942] px-2.5 py-1 text-[11px] font-semibold text-[#F4D58D] transition hover:border-[#E6C56F] hover:bg-[#31225B] disabled:opacity-50 cursor-pointer"
          >
            {customAvatarUrl ? <Camera className="h-3 w-3" /> : <Upload className="h-3 w-3" />}
            <span>
              {uploadingAvatar
                ? 'Processando...'
                : customAvatarUrl
                  ? 'Trocar Foto'
                  : 'Enviar Foto'}
            </span>
          </button>
          {customAvatarUrl && (
            <button
              type="button"
              onClick={() => {
                setCustomAvatarUrl(undefined);
                setAvatarError(null);
              }}
              className="flex items-center gap-1 rounded-md border border-white/15 bg-black/35 px-2 py-1 text-[11px] text-zinc-300 transition hover:border-[#C9A24B]/45 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Usar Raça/Classe</span>
            </button>
          )}
        </div>
        {avatarError && <p className="text-[11px] text-red-300">{avatarError}</p>}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="vtt-gold-panel flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#C9A24B]/60 bg-[#120E1F] text-[#ECE4D4] shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-[#C9A24B]/30 bg-gradient-to-r from-[#1D1533] via-[#261A45] to-[#1A132D] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#C9A24B]/50 bg-[#2E1E57] text-[#F4D58D]">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-bold text-[#F4D58D]">
                Criador de Personagens · D&amp;D 2024 (SRD 5.2.1)
              </h2>
              <p className="text-xs text-[#BEB3D4]">
                Regras oficiais de 5ª Edição (Revisão 2024) · Cálculo automático de ficha
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-zinc-300 transition hover:border-[#C9A24B]/60 hover:text-white"
            aria-label="Fechar criador"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Barra de Etapas */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#C9A24B]/20 bg-[#171228] px-5 py-2.5">
          {STEPS.map((s) => {
            const active = s.id === step;
            const done = s.id < step;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`flex items-center gap-1.5 rounded-md border px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'border-[#E6C56F] bg-[#3B2475] text-[#F4D58D] shadow'
                    : done
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                      : 'border-white/10 bg-black/25 text-zinc-400 hover:border-[#C9A24B]/40 hover:text-zinc-200'
                }`}
              >
                {done && <Check className="h-3 w-3" />}
                {s.label}
              </button>
            );
          })}
        </div>

        {/* Corpo da Etapa */}
        <div className="flex-1 overflow-y-auto p-5">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleUploadCreatorPortrait(e)}
            className="hidden"
          />
          {error && (
            <div className="mb-4 rounded-lg border border-red-500/40 bg-red-950/40 px-3.5 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {/* ETAPA 1: CLASSE */}
          {step === 1 && (
            <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-base font-bold text-[#F4D58D]">
                      Escolha a Classe (12 Classes Oficiais SRD 5.2.1)
                    </h3>
                    <p className="text-xs text-[#BEB3D4]">
                      Todas as classes desbloqueiam sua Subclasse oficial no Nível 3.
                    </p>
                  </div>
                  <label className="flex items-center gap-2 rounded-lg border border-[#C9A24B]/30 bg-black/30 px-2.5 py-1 text-xs">
                    <span className="text-[#D4C5A3]">Nível Inicial:</span>
                    <select
                      value={level}
                      onChange={(e) => setLevel(Number(e.target.value))}
                      className="bg-transparent font-bold text-[#F4D58D] outline-none"
                    >
                      {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => (
                        <option key={lvl} value={lvl} className="bg-[#181229]">
                          Nível {lvl}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {SRD_CLASSES.map((item) => {
                    const selected = item.id === classId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectClass(item.id)}
                        className={`rounded-lg border p-3 text-left transition ${
                          selected
                            ? 'border-[#E6C56F] bg-[#301E5E]/90 shadow-lg'
                            : 'border-white/10 bg-[#1A142C]/80 hover:border-[#C9A24B]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-serif text-sm font-bold text-[#F4D58D]">
                            {item.name}
                          </span>
                          <span className="rounded bg-black/40 px-1.5 py-0.5 text-[10px] font-bold text-purple-200">
                            d{item.hitDie}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#BEB3D4]">
                          {item.primaryAbilities.map((a) => ABILITY_META[a].shortLabel).join(' / ')}
                          {item.spellcastingProgression !== 'none' ? ' · Magia' : ' · Marcial'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Detalhes da Classe Selecionada */}
              <div className="rounded-xl border border-[#C9A24B]/35 bg-[#18132B]/90 p-4">
                {renderPortraitPreview()}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-serif text-lg font-bold text-[#F4D58D]">{cls.name}</h4>
                    <p className="text-[11px] uppercase tracking-wider text-purple-300">
                      Subclasse SRD (Nv. 3): {cls.subclass.name}
                    </p>
                  </div>
                  <span className="rounded-md border border-[#C9A24B]/40 bg-black/40 px-2 py-1 text-xs font-bold text-[#F4D58D]">
                    Dado de Vida: d{cls.hitDie}
                  </span>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">{cls.description}</p>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-black/30 p-2">
                    <div className="text-[10px] uppercase text-[#C9A24B]">Atributo Principal</div>
                    <div className="font-semibold text-white">
                      {cls.primaryAbilities.map((a) => ABILITY_META[a].label).join(' e ')}
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 p-2">
                    <div className="text-[10px] uppercase text-[#C9A24B]">Salvaguardas</div>
                    <div className="font-semibold text-white">
                      {cls.savingThrows.map((a) => ABILITY_META[a].label).join(', ')}
                    </div>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-xs">
                  <div>
                    <span className="font-semibold text-[#F4D58D]">Armaduras: </span>
                    <span className="text-zinc-300">
                      {cls.armorProficiencies.length > 0 ? cls.armorProficiencies.join(', ') : 'Nenhuma'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#F4D58D]">Armas: </span>
                    <span className="text-zinc-300">{cls.weaponProficiencies.join(', ')}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#F4D58D]">Destaques de Combate: </span>
                    <span className="text-zinc-300">{cls.combatFeatures.join(' · ')}</span>
                  </div>
                </div>

                <div className="mt-3 border-t border-white/10 pt-2.5">
                  <div className="mb-1.5 text-[11px] font-bold uppercase text-[#F4D58D]">
                    Habilidades Desbloqueadas até o Nível {level}
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {cls.features
                      .filter((f) => f.level <= Math.max(3, level))
                      .map((feat, idx) => (
                        <div key={`${feat.name}-${idx}`} className="rounded bg-black/25 px-2.5 py-1.5 text-[11px]">
                          <span className="font-bold text-[#F4D58D]">Nv.{feat.level} · {feat.name}: </span>
                          <span className="text-zinc-300">{feat.summary}</span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 2: ESPÉCIE */}
          {step === 2 && (
            <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <h3 className="font-serif text-base font-bold text-[#F4D58D]">
                  Escolha a Espécie (9 Espécies Oficiais SRD 5.2.1)
                </h3>
                <p className="mb-3 text-xs text-[#BEB3D4]">
                  Na revisão de 2024, espécies definem tamanho, deslocamento, sentidos e traços — sem bônus fixos de atributos.
                </p>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {SRD_SPECIES.map((sp) => {
                    const selected = sp.id === speciesId;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => handleSelectSpecies(sp.id)}
                        className={`rounded-lg border p-3 text-left transition ${
                          selected
                            ? 'border-[#E6C56F] bg-[#301E5E]/90 shadow-lg'
                            : 'border-white/10 bg-[#1A142C]/80 hover:border-[#C9A24B]/50'
                        }`}
                      >
                        <div className="font-serif text-sm font-bold text-[#F4D58D]">{sp.name}</div>
                        <div className="mt-1 text-[11px] text-[#BEB3D4]">
                          {sp.defaultSize} · {(sp.speedFt * 0.3).toFixed(1).replace('.0', '')} m
                          {sp.darkvisionFt > 0 ? ` · Visão ${Math.round(sp.darkvisionFt * 0.3)}m` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[#C9A24B]/35 bg-[#18132B]/90 p-4">
                {renderPortraitPreview()}
                <h4 className="font-serif text-lg font-bold text-[#F4D58D]">{species.name}</h4>
                <p className="mt-1 text-xs text-zinc-300">{species.description}</p>

                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded bg-black/30 p-2">
                    <div className="text-[10px] uppercase text-[#C9A24B]">Tipo</div>
                    <div className="font-semibold">{species.creatureType}</div>
                  </div>
                  <div className="rounded bg-black/30 p-2">
                    <div className="text-[10px] uppercase text-[#C9A24B]">Tamanho</div>
                    {species.sizeOptions.length > 1 ? (
                      <select
                        value={size}
                        onChange={(e) => setSize(e.target.value as 'Médio' | 'Pequeno')}
                        className="w-full bg-transparent font-semibold text-[#F4D58D] outline-none"
                      >
                        {species.sizeOptions.map((opt) => (
                          <option key={opt} value={opt} className="bg-[#181229]">
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="font-semibold">{species.defaultSize}</div>
                    )}
                  </div>
                  <div className="rounded bg-black/30 p-2">
                    <div className="text-[10px] uppercase text-[#C9A24B]">Deslocamento</div>
                    <div className="font-semibold">{(species.speedFt * 0.3).toFixed(1).replace('.0', '')} m</div>
                  </div>
                </div>

                {species.suboptions && species.suboptions.length > 0 && (
                  <div className="mt-3">
                    <label className="mb-1 block text-xs font-bold text-[#F4D58D]">
                      {species.suboptionLabel ?? 'Linhagem'}
                    </label>
                    <select
                      value={speciesSuboptionId ?? species.suboptions[0].id}
                      onChange={(e) => setSpeciesSuboptionId(e.target.value)}
                      className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-3 py-2 text-xs text-white outline-none"
                    >
                      {species.suboptions.map((sub) => (
                        <option key={sub.id} value={sub.id} className="bg-[#181229]">
                          {sub.name}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] text-purple-200">
                      {species.suboptions.find((s) => s.id === (speciesSuboptionId ?? species.suboptions?.[0].id))?.summary}
                    </p>
                  </div>
                )}

                <div className="mt-3 space-y-1.5 border-t border-white/10 pt-2.5">
                  <div className="text-[11px] font-bold uppercase text-[#F4D58D]">Traços da Espécie</div>
                  {species.traits.map((tr) => (
                    <div key={tr.name} className="rounded bg-black/25 px-2.5 py-1.5 text-[11px]">
                      <span className="font-bold text-[#F4D58D]">{tr.name}: </span>
                      <span className="text-zinc-300">{tr.summary}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 3: ANTECEDENTE */}
          {step === 3 && (
            <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr]">
              <div>
                <h3 className="font-serif text-base font-bold text-[#F4D58D]">
                  Escolha o Antecedente (4 Antecedentes Oficiais SRD 5.2.1)
                </h3>
                <p className="mb-3 text-xs text-[#BEB3D4]">
                  No D&amp;D 2024, o Antecedente define seu Talento de Origem, 2 perícias, ferramenta e os bônus de atributos (+2/+1 ou +1/+1/+1).
                </p>

                <div className="space-y-2.5">
                  {SRD_BACKGROUNDS.map((item) => {
                    const selected = item.id === backgroundId;
                    const feat = getFeatById(item.originFeatId);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectBackground(item.id)}
                        className={`w-full rounded-xl border p-3.5 text-left transition ${
                          selected
                            ? 'border-[#E6C56F] bg-[#301E5E]/90 shadow-lg'
                            : 'border-white/10 bg-[#1A142C]/80 hover:border-[#C9A24B]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-serif text-sm font-bold text-[#F4D58D]">
                            {item.name}
                          </span>
                          <span className="rounded bg-black/40 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                            {item.allowedAbilities.map((a) => ABILITY_META[a].shortLabel).join(' · ')}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-300">{item.description}</p>
                        <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-purple-200">
                          <span>Talento: <strong>{feat?.name}</strong></span>
                          <span>·</span>
                          <span>Ferramenta: <strong>{item.toolProficiency}</strong></span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[#C9A24B]/35 bg-[#18132B]/90 p-4">
                <h4 className="font-serif text-base font-bold text-[#F4D58D]">
                  Distribuição de Bônus do Antecedente ({bg.name})
                </h4>
                <p className="mt-1 text-xs text-zinc-300">
                  Atributos elegíveis: <strong>{bg.allowedAbilities.map((a) => ABILITY_META[a].label).join(', ')}</strong>.
                </p>

                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setBgAlloc({
                        mode: '2-1',
                        plusTwo: bg.allowedAbilities[0],
                        plusOne: bg.allowedAbilities[1],
                      })
                    }
                    className={`flex-1 rounded-lg border px-3 py-2 text-xs font-bold transition ${
                      bgAlloc.mode === '2-1'
                        ? 'border-[#E6C56F] bg-[#3B2475] text-[#F4D58D]'
                        : 'border-white/10 bg-black/30 text-zinc-300'
                    }`}
                  >
                    +2 em um e +1 em outro
                  </button>
                  <button
                    type="button"
                    onClick={() => setBgAlloc({ mode: '1-1-1' })}
                    className={`flex-1 rounded-lg border px-3 py-2 text-xs font-bold transition ${
                      bgAlloc.mode === '1-1-1'
                        ? 'border-[#E6C56F] bg-[#3B2475] text-[#F4D58D]'
                        : 'border-white/10 bg-black/30 text-zinc-300'
                    }`}
                  >
                    +1 nos três atributos
                  </button>
                </div>

                {bgAlloc.mode === '2-1' ? (
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#F4D58D]">
                        Atributo com +2
                      </label>
                      <select
                        value={bgAlloc.plusTwo ?? bg.allowedAbilities[0]}
                        onChange={(e) => {
                          const nextTwo = e.target.value as AbilityKey;
                          const nextOne =
                            bgAlloc.plusOne === nextTwo
                              ? bg.allowedAbilities.find((a) => a !== nextTwo) ?? bg.allowedAbilities[1]
                              : bgAlloc.plusOne;
                          setBgAlloc({ mode: '2-1', plusTwo: nextTwo, plusOne: nextOne });
                        }}
                        className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-2.5 py-2 text-xs text-white"
                      >
                        {bg.allowedAbilities.map((ab) => (
                          <option key={ab} value={ab} className="bg-[#181229]">
                            {ABILITY_META[ab].label} (+2)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#F4D58D]">
                        Atributo com +1
                      </label>
                      <select
                        value={bgAlloc.plusOne ?? bg.allowedAbilities[1]}
                        onChange={(e) =>
                          setBgAlloc({
                            mode: '2-1',
                            plusTwo: bgAlloc.plusTwo ?? bg.allowedAbilities[0],
                            plusOne: e.target.value as AbilityKey,
                          })
                        }
                        className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-2.5 py-2 text-xs text-white"
                      >
                        {bg.allowedAbilities
                          .filter((ab) => ab !== (bgAlloc.plusTwo ?? bg.allowedAbilities[0]))
                          .map((ab) => (
                            <option key={ab} value={ab} className="bg-[#181229]">
                              {ABILITY_META[ab].label} (+1)
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-3 text-xs text-emerald-200">
                    Aplicado automaticamente: {bg.allowedAbilities.map((a) => `${ABILITY_META[a].label} +1`).join(' · ')}.
                  </div>
                )}

                <div className="mt-4 space-y-2 border-t border-white/10 pt-3 text-xs">
                  <div>
                    <span className="font-bold text-[#F4D58D]">Talento de Origem Concedido: </span>
                    <span className="font-semibold text-white">{getFeatById(bg.originFeatId)?.name}</span>
                    <p className="mt-0.5 text-[11px] text-zinc-300">
                      {getFeatById(bg.originFeatId)?.summary}
                    </p>
                  </div>
                  <div>
                    <span className="font-bold text-[#F4D58D]">Perícias Fixas: </span>
                    <span className="text-zinc-200">
                      {bg.skillProficiencies
                        .map((id) => SRD_SKILLS.find((s) => s.id === id)?.name ?? id)
                        .join(', ')}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-[#F4D58D]">Ferramenta &amp; Ouro Inicial: </span>
                    <span className="text-zinc-200">
                      {bg.toolProficiency} · {bg.startingGoldGp} PO (+ {cls.startingGoldGp} PO da classe)
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 4: ATRIBUTOS */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-base font-bold text-[#F4D58D]">
                    Geração de Atributos
                  </h3>
                  <p className="text-xs text-[#BEB3D4]">
                    Métodos permitidos pelas regras da campanha. Os bônus do Antecedente ({bg.name}) são somados automaticamente.
                  </p>
                </div>
                {abilityMethod === 'point_buy' && (
                  <div
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                      pointBuyCheck.valid
                        ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200'
                        : 'border-red-500/50 bg-red-950/40 text-red-200'
                    }`}
                  >
                    Pontos Restantes: {pointBuyCheck.remaining} / {POINT_BUY_BUDGET}
                  </div>
                )}
                {abilityMethod === 'roll_4d6' && (
                  <button
                    type="button"
                    onClick={handleReroll4d6}
                    className="vtt-purple-btn flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"
                  >
                    <Dices className="h-4 w-4" />
                    Rolar 4d6 (descarta menor)
                  </button>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                {allowedMethods.map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setAbilityMethod(method)}
                    className={`rounded-lg border p-3 text-left transition ${
                      abilityMethod === method
                        ? 'border-[#E6C56F] bg-[#301E5E]/90'
                        : 'border-white/10 bg-[#1A142C]/70 hover:border-[#C9A24B]/40'
                    }`}
                  >
                    <div className="text-xs font-bold text-[#F4D58D]">{METHOD_LABELS[method].title}</div>
                    <p className="mt-0.5 text-[11px] text-zinc-300">{METHOD_LABELS[method].desc}</p>
                  </button>
                ))}
              </div>

              {abilityMethod === 'roll_4d6' && (
                <div className="flex flex-wrap gap-2 rounded-lg border border-[#C9A24B]/25 bg-black/30 p-3 text-xs">
                  <span className="font-semibold text-[#F4D58D]">Valores rolados:</span>
                  {rolledPool.map((item, idx) => (
                    <span
                      key={idx}
                      className="rounded border border-purple-400/30 bg-purple-950/40 px-2 py-0.5 text-[11px]"
                    >
                      <strong>{item.total}</strong> ({item.rolls.join(', ')} · descarta {item.dropped})
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {ABILITY_KEYS.map((key) => {
                  const baseVal = activeBaseAbilities[key];
                  const bgBonus = bgBonuses[key] ?? 0;
                  const finalVal = baseVal + bgBonus;
                  const mod = computeModifier(finalVal);
                  const isPrimary = cls.primaryAbilities.includes(key);

                  return (
                    <div
                      key={key}
                      className={`rounded-xl border p-3 text-center ${
                        isPrimary
                          ? 'border-[#E6C56F]/70 bg-[#271B47]/90'
                          : 'border-white/15 bg-[#18132B]/90'
                      }`}
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#C9A24B]">
                        {ABILITY_META[key].shortLabel} {isPrimary ? '★' : ''}
                      </div>
                      <div className="text-[11px] text-zinc-300">{ABILITY_META[key].label}</div>

                      <div className="mt-2">
                        {abilityMethod === 'standard_array' && (
                          <select
                            value={standardAssignment[key]}
                            onChange={(e) => handleSwapStandardArray(key, Number(e.target.value))}
                            className="w-full rounded border border-[#C9A24B]/40 bg-black/50 px-2 py-1 text-center text-sm font-bold text-white"
                          >
                            {STANDARD_ARRAY.map((val) => (
                              <option key={val} value={val} className="bg-[#181229]">
                                {val}
                              </option>
                            ))}
                          </select>
                        )}

                        {abilityMethod === 'point_buy' && (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={baseVal <= 8}
                              onClick={() =>
                                setPointBuyScores((prev) => ({
                                  ...prev,
                                  [key]: Math.max(8, prev[key] - 1),
                                }))
                              }
                              className="h-7 w-7 rounded border border-white/15 bg-black/40 font-bold text-white disabled:opacity-30"
                            >
                              -
                            </button>
                            <span className="w-7 text-center text-base font-bold text-white">
                              {baseVal}
                            </span>
                            <button
                              type="button"
                              disabled={
                                baseVal >= 15 ||
                                POINT_BUY_COSTS[baseVal + 1] - POINT_BUY_COSTS[baseVal] >
                                  pointBuyCheck.remaining
                              }
                              onClick={() =>
                                setPointBuyScores((prev) => ({
                                  ...prev,
                                  [key]: Math.min(15, prev[key] + 1),
                                }))
                              }
                              className="h-7 w-7 rounded border border-white/15 bg-black/40 font-bold text-white disabled:opacity-30"
                            >
                              +
                            </button>
                          </div>
                        )}

                        {abilityMethod === 'roll_4d6' && (
                          <input
                            type="number"
                            min={3}
                            max={18}
                            value={rolledAssignment[key]}
                            onChange={(e) =>
                              setRolledAssignment((prev) => ({
                                ...prev,
                                [key]: Math.max(3, Math.min(18, Number(e.target.value) || 8)),
                              }))
                            }
                            className="w-full rounded border border-[#C9A24B]/40 bg-black/50 px-2 py-1 text-center text-sm font-bold text-white"
                          />
                        )}
                      </div>

                      <div className="mt-2 border-t border-white/10 pt-2">
                        <div className="text-[10px] text-emerald-300">
                          {bgBonus > 0 ? `+${bgBonus} Antecedente` : 'Base'}
                        </div>
                        <div className="text-xl font-bold text-[#F4D58D]">{finalVal}</div>
                        <div className="text-xs font-bold text-purple-200">
                          Mod {formatSigned(mod)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ETAPA 5: PERÍCIAS, ESTILO & MAGIAS */}
          {step === 5 && (
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Perícias e Escolhas de Espécie/Classe */}
              <div className="space-y-4 rounded-xl border border-[#C9A24B]/30 bg-[#18132B]/90 p-4">
                <div>
                  <h4 className="font-serif text-sm font-bold text-[#F4D58D]">
                    Perícias da Classe ({selectedClassSkills.length}/{cls.skillChoiceCount})
                  </h4>
                  <p className="text-[11px] text-zinc-400">
                    Perícias do Antecedente ({bg.name}) já estão marcadas automaticamente.
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {cls.skillChoices.map((skId) => {
                      const def = SRD_SKILLS.find((s) => s.id === skId)!;
                      const fromBg = bg.skillProficiencies.includes(skId);
                      const checked = fromBg || selectedClassSkills.includes(skId);
                      return (
                        <button
                          key={skId}
                          type="button"
                          disabled={fromBg}
                          onClick={() => toggleClassSkill(skId)}
                          className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs transition ${
                            fromBg
                              ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-200'
                              : checked
                                ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                                : 'border-white/10 bg-black/30 text-zinc-300 hover:border-[#C9A24B]/40'
                          }`}
                        >
                          <span>{def.name}</span>
                          <span className="text-[10px] opacity-75">
                            {fromBg ? 'Antec.' : ABILITY_META[def.ability].shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {species.extraSkillProficiency && (
                  <div className="border-t border-white/10 pt-3">
                    <label className="mb-1 block text-xs font-bold text-[#F4D58D]">
                      Perícia Extra de Humano (Habilidoso)
                    </label>
                    <select
                      value={extraHumanSkill}
                      onChange={(e) => setExtraHumanSkill(e.target.value as SkillId)}
                      className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-2.5 py-1.5 text-xs text-white"
                    >
                      {SRD_SKILLS.filter(
                        (s) =>
                          !bg.skillProficiencies.includes(s.id) &&
                          !selectedClassSkills.includes(s.id)
                      ).map((sk) => (
                        <option key={sk.id} value={sk.id} className="bg-[#181229]">
                          {sk.name} ({ABILITY_META[sk.ability].shortLabel})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {species.extraOriginFeat && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#F4D58D]">
                      Talento de Origem Extra de Humano (Versátil)
                    </label>
                    <select
                      value={extraHumanOriginFeatId}
                      onChange={(e) => setExtraHumanOriginFeatId(e.target.value)}
                      className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-2.5 py-1.5 text-xs text-white"
                    >
                      {originFeats
                        .filter((f) => f.id !== bg.originFeatId)
                        .map((f) => (
                          <option key={f.id} value={f.id} className="bg-[#181229]">
                            {f.name}
                          </option>
                        ))}
                    </select>
                    <p className="mt-1 text-[11px] text-zinc-400">
                      {getFeatById(extraHumanOriginFeatId)?.summary}
                    </p>
                  </div>
                )}

                {(classId === 'fighter' ||
                  ((classId === 'paladin' || classId === 'ranger') && level >= 2)) && (
                  <div className="border-t border-white/10 pt-3">
                    <label className="mb-1 block text-xs font-bold text-[#F4D58D]">
                      Estilo de Luta
                    </label>
                    <select
                      value={fightingStyleId}
                      onChange={(e) => setFightingStyleId(e.target.value)}
                      className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-2.5 py-1.5 text-xs text-white"
                    >
                      {fightingStyles.map((st) => (
                        <option key={st.id} value={st.id} className="bg-[#181229]">
                          {st.name}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] text-zinc-400">
                      {getFeatById(fightingStyleId)?.summary}
                    </p>
                  </div>
                )}
              </div>

              {/* Magias Iniciais ou Identidade */}
              <div className="space-y-4 rounded-xl border border-[#C9A24B]/30 bg-[#18132B]/90 p-4">
                {cls.spellcastingProgression !== 'none' ? (
                  <>
                    <h4 className="flex items-center gap-1.5 font-serif text-sm font-bold text-[#F4D58D]">
                      <Sparkles className="h-4 w-4" />
                      Magias Iniciais de {cls.name} (CD {previewComputed.spellSaveDc} · Ataque{' '}
                      {formatSigned(previewComputed.spellAttackBonus ?? 0)})
                    </h4>

                    {maxCantrips > 0 && (
                      <div>
                        <div className="mb-1.5 text-xs font-semibold text-purple-200">
                          Truques ({selectedCantrips.length}/{maxCantrips})
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {availableCantrips.map((sp) => {
                            const active = selectedCantrips.includes(sp.id);
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                onClick={() =>
                                  setSelectedCantrips((prev) =>
                                    prev.includes(sp.id)
                                      ? prev.filter((id) => id !== sp.id)
                                      : prev.length < maxCantrips
                                        ? [...prev, sp.id]
                                        : [...prev.slice(1), sp.id]
                                  )
                                }
                                className={`rounded border px-2 py-1.5 text-left text-xs ${
                                  active
                                    ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                                    : 'border-white/10 bg-black/30 text-zinc-300'
                                }`}
                              >
                                <div className="font-semibold">{sp.name}</div>
                                <div className="text-[10px] text-zinc-400">{sp.school}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {maxPrepared > 0 && (
                      <div>
                        <div className="mb-1.5 text-xs font-semibold text-purple-200">
                          Magias de 1º Círculo Preparadas ({selectedPreparedSpells.length}/{maxPrepared})
                        </div>
                        <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                          {availableLevel1Spells.map((sp) => {
                            const active = selectedPreparedSpells.includes(sp.id);
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                onClick={() =>
                                  setSelectedPreparedSpells((prev) =>
                                    prev.includes(sp.id)
                                      ? prev.filter((id) => id !== sp.id)
                                      : prev.length < maxPrepared
                                        ? [...prev, sp.id]
                                        : [...prev.slice(1), sp.id]
                                  )
                                }
                                className={`rounded border px-2 py-1.5 text-left text-xs ${
                                  active
                                    ? 'border-[#E6C56F] bg-[#362268] text-[#F4D58D]'
                                    : 'border-white/10 bg-black/30 text-zinc-300'
                                }`}
                              >
                                <div className="font-semibold">{sp.name}</div>
                                <div className="text-[10px] text-zinc-400">
                                  {sp.castingTime} · {sp.school}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-lg border border-white/10 bg-black/25 p-3 text-xs text-zinc-300">
                    <div className="font-bold text-[#F4D58D]">Equipamento Inicial Automático</div>
                    <p className="mt-1">
                      Seu {cls.name} recebe automaticamente o kit inicial da classe e do antecedente{' '}
                      <strong>{bg.name}</strong>, já equipado para cálculo imediato de CA, Ataques e Carga.
                    </p>
                  </div>
                )}

                <div className="space-y-2 border-t border-white/10 pt-3">
                  <label className="block text-xs font-bold text-[#F4D58D]">
                    Nome do Personagem
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={`Ex.: Aldric, o ${cls.name}`}
                    className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-[#E6C56F]"
                  />

                  <label className="block text-xs font-bold text-[#F4D58D]">Alinhamento</label>
                  <select
                    value={alignment}
                    onChange={(e) => setAlignment(e.target.value)}
                    className="w-full rounded-lg border border-[#C9A24B]/40 bg-black/40 px-3 py-2 text-xs text-white"
                  >
                    {[
                      'Leal e Bom',
                      'Neutro e Bom',
                      'Caótico e Bom',
                      'Leal e Neutro',
                      'Neutro',
                      'Caótico e Neutro',
                      'Leal e Mau',
                      'Neutro e Mau',
                      'Caótico e Mau',
                    ].map((al) => (
                      <option key={al} value={al} className="bg-[#181229]">
                        {al}
                      </option>
                    ))}
                  </select>

                  <label className="block text-xs font-bold text-[#F4D58D]">
                    História / Notas (Opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={biography}
                    onChange={(e) => setBiography(e.target.value)}
                    placeholder="Origem, objetivos e laços do personagem..."
                    className="w-full rounded-lg border border-[#C9A24B]/30 bg-black/40 px-3 py-2 text-xs text-white outline-none focus:border-[#E6C56F]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ETAPA 6: REVISÃO AUTOMÁTICA */}
          {step === 6 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C9A24B]/40 bg-gradient-to-r from-[#23183F] to-[#171129] p-4">
                <div className="flex items-center gap-3.5">
                  <div className="relative shrink-0">
                    <CharacterPortrait
                      name={name.trim() || `${species.name} ${cls.name}`}
                      speciesId={speciesId}
                      classId={classId}
                      avatarUrl={customAvatarUrl}
                      size="lg"
                      className="!h-20 !w-20"
                    />
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => avatarInputRef.current?.click()}
                      title={customAvatarUrl ? 'Trocar foto do personagem' : 'Enviar foto do dispositivo'}
                      className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-[#E6C56F] bg-[#2D1D58] text-[#F4D58D] shadow hover:bg-[#3F2978] cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={`Nome do ${cls.name} (ex.: Valen)`}
                      className="rounded border border-[#C9A24B]/40 bg-black/40 px-3 py-1 font-serif text-lg font-bold text-[#F4D58D] outline-none"
                    />
                    <p className="mt-1 text-xs text-[#D4C5A3]">
                      {species.name} · {cls.name}
                      {level >= 3 ? ` (${cls.subclass.name})` : ''} Nível {level} · {bg.name} · {alignment}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => avatarInputRef.current?.click()}
                        className="font-semibold text-[#F4D58D] underline-offset-2 hover:underline cursor-pointer"
                      >
                        {uploadingAvatar
                          ? 'Processando imagem...'
                          : customAvatarUrl
                            ? 'Trocar foto personalizada'
                            : 'Enviar foto do dispositivo'}
                      </button>
                      {customAvatarUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomAvatarUrl(undefined);
                            setAvatarError(null);
                          }}
                          className="text-zinc-400 hover:text-white cursor-pointer"
                        >
                          · Usar retrato {species.name} {cls.name}
                        </button>
                      )}
                    </div>
                    {avatarError && <p className="mt-1 text-[11px] text-red-300">{avatarError}</p>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-center">
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-3 py-1.5">
                    <div className="text-[10px] uppercase text-emerald-300">PV Máx</div>
                    <div className="text-lg font-bold text-white">{previewComputed.maxHp}</div>
                  </div>
                  <div className="rounded-lg border border-[#C9A24B]/45 bg-black/40 px-3 py-1.5">
                    <div className="text-[10px] uppercase text-[#C9A24B]">CA</div>
                    <div className="text-lg font-bold text-[#F4D58D]">{previewComputed.armorClass}</div>
                  </div>
                  <div className="rounded-lg border border-purple-400/40 bg-purple-950/35 px-3 py-1.5">
                    <div className="text-[10px] uppercase text-purple-300">Iniciativa</div>
                    <div className="text-lg font-bold text-white">
                      {formatSigned(previewComputed.initiativeBonus)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/15 bg-black/40 px-3 py-1.5">
                    <div className="text-[10px] uppercase text-zinc-400">Proficiência</div>
                    <div className="text-lg font-bold text-white">
                      +{previewComputed.proficiencyBonus}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-[#18132B]/90 p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-[#F4D58D]">
                    <Shield className="h-3.5 w-3.5" /> Atributos &amp; Salvaguardas
                  </div>
                  <div className="space-y-1 text-xs">
                    {ABILITY_KEYS.map((ab) => {
                      const save = previewComputed.savingThrows.find((s) => s.ability === ab)!;
                      return (
                        <div key={ab} className="flex items-center justify-between rounded bg-black/25 px-2 py-1">
                          <span>
                            <strong>{ABILITY_META[ab].shortLabel}</strong>{' '}
                            {previewComputed.finalAbilities[ab]} (
                            {formatSigned(previewComputed.modifiers[ab])})
                          </span>
                          <span className={save.proficient ? 'font-bold text-emerald-300' : 'text-zinc-400'}>
                            Salv. {formatSigned(save.bonus)} {save.proficient ? '●' : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-[11px] text-zinc-400">
                    Fórmula CA: {previewComputed.armorClassFormula}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#18132B]/90 p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-[#F4D58D]">
                    <Swords className="h-3.5 w-3.5" /> Ataques &amp; Equipamento
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {previewComputed.attacks.slice(0, 4).map((atk) => (
                      <div key={atk.id} className="rounded bg-black/25 px-2 py-1.5">
                        <div className="flex items-center justify-between font-semibold text-white">
                          <span>{atk.name}</span>
                          <span className="text-[#F4D58D]">{formatSigned(atk.attackBonus)}</span>
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {atk.damageFormula} {atk.damageType} · {atk.rangeLabel}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-zinc-400">
                    Carga: {previewComputed.totalWeightLb} / {previewComputed.carryingCapacityLb} lb
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#18132B]/90 p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-[#F4D58D]">
                    <BookOpen className="h-3.5 w-3.5" /> Talentos &amp; Perícias Proficientes
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex flex-wrap gap-1">
                      {previewComputed.unlockedFeats.map((f) => (
                        <span
                          key={f.id}
                          className="rounded border border-[#C9A24B]/40 bg-[#2C1E52] px-2 py-0.5 text-[11px] text-[#F4D58D]"
                        >
                          {f.name}
                        </span>
                      ))}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {previewComputed.skills
                        .filter((s) => s.proficient)
                        .map((sk) => (
                          <span
                            key={sk.id}
                            className="rounded bg-black/35 px-2 py-0.5 text-[11px] text-emerald-200"
                          >
                            {sk.name} {formatSigned(sk.bonus)}
                            {sk.expertise ? ' ★' : ''}
                          </span>
                        ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[10px] leading-relaxed text-zinc-400">
                {SRD_521_ATTRIBUTION_TEXT}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé de Navegação */}
        <div className="flex items-center justify-between border-t border-[#C9A24B]/30 bg-[#171228] px-5 py-3">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/30 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-[#C9A24B]/50 disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
            Anterior
          </button>

          <div className="text-xs text-[#BEB3D4]">
            Prévia: <strong className="text-[#F4D58D]">{cls.name} {species.name}</strong> · PV{' '}
            <strong>{previewComputed.maxHp}</strong> · CA <strong>{previewComputed.armorClass}</strong>
          </div>

          {step < 6 ? (
            <button
              type="button"
              disabled={!canProceedFromStep()}
              onClick={() => setStep((s) => Math.min(6, s + 1))}
              className="vtt-purple-btn flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold disabled:opacity-40"
            >
              Próximo
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="vtt-purple-btn flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-bold disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              {submitting ? 'Criando...' : submitLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
