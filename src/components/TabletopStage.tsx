import React, { useState } from 'react';
import { Compass, Grid3X3, Lock, Unlock } from 'lucide-react';
import { getRuleSystem } from '../systems';
import type { CampaignRole, RuleSystemId, SessionRoom, SessionStatus } from '../shared/types';

interface TabletopStageProps {
  session: SessionRoom;
  systemId: RuleSystemId;
  role: CampaignRole;
}

const SLATE_SURFACE = '/src/assets/images/tabletop_slate_surface_1795803441054.jpg';

const STATUS_TEXT: Record<SessionStatus, string> = {
  active: 'Sessão Ativa',
  paused: 'Sessão Pausada',
  ended: 'Sessão Encerrada',
};

export function TabletopStage({ session, systemId, role }: TabletopStageProps) {
  const system = getRuleSystem(systemId);
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="rounded-xl overflow-hidden border border-[#2B253D] bg-[#110F18] flex flex-col">
      {/* Barra de Contexto da Cena */}
      <div className="px-5 py-3.5 border-b border-[#241F33] bg-[#14111D] flex flex-wrap items-center justify-between gap-3">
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
            {STATUS_TEXT[session.status]}
          </span>
          <span aria-hidden="true" className="text-[#4E4663]">
            ·
          </span>
          <span className="text-[#C7BFD6]">{system.name}</span>
          <span aria-hidden="true" className="text-[#4E4663]">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#A99EC0]">
            {session.allowPlayerMovement ? (
              <>
                <Unlock className="w-3.5 h-3.5 text-[#6EE7B7]" />
                <span>Movimentação liberada</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-[#F0D999]" />
                <span>Movimentação travada pelo Mestre</span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-[#8F85A6] tabular-nums">
          <Grid3X3 className="w-3.5 h-3.5 text-[#9E82FF]" />
          <span>
            {session.gridVisible ? `Grade ${session.gridSizePx}px` : 'Grade oculta'}
          </span>
        </div>
      </div>

      {/* Área de Mesa Preparada para Camada de Mapas & Névoa de Guerra */}
      <div className="relative min-h-[340px] sm:min-h-[400px] flex items-center justify-center p-6 sm:p-10 overflow-hidden">
        {!imgFailed && (
          <img
            src={SLATE_SURFACE}
            alt="Superfície de mesa tática em ardósia escura com bordas gravadas em ouro"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        )}

        {/* Grade Tática Configurável Sincronizada em Tempo Real */}
        {session.gridVisible && (
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundSize: `${session.gridSizePx}px ${session.gridSizePx}px`,
              backgroundImage:
                'linear-gradient(to right, rgba(216, 180, 94, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(216, 180, 94, 0.14) 1px, transparent 1px)',
            }}
          />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0A0F]/80 via-[#0B0A0F]/35 to-[#0B0A0F]/45 pointer-events-none" />

        {/* Painel Central da Cena Atual */}
        <div className="relative z-10 max-w-2xl w-full rounded-xl bg-[#110E19]/90 backdrop-blur-xs border border-[#342C4C] p-6 sm:p-7 space-y-3">
          <div className="flex items-center gap-2 text-xs text-[#D8B45E]">
            <Compass className="w-4 h-4 shrink-0" />
            <span>Cena em Andamento</span>
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F6F1E6]">
            {session.sceneTitle}
          </h2>

          <p className="text-sm sm:text-base text-[#D4CDE0] leading-relaxed whitespace-pre-wrap">
            {session.sceneDescription ||
              (role === 'gm'
                ? 'Defina a descrição desta cena no painel de controle do Mestre para compartilhá-la em tempo real com todos os jogadores.'
                : 'O Mestre está preparando a ambientação da cena atual.')}
          </p>

          <div className="pt-3 border-t border-[#262038] flex flex-wrap items-center justify-between gap-2 text-xs text-[#9C92B2]">
            <span>Área reservada para o editor tático de mapas e névoa de guerra (próximas etapas)</span>
            <span className="font-mono text-[#9E82FF]">{system.diceNotation}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
