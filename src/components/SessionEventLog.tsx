import React from 'react';
import { Clock, EyeOff } from 'lucide-react';
import type { SessionEventCategory, SessionEventRecord } from '../shared/types';

interface SessionEventLogProps {
  events: SessionEventRecord[];
}

const CATEGORY_LABELS: Record<SessionEventCategory, string> = {
  map: 'Mapa',
  token: 'Miniatura',
  fog: 'Névoa',
  scene: 'Cena',
  combat: 'Combate',
  dice: 'Dados',
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function SessionEventLog({ events }: SessionEventLogProps) {
  return (
    <div className="flex flex-col h-full min-h-[340px]">
      <div className="px-4 py-3 border-b border-[#241F33] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#9E82FF]" />
          <h3 className="font-display text-sm font-semibold text-[#F6F1E6]">
            Histórico de Eventos
          </h3>
        </div>
        <span className="text-xs font-mono text-[#8F85A6] tabular-nums">{events.length}</span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
        {events.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center py-8">
            <p className="text-xs text-[#7E7494] max-w-[220px] leading-relaxed">
              Alterações no mapa, revelações da névoa de guerra e movimentações de tokens aparecerão
              registradas aqui.
            </p>
          </div>
        ) : (
          events.map((ev) => (
            <div
              key={ev.id}
              className={`rounded-lg px-3.5 py-2.5 border ${
                ev.gmOnly
                  ? 'bg-[#191124] border-[#3D2954]'
                  : 'bg-[#110F19] border-[#231E33]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={
                      ev.actorRole === 'gm'
                        ? 'text-[#D8B45E] font-medium truncate'
                        : 'text-[#9E82FF] font-medium truncate'
                    }
                  >
                    {ev.actorName}
                  </span>
                  <span aria-hidden="true" className="text-[#4E4663]">
                    ·
                  </span>
                  <span className="text-[#A99EC0]">{CATEGORY_LABELS[ev.category]}</span>
                  {ev.gmOnly && (
                    <span
                      className="inline-flex items-center gap-1 text-[#D8B45E]"
                      title="Visível apenas para o Mestre"
                    >
                      <EyeOff className="w-3 h-3" />
                      <span>Privado</span>
                    </span>
                  )}
                </div>
                <span className="font-mono text-[#746B8A] tabular-nums shrink-0">
                  {formatTime(ev.createdAt)}
                </span>
              </div>
              <p className="text-xs text-[#D8D1E2] leading-relaxed">{ev.summary}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
