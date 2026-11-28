import React from 'react';
import { Dices, Lock } from 'lucide-react';
import type { DiceRollRecord } from '../shared/types';

interface DiceHistoryPanelProps {
  rolls: DiceRollRecord[];
  variant?: 'compact' | 'sidebar';
}

function formatRollTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getResultColorClass(roll: DiceRollRecord): string {
  const maxFace = Number(roll.die.replace('d', '')) || 20;
  const raw = roll.individualResults[0] ?? roll.total;
  if (raw === maxFace) return 'text-[#4ADE80]';
  if (raw === 1) return 'text-[#F87171]';
  if (raw >= Math.ceil(maxFace * 0.7)) return 'text-[#86EFAC]';
  return 'text-[#FACC15]';
}

export function DiceHistoryPanel({ rolls, variant = 'compact' }: DiceHistoryPanelProps) {
  return (
    <div className="vtt-gold-panel rounded-xl px-3 py-2 flex flex-col min-h-0 h-full overflow-hidden">
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#2A2242] shrink-0">
        <div className="flex items-center gap-1.5">
          <Dices className="w-4 h-4 text-[#E6BE68]" />
          <h3 className="text-xs sm:text-sm font-semibold text-[#F4D58D] tracking-wide">
            Histórico de Rolagens
          </h3>
        </div>
        <span className="text-[11px] text-[#9E93B8] tabular-nums">{rolls.length}</span>
      </div>

      <div
        className={`mt-1.5 space-y-1 overflow-y-auto pr-1 flex-1 min-h-0 ${
          variant === 'compact' ? 'max-h-[76px]' : ''
        }`}
      >
        {rolls.length === 0 ? (
          <p className="text-xs text-[#8E83A8] py-2">
            Nenhuma rolagem registrada nesta sessão ainda.
          </p>
        ) : (
          rolls.map((roll) => {
            const modStr =
              roll.modifier === 0
                ? ''
                : roll.modifier > 0
                  ? `+${roll.modifier}`
                  : `${roll.modifier}`;
            const time = formatRollTime(roll.rolledAt);

            if (variant === 'compact') {
              return (
                <div
                  key={roll.id}
                  className="flex items-center justify-between gap-2 text-xs leading-snug"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] text-[#8E84A8] tabular-nums shrink-0">
                      {time}
                    </span>
                    <span className="text-[#EAE4F4] truncate">
                      <strong className="font-semibold text-[#F8F4EC]">{roll.rollerName}</strong>{' '}
                      rolou {roll.count}
                      {roll.die}
                      {modStr}
                      {roll.label ? ` (${roll.label})` : ''}:
                    </span>
                    <span className={`font-bold tabular-nums shrink-0 ${getResultColorClass(roll)}`}>
                      {roll.total}
                    </span>
                  </div>
                  {roll.isSecretGmRoll && (
                    <span
                      title="Rolagem secreta do Mestre"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#3B1D6E]/80 text-[10px] text-[#E9D5FF] shrink-0"
                    >
                      <Lock className="w-2.5 h-2.5" />
                      GM
                    </span>
                  )}
                </div>
              );
            }

            return (
              <div
                key={roll.id}
                className="flex items-center justify-between gap-2 py-1 border-b border-[#211A36] last:border-b-0 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-4 h-4 rounded bg-[#2B1A4A] border border-[#7C3AED]/50 flex items-center justify-center shrink-0">
                    <Dices className="w-2.5 h-2.5 text-[#C084FC]" />
                  </span>
                  <span className="text-[#E6DFF2] truncate">
                    <strong className="font-semibold text-white">{roll.rollerName}</strong> rolou{' '}
                    {roll.count}
                    {roll.die}
                    {modStr}
                    {roll.label ? ` (${roll.label})` : ''}:{' '}
                    <span className={`font-bold tabular-nums ${getResultColorClass(roll)}`}>
                      {roll.total}
                    </span>
                  </span>
                  {roll.isSecretGmRoll && (
                    <Lock className="w-3 h-3 text-[#C084FC] shrink-0" aria-label="Secreta" />
                  )}
                </div>
                <span className="text-[11px] text-[#8A80A4] tabular-nums shrink-0">{time}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
