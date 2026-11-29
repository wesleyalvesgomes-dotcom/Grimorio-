/**
 * Resolução de retratos 3D (estilo Mark of the Deep) por Raça + Classe
 * e processamento seguro de upload de imagem do dispositivo do jogador.
 *
 * Módulo exclusivamente client-side (importa imagens otimizadas pelo Vite).
 * Não depende de Cloudflare R2 nem de serviços pagos adicionais.
 */

import portraitDrakar from '../assets/images/portrait_drakar_1795827307081.jpg';
import portraitDragonbornPaladin from '../assets/images/portrait_dragonborn_paladin_1795973563320.jpg';
import portraitDwarfWarrior from '../assets/images/portrait_dwarf_warrior_1795973556062.jpg';
import portraitElfRanger from '../assets/images/portrait_elf_ranger_1795973557328.jpg';
import portraitGnomeMage from '../assets/images/portrait_gnome_mage_1795973561248.jpg';
import portraitGuerreiro from '../assets/images/portrait_guerreiro_1795827304094.jpg';
import portraitHalflingRogue from '../assets/images/portrait_halfling_rogue_1795973554931.jpg';
import portraitLadino from '../assets/images/portrait_ladino_1795827304837.jpg';
import portraitMago from '../assets/images/portrait_mago_1795827304993.jpg';
import portraitPaladino from '../assets/images/portrait_paladino_1795827306124.jpg';
import portraitTieflingWarlock from '../assets/images/portrait_tiefling_warlock_1795973560515.jpg';
import miniArcher from '../assets/miniatures/mini_archer.png';
import miniBoss from '../assets/miniatures/mini_boss.png';
import miniCaptain from '../assets/miniatures/mini_captain.png';
import miniGoblin from '../assets/miniatures/mini_goblin.png';
import { getClassById, getSpeciesById } from '../rules/dnd5e2024';
import type { ClassId, SpeciesId } from '../rules/dnd5e2024';
import type { CharacterSheetData, MiniatureArchetype } from '../shared/types';

const STATIC_VALKYRIE_PORTRAIT = '/library-assets/characters/char-valkiria-runica.png';
const STATIC_ORC_PORTRAIT = '/library-assets/monsters/mon-orc-berserker.png';

