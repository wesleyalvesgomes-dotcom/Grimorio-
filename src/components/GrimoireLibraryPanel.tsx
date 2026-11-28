import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  CheckSquare,
  Crown,
  Eye,
  Flame,
  Layers,
  Loader2,
  Map as MapIcon,
  Plus,
  RefreshCw,
  Shield,
  Skull,
  Sparkles,
  Square,
  Swords,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  GrimoireAiModelId,
  GrimoireAssetCategory,
  GrimoireLibraryAsset,
} from '../shared/types';

export interface GrimoireLibraryPanelProps {
  initialCategory?: GrimoireAssetCategory | 'all';
  activeMapBackgroundUrl?: string | null;
  onApplyMap: (asset: GrimoireLibraryAsset) => Promise<void> | void;
  onSummonAsset: (asset: GrimoireLibraryAsset) => Promise<void> | void;
}

type CategoryFilter = 'all' | GrimoireAssetCategory;

const CATEGORY_META: Record<
  GrimoireAssetCategory,
  {
    label: string;
    plural: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
    defaultSize: number;
  }
> = {
  map: {
    label: 'Mapa',
    plural: 'Mapas',
    icon: MapIcon,
    accentClass: 'text-[#38BDF8]',
    defaultSize: 1,
  },
  character: {
    label: 'Personagem',
    plural: 'Personagens',
    icon: Shield,
    accentClass: 'text-[#2DD4BF]',
    defaultSize: 1,
  },
  monster: {
    label: 'Monstro',
    plural: 'Monstros',
    icon: Skull,
    accentClass: 'text-[#FB7185]',
    defaultSize: 2,
  },
  dragon: {
    label: 'Dragão',
    plural: 'Dragões',
    icon: Flame,
    accentClass: 'text-[#F59E0B]',
    defaultSize: 3,
  },
  boss: {
    label: 'Chefe',
    plural: 'Chefes',
    icon: Crown,
    accentClass: 'text-[#C084FC]',
    defaultSize: 2,
  },
  npc: {
    label: 'NPC',
    plural: 'NPCs',
    icon: UserCheck,
    accentClass: 'text-[#F4D58D]',
    defaultSize: 1,
  },
  prop: {
    label: 'Objeto',
    plural: 'Objetos',
    icon: Box,
    accentClass: 'text-[#67E8F9]',
    defaultSize: 1,
  },
};

const FILTER_ORDER: CategoryFilter[] = [
  'all',
  'map',
  'character',
  'monster',
  'dragon',
  'boss',
  'npc',
  'prop',
];

const CORE_PROTECTED_IDS = new Set([
  'map-fortaleza-perdida',
  'map-cripta-abissal',
  'map-floresta-ancestral',
  'map-covil-dragao',
  'char-valkiria-runica',
  'mon-golem-obsidiana',
  'mon-orc-berserker',
  'mon-aranha-abissal',
  'dragon-ignis-abissal',
  'dragon-carmesim-cinzas',
  'dragon-aetherion-arcano',
  'boss-lord-malakor',
  'prop-altar-arcano',
]);

