import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  KeyRound,
  LogOut,
  Plus,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { getRuleSystem, RULE_SYSTEM_LIST } from '../systems';
import type { Campaign, RuleSystemId, User } from '../shared/types';

interface CampaignHubProps {
  user: User;
  isDemoMode?: boolean;
  demoCampaigns?: Campaign[];
  onCreateDemoCampaign?: (payload: {
    title: string;
    description: string;
    systemId: RuleSystemId;
  }) => Campaign;
  onJoinDemoCampaign?: (inviteCode: string) => string;
  onQuickOpenDemoRole?: (role: 'gm' | 'player') => void;
  onSelectCampaign: (campaignId: string) => void;
  onLogout: () => void;
}

const BANNER_IMAGE = '/src/assets/images/campaign_banner_citadel_1795803441568.jpg';

export function CampaignHub({
  user,
  isDemoMode = false,
  demoCampaigns,
  onCreateDemoCampaign,
  onJoinDemoCampaign,
  onQuickOpenDemoRole,
  onSelectCampaign,
  onLogout,
}: CampaignHubProps) {
  const [campaigns, setCampaigns] = useState<Campaign[]>(demoCampaigns ?? []);
  const [loading, setLoading] = useState(!isDemoMode);
  const [error, setError] = useState<string | null>(null);

  const [roleFilter, setRoleFilter] = useState<'all' | 'gm' | 'player'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal Criar Campanha
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newSystemId, setNewSystemId] = useState<RuleSystemId>('dnd5e');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Modal Entrar com Código
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  const loadCampaigns = async () => {
    if (isDemoMode) {
      setCampaigns(demoCampaigns ?? []);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.campaigns.list();
      setCampaigns(res.campaigns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar campanhas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isDemoMode) {
      setCampaigns(demoCampaigns ?? []);
      setLoading(false);
    } else {
      void loadCampaigns();
    }
  }, [isDemoMode, demoCampaigns]);

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      if (roleFilter !== 'all' && c.role !== roleFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const sys = getRuleSystem(c.systemId);
        return (
          c.title.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          sys.name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [campaigns, roleFilter, searchQuery]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      if (isDemoMode && onCreateDemoCampaign) {
        if (newTitle.trim().length < 3) {
          throw new Error('O título da campanha deve ter pelo menos 3 caracteres.');
        }
        const created = onCreateDemoCampaign({
          title: newTitle,
          description: newDescription,
          systemId: newSystemId,
        });
        setNewTitle('');
        setNewDescription('');
        setNewSystemId('dnd5e');
        setShowCreateModal(false);
        onSelectCampaign(created.id);
        return;
      }

      const res = await api.campaigns.create({
        title: newTitle,
        description: newDescription,
        systemId: newSystemId,
      });
      setCampaigns((prev) => [res.campaign, ...prev]);
      setNewTitle('');
      setNewDescription('');
      setNewSystemId('dnd5e');
      setShowCreateModal(false);
      onSelectCampaign(res.campaign.id);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Erro ao criar campanha.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    setJoining(true);
    try {
      if (isDemoMode && onJoinDemoCampaign) {
        const campaignId = onJoinDemoCampaign(inviteCodeInput);
        setInviteCodeInput('');
        setShowJoinModal(false);
        onSelectCampaign(campaignId);
        return;
      }

      const res = await api.campaigns.join(inviteCodeInput);
      setInviteCodeInput('');
      setShowJoinModal(false);
      await loadCampaigns();
      onSelectCampaign(res.campaignId);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Não foi possível entrar na campanha.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0A0F] text-[#EAE6DF] flex flex-col">
      {/* Top Bar Limpa */}
      <header className="sticky top-0 z-30 border-b border-[#241F33] bg-[#0B0A0F]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onLogout}
              className="font-display text-lg font-semibold text-[#F0D999] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Grimório VTT
            </button>
            <span className="text-[#4E4663]" aria-hidden="true">
              /
            </span>
            <span className="text-sm text-[#B8B0C4] truncate">
              Salão de Campanhas{isDemoMode ? ' (Demonstração)' : ''}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isDemoMode && onQuickOpenDemoRole && (
              <div className="hidden md:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onQuickOpenDemoRole('gm')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#3E3320] text-[#F0D999] hover:border-[#D8B45E] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Mesa do Mestre
                </button>
                <button
                  type="button"
                  onClick={() => onQuickOpenDemoRole('player')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#342A54] text-[#C5B3FF] hover:border-[#9E82FF] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Mesa do Jogador
                </button>
              </div>
            )}
            <span className="hidden sm:inline text-sm text-[#C7BFD6] truncate max-w-[180px]">
              {user.name}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#2E2842] text-[#D8D1E2] hover:border-[#D8B45E] hover:text-[#F0D999] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isDemoMode ? 'Tela Inicial' : 'Sair'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 space-y-8">
        {/* Banner Principal do Salão de Campanhas */}
        <section className="relative rounded-xl overflow-hidden border border-[#2B253D] bg-[#14111D]">
          <div className="absolute inset-0">
            {!bannerImgFailed && (
              <img
                src={BANNER_IMAGE}
                alt="Cidadela medieval de pedra escura iluminada por lanternas douradas"
                referrerPolicy="no-referrer"
                onError={() => setBannerImgFailed(true)}
                className="w-full h-full object-cover opacity-35"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0E0C15] via-[#0E0C15]/85 to-[#0E0C15]/55" />
          </div>

          <div className="relative p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs text-[#C7BFD6]">
                Bem-vindo, {user.name} · {campaigns.length}{' '}
                {campaigns.length === 1 ? 'campanha registrada' : 'campanhas registradas'}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F6F1E6]">
                Salão de Campanhas
              </h1>
              <p className="text-sm text-[#BEB6CA] leading-relaxed">
                Crie uma nova campanha para assumir o papel de Mestre ou utilize um código de
                convite para ingressar como Jogador em uma mesa existente.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setJoinError(null);
                  setShowJoinModal(true);
                }}
                className="px-4 py-2.5 rounded-lg border border-[#3B3354] bg-[#191526] text-[#EAE6DF] hover:border-[#9E82FF] hover:text-white text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-[#9E82FF]" />
                <span>Entrar com Código</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateError(null);
                  setShowCreateModal(true);
                }}
                className="px-4 py-2.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nova Campanha</span>
              </button>
            </div>
          </div>
        </section>

        {/* Barra de Filtros e Busca */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#14111D] border border-[#262038] self-start">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'gm', label: 'Como Mestre' },
                { id: 'player', label: 'Como Jogador' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  roleFilter === tab.id
                    ? 'bg-[#26203B] text-[#F0D999]'
                    : 'text-[#A99EC0] hover:text-[#EAE6DF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#7E7494] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nome ou sistema..."
              className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#14111D] border border-[#262038] text-sm text-[#F6F1E6] placeholder-[#746B8A] focus:border-[#D8B45E] focus:outline-none"
            />
          </div>
        </section>

        {/* Lista de Campanhas: Loading, Error, Empty, Populated */}
        {error && (
          <div className="p-4 rounded-xl bg-[#2A141B] border border-[#6E2A3A] text-sm text-[#F7B8C4] flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadCampaigns()}
              className="px-3 py-1.5 rounded-md bg-[#3F1C27] text-xs font-medium text-white hover:bg-[#522432] cursor-pointer"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-52 rounded-xl bg-[#14111D] border border-[#241F33] p-6 animate-pulse flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="h-3 w-32 bg-[#231E34] rounded" />
                  <div className="h-6 w-3/4 bg-[#231E34] rounded" />
                  <div className="h-4 w-full bg-[#1C182A] rounded" />
                </div>
                <div className="h-4 w-1/2 bg-[#1C182A] rounded" />
              </div>
            ))}
          </div>
        ) : filteredCampaigns.length === 0 ? (
          <div className="rounded-xl bg-[#14111D] border border-[#262038] p-12 text-center max-w-2xl mx-auto">
            <BookOpen className="w-10 h-10 text-[#C2983E] mx-auto mb-4" />
            <h2 className="font-display text-xl font-semibold text-[#F6F1E6]">
              {campaigns.length === 0
                ? 'Nenhuma campanha criada ou vinculada ainda'
                : 'Nenhuma campanha corresponde ao filtro atual'}
            </h2>
            <p className="text-sm text-[#A99EC0] mt-2 max-w-md mx-auto leading-relaxed">
              {campaigns.length === 0
                ? 'Comece criando sua própria campanha como Mestre ou peça ao Mestre da sua mesa o código de convite.'
                : 'Limpe a busca ou altere o filtro de papel para visualizar suas outras campanhas.'}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] text-sm font-semibold transition-colors cursor-pointer"
              >
                Criar Primeira Campanha
              </button>
              <button
                type="button"
                onClick={() => setShowJoinModal(true)}
                className="px-4 py-2.5 rounded-lg border border-[#3B3354] text-[#EAE6DF] hover:border-[#9E82FF] text-sm font-medium transition-colors cursor-pointer"
              >
                Entrar com Código
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCampaigns.map((campaign) => {
              const system = getRuleSystem(campaign.systemId);
              const isGm = campaign.role === 'gm';

              return (
                <button
                  key={campaign.id}
                  type="button"
                  onClick={() => onSelectCampaign(campaign.id)}
                  className="text-left group rounded-xl bg-[#14111D] border border-[#28223A] hover:border-[#C2983E]/70 p-6 transition-colors flex flex-col justify-between gap-5 cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className={isGm ? 'text-[#D8B45E] font-medium' : 'text-[#9E82FF] font-medium'}>
                        {isGm ? 'Mestre' : 'Jogador'}
                      </span>
                      <span className="text-[#8F85A6] truncate">{system.shortName}</span>
                    </div>

                    <h3 className="font-display text-xl font-semibold text-[#F6F1E6] group-hover:text-[#F0D999] transition-colors line-clamp-2">
                      {campaign.title}
                    </h3>

                    <p className="text-sm text-[#A99EC0] line-clamp-2 leading-relaxed">
                      {campaign.description || 'Campanha sem descrição cadastrada.'}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#221D32] flex items-center justify-between text-xs text-[#9C92B2] tabular-nums">
                    <span>
                      {campaign.memberCount}{' '}
                      {campaign.memberCount === 1 ? 'participante' : 'participantes'} ·{' '}
                      {campaign.activeSessionCount}{' '}
                      {campaign.activeSessionCount === 1 ? 'sala ativa' : 'salas ativas'}
                    </span>
                    <span className="font-mono text-[#D8B45E]">{campaign.inviteCode}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal: Criar Nova Campanha */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-xl bg-[#151220] border border-[#302846] p-6 sm:p-7 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#251F38]">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-[#D8B45E]" />
                <h2 className="font-display text-xl font-semibold text-[#F6F1E6]">
                  Criar Nova Campanha
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Fechar janela"
                className="p-1.5 rounded-lg text-[#9C92B2] hover:text-white hover:bg-[#231D34] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCampaign} className="mt-5 space-y-5">
              <div>
                <label
                  htmlFor="campaign-title"
                  className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                >
                  Título da Campanha
                </label>
                <input
                  id="campaign-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={80}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ex.: Crônicas da Cidadela Cinzenta"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="campaign-system"
                  className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                >
                  Sistema de Regras
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" id="campaign-system">
                  {RULE_SYSTEM_LIST.map((sys) => {
                    const selected = newSystemId === sys.id;
                    return (
                      <button
                        key={sys.id}
                        type="button"
                        onClick={() => setNewSystemId(sys.id)}
                        className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#211C33] border-[#D8B45E] text-[#F6F1E6]'
                            : 'bg-[#0E0C15] border-[#29233B] text-[#BEB6CA] hover:border-[#493F66]'
                        }`}
                      >
                        <div className="text-sm font-semibold text-[#F0D999]">{sys.name}</div>
                        <div className="text-xs text-[#9C92B2] mt-1 font-mono">
                          {sys.diceNotation}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="campaign-desc"
                  className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                >
                  Sinopse ou Premissa (opcional)
                </label>
                <textarea
                  id="campaign-desc"
                  rows={3}
                  maxLength={500}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Descreva brevemente o cenário, o tom da aventura ou instruções para os jogadores."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none resize-none"
                />
              </div>

              {createError && (
                <div className="p-3 rounded-lg bg-[#2A141B] border border-[#6E2A3A] text-sm text-[#F7B8C4]">
                  {createError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-lg text-sm text-[#B8B0C4] hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] disabled:opacity-60 text-sm font-semibold transition-colors cursor-pointer"
                >
                  {creating ? 'Criando...' : 'Criar Campanha como Mestre'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Entrar em Campanha por Código */}
      {showJoinModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#151220] border border-[#302846] p-6 sm:p-7">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#251F38]">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#9E82FF]" />
                <h2 className="font-display text-xl font-semibold text-[#F6F1E6]">
                  Entrar em Campanha
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowJoinModal(false)}
                aria-label="Fechar janela"
                className="p-1.5 rounded-lg text-[#9C92B2] hover:text-white hover:bg-[#231D34] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleJoinCampaign} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="invite-code"
                  className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                >
                  Código de Convite
                </label>
                <input
                  id="invite-code"
                  type="text"
                  required
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                  placeholder="Ex.: K7M-9P2"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] font-mono text-base tracking-widest uppercase text-[#F0D999] placeholder-[#6E6680] focus:border-[#9E82FF] focus:outline-none"
                />
                <p className="text-xs text-[#8F85A6] mt-1.5">
                  Solicite o código ao Mestre da campanha. Você ingressará com o papel de Jogador.
                </p>
              </div>

              {joinError && (
                <div className="p-3 rounded-lg bg-[#2A141B] border border-[#6E2A3A] text-sm text-[#F7B8C4]">
                  {joinError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(false)}
                  className="px-4 py-2 rounded-lg text-sm text-[#B8B0C4] hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={joining}
                  className="px-5 py-2.5 rounded-lg bg-[#7C5CFF] text-white hover:bg-[#9175FF] disabled:opacity-60 text-sm font-semibold transition-colors cursor-pointer"
                >
                  {joining ? 'Validando...' : 'Ingressar na Campanha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
