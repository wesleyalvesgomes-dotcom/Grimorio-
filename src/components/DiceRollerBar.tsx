import React, { useState } from 'react';
import { Dices, EyeOff, Minus, Plus } from 'lucide-react';
import type { DieType } from '../shared/types';

interface DiceRollerBarProps {
  isGm?: boolean;
  rolling?: boolean;
  onRoll: (payload: {
    die: DieType;
    count: number;
    modifier: number;
    label?: string;
    isSecretGmRoll?: boolean;
  }) => Promise<void> | void;
}

const DICE_LIST: Array<{ die: DieType; label: string; sides: number }> = [
  { die: 'd4', label: 'D4', sides: 4 },
  { die: 'd6', label: 'D6', sides: 6 },
  { die: 'd8', label: 'D8', sides: 8 },
  { die: 'd10', label: 'D10', sides: 10 },
  { die: 'd12', label: 'D12', sides: 12 },
  { die: 'd20', label: 'D20', sides: 20 },
];

function PolyhedralIcon({ die, active }: { die: DieType; active: boolean }) {
  const stroke = active ? '#E9D5FF' : '#C084FC';
  const fill = active ? '#6D28D9' : '#2A184D';
  const num = die.replace('d', '');

  return (
    <svg viewBox="0 0 40 40" className="w-7 h-7" aria-hidden="true">
      {die === 'd4' && (
        <>
          <polygon points="20,4 36,34 4,34" fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <line x1="20" y1="4" x2="20" y2="34" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.2" />
        </>
      )}
      {die === 'd6' && (
        <>
          <polygon points="20,5 34,12 34,28 20,35 6,28 6,12" fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <polyline points="6,12 20,19 34,12" fill="none" stroke={stroke} strokeOpacity="0.55" strokeWidth="1.2" />
          <line x1="20" y1="19" x2="20" y2="35" stroke={stroke} strokeOpacity="0.55" strokeWidth="1.2" />
        </>
      )}
      {die === 'd8' && (
        <>
          <polygon points="20,3 35,20 20,37 5,20" fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <line x1="5" y1="20" x2="35" y2="20" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.1" />
        </>
      )}
      {die === 'd10' && (
        <>
          <polygon points="20,3 35,17 28,35 12,35 5,17" fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <polyline points="5,17 20,25 35,17" fill="none" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.1" />
        </>
      )}
      {die === 'd12' && (
        <>
          <polygon points="20,3 33,10 36,24 27,36 13,36 4,24 7,10" fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
        </>
      )}
      {die === 'd20' && (
        <>
          <polygon points="20,2 35,11 35,29 20,38 5,29 5,11" fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="20,8 30,25 10,25" fill="none" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.1" />
        </>
      )}
      <text
        x="20"
        y={die === 'd4' ? '28' : '23'}
        textAnchor="middle"
        fill="#FAF5FF"
        fontSize="10.5"
        fontWeight="700"
      >
        {num}
      </text>
    </svg>
  );
}

export function DiceRollerBar({ isGm = false, rolling = false, onRoll }: DiceRollerBarProps) {
  const [selectedDie, setSelectedDie] = useState<DieType>('d20');
  const [modifier, setModifier] = useState(0);
  const [secretGmRoll, setSecretGmRoll] = useState(false);

  const handleRollClick = () => {
    void onRoll({
      die: selectedDie,
      count: 1,
      modifier,
      isSecretGmRoll: isGm ? secretGmRoll : false,
    });
  };

  return (
    <div className="vtt-gold-panel rounded-xl px-3 py-2 flex flex-col justify-between gap-1.5 h-full">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Dices className="w-4 h-4 text-[#E6BE68]" />
          <h3 className="text-xs sm:text-sm font-semibold text-[#F4D58D] tracking-wide whitespace-nowrap">
            Rolagem de Dados
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {/* Modificador compacto */}
          <div className="flex items-center rounded-md bg-[#120E20] border border-[#342A52] text-[11px]">
            <button
              type="button"
              onClick={() => setModifier((m) => Math.max(-20, m - 1))}
              aria-label="Reduzir modificador"
              className="px-1.5 py-0.5 text-[#B8AED0] hover:text-white cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="px-1.5 font-semibold tabular-nums text-[#EAE4F4]">
              {modifier >= 0 ? `+${modifier}` : modifier}
            </span>
            <button
              type="button"
              onClick={() => setModifier((m) => Math.min(20, m + 1))}
              aria-label="Aumentar modificador"
              className="px-1.5 py-0.5 text-[#B8AED0] hover:text-white cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {isGm && (
            <button
              type="button"
              onClick={() => setSecretGmRoll((s) => !s)}
              title="Rolagem secreta visível apenas para o Mestre"
              className={`px-2 py-0.5 rounded-md border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                secretGmRoll
                  ? 'bg-[#3B1D6E] border-[#A855F7] text-[#F3E8FF]'
                  : 'bg-[#120E20] border-[#342A52] text-[#A99EC0] hover:text-white'
              }`}
            >
              <EyeOff className="w-3 h-3" />
              <span>Secreta</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
        <div className="flex items-center gap-1">
          {DICE_LIST.map(({ die, label }) => {
            const active = selectedDie === die;
            return (
              <button
                key={die}
                type="button"
                disabled={rolling}
                onClick={() => {
                  setSelectedDie(die);
                  void onRoll({
                    die,
                    count: 1,
                    modifier,
                    isSecretGmRoll: isGm ? secretGmRoll : false,
                  });
                }}
                title={`Lançar ${label} em 3D`}
                className={`flex flex-col items-center justify-center px-1.5 py-0.5 rounded-lg transition-all cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-[#3A1F68]/75 ring-1 ring-[#A855F7] shadow-[0_0_12px_rgba(147,51,234,0.45)]'
                    : 'hover:bg-[#1E1733]'
                }`}
              >
                <PolyhedralIcon die={die} active={active} />
                <span
                  className={`text-[10px] font-semibold leading-none mt-0.5 ${
                    active ? 'text-[#F3E8FF]' : 'text-[#C2B8D6]'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={rolling}
          onClick={handleRollClick}
          className="vtt-purple-btn px-3 py-2 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <Dices className="w-3.5 h-3.5" />
          <span>
            Rolar {selectedDie.toUpperCase()}
            {modifier !== 0 ? (modifier > 0 ? `+${modifier}` : modifier) : ''}
          </span>
        </button>
      </div>
    </div>
  );
}
