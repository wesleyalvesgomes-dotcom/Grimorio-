import React, { useState } from 'react';
import portraitDrakar from '../assets/images/portrait_drakar_1795827307081.jpg';
import portraitGuerreiro from '../assets/images/portrait_guerreiro_1795827304094.jpg';
import portraitLadino from '../assets/images/portrait_ladino_1795827304837.jpg';
import portraitMago from '../assets/images/portrait_mago_1795827304993.jpg';
import portraitPaladino from '../assets/images/portrait_paladino_1795827306124.jpg';
import miniArcher from '../assets/miniatures/mini_archer.png';
import miniBoss from '../assets/miniatures/mini_boss.png';
import miniCaptain from '../assets/miniatures/mini_captain.png';
import miniGoblin from '../assets/miniatures/mini_goblin.png';
import type { MiniatureArchetype } from '../shared/types';

interface CharacterPortraitProps {
  name: string;
  archetype?: MiniatureArchetype;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

function inferPortraitKind(name: string, archetype?: MiniatureArchetype): MiniatureArchetype {
  if (archetype) return archetype;
  const lower = name.toLowerCase();
  if (lower.includes('guerreir')) return 'warrior';
  if (lower.includes('mag') || lower.includes('lyra')) return 'mage';
  if (lower.includes('arqueir') || lower.includes('caçador')) return 'archer';
  if (lower.includes('ladin')) return 'rogue';
  if (lower.includes('paladin') || lower.includes('aldric')) return 'paladin';
  if (lower.includes('drakar') || lower.includes('necromant')) return 'necromancer';
  if (lower.includes('goblin')) return 'goblin';
  if (lower.includes('roderic') || lower.includes('capit')) return 'captain';
  if (lower.includes('minotaur') || lower.includes('chefe') || lower.includes('guardião')) return 'boss';
  return 'warrior';
}

const GENERATED_PORTRAITS: Partial<Record<MiniatureArchetype, string>> = {
  warrior: portraitGuerreiro,
  mage: portraitMago,
  rogue: portraitLadino,
  archer: miniArcher,
  paladin: portraitPaladino,
  necromancer: portraitDrakar,
  boss: miniBoss,
  goblin: miniGoblin,
  captain: miniCaptain,
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-10 h-10',
  md: 'w-12 h-12',
  lg: 'w-24 h-28',
};

export function CharacterPortrait({
  name,
  archetype,
  avatarUrl,
  size = 'sm',
  className = '',
}: CharacterPortraitProps) {
  const kind = inferPortraitKind(name, archetype);
  const [imgError, setImgError] = useState(false);
  const resolvedImage = !imgError ? (avatarUrl || GENERATED_PORTRAITS[kind]) : undefined;

  if (resolvedImage) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} rounded-lg overflow-hidden border border-[#D4A84A]/75 bg-[#120F1E] shrink-0 shadow-[0_2px_10px_rgba(0,0,0,0.65)] ${className}`}
      >
        <img
          src={resolvedImage}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover object-top"
        />
      </div>
    );
  }

  // Fallback ilustrado para Goblin e Capitão Roderic (ou se imagem falhar)
  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-lg overflow-hidden border border-[#D4A84A]/70 bg-[#141022] shrink-0 shadow-inner ${className}`}
    >
      <svg viewBox="0 0 100 112" className="w-full h-full" aria-label={name}>
        <defs>
          <linearGradient id={`bg-${kind}`} x1="0" y1="0" x2="0" y2="1">
            {kind === 'goblin' ? (
              <>
                <stop offset="0%" stopColor="#26401B" />
                <stop offset="100%" stopColor="#10180E" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#3B2E24" />
                <stop offset="100%" stopColor="#16121A" />
              </>
            )}
          </linearGradient>
        </defs>

        <rect width="100" height="112" fill={`url(#bg-${kind})`} />

        {kind === 'goblin' ? (
          <g>
            <path d="M14 112 Q26 80 50 78 Q74 80 86 112 Z" fill="#523A28" />
            <path d="M28 46 L6 36 L26 56 Z" fill="#5E9436" />
            <path d="M72 46 L94 36 L74 56 Z" fill="#5E9436" />
            <ellipse cx="50" cy="52" rx="22" ry="20" fill="#68A33E" />
            <circle cx="42" cy="49" r="3.4" fill="#FACC15" />
            <circle cx="58" cy="49" r="3.4" fill="#FACC15" />
            <circle cx="42" cy="49" r="1.4" fill="#1A1412" />
            <circle cx="58" cy="49" r="1.4" fill="#1A1412" />
            <path d="M38 61 Q50 67 62 61" stroke="#243817" strokeWidth="2.5" fill="none" />
          </g>
        ) : (
          <g>
            <path d="M10 112 Q20 76 50 74 Q80 76 90 112 Z" fill="#475569" />
            <path d="M34 78 L50 96 L66 78 Z" fill="#B91C2E" />
            <path d="M30 34 Q30 68 50 72 Q70 68 70 34 Q50 20 30 34 Z" fill="#C98A63" />
            <path d="M27 36 Q30 16 50 16 Q70 16 73 36 Q58 26 27 36 Z" fill="#4A2E1E" />
            <path d="M32 54 Q36 74 50 75 Q64 74 68 54 Q58 63 50 63 Q42 63 32 54 Z" fill="#4A2E1E" />
            <circle cx="43" cy="46" r="2.2" fill="#181214" />
            <circle cx="57" cy="46" r="2.2" fill="#181214" />
          </g>
        )}
      </svg>
    </div>
  );
}
