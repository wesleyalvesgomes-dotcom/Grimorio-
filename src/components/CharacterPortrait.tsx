import React, { useEffect, useState } from 'react';
import type { ClassId, SpeciesId } from '../rules/dnd5e2024';
import type { CharacterSheetData, MiniatureArchetype } from '../shared/types';
import {
  resolveCharacterPortrait,
  resolveSpeciesClassPortrait,
} from './characterPortraits';

interface CharacterPortraitProps {
  name: string;
  archetype?: MiniatureArchetype;
  avatarUrl?: string;
  sheet?: CharacterSheetData;
  speciesId?: SpeciesId;
  classId?: ClassId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
  sm: 'w-10 h-10',
  md: 'w-12 h-12',
  lg: 'w-24 h-28',
  xl: 'w-32 h-32',
};

export function CharacterPortrait({
  name,
  archetype,
  avatarUrl,
  sheet,
  speciesId,
  classId,
  size = 'sm',
  className = '',
}: CharacterPortraitProps) {
  const resolved = resolveCharacterPortrait({
    name,
    archetype,
    avatarUrl,
    sheet,
    speciesId,
    classId,
  });

  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolved.src]);

  const fallbackPortrait = resolveSpeciesClassPortrait(
    speciesId ?? sheet?.dnd5e?.speciesId,
    classId ?? sheet?.dnd5e?.classId
  );

  const displayedSrc = imgError ? fallbackPortrait : resolved.src;

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-lg overflow-hidden border border-[#D4A84A]/75 bg-[#120F1E] shrink-0 shadow-[0_2px_10px_rgba(0,0,0,0.65)] ${className}`}
      title={resolved.caption}
    >
      <img
        src={displayedSrc}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => {
          if (!imgError) setImgError(true);
        }}
        className="w-full h-full object-cover object-top"
      />
    </div>
  );
}