const ARCHETYPE_PORTRAITS: Partial<Record<MiniatureArchetype, string>> = {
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

const CLASS_DEFAULT_PORTRAITS: Record<ClassId, string> = {
  barbarian: portraitGuerreiro,
  bard: portraitGnomeMage,
  warlock: portraitDrakar,
  cleric: portraitPaladino,
  druid: portraitElfRanger,
  sorcerer: portraitTieflingWarlock,
  fighter: portraitGuerreiro,
  rogue: portraitLadino,
  wizard: portraitMago,
  monk: STATIC_VALKYRIE_PORTRAIT,
  paladin: portraitPaladino,
  ranger: portraitElfRanger,
};

/**
 * Resolve um retrato 3D (estilo Mark of the Deep) fiel à combinação de Espécie + Classe.
 * Prioriza fidelidade anatômica da espécie aliada ao equipamento/papel da classe.
 */
export function resolveSpeciesClassPortrait(
  speciesId?: SpeciesId,
  classId?: ClassId
): string {
  if (!speciesId && !classId) return portraitGuerreiro;
  if (!speciesId && classId) return CLASS_DEFAULT_PORTRAITS[classId] ?? portraitGuerreiro;

  switch (speciesId) {
    case 'halfling': {
      // Halfling Ladino possui arte 3D dedicada; classes ágeis/marciais mantêm a silhueta halfling furtiva
      // e conjuradores/bardos halfling usam o retrato compacto arcano.
      if (
        classId === 'wizard' ||
        classId === 'sorcerer' ||
        classId === 'bard' ||
        classId === 'warlock' ||
        classId === 'cleric' ||
        classId === 'druid'
      ) {
        return portraitGnomeMage;
      }
      return portraitHalflingRogue;
    }

    case 'gnome': {
      if (classId === 'rogue' || classId === 'ranger' || classId === 'monk') {
        return portraitHalflingRogue;
      }
      return portraitGnomeMage;
    }

    case 'dwarf': {
      return portraitDwarfWarrior;
    }

    case 'elf': {
      if (classId === 'wizard' || classId === 'sorcerer' || classId === 'cleric') {
        return portraitMago;
      }
      if (classId === 'rogue') {
        return portraitLadino;
      }
      if (classId === 'warlock') {
        return portraitDrakar;
      }
      if (classId === 'fighter' || classId === 'paladin' || classId === 'barbarian') {
        return STATIC_VALKYRIE_PORTRAIT;
      }
      return portraitElfRanger;
    }

    case 'dragonborn': {
      return portraitDragonbornPaladin;
    }

    case 'tiefling': {
      return portraitTieflingWarlock;
    }

    case 'orc': {
      return STATIC_ORC_PORTRAIT;
    }

    case 'goliath': {
      if (classId === 'paladin' || classId === 'cleric') return portraitPaladino;
      if (classId === 'warlock' || classId === 'sorcerer' || classId === 'wizard') {
        return portraitDrakar;
      }
      if (classId === 'ranger' || classId === 'druid') return STATIC_VALKYRIE_PORTRAIT;
      return portraitGuerreiro;
    }

    case 'human':
    default: {
      if (classId === 'rogue') return portraitLadino;
      if (classId === 'wizard' || classId === 'sorcerer' || classId === 'bard') return portraitMago;
      if (classId === 'paladin' || classId === 'cleric') return portraitPaladino;
      if (classId === 'warlock') return portraitDrakar;
      if (classId === 'ranger' || classId === 'druid' || classId === 'monk') {
        return STATIC_VALKYRIE_PORTRAIT;
      }
      return portraitGuerreiro;
    }
  }
}

export function inferArchetypeFromCharacter(
  name: string,
  archetype?: MiniatureArchetype,
  sheet?: CharacterSheetData
): MiniatureArchetype {
  if (archetype) return archetype;

  const classId = sheet?.dnd5e?.classId;
  if (classId) {
    if (classId === 'rogue') return 'rogue';
    if (classId === 'wizard' || classId === 'sorcerer' || classId === 'bard') return 'mage';
    if (classId === 'paladin' || classId === 'cleric') return 'paladin';
    if (classId === 'warlock') return 'necromancer';
    if (classId === 'ranger' || classId === 'druid') return 'archer';
    return 'warrior';
  }

  const lower = `${name} ${sheet?.concept ?? ''}`.toLowerCase();
  if (lower.includes('ladin') || lower.includes('rogue')) return 'rogue';
  if (lower.includes('mag') || lower.includes('feitic') || lower.includes('lyra')) return 'mage';
  if (lower.includes('arqueir') || lower.includes('patrulh') || lower.includes('caçador')) return 'archer';
  if (lower.includes('paladin') || lower.includes('clérig') || lower.includes('aldric')) return 'paladin';
  if (lower.includes('drakar') || lower.includes('necromant') || lower.includes('brux')) return 'necromancer';
  if (lower.includes('goblin')) return 'goblin';
  if (lower.includes('roderic') || lower.includes('capit')) return 'captain';
  if (lower.includes('minotaur') || lower.includes('chefe') || lower.includes('guardião')) return 'boss';
  return 'warrior';
}

export function resolveCharacterPortrait(params: {
  name: string;
  archetype?: MiniatureArchetype;
  avatarUrl?: string;
  sheet?: CharacterSheetData;
  speciesId?: SpeciesId;
  classId?: ClassId;
}): {
  src: string;
  isCustom: boolean;
  caption: string;
} {
  const { name, archetype, avatarUrl, sheet, speciesId, classId } = params;
  const resolvedSpeciesId = speciesId ?? sheet?.dnd5e?.speciesId;
  const resolvedClassId = classId ?? sheet?.dnd5e?.classId;

  const directAvatar = avatarUrl || sheet?.avatarUrl;
  const isCustom = Boolean(directAvatar && (avatarUrl ? true : sheet?.avatarIsCustom !== false));

  const speciesClassCaption =
    resolvedSpeciesId && resolvedClassId
      ? `${getSpeciesById(resolvedSpeciesId).name} · ${getClassById(resolvedClassId).name}`
      : sheet?.concept || name;

  if (directAvatar) {
    return {
      src: directAvatar,
      isCustom,
      caption: isCustom ? 'Foto personalizada' : speciesClassCaption,
    };
  }

  if (resolvedSpeciesId || resolvedClassId) {
    return {
      src: resolveSpeciesClassPortrait(resolvedSpeciesId, resolvedClassId),
      isCustom: false,
      caption: speciesClassCaption,
    };
  }

  const inferred = inferArchetypeFromCharacter(name, archetype, sheet);
  return {
    src: ARCHETYPE_PORTRAITS[inferred] ?? portraitGuerreiro,
    isCustom: false,
    caption: speciesClassCaption,
  };
}

const ALLOWED_PORTRAIT_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_RAW_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB no dispositivo antes da otimização
const TARGET_MAX_DIMENSION = 512;
const TARGET_MAX_DATA_URL_CHARS = 240_000; // ~180 KB em base64, rápido e seguro para persistir no D1

/**
 * Valida, recorta proporcionalmente ao centro (1:1) e comprime uma imagem escolhida
 * pelo jogador no dispositivo para persistência direta no banco (sem Cloudflare R2).
 */
export async function processPortraitImageFile(file: File): Promise<string> {
  if (!ALLOWED_PORTRAIT_MIME_TYPES.has(file.type)) {
    throw new Error('Formato não suportado. Escolha uma imagem PNG, JPG ou WebP.');
  }
  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('A imagem escolhida excede 10 MB. Selecione um arquivo menor.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Não foi possível ler o arquivo selecionado.'));
      }
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Arquivo de imagem corrompido ou inválido.'));
    el.src = rawDataUrl;
  });

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (naturalWidth < 16 || naturalHeight < 16) {
    throw new Error('A imagem é muito pequena. Utilize uma foto com pelo menos 16×16 pixels.');
  }

  // Recorte quadrado centralizado favorecendo a parte superior (enquadramento de retrato)
  const cropSize = Math.min(naturalWidth, naturalHeight);
  const sx = Math.max(0, Math.round((naturalWidth - cropSize) / 2));
  const sy = Math.max(0, Math.round((naturalHeight - cropSize) * 0.2));
  const outSize = Math.min(TARGET_MAX_DIMENSION, cropSize);

  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Seu navegador não conseguiu processar a imagem selecionada.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, outSize, outSize);

  // Tenta WebP primeiro (menor tamanho e melhor nitidez), com fallback automático para JPEG
  const candidates: Array<{ mime: string; quality: number }> = [
    { mime: 'image/webp', quality: 0.86 },
    { mime: 'image/jpeg', quality: 0.84 },
    { mime: 'image/jpeg', quality: 0.72 },
    { mime: 'image/jpeg', quality: 0.58 },
  ];

  for (const { mime, quality } of candidates) {
    const encoded = canvas.toDataURL(mime, quality);
    if (
      encoded.startsWith(`data:${mime};base64,`) &&
      encoded.length <= TARGET_MAX_DATA_URL_CHARS
    ) {
      return encoded;
    }
  }

  // Última redução de resolução (320×320) se a foto for extremamente densa
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = 320;
  smallCanvas.height = 320;
  const smallCtx = smallCanvas.getContext('2d');
  if (smallCtx) {
    smallCtx.imageSmoothingEnabled = true;
    smallCtx.imageSmoothingQuality = 'high';
    smallCtx.drawImage(canvas, 0, 0, 320, 320);
    const fallback = smallCanvas.toDataURL('image/jpeg', 0.72);
    if (fallback.length <= TARGET_MAX_DATA_URL_CHARS) {
      return fallback;
    }
  }

  throw new Error('Não foi possível compactar a imagem para o limite seguro. Tente outra foto.');
}
