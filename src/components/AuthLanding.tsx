import React, { useRef, useState } from 'react';
import { ArrowRight, BookOpen, Shield, Users } from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import { RULE_SYSTEM_LIST } from '../systems';
import type { User } from '../shared/types';

interface AuthLandingProps {
  onAuthenticated: (user: User) => void;
  onEnterDemoHub: () => void;
  onEnterDemoRole: (role: 'gm' | 'player') => void;
}

const HERO_IMAGE = '/src/assets/images/hero_tabletop_sanctum_1795803439506.jpg';

export function AuthLanding({
  onAuthenticated,
  onEnterDemoHub,
  onEnterDemoRole,
}: AuthLandingProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'gm' | 'player'>('player');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const authFormRef = useRef<HTMLDivElement>(null);

  const scrollToAuth = () => {
    authFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response =
        mode === 'register'
          ? await api.auth.register({ name, email, password, role })
          : await api.auth.login({ email, password });

      setAuthToken(response.token);
      onAuthenticated(response.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir o acesso.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0A0F] text-[#EAE6DF] flex flex-col">
      {/* Top Bar Contract: 3 zonas limpas separadas por gap-8 */}
      <header className="sticky top-0 z-30 border-b border-[#241F33] bg-[#0B0A0F]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            className="font-display text-lg font-semibold tracking-wide text-[#F0D999] whitespace-nowrap shrink-0"
          >
            Grimório VTT
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#B8B0C4]">
            <button
              type="button"
              onClick={onEnterDemoHub}
              className="hover:text-[#F0D999] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Campanhas
            </button>
            <button
              type="button"
              onClick={() => onEnterDemoRole('gm')}
              className="hover:text-[#F0D999] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Interface do Mestre
            </button>
            <button
              type="button"
              onClick={() => onEnterDemoRole('player')}
              className="hover:text-[#F0D999] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Interface do Jogador
            </button>
            <a
              href="#sistemas"
              className="hover:text-[#F0D999] transition-colors whitespace-nowrap shrink-0"
            >
              Sistemas
            </a>
          </nav>

          <button
            type="button"
            onClick={onEnterDemoHub}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Explorar Demo
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split-Column Balanceado */}
        <section id="inicio" className="max-w-7xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Coluna Esquerda: Apresentação + Acesso Rápido Demo + Artwork */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-7">
              <div className="space-y-5">
                <p className="text-sm text-[#A99EC0]">
                  Mesa Virtual Multiplayer · Multi-sistema · Conduzida pelo Mestre
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-semibold leading-tight text-[#F6F1E6] [text-wrap:balance]">
                  Sua mesa de RPG online com controle total para o Mestre e clareza para o grupo
                </h1>
                <p className="text-base text-[#BEB6CA] max-w-2xl leading-relaxed">
                  Organize campanhas em D&amp;D, GURPS, Vampiro: A Máscara ou sistemas D20 próprios.
                  Teste agora as telas de campanha, sala de sessão e as interfaces separadas do
                  Mestre e do Jogador com dados locais de demonstração.
                </p>

                {/* Navegação Direta para Visualização e Teste do Design */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onEnterDemoRole('gm')}
                    className="px-5 py-2.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Shield className="w-4 h-4" />
                    <span>Abrir Interface do Mestre</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEnterDemoRole('player')}
                    className="px-5 py-2.5 rounded-lg bg-[#7C5CFF] text-white hover:bg-[#9175FF] text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    <span>Abrir Interface do Jogador</span>
                  </button>
                  <button
                    type="button"
                    onClick={onEnterDemoHub}
                    className="px-4 py-2.5 rounded-lg border border-[#362E4E] bg-[#14111D] text-[#EAE6DF] hover:border-[#D8B45E] hover:text-[#F0D999] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Salão de Campanhas
                  </button>
                </div>
              </div>

              <div className="relative flex-1 min-h-[260px] lg:min-h-[300px] rounded-xl overflow-hidden border border-[#2B253D] bg-[#14111D]">
                {!heroImgFailed ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Mesa medieval iluminada por velas com mapa em pergaminho, bússola de latão e dados poliédricos"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#1B162B] via-[#12101A] to-[#1D1724] p-8 text-center">
                    <BookOpen className="w-10 h-10 text-[#D8B45E] mb-3" />
                    <p className="font-display text-lg text-[#F0D999]">Grimório VTT</p>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0A0F]/85 via-[#0B0A0F]/20 to-transparent" />
                <div className="absolute bottom-5 left-6 right-6 flex flex-wrap items-center justify-between gap-3 text-xs text-[#D8D1E2]">
                  <span>Modo demonstração local disponível sem login</span>
                  <span aria-hidden="true">·</span>
                  <span>Alternância instantânea entre Mestre e Jogador</span>
                </div>
              </div>
            </div>

            {/* Coluna Direita: Autenticação Local (opcional para testar persistência) */}
            <div
              id="acesso"
              ref={authFormRef}
              className="lg:col-span-5 bg-[#14111D] border border-[#2B253D] rounded-xl p-6 sm:p-8 flex flex-col justify-between"
            >
              <div>
                <div className="mb-6">
                  <h2 className="font-display text-2xl font-semibold text-[#F6F1E6]">
                    {mode === 'login' ? 'Acessar sua conta' : 'Criar nova conta'}
                  </h2>
                  <p className="text-sm text-[#A99EC0] mt-1.5">
                    {mode === 'login'
                      ? 'Entre com uma conta local ou clique acima para testar o design diretamente no modo demonstração.'
                      : 'Cadastre-se para salvar campanhas no servidor local ou explore o modo demonstração acima.'}
                  </p>
                </div>

                {/* Controle segmentado funcional (Login / Cadastro) */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D0B14] border border-[#241F33] mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'login'
                        ? 'bg-[#252038] text-[#F0D999]'
                        : 'text-[#A99EC0] hover:text-[#EAE6DF]'
                    }`}
                  >
                    Entrar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                    }}
                    className={`py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'register'
                        ? 'bg-[#252038] text-[#F0D999]'
                        : 'text-[#A99EC0] hover:text-[#EAE6DF]'
                    }`}
                  >
                    Criar Conta
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  {mode === 'register' && (
                    <>
                      <div>
                        <label
                          htmlFor="auth-name"
                          className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                        >
                          Nome de exibição
                        </label>
                        <input
                          id="auth-name"
                          type="text"
                          required
                          minLength={2}
                          maxLength={60}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Como o grupo verá você na mesa"
                          className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                        />
                      </div>

                      <div>
                        <span className="block text-sm font-medium text-[#D8D1E2] mb-1.5">
                          Tipo de conta
                        </span>
                        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0D0B14] border border-[#241F33]">
                          <button
                            type="button"
                            onClick={() => setRole('player')}
                            className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              role === 'player'
                                ? 'bg-[#252038] text-[#F0D999]'
                                : 'text-[#A99EC0] hover:text-[#EAE6DF]'
                            }`}
                          >
                            Jogador
                          </button>
                          <button
                            type="button"
                            onClick={() => setRole('gm')}
                            className={`py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                              role === 'gm'
                                ? 'bg-[#252038] text-[#F0D999]'
                                : 'text-[#A99EC0] hover:text-[#EAE6DF]'
                            }`}
                          >
                            Mestre
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                    >
                      E-mail
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      maxLength={120}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seuemail@exemplo.com"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="block text-sm font-medium text-[#D8D1E2] mb-1.5"
                    >
                      Senha
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={mode === 'register' ? 8 : 1}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'Mínimo de 8 caracteres' : 'Sua senha'}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                    />
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-[#2A141B] border border-[#6E2A3A] text-sm text-[#F7B8C4]"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#C2983E] text-[#110E16] font-semibold text-sm hover:bg-[#D8B45E] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>
                      {submitting
                        ? 'Processando...'
                        : mode === 'login'
                          ? 'Entrar na Plataforma'
                          : 'Criar Conta e Começar'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>

              <div className="mt-8 pt-5 border-t border-[#241F33] text-xs text-[#8F85A6] space-y-1.5">
                <p>Credenciais protegidas por hash criptográfico no servidor.</p>
                <p>Suas campanhas, salas e fichas são persistidas em banco de dados dedicado.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Faixa de Sistemas de Regras Suportados (Arquitetura Modular) */}
        <section id="sistemas" className="border-t border-[#1F1A2E] bg-[#100E17]">
          <div className="max-w-7xl mx-auto px-6 py-14">
            <div className="max-w-2xl mb-10">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F6F1E6]">
                Núcleo preparado para diferentes sistemas de regras
              </h2>
              <p className="text-sm sm:text-base text-[#A99EC0] mt-2 leading-relaxed">
                Cada campanha define seu módulo de regras. Atributos, recursos vitais e estrutura
                de ficha se adaptam automaticamente sem prender a plataforma a um único sistema.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {RULE_SYSTEM_LIST.map((sys) => (
                <div
                  key={sys.id}
                  className="p-5 rounded-xl bg-[#151220] border border-[#262038] flex flex-col justify-between gap-4"
                >
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#F0D999]">
                      {sys.name}
                    </h3>
                    <p className="text-sm text-[#B8B0C4] mt-2 leading-relaxed">{sys.tagline}</p>
                  </div>
                  <div className="pt-3 border-t border-[#231D33] text-xs font-mono text-[#9E82FF] tabular-nums">
                    {sys.diceNotation} · {sys.attributes.length} atributos
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Diferenciação Clara entre Mestre e Jogadores */}
        <section id="papeis" className="max-w-7xl mx-auto px-6 py-14">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="p-6 sm:p-8 rounded-xl bg-[#14111D] border border-[#2B253D] flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-[#D8B45E]">
                  <Shield className="w-5 h-5 shrink-0" />
                  <h2 className="font-display text-xl font-semibold text-[#F6F1E6]">
                    Interface do Mestre
                  </h2>
                </div>
                <p className="text-sm text-[#BEB6CA] leading-relaxed">
                  Ambiente voltado ao comando da narrativa e da sessão: editor interativo de mapas
                  com grade configurável, salas, paredes, portas, tokens de criaturas, névoa de
                  guerra com revelação progressiva, anotações privadas e consulta de fichas.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onEnterDemoRole('gm')}
                  className="px-4 py-2 rounded-lg border border-[#473A22] bg-[#1E1912] text-[#F0D999] hover:border-[#D8B45E] text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Visualizar Interface do Mestre</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-6 sm:p-8 rounded-xl bg-[#14111D] border border-[#2B253D] flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex items-center gap-3 text-[#9E82FF]">
                  <Users className="w-5 h-5 shrink-0" />
                  <h2 className="font-display text-xl font-semibold text-[#F6F1E6]">
                    Interface do Jogador
                  </h2>
                </div>
                <p className="text-sm text-[#BEB6CA] leading-relaxed">
                  Interface focada na exploração e interpretação: tabuleiro sincronizado exibindo
                  apenas áreas reveladas pelo Mestre, movimentação do próprio token quando
                  autorizada, ficha completa no sistema da campanha e chat da mesa.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onEnterDemoRole('player')}
                  className="px-4 py-2 rounded-lg border border-[#3B2E66] bg-[#19142B] text-[#C5B3FF] hover:border-[#9E82FF] text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Visualizar Interface do Jogador</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#1F1A2E] py-6">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#7E7494]">
          <span>Grimório VTT — Plataforma de Mesa Virtual RPG</span>
          <span>Etapa 2 · Editor de Mapas Interativo, Tokens e Névoa de Guerra</span>
        </div>
      </footer>
    </div>
  );
}
