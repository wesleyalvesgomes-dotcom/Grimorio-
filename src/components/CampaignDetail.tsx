import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  DoorOpen,
  LogOut,
  Plus,
  ScrollText,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { getRuleSystem } from '../systems';
import { CharacterPortrait } from './CharacterPortrait';
import { Dnd5eCharacterCreatorModal } from './Dnd5eCharacterCreatorModal';
import type { CampaignDetailData, Character, SessionRoom, SessionStatus, User } from '../shared/types';

interface CampaignDetailProps {
  campaignId: string;
  user: User;
  isDemoMode?: boolean;
  demoCampaign?: CampaignDetailData;
  demoCharacters?: Character[];
  onCreateDemoSession?: (
    campaignId: string,
    payload: { title: string; sceneTitle?: string; sceneDescription?: string }
  ) => SessionRoom;
  onBack: () => void;
  onEnterSession: (
    sessionId: string,
    campaign: CampaignDetailData,
    overrideRole?: 'gm' | 'player'
  ) => void;
  onLogout: () => void;
}

const STATUS_LABELS: Record<SessionStatus, string> = {
  active: 'Ativa',
  paused: 'Pausada',
  ended: 'Encerrada',
};

export function CampaignDetail({
  campaignId,
  user,
  isDemoMode = false,
  demoCampaign,
  demoCharacters,
  onCreateDemoSession,
  onBack,
  onEnterSession,
  onLogout,
}: CampaignDetailProps) {
  const [campaign, setCampaign] = useState<CampaignDetailData | null>(demoCampaign ?? null);
  const [characters, setCharacters] = useState<Character[]>(demoCharacters ?? []);
  const [loading, setLoading] = useState(!isDemoMode);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Modal Criar Sala de Sessão (somente Mestre)
  const [showSessionModal, setShowSessionModal] = useState(false);
  const [sessionTitle, setSessionTitle] = useState('');
  const [sceneTitle, setSceneTitle] = useState('Cena Inicial');
  const [sceneDesc, setSceneDesc] = useState('');
  const [creatingSession, setCreatingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [showDndCreator, setShowDndCreator] = useState(false);

  const loadData = async () => {
    if (isDemoMode) {
      setCampaign(demoCampaign ?? null);
      setCharacters(demoCharacters ?? []);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [campRes, charRes] = await Promise.all([
        api.campaigns.get(campaignId),
        api.campaigns.listCharacters(campaignId),
      ]);
      setCampaign(campRes.campaign);
      setCharacters(charRes.characters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados da campanha.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isDemoMode) {
      setCampaign(demoCampaign ?? null);
      setCharacters(demoCharacters ?? []);
      setLoading(false);
    } else {
      void loadData();
    }
  }, [campaignId, isDemoMode, demoCampaign, demoCharacters]);

  const handleCopyInvite = async () => {
    if (!campaign) return;
    try {
      await navigator.clipboard.writeText(campaign.inviteCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Fallback silencioso se clipboard estiver bloqueado pelo navegador
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaign) return;
    setSessionError(null);
    setCreatingSession(true);
    try {
      if (isDemoMode && onCreateDemoSession) {
        if (sessionTitle.trim().length < 3) {
          throw new Error('O nome da sala deve ter pelo menos 3 caracteres.');
        }
        const created = onCreateDemoSession(campaign.id, {
          title: sessionTitle,
          sceneTitle,
          sceneDescription: sceneDesc,
        });
        const updatedCampaign: CampaignDetailData = {
          ...campaign,
          sessions: [created, ...campaign.sessions],
          activeSessionCount: campaign.activeSessionCount + 1,
        };
        setSessionTitle('');
        setSceneTitle('Cena Inicial');
        setSceneDesc('');
        setShowSessionModal(false);
        onEnterSession(created.id, updatedCampaign, 'gm');
        return;
      }

      const res = await api.campaigns.createSession(campaign.id, {
        title: sessionTitle,
        sceneTitle,
        sceneDescription: sceneDesc,
      });
      const updatedCampaign: CampaignDetailData = {
        ...campaign,
        sessions: [res.session, ...campaign.sessions],
        activeSessionCount: campaign.activeSessionCount + 1,
      };
      setCampaign(updatedCampaign);
      setSessionTitle('');
      setSceneTitle('Cena Inicial');
      setSceneDesc('');
      setShowSessionModal(false);
      onEnterSession(res.session.id, updatedCampaign);
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Erro ao criar sala de sessão.');
    } finally {
      setCreatingSession(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0A0F] text-[#EAE6DF] flex items-center justify-center p-6">
        <div className="text-sm text-[#A99EC0]">Carregando campanha...</div>
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="min-h-screen bg-[#0B0A0F] text-[#EAE6DF] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#14111D] border border-[#2B253D] p-6 space-y-4">
          <h2 className="font-display text-xl text-[#F6F1E6]">Não foi possível abrir a campanha</h2>
          <p className="text-sm text-[#F7B8C4]">{error ?? 'Campanha não encontrada.'}</p>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-lg bg-[#252038] text-sm text-[#F0D999] hover:bg-[#312A4A] cursor-pointer"
          >
            Voltar ao Salão
          </button>
        </div>
      </div>
    );
  }

  const system = getRuleSystem(campaign.systemId);
  const isGm = campaign.role === 'gm';

  return (
    <div className="min-h-screen bg-[#0B0A0F] text-[#EAE6DF] flex flex-col">
      {/* Header com Breadcrumb */}
      <header className="sticky top-0 z-30 border-b border-[#241F33] bg-[#0B0A0F]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-1.5 text-sm text-[#B8B0C4] hover:text-[#F0D999] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Campanhas</span>
            </button>
            <span className="text-[#4E4663]" aria-hidden="true">
              /
            </span>
            <span className="font-display text-base font-semibold text-[#F6F1E6] truncate">
              {campaign.title}
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="text-xs font-medium text-[#C7BFD6] whitespace-nowrap">
              {user.name} ·{' '}
              <span className={isGm ? 'text-[#D8B45E]' : 'text-[#9E82FF]'}>
                {isGm ? 'Mestre' : 'Jogador'}
              </span>
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#2E2842] text-[#D8D1E2] hover:border-[#D8B45E] hover:text-[#F0D999] transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 space-y-8">
        {/* Cabeçalho da Campanha */}
        <section className="rounded-xl bg-[#14111D] border border-[#2B253D] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A99EC0]">
              <span className={isGm ? 'text-[#D8B45E] font-medium' : 'text-[#9E82FF] font-medium'}>
                Seu papel: {isGm ? 'Mestre da Campanha' : 'Jogador'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Sistema: {system.name}</span>
              <span aria-hidden="true">·</span>
              <span>Mestre: {campaign.gmName}</span>
            </div>

            <h1 className="font-display text-3xl font-semibold text-[#F6F1E6]">
              {campaign.title}
            </h1>

            {campaign.description && (
              <p className="text-sm text-[#BEB6CA] leading-relaxed">{campaign.description}</p>
            )}
          </div>

          {/* Código de Convite + Ação do Mestre */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="px-4 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2E2842] hover:border-[#D8B45E] transition-colors flex items-center justify-between gap-3 cursor-pointer"
              title="Copiar código de convite da campanha"
            >
              <div className="text-left">
                <div className="text-[11px] text-[#8F85A6]">Código de convite</div>
                <div className="font-mono text-sm font-semibold text-[#F0D999] tracking-wider">
                  {campaign.inviteCode}
                </div>
              </div>
              {copiedCode ? (
                <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-[#A99EC0] shrink-0" />
              )}
            </button>

            {isGm && (
              <button
                type="button"
                onClick={() => {
                  setSessionError(null);
                  setShowSessionModal(true);
                }}
                className="px-4 py-3 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Criar Sala de Sessão</span>
              </button>
            )}
          </div>
        </section>

        {/* Grade Principal: Salas de Sessão (Esquerda) + Participantes e Fichas (Direita) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Salas de Sessão */}
          <section className="lg:col-span-8 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#F6F1E6]">
                  Salas de Sessão
                </h2>
                <p className="text-xs text-[#9C92B2] mt-0.5">
                  Entre em uma sala para acessar a interface em tempo real da mesa.
                </p>
              </div>
            </div>

            {campaign.sessions.length === 0 ? (
              <div className="rounded-xl bg-[#14111D] border border-[#262038] p-10 text-center space-y-3">
                <DoorOpen className="w-9 h-9 text-[#9E82FF] mx-auto" />
                <h3 className="font-display text-lg text-[#F6F1E6]">
                  Nenhuma sala criada nesta campanha
                </h3>
                <p className="text-sm text-[#A99EC0] max-w-md mx-auto">
                  {isGm
                    ? 'Crie a primeira sala de sessão para reunir os jogadores e conduzir a aventura.'
                    : 'Aguarde o Mestre abrir uma sala de sessão para ingressar na mesa.'}
                </p>
                {isGm && (
                  <button
                    type="button"
                    onClick={() => setShowSessionModal(true)}
                    className="mt-2 px-4 py-2.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] text-sm font-semibold cursor-pointer"
                  >
                    Criar Primeira Sala
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {campaign.sessions.map((session) => (
                  <div
                    key={session.id}
                    className="rounded-xl bg-[#14111D] border border-[#28223A] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={
                            session.status === 'active'
                              ? 'text-[#6EE7B7] font-medium'
                              : session.status === 'paused'
                                ? 'text-[#F0D999] font-medium'
                                : 'text-[#8F85A6]'
                          }
                        >
                          {STATUS_LABELS[session.status]}
                        </span>
                        <span aria-hidden="true" className="text-[#4E4663]">
                          ·
                        </span>
                        <span className="text-[#A99EC0] truncate">Cena: {session.sceneTitle}</span>
                      </div>

                      <h3 className="font-display text-lg font-semibold text-[#F6F1E6] truncate">
                        {session.title}
                      </h3>

                      {session.sceneDescription && (
                        <p className="text-sm text-[#A99EC0] line-clamp-2">
                          {session.sceneDescription}
                        </p>
                      )}
                    </div>

                    {isDemoMode ? (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEnterSession(session.id, campaign, 'gm')}
                          className="px-3.5 py-2 rounded-lg bg-[#C2983E] hover:bg-[#D8B45E] text-[#110E16] text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Entrar como Mestre</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEnterSession(session.id, campaign, 'player')}
                          className="px-3.5 py-2 rounded-lg bg-[#7C5CFF] hover:bg-[#9175FF] text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <DoorOpen className="w-3.5 h-3.5" />
                          <span>Entrar como Jogador</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onEnterSession(session.id, campaign)}
                        className="px-4 py-2.5 rounded-lg bg-[#7C5CFF] hover:bg-[#9175FF] text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <DoorOpen className="w-4 h-4" />
                        <span>
                          {isGm ? 'Entrar como Mestre' : 'Entrar como Jogador'}
                        </span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Barra Lateral: Participantes + Resumo das Fichas */}
          <aside className="lg:col-span-4 space-y-6">
            {/* Participantes da Campanha */}
            <div className="rounded-xl bg-[#14111D] border border-[#28223A] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#D8B45E]" />
                  <h2 className="font-display text-base font-semibold text-[#F6F1E6]">
                    Participantes
                  </h2>
                </div>
                <span className="text-xs font-mono text-[#9C92B2] tabular-nums">
                  {campaign.members.length}
                </span>
              </div>

              <ul className="divide-y divide-[#221D32]">
                {campaign.members.map((member) => (
                  <li
                    key={member.userId}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#EAE6DF] truncate">
                        {member.name}
                        {member.userId === user.id ? ' (você)' : ''}
                      </div>
                      <div className="text-xs text-[#7E7494] truncate">{member.email}</div>
                    </div>
                    <span
                      className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                        member.role === 'gm' ? 'text-[#D8B45E]' : 'text-[#9E82FF]'
                      }`}
                    >
                      {member.role === 'gm' ? 'Mestre' : 'Jogador'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Fichas Registradas na Campanha */}
            <div className="rounded-xl bg-[#14111D] border border-[#28223A] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ScrollText className="w-4 h-4 text-[#9E82FF]" />
                  <h2 className="font-display text-base font-semibold text-[#F6F1E6]">
                    Fichas da Campanha
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-[#9C92B2] tabular-nums">
                    {characters.length}
                  </span>
                  {campaign.systemId === 'dnd5e' && (
                    <button
                      type="button"
                      onClick={() => setShowDndCreator(true)}
                      className="vtt-purple-btn px-2.5 py-1 rounded-md text-[11px] font-semibold text-white cursor-pointer"
                    >
                      + Criar D&amp;D 2024
                    </button>
                  )}
                </div>
              </div>

              {characters.length === 0 ? (
                <p className="text-xs text-[#8F85A6] leading-relaxed">
                  Nenhuma ficha criada ainda. Entre em uma sala de sessão para criar personagens e
                  gerenciar fichas completas em {system.name}.
                </p>
              ) : (
                <ul className="divide-y divide-[#221D32]">
                  {characters.map((ch) => (
                    <li
                      key={ch.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CharacterPortrait name={ch.name} sheet={ch.sheet} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#EAE6DF] truncate">
                            {ch.name}
                          </div>
                          <div className="text-xs text-[#8F85A6] truncate">
                            {ch.isNpc ? 'NPC / Criatura do Mestre' : `Jogador: ${ch.ownerName}`}
                            {ch.sheet.concept ? ` · ${ch.sheet.concept}` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-[#B8B0C4] whitespace-nowrap">
                        {ch.sheet.levelOrRank}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </main>

      {showDndCreator && (
        <Dnd5eCharacterCreatorModal
          campaignRules={campaign.rules}
          onClose={() => setShowDndCreator(false)}
          onComplete={async ({ name, sheet }) => {
            if (isDemoMode) {
              const now = new Date().toISOString();
              const created: Character = {
                id: `demo-char-${Date.now()}`,
                campaignId: campaign.id,
                ownerUserId: user.id,
                ownerName: user.name,
                name,
                isNpc: false,
                sheet,
                createdAt: now,
                updatedAt: now,
              };
              setCharacters((prev) => [created, ...prev]);
              return;
            }
            const res = await api.campaigns.createCharacter(campaign.id, {
              name,
              isNpc: false,
              sheet,
            });
            setCharacters((prev) => [res.character, ...prev]);
          }}
        />
      )}

      {/* Modal: Criar Sala de Sessão */}
      {showSessionModal && isGm && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-[#151220] border border-[#302846] p-6 sm:p-7">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#251F38]">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-[#D8B45E]" />
                <h2 className="font-display text-xl font-semibold text-[#F6F1E6]">
                  Criar Sala de Sessão
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSessionModal(false)}
                aria-label="Fechar janela"
                className="p-1.5 rounded-lg text-[#9C92B2] hover:text-white hover:bg-[#231D34] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSession} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="session-title"
                  className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                >
                  Nome da Sala / Sessão
                </label>
                <input
                  id="session-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={80}
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder="Ex.: Sessão 01 — A Taverna do Corvo"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="scene-title"
                  className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                >
                  Título da Cena Inicial
                </label>
                <input
                  id="scene-title"
                  type="text"
                  maxLength={80}
                  value={sceneTitle}
                  onChange={(e) => setSceneTitle(e.target.value)}
                  placeholder="Ex.: Estrada de Pedra Negra"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="scene-desc"
                  className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                >
                  Ambientação Compartilhada com os Jogadores (opcional)
                </label>
                <textarea
                  id="scene-desc"
                  rows={3}
                  maxLength={1200}
                  value={sceneDesc}
                  onChange={(e) => setSceneDesc(e.target.value)}
                  placeholder="Texto exibido no painel da mesa para situar os jogadores na cena atual."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none resize-none"
                />
              </div>

              {sessionError && (
                <div className="p-3 rounded-lg bg-[#2A141B] border border-[#6E2A3A] text-sm text-[#F7B8C4]">
                  {sessionError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSessionModal(false)}
                  className="px-4 py-2 rounded-lg text-sm text-[#B8B0C4] hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingSession}
                  className="px-5 py-2.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] disabled:opacity-60 text-sm font-semibold transition-colors cursor-pointer"
                >
                  {creatingSession ? 'Abrindo...' : 'Abrir Sala'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