export function GrimoireLibraryPanel({
  initialCategory = 'all',
  activeMapBackgroundUrl,
  onApplyMap,
  onSummonAsset,
}: GrimoireLibraryPanelProps) {
  const [assets, setAssets] = useState<GrimoireLibraryAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [selectedModel, setSelectedModel] = useState<GrimoireAiModelId>(
    'gemini-3.1-flash-lite-image'
  );
  const [availableModels, setAvailableModels] = useState<
    Array<{ id: GrimoireAiModelId; label: string; description: string }>
  >([
    {
      id: 'gemini-3.1-flash-lite-image',
      label: 'Nano Banana (Flash Lite Image)',
      description: 'Geração rápida e consistente no estilo Mark of the Deep.',
    },
    {
      id: 'gemini-nano-banana-2.1',
      label: 'Nano Banana 2.1 (Alta Fidelidade)',
      description: 'Máxima fidelidade para chefes, dragões e cenários.',
    },
  ]);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>(initialCategory);
  const [selectedPendingIds, setSelectedPendingIds] = useState<string[]>([]);
  const [generatingIds, setGeneratingIds] = useState<string[]>([]);
  const [batchProgress, setBatchProgress] = useState<{
    active: boolean;
    current: number;
    total: number;
    currentName: string;
  } | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [previewAsset, setPreviewAsset] = useState<GrimoireLibraryAsset | null>(null);
  const [previewDarkBackdrop, setPreviewDarkBackdrop] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Formulário de criação de novo recurso individual
  const [draftName, setDraftName] = useState('');
  const [draftCategory, setDraftCategory] = useState<GrimoireAssetCategory>('monster');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftSizeCells, setDraftSizeCells] = useState<number>(2);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    setCategoryFilter(initialCategory);
  }, [initialCategory]);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.library.list();
      setAssets(res.assets);
      setAiConfigured(res.aiConfigured);
      if (res.availableModels?.length) {
        setAvailableModels(res.availableModels);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao carregar a Biblioteca do Grimório.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const completedAssets = useMemo(
    () =>
      assets.filter(
        (a) =>
          a.status === 'completed' &&
          a.generatedByAi &&
          Boolean(a.fileUrl) &&
          (categoryFilter === 'all' || a.category === categoryFilter)
      ),
    [assets, categoryFilter]
  );

  const pendingAssets = useMemo(
    () =>
      assets.filter(
        (a) =>
          a.status !== 'completed' &&
          (categoryFilter === 'all' || a.category === categoryFilter)
      ),
    [assets, categoryFilter]
  );

  const totalCompleted = useMemo(
    () => assets.filter((a) => a.status === 'completed' && a.generatedByAi && a.fileUrl).length,
    [assets]
  );

  const totalPending = useMemo(
    () => assets.filter((a) => a.status !== 'completed').length,
    [assets]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, { completed: number; total: number }> = {
      all: { completed: 0, total: assets.length },
      map: { completed: 0, total: 0 },
      character: { completed: 0, total: 0 },
      monster: { completed: 0, total: 0 },
      dragon: { completed: 0, total: 0 },
      boss: { completed: 0, total: 0 },
      npc: { completed: 0, total: 0 },
      prop: { completed: 0, total: 0 },
    };
    for (const a of assets) {
      counts[a.category].total += 1;
      if (a.status === 'completed' && a.generatedByAi && a.fileUrl) {
        counts[a.category].completed += 1;
        counts.all.completed += 1;
      }
    }
    return counts;
  }, [assets]);

  const togglePendingSelection = (id: string) => {
    setSelectedPendingIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id].slice(0, 6)
    );
  };

  const handleSelectVisiblePending = () => {
    const visibleIds = pendingAssets.slice(0, 6).map((a) => a.id);
    setSelectedPendingIds(visibleIds);
  };

  const handleGenerateSingle = async (asset: GrimoireLibraryAsset) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    setGeneratingIds((prev) => [...prev, asset.id]);
    try {
      const { asset: updated } = await api.library.generateOne(asset.id, selectedModel);
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setSelectedPendingIds((prev) => prev.filter((id) => id !== updated.id));
      if (previewAsset?.id === updated.id) {
        setPreviewAsset(updated);
      }
      setFeedbackMessage(
        `"${updated.name}" gerado individualmente com IA (Mark of the Deep) e salvo na Biblioteca do Grimório.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Falha ao gerar "${asset.name}" com IA.`
      );
    } finally {
      setGeneratingIds((prev) => prev.filter((id) => id !== asset.id));
    }
  };

  const handleGenerateBatch = async () => {
    const targetIds = selectedPendingIds.slice(0, 6);
    if (targetIds.length === 0) return;

    setErrorMessage(null);
    setFeedbackMessage(null);

    let successCount = 0;
    let firstError: string | null = null;

    for (let i = 0; i < targetIds.length; i++) {
      const id = targetIds[i];
      const item = assets.find((a) => a.id === id);
      if (!item) continue;

      setBatchProgress({
        active: true,
        current: i + 1,
        total: targetIds.length,
        currentName: item.name,
      });
      setGeneratingIds((prev) => [...prev, id]);

      try {
        const { asset: updated } = await api.library.generateOne(id, selectedModel);
        setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
        setSelectedPendingIds((prev) => prev.filter((x) => x !== id));
        successCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha na geração individual.';
        if (!firstError) firstError = msg;
        // Se for erro de chave/faturamento, interrompe o lote imediatamente para evitar repetição
        if (
          msg.toLowerCase().includes('gemini_api_key') ||
          msg.toLowerCase().includes('cota') ||
          msg.toLowerCase().includes('faturamento')
        ) {
          setGeneratingIds((prev) => prev.filter((x) => x !== id));
          break;
        }
      } finally {
        setGeneratingIds((prev) => prev.filter((x) => x !== id));
      }
    }

    setBatchProgress(null);

    if (successCount > 0) {
      setFeedbackMessage(
        `${successCount} recurso(s) individual(is) gerado(s) com IA e salvos permanentemente no Grimório.`
      );
    }
    if (firstError) {
      setErrorMessage(firstError);
    }
  };

  const handleCreateBlueprint = async (generateImmediately: boolean) => {
    setErrorMessage(null);
    setFeedbackMessage(null);
    if (draftName.trim().length < 2 || draftDescription.trim().length < 4) {
      setErrorMessage('Preencha o nome (mín. 2 caracteres) e a descrição visual do recurso.');
      return;
    }

    setCreating(true);
    try {
      const { asset } = await api.library.create({
        name: draftName.trim(),
        category: draftCategory,
        description: draftDescription.trim(),
        promptDetail: draftDescription.trim(),
        recommendedSizeCells: draftCategory === 'map' ? 1 : draftSizeCells,
      });

      setAssets((prev) => [asset, ...prev]);
      setShowCreateModal(false);
      setDraftName('');
      setDraftDescription('');
      setCategoryFilter(asset.category);

      if (generateImmediately) {
        await handleGenerateSingle(asset);
      } else {
        setFeedbackMessage(
          `"${asset.name}" adicionado à fila de geração por IA (status: Aguardando Geração).`
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao criar recurso na biblioteca.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteAsset = async (asset: GrimoireLibraryAsset) => {
    setErrorMessage(null);
    try {
      await api.library.delete(asset.id);
      setAssets((prev) => prev.filter((a) => a.id !== asset.id));
      setSelectedPendingIds((prev) => prev.filter((id) => id !== asset.id));
      if (previewAsset?.id === asset.id) {
        setPreviewAsset(null);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Não foi possível excluir o recurso.');
    }
  };

  const handleUseAsset = async (asset: GrimoireLibraryAsset) => {
    if (asset.category === 'map') {
      await onApplyMap(asset);
      setFeedbackMessage(`Cenário "${asset.name}" aplicado ao Tabuleiro 3D.`);
    } else {
      await onSummonAsset(asset);
      setFeedbackMessage(`"${asset.name}" invocado diretamente no Mapa Tático 3D.`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho Principal da Biblioteca do Grimório */}
      <div className="vtt-gold-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-[#F4D58D] shrink-0" />
              <h2 className="font-display text-xl font-bold text-[#F4D58D] tracking-wide">
                Biblioteca do Grimório — Geração Visual por IA
              </h2>
            </div>
            <p className="text-xs text-[#C8BED8] max-w-2xl leading-relaxed">
              Direção artística obrigatória <strong className="text-[#67E8F9]">Mark of the Deep</strong>{' '}
              (3D estilizado cel-shaded/painterly). Cada mapa, personagem, monstro, dragão, chefe,
              NPC e objeto é produzido e armazenado como arquivo individual pronto para uso direto no
              Tabuleiro 3D.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value as GrimoireAiModelId)}
              aria-label="Modelo de geração de imagem por IA"
              className="px-3 py-2 rounded-lg bg-[#120E20] border border-[#3B2E5C] text-xs font-medium text-[#EFE9F9] focus:outline-none focus:border-[#D4A84A]"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setDraftCategory(categoryFilter === 'all' ? 'monster' : categoryFilter);
                setDraftSizeCells(
                  categoryFilter === 'all' ? 2 : CATEGORY_META[categoryFilter].defaultSize
                );
                setShowCreateModal(true);
              }}
              className="px-3.5 py-2 rounded-lg bg-[#1A142D] border border-[#D4A84A]/65 text-xs font-semibold text-[#F4D58D] hover:bg-[#241B3E] flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Recurso</span>
            </button>

            <button
              type="button"
              disabled={selectedPendingIds.length === 0 || Boolean(batchProgress?.active)}
              onClick={() => void handleGenerateBatch()}
              className="vtt-purple-btn px-4 py-2 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {batchProgress?.active ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Layers className="w-3.5 h-3.5" />
              )}
              <span>
                {batchProgress?.active
                  ? `Gerando ${batchProgress.current}/${batchProgress.total}...`
                  : `Gerar Lote (${selectedPendingIds.length})`}
              </span>
            </button>
          </div>
        </div>

        {/* Barra de Métricas e Abas de Categoria */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#2A2242]">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_ORDER.map((cat) => {
              const active = categoryFilter === cat;
              const label = cat === 'all' ? 'Todos' : CATEGORY_META[cat].plural;
              const stat = categoryCounts[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#6D28D9] text-white border border-[#C084FC]/70'
                      : 'bg-[#120E20] text-[#B8AED0] border border-[#2C2446] hover:text-white hover:border-[#4A3B73]'
                  }`}
                >
                  {label}{' '}
                  <span className="opacity-80 ml-1 font-mono text-[11px]">
                    {stat.completed}/{stat.total}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-[#ABA0C4] flex items-center gap-3">
            <span className="text-[#4ADE80] font-semibold">
              {totalCompleted} Concluído{totalCompleted === 1 ? '' : 's'} (IA)
            </span>
            <span className="text-[#3E3261]">|</span>
            <span className="text-[#F4D58D]">
              {totalPending} Aguardando Geração
            </span>
          </div>
        </div>

        {/* Progresso ao vivo da Geração em Lote */}
        {batchProgress?.active && (
          <div className="rounded-lg bg-[#161029] border border-[#7C3AED]/60 p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-[#E9D5FF]">
              <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" />
              <span>
                Gerando individualmente com Nano Banana ({batchProgress.current} de{' '}
                {batchProgress.total}):{' '}
                <strong className="text-[#F4D58D]">{batchProgress.currentName}</strong>
              </span>
            </div>
            <div className="w-32 h-1.5 rounded-full bg-[#241A3D] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#22D3EE] to-[#A855F7] transition-all"
                style={{
                  width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Aviso informativo se GEMINI_API_KEY ainda não está definida no ambiente do servidor */}
        {!loading && !aiConfigured && (
          <div className="rounded-lg bg-[#171229] border border-[#D4A84A]/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#DDD4EE]">
            <AlertTriangle className="w-4 h-4 text-[#F4D58D] shrink-0 mt-0.5" />
            <span>
              Os <strong className="text-white">{totalCompleted} ativos individuais abaixo</strong> já
              estão concluídos e prontos para uso no Tabuleiro 3D. Para gerar novos itens da fila sob
              demanda com o modelo <strong className="text-[#67E8F9]">Nano Banana</strong>, configure a
              variável <code className="text-[#F4D58D]">GEMINI_API_KEY</code> em{' '}
              <strong className="text-white">Settings &gt; Secrets</strong>.
            </span>
          </div>
        )}

        {errorMessage && (
          <div className="rounded-lg bg-[#2B111C] border border-[#EF4444]/60 px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs text-[#FECACA]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-[#FCA5A5] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {feedbackMessage && (
          <div className="rounded-lg bg-[#0F2922] border border-[#2DD4BF]/55 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-[#99F6E4]">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#2DD4BF] shrink-0" />
              <span>{feedbackMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedbackMessage(null)}
              className="text-[#5EEAD4] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="vtt-gold-panel rounded-xl p-10 flex items-center justify-center gap-3 text-sm text-[#C8BED8]">
          <Loader2 className="w-5 h-5 animate-spin text-[#F4D58D]" />
          <span>Carregando Biblioteca do Grimório...</span>
        </div>
      ) : (
        <>
          {/* SEÇÃO 1 — ATIVOS CONCLUÍDOS DO GRIMÓRIO (GERADOS POR IA · MARK OF THE DEEP) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4D58D] tracking-wide">
                Ativos Concluídos do Grimório ({completedAssets.length})
              </h3>
              <span className="text-xs text-[#86EFAC]">
                Gerados individualmente por IA · Prontos para o Tabuleiro 3D
              </span>
            </div>

            {completedAssets.length === 0 ? (
              <div className="rounded-xl bg-[#120E20] border border-[#2C2446] p-6 text-center text-xs text-[#9E93B8]">
                Nenhum ativo concluído nesta categoria ainda. Selecione itens na fila abaixo e clique
                em <strong className="text-[#F4D58D]">Gerar com IA</strong> para criá-los no estilo
                Mark of the Deep.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {completedAssets.map((asset) => {
                  const meta = CATEGORY_META[asset.category];
                  const Icon = meta.icon;
                  const isMap = asset.category === 'map';
                  const isActiveMap = isMap && activeMapBackgroundUrl === asset.fileUrl;
                  const isBusy = generatingIds.includes(asset.id);

                  return (
                    <article
                      key={asset.id}
                      className="rounded-xl bg-[#131021] border border-[#D4A84A]/45 hover:border-[#F4D58D] transition-colors overflow-hidden flex flex-col"
                    >
                      {/* Área de Pré-visualização */}
                      <div
                        className={`relative h-44 w-full flex items-center justify-center overflow-hidden border-b border-[#2A2242] ${
                          isMap
                            ? 'bg-[#090711]'
                            : 'bg-[radial-gradient(#261E3D_1px,transparent_1px)] [background-size:12px_12px] bg-[#100C1C]'
                        }`}
                      >
                        {asset.fileUrl && (
                          <img
                            src={asset.fileUrl}
                            alt={asset.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className={
                              isMap
                                ? 'w-full h-full object-cover'
                                : 'max-h-[90%] max-w-[90%] object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.75)]'
                            }
                          />
                        )}

                        <button
                          type="button"
                          onClick={() => setPreviewAsset(asset)}
                          title="Pré-visualizar em alta resolução"
                          className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-[#0D0A17]/85 border border-[#3E3261] text-[#E5DDF5] hover:text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {isActiveMap && (
                          <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-[#0D2E25]/90 border border-[#2DD4BF]/70 text-[10px] font-semibold text-[#5EEAD4]">
                            Cenário Ativo na Mesa
                          </div>
                        )}
                      </div>

                      {/* Metadados e Ações */}
                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className={`font-semibold flex items-center gap-1 ${meta.accentClass}`}>
                              <Icon className="w-3.5 h-3.5" />
                              <span>{meta.label}</span>
                            </span>
                            <span className="text-[#8E82AB] font-mono text-[10px]">
                              {asset.width && asset.height
                                ? `${asset.width}×${asset.height}`
                                : asset.aspectRatio}
                              {!isMap && ` · ${asset.recommendedSizeCells}×${asset.recommendedSizeCells}`}
                            </span>
                          </div>
                          <h4 className="font-display text-sm font-bold text-white leading-snug">
                            {asset.name}
                          </h4>
                          <p className="text-xs text-[#ABA0C4] line-clamp-2 leading-relaxed">
                            {asset.description}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleUseAsset(asset)}
                            className="vtt-purple-btn flex-1 py-2 px-3 rounded-lg text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {isMap ? (
                              <>
                                <MapIcon className="w-3.5 h-3.5" />
                                <span>{isActiveMap ? 'Reaplicar Mapa' : 'Aplicar Mapa'}</span>
                              </>
                            ) : (
                              <>
                                <Swords className="w-3.5 h-3.5" />
                                <span>Invocar no Mapa 3D</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleGenerateSingle(asset)}
                            title="Regerar este ativo individual com IA"
                            className="p-2 rounded-lg bg-[#1A142D] border border-[#3E3261] text-[#C8BED8] hover:text-[#F4D58D] hover:border-[#D4A84A] disabled:opacity-45 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* SEÇÃO 2 — FILA PENDENTE (AGUARDANDO GERAÇÃO POR IA — NUNCA EXIBIDA COMO CONCLUÍDA) */}
          <section className="space-y-3 pt-2 border-t border-[#2A2242]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#C8BED8] tracking-wide">
                  Fila de Geração por IA — Não Concluídos ({pendingAssets.length})
                </h3>
                <p className="text-xs text-[#8E82AB]">
                  Estes projetos ainda não foram gerados pela IA e não são exibidos como ativos
                  concluídos até a geração individual ser finalizada.
                </p>
              </div>
              {pendingAssets.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectVisiblePending}
                  className="px-3 py-1.5 rounded-lg bg-[#181229] border border-[#3B2E5C] text-xs font-semibold text-[#D8CCF0] hover:border-[#A855F7] cursor-pointer"
                >
                  Selecionar até 6 para Lote
                </button>
              )}
            </div>

            {pendingAssets.length === 0 ? (
              <div className="rounded-xl bg-[#110D1D] border border-dashed border-[#2C2446] p-5 text-center text-xs text-[#8E82AB]">
                Nenhum recurso pendente nesta categoria. Clique em{' '}
                <strong className="text-[#F4D58D]">+ Novo Recurso</strong> para criar um novo mapa,
                dragão, chefe, monstro, herói, NPC ou objeto de cenário.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {pendingAssets.map((asset) => {
                  const meta = CATEGORY_META[asset.category];
                  const Icon = meta.icon;
                  const isChecked = selectedPendingIds.includes(asset.id);
                  const isBusy = generatingIds.includes(asset.id);
                  const canDelete = !CORE_PROTECTED_IDS.has(asset.id);

                  return (
                    <div
                      key={asset.id}
                      className={`rounded-xl p-4 bg-[#100C1C] border transition-colors flex flex-col justify-between gap-3 ${
                        isChecked
                          ? 'border-[#A855F7] bg-[#17112B]'
                          : 'border-dashed border-[#342A52]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => togglePendingSelection(asset.id)}
                            className="flex items-center gap-2 text-xs text-[#D8CCF0] hover:text-white cursor-pointer"
                          >
                            {isChecked ? (
                              <CheckSquare className="w-4 h-4 text-[#C084FC]" />
                            ) : (
                              <Square className="w-4 h-4 text-[#6B5F8B]" />
                            )}
                            <span className={`font-semibold flex items-center gap-1 ${meta.accentClass}`}>
                              <Icon className="w-3.5 h-3.5" />
                              <span>{meta.label}</span>
                            </span>
                          </button>

                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F4D58D]/85">
                            Aguardando IA
                          </span>
                        </div>

                        <div>
                          <h4 className="font-display text-sm font-bold text-[#EDE7F6]">
                            {asset.name}
                          </h4>
                          <p className="text-xs text-[#9E93B8] mt-0.5 line-clamp-2 leading-relaxed">
                            {asset.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#221A38]">
                        <span className="text-[11px] text-[#7E729B] font-mono">
                          {asset.aspectRatio}
                          {asset.category !== 'map' &&
                            ` · ${asset.recommendedSizeCells}×${asset.recommendedSizeCells} cél.`}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy || Boolean(batchProgress?.active)}
                            onClick={() => void handleGenerateSingle(asset)}
                            className="px-3 py-1.5 rounded-lg bg-[#241645] border border-[#7C3AED]/70 hover:bg-[#311E5E] text-xs font-semibold text-[#F3E8FF] flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-[#F4D58D]" />
                            )}
                            <span>{isBusy ? 'Gerando...' : 'Gerar com IA'}</span>
                          </button>

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAsset(asset)}
                              title="Remover projeto da fila"
                              className="p-1.5 rounded-lg text-[#8E82AB] hover:text-[#F87171] hover:bg-[#2B111C] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* =================================================================== */}
      {/* MODAL DE PRÉ-VISUALIZAÇÃO INDIVIDUAL DE ATIVO CONCLUÍDO             */}
      {/* =================================================================== */}
      {previewAsset && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="vtt-gold-panel w-full max-w-3xl rounded-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#2A2242]">
              <div>
                <h3 className="font-display text-lg font-bold text-[#F4D58D]">
                  {previewAsset.name}
                </h3>
                <p className="text-xs text-[#ABA0C4]">
                  {CATEGORY_META[previewAsset.category].label} · Direção Artística Mark of the Deep
                  {previewAsset.width && previewAsset.height
                    ? ` · ${previewAsset.width}×${previewAsset.height} px`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="p-1.5 rounded-lg text-[#B8AED0] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div
                className={`relative rounded-xl border border-[#342A52] flex items-center justify-center overflow-hidden min-h-[280px] max-h-[420px] ${
                  previewAsset.category === 'map' || previewDarkBackdrop
                    ? 'bg-[#090711]'
                    : 'bg-[radial-gradient(#2D2448_1px,transparent_1px)] [background-size:14px_14px] bg-[#120D20]'
                }`}
              >
                {previewAsset.fileUrl && (
                  <img
                    src={previewAsset.fileUrl}
                    alt={previewAsset.name}
                    referrerPolicy="no-referrer"
                    className={
                      previewAsset.category === 'map'
                        ? 'w-full h-full object-contain max-h-[400px]'
                        : 'max-h-[380px] max-w-[92%] object-contain p-4 drop-shadow-[0_14px_22px_rgba(0,0,0,0.85)]'
                    }
                  />
                )}

                {previewAsset.category !== 'map' && (
                  <button
                    type="button"
                    onClick={() => setPreviewDarkBackdrop((v) => !v)}
                    className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-[#0E0A1A]/90 border border-[#3E3261] text-[11px] text-[#D8CCF0] hover:text-white cursor-pointer"
                  >
                    {previewDarkBackdrop ? 'Mostrar Grade Transparente' : 'Testar Fundo Escuro'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#120E20] border border-[#2C2446]">
                  <div className="text-[#8E82AB] mb-1">Descrição do Ativo</div>
                  <p className="text-[#E5DDF5] leading-relaxed">{previewAsset.description}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#120E20] border border-[#2C2446] space-y-1">
                  <div className="text-[#8E82AB]">Especificação Técnica</div>
                  <div className="text-[#E5DDF5]">
                    Arquivo individual:{' '}
                    <code className="text-[#67E8F9]">{previewAsset.fileUrl}</code>
                  </div>
                  <div className="text-[#E5DDF5]">
                    Modelo IA: <strong className="text-[#F4D58D]">{previewAsset.aiModel}</strong>
                  </div>
                  <div className="text-[#E5DDF5]">
                    Escala no Tabuleiro:{' '}
                    {previewAsset.category === 'map'
                      ? 'Cenário Completo 16:9'
                      : `${previewAsset.recommendedSizeCells}×${previewAsset.recommendedSizeCells} célula(s)`}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#2A2242] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={generatingIds.includes(previewAsset.id)}
                onClick={() => void handleGenerateSingle(previewAsset)}
                className="px-3.5 py-2 rounded-lg bg-[#1B1530] border border-[#3E3261] text-xs font-semibold text-[#D8CCF0] hover:border-[#D4A84A] flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    generatingIds.includes(previewAsset.id) ? 'animate-spin' : ''
                  }`}
                />
                <span>Regerar com IA</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void handleUseAsset(previewAsset);
                  setPreviewAsset(null);
                }}
                className="vtt-purple-btn px-4 py-2 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                {previewAsset.category === 'map' ? (
                  <>
                    <MapIcon className="w-3.5 h-3.5" />
                    <span>Aplicar Cenário no Mapa 3D</span>
                  </>
                ) : (
                  <>
                    <Swords className="w-3.5 h-3.5" />
                    <span>Invocar no Tabuleiro 3D</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL DE CRIAÇÃO DE NOVO RECURSO INDIVIDUAL                         */}
      {/* =================================================================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="vtt-gold-panel w-full max-w-lg rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#2A2242]">
              <h3 className="font-display text-lg font-bold text-[#F4D58D]">
                Novo Recurso — Estilo Mark of the Deep
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-[#B8AED0] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#C8BED8] font-semibold mb-1">Categoria</label>
                <select
                  value={draftCategory}
                  onChange={(e) => {
                    const next = e.target.value as GrimoireAssetCategory;
                    setDraftCategory(next);
                    setDraftSizeCells(CATEGORY_META[next].defaultSize);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[#120E20] border border-[#3B2E5C] text-white"
                >
                  <option value="map">Mapa Isométrico (16:9)</option>
                  <option value="character">Personagem Herói (Miniatura Individual)</option>
                  <option value="monster">Monstro / Criatura (Miniatura Individual)</option>
                  <option value="dragon">Dragão Colossal (Escala 3×3)</option>
                  <option value="boss">Chefe Exclusivo (Escala 2×2)</option>
                  <option value="npc">NPC da Campanha (Miniatura Individual)</option>
                  <option value="prop">Objeto de Cenário / Prop (Sem Base de Combate)</option>
                </select>
              </div>

              <div>
                <label className="block text-[#C8BED8] font-semibold mb-1">Nome do Recurso</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Ex.: Dragão Esmeralda da Fenda, Cavaleiro das Marés..."
                  maxLength={80}
                  className="w-full px-3 py-2 rounded-lg bg-[#120E20] border border-[#3B2E5C] text-white placeholder-[#6D628C]"
                />
              </div>

              <div>
                <label className="block text-[#C8BED8] font-semibold mb-1">
                  Descrição Visual (armadura, cores, armas, magia ou ambiente)
                </label>
                <textarea
                  rows={3}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  placeholder="Descreva silhueta, cores (teal, roxo, carmesim, dourado), armas ou elementos de cenário..."
                  maxLength={400}
                  className="w-full px-3 py-2 rounded-lg bg-[#120E20] border border-[#3B2E5C] text-white placeholder-[#6D628C]"
                />
              </div>

              {draftCategory !== 'map' && (
                <div>
                  <label className="block text-[#C8BED8] font-semibold mb-1">
                    Escala no Tabuleiro 3D
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { value: 1, label: '1×1 Médio' },
                      { value: 2, label: '2×2 Grande / Chefe' },
                      { value: 3, label: '3×3 Colossal / Dragão' },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDraftSizeCells(opt.value)}
                        className={`py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                          draftSizeCells === opt.value
                            ? 'bg-[#3B1E6E] border-[#C084FC] text-white'
                            : 'bg-[#120E20] border-[#2C2446] text-[#ABA0C4]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2A2242]">
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreateBlueprint(false)}
                className="px-3.5 py-2 rounded-lg bg-[#1A142D] border border-[#3E3261] text-xs font-semibold text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
              >
                Salvar na Fila
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreateBlueprint(true)}
                className="vtt-purple-btn px-4 py-2 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                {creating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Salvar e Gerar com IA</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
