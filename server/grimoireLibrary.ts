/**
 * Gerenciador persistente da Biblioteca do Grimório com geração visual por IA
 * (Google AI Studio / Nano Banana via @google/genai) seguindo estritamente a
 * direção artística Mark of the Deep.
 *
 * Regras obrigatórias implementadas:
 * 1. Cada ativo é gerado e armazenado individualmente em disco (/public/library-assets/)
 *    e registrado no SQLite — nunca como folha de múltiplos personagens recortada.
 * 2. Itens ainda não gerados pela IA permanecem explicitamente com status 'pending'
 *    ("Aguardando Geração por IA") e nunca são exibidos como recursos concluídos.
 * 3. A chave GEMINI_API_KEY permanece estritamente no servidor (process.env).
 */

import { GoogleGenAI } from '@google/genai';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db } from './db.ts';
import type {
  GrimoireAiModelId,
  GrimoireAssetCategory,
  GrimoireAssetStatus,
  GrimoireLibraryAsset,
} from '../src/shared/types.ts';

export const LIBRARY_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'library-assets');
if (!fs.existsSync(LIBRARY_ASSETS_DIR)) {
  fs.mkdirSync(LIBRARY_ASSETS_DIR, { recursive: true });
}

export const ART_DIRECTION_ID = 'mark-of-the-deep';

export const AVAILABLE_AI_MODELS: Array<{
  id: GrimoireAiModelId;
  label: string;
  description: string;
}> = [
  {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Nano Banana (Flash Lite Image)',
    description: 'Geração rápida e consistente no estilo cel-shaded painterly Mark of the Deep.',
  },
  {
    id: 'gemini-nano-banana-2.1',
    label: 'Nano Banana 2.1 (Alta Fidelidade)',
    description: 'Acabamento máximo para chefes únicos, dragões colossais e mapas isométricos.',
  },
];

export const VALID_CATEGORIES: GrimoireAssetCategory[] = [
  'map',
  'character',
  'monster',
  'dragon',
  'boss',
  'npc',
  'prop',
];

const PROTECTED_CORE_ASSET_IDS = new Set<string>([
  'map-fortaleza-perdida',
  'map-cripta-abissal',
  'map-floresta-ancestral',
  'map-covil-dragao',
  'char-valkiria-runica',
  'mon-golem-obsidiana',
  'mon-orc-berserker',
  'mon-aranha-abissal',
  'dragon-ignis-abissal',
  'dragon-carmesim-cinzas',
  'dragon-aetherion-arcano',
  'boss-lord-malakor',
  'prop-altar-arcano',
]);

interface LibraryAssetRow {
  id: string;
  name: string;
  category: GrimoireAssetCategory;
  description: string;
  prompt_detail: string;
  art_direction: string;
  status: GrimoireAssetStatus;
  generated_by_ai: number;
  ai_model: string | null;
  file_url: string | null;
  aspect_ratio: string;
  width: number | null;
  height: number | null;
  recommended_size_cells: number;
  native_facing: number;
  transparent_background: number;
  created_at: string;
  updated_at: string;
}

function mapAssetRow(row: LibraryAssetRow): GrimoireLibraryAsset {
  // Garantia de integridade: se um item marcado como 'completed' não tiver arquivo existente no disco, rebaixa para 'pending'
  let effectiveStatus: GrimoireAssetStatus = row.status;
  let effectiveFileUrl: string | null = row.file_url;

  if (effectiveStatus === 'completed') {
    if (!effectiveFileUrl || !effectiveFileUrl.startsWith('/library-assets/')) {
      effectiveStatus = 'pending';
      effectiveFileUrl = null;
    } else {
      const fileName = path.basename(effectiveFileUrl);
      const fullPath = resolveSafeLibraryFilePath(fileName);
      if (!fs.existsSync(fullPath)) {
        effectiveStatus = 'pending';
        effectiveFileUrl = null;
      }
    }
  }

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    promptDetail: row.prompt_detail,
    artDirection: row.art_direction,
    status: effectiveStatus,
    generatedByAi: Boolean(row.generated_by_ai) && effectiveStatus === 'completed',
    aiModel: row.ai_model,
    fileUrl: effectiveFileUrl,
    aspectRatio: row.aspect_ratio,
    width: row.width,
    height: row.height,
    recommendedSizeCells: row.recommended_size_cells,
    nativeFacing: row.native_facing === -1 ? -1 : 1,
    transparentBackground: Boolean(row.transparent_background),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Garante estritamente que qualquer leitura/escrita de arquivo fique confinada
 * dentro de /public/library-assets/ (previne path traversal).
 */
export function resolveSafeLibraryFilePath(filename: string): string {
  const cleanName = path.basename(filename);
  if (!/^[a-z0-9._-]+$/i.test(cleanName)) {
    throw new Error('Nome de arquivo de recurso inválido.');
  }
  const resolved = path.resolve(LIBRARY_ASSETS_DIR, cleanName);
  if (!resolved.startsWith(LIBRARY_ASSETS_DIR + path.sep)) {
    throw new Error('Caminho de arquivo fora do diretório autorizado da biblioteca.');
  }
  return resolved;
}

/**
 * Verifica se a chave GEMINI_API_KEY está configurada no ambiente do servidor.
 */
export function isAiImageGenerationConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length >= 16);
}

/**
 * Bíblia Visual obrigatória Mark of the Deep para prompts de geração individual.
 */
export function buildMarkOfTheDeepPrompt(asset: {
  name: string;
  category: GrimoireAssetCategory;
  description: string;
  promptDetail: string;
}): string {
  const styleBible =
    'Mandatory art direction inspired by the action-adventure video game "Mark of the Deep": stylized 3D game asset finish with crisp cel-shading and rich painterly brushwork, expressive heroic proportions, bold sculpted silhouettes, dramatic warm torchlight amber and glowing arcane teal/turquoise rim lighting, cohesive dark fantasy palette of deep teal, turquoise, royal purple, crimson, and burnished gold, crisp ink contour accents. Zero text, zero UI labels, zero watermarks.';

  if (asset.category === 'map') {
    return [
      `Isometric top-down 3/4 fantasy RPG tactical battlemap scene: "${asset.name}".`,
      asset.promptDetail || asset.description,
      styleBible,
      'Empty navigable combat arena floor with clear carved stone tiles ready for tabletop miniatures. No characters, no monsters, no tokens, no HUD, no grid numbers, no text.',
    ].join(' ');
  }

  const categoryDirectives: Record<Exclude<GrimoireAssetCategory, 'map'>, string> = {
    character:
      'SINGLE isolated full-body fantasy hero RPG miniature standing in a dynamic 3/4 combat stance facing right, expressive face, detailed armor, cloak, and signature weapon.',
    monster:
      'SINGLE isolated full-body dark fantasy monster creature in an aggressive 3/4 combat pose facing right, iconic silhouette, menacing anatomy and distinct textures.',
    dragon:
      'SINGLE isolated full-body colossal fantasy dragon in a dramatic 3/4 battle pose facing right, massive unfurled wings, sculpted scales, horned head, glowing arcane breath energy, towering epic scale.',
    boss:
      'SINGLE isolated full-body legendary dark fantasy dungeon boss in a commanding 3/4 pose facing right, ornate royal armor or dark regalia, oversized mythic weapon, dramatic glowing magical aura.',
    npc:
      'SINGLE isolated full-body fantasy RPG NPC character standing in a charming 3/4 heroic pose facing right, expressive personality, distinctive guild attire and props.',
    prop:
      'SINGLE isolated isometric 3/4 dark fantasy dungeon scenery object/prop with rich hand-painted carved stone, wood, metal, or glowing crystal details.',
  };

  return [
    categoryDirectives[asset.category],
    `Subject: "${asset.name}" — ${asset.promptDetail || asset.description}.`,
    styleBible,
    'CRITICAL ISOLATION RULES: Render ONLY ONE single subject centered with generous breathing room on a completely flat, solid, uniform #00FF00 pure chroma-key bright green background. NO circular pedestal base, NO plinth, NO ground floor, NO cast shadow on the green backdrop, NO sprite sheet, NO multiple poses, NO text, NO borders.',
  ].join(' ');
}

function getDefaultAspectForCategory(category: GrimoireAssetCategory): string {
  if (category === 'map') return '16:9';
  if (category === 'dragon' || category === 'prop') return '4:3';
  return '1:1';
}

function getDefaultSizeCellsForCategory(category: GrimoireAssetCategory): number {
  if (category === 'dragon') return 3;
  if (category === 'boss') return 2;
  return 1;
}

/**
 * Popula a biblioteca de forma idempotente com:
 * - 13 ativos individuais verificados efetivamente gerados por IA na direção Mark of the Deep
 *   e gravados em disco (/public/library-assets/):
 *   4 Mapas (Masmorra, Ruínas, Floresta, Covil de Dragão),
 *   3 Monstros (Golem, Orc Berserker, Aranha Gigante),
 *   3 Dragões distintos (Ignis Abissal, Vyrakh Escarlate, Aetherion Cristal),
 *   1 Personagem (Valquíria Rúnica), 1 Chefe (Lorde Malakor), 1 Objeto (Altar Arcano).
 * - Demais itens do Primeiro Lote (6 mapas, 12 monstros, 2 dragões + NPCs/props)
 *   explicitamente marcados como 'pending' ("Aguardando Geração por IA").
 */
export function ensureLibrarySeeded(): void {
  const now = new Date().toISOString();

  const seeds: Array<{
    id: string;
    name: string;
    category: GrimoireAssetCategory;
    description: string;
    promptDetail: string;
    status: GrimoireAssetStatus;
    generatedByAi: number;
    aiModel: string | null;
    fileUrl: string | null;
    aspectRatio: string;
    width: number | null;
    height: number | null;
    recommendedSizeCells: number;
    nativeFacing: 1 | -1;
    transparentBackground: number;
  }> = [
    /* ================= ATIVOS INDIVIDUAIS CONCLUÍDOS (13 ARQUIVOS REAIS) ================= */
    // --- MAPAS CONCLUÍDOS (4 / 10) ---
    {
      id: 'map-fortaleza-perdida',
      name: 'Masmorra: A Fortaleza Perdida',
      category: 'map',
      description:
        'Salão isométrico de masmorra subterrânea com canal turquesa, tochas flamejantes e círculo rúnico violeta.',
      promptDetail:
        'Isometric dark fantasy stone fortress dungeon chamber with glowing turquoise underground canal, arched stone bridge, crimson tattered banners, flickering amber wall torches, wooden supply crates, and glowing purple arcane ritual circle.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/map-fortaleza-perdida.jpg',
      aspectRatio: '16:9',
      width: 1376,
      height: 768,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },
    {
      id: 'map-cripta-abissal',
      name: 'Ruínas: Cripta Abissal de Valdren',
      category: 'map',
      description:
        'Ruínas abissais inundadas com pontes de pedra esculpida, estandartes carmesim, braseiros acesos e sigilo arcano.',
      promptDetail:
        'Isometric sunken abyssal stone crypt ruins battlemap with glowing turquoise water canals, ancient stone bridges, carved gothic arches, crimson banners, blazing torch braziers, scattered chests, and glowing violet runic floor sigil.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/map-cripta-abissal.jpg',
      aspectRatio: '16:9',
      width: 1376,
      height: 768,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },
    {
      id: 'map-floresta-ancestral',
      name: 'Floresta: Clareira Ancestral',
      category: 'map',
      description:
        'Clareira encantada isométrica com riacho turquesa bioluminescente, ponte de madeira, arcos rúnicos e lanternas quentes.',
      promptDetail:
        'Isometric enchanted forest clearing battlemap with deep teal woodland canopy, mossy stone runic archway, glowing turquoise forest stream, weathered wooden bridge, warm amber lanterns, and glowing purple mushrooms.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/map-floresta-ancestral.jpg',
      aspectRatio: '16:9',
      width: 1376,
      height: 768,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },
    {
      id: 'map-covil-dragao',
      name: 'Covil de Dragão: Forja Vulcânica',
      category: 'map',
      description:
        'Câmara colossal de obsidiana cercada por fissuras de lava dourada, cristais turquesa, pilares dracônicos e tesouros.',
      promptDetail:
        'Isometric colossal volcanic dragon lair cavern battlemap with flat obsidian battle floor, glowing amber lava fissures, turquoise crystal veins, carved dragon pillars, gold treasure hoards in alcoves, and stone bridge entrance.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/map-covil-dragao.jpg',
      aspectRatio: '16:9',
      width: 1376,
      height: 768,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },

    // --- MONSTROS CONCLUÍDOS (3 / 15) ---
    {
      id: 'mon-golem-obsidiana',
      name: 'Golem de Obsidiana Rúnica',
      category: 'monster',
      description:
        'Criatura mágica colosso de pedra vulcânica esculpida com núcleo de cristal violeta e fendas energéticas ciano.',
      promptDetail:
        'Massive Runic Obsidian Golem monster carved from dark volcanic stone with glowing purple arcane core in its chest, turquoise runic cracks along heavy stone fists and broad shoulders.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/mon-golem-obsidiana.png',
      aspectRatio: '1:1',
      width: 512,
      height: 471,
      recommendedSizeCells: 2,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-orc-berserker',
      name: 'Orc Berserker de Guerra',
      category: 'monster',
      description:
        'Guerreiro orc feroz com pinturas de guerra carmesim, ombreiras com espinhos de ferro e ouro e machado de duas mãos.',
      promptDetail:
        'Fierce Orc Berserker warrior with dark teal skin, glowing crimson warpaint, ragged crimson fur pauldrons, spiked dark iron and burnished gold armor plates, gripping a massive notched two-handed battleaxe.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/mon-orc-berserker.png',
      aspectRatio: '1:1',
      width: 353,
      height: 540,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-aranha-abissal',
      name: 'Aranha Gigante Abissal',
      category: 'monster',
      description:
        'Aracnídeo monstruoso de carapaça teal e dourada, espinhos de cristal roxo, olhos brilhantes e veneno turquesa.',
      promptDetail:
        'Giant Abyssal Spider monster with sculpted dark obsidian and deep teal armored chitin carapace, burnished gold trim, glowing royal purple crystal spines and eyes, dripping glowing turquoise venom from mandibles.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/mon-aranha-abissal.png',
      aspectRatio: '1:1',
      width: 540,
      height: 399,
      recommendedSizeCells: 2,
      nativeFacing: 1,
      transparentBackground: 1,
    },

    // --- DRAGÕES DISTINTOS CONCLUÍDOS (3 / 5) ---
    {
      id: 'dragon-ignis-abissal',
      name: 'Ignis, Dragão das Profundezas',
      category: 'dragon',
      description:
        'Dragão abissal colossal de escamas azul-petróleo e chifres dourados, asas abertas e baforada arcana turquesa.',
      promptDetail:
        'Colossal Abyssal Dragon with deep teal and obsidian armored scales, burnished gold horns and spines, crimson membrane highlights on massive spread wings, glowing turquoise arcane flame radiating from chest and jaws.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/dragon-ignis-abissal.png',
      aspectRatio: '4:3',
      width: 640,
      height: 488,
      recommendedSizeCells: 3,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'dragon-carmesim-cinzas',
      name: 'Vyrakh, Dragão Escarlate das Cinzas',
      category: 'dragon',
      description:
        'Dragão vulcânico colossal carmesim e obsidiana com asas flamejantes em âmbar e peito rachado de magma dourado.',
      promptDetail:
        'Colossal Crimson Ash Dragon with armored crimson and charred obsidian scales, jagged burnished gold crown horns, unfurled wings blazing with fiery amber glow, molten golden magma fissures across chest and jaws.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/dragon-carmesim-cinzas.png',
      aspectRatio: '4:3',
      width: 680,
      height: 562,
      recommendedSizeCells: 3,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'dragon-aetherion-arcano',
      name: 'Aetherion, Dragão de Cristal Rúnico',
      category: 'dragon',
      description:
        'Dragão ancestral de escamas violeta real, asas cristalinas translúcidas ciano/ametista e fragmentos rúnicos flutuantes.',
      promptDetail:
        'Colossal Arcane Crystal Dragon with royal purple armored plates, translucent glowing turquoise and amethyst crystalline wings, golden filigree horns, and floating runic crystal shards hovering around its back.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/dragon-aetherion-arcano.png',
      aspectRatio: '4:3',
      width: 680,
      height: 565,
      recommendedSizeCells: 3,
      nativeFacing: 1,
      transparentBackground: 1,
    },

    // --- HERÓI, CHEFE E OBJETO CONCLUÍDOS ---
    {
      id: 'char-valkiria-runica',
      name: 'Valquíria Rúnica',
      category: 'character',
      description:
        'Guerreira de elite com armadura teal e dourada, capa carmesim esvoaçante e alabarda energizada por runas turquesa.',
      promptDetail:
        'Heroic Runic Valkyrie warrior woman with silver braided hair, stylized dark teal and burnished gold plate armor, flowing crimson cloak, wielding a glowing turquoise runic halberd in battle stance.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/char-valkiria-runica.png',
      aspectRatio: '1:1',
      width: 463,
      height: 512,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'boss-lord-malakor',
      name: 'Lorde Malakor, o Carcereiro Sombrio',
      category: 'boss',
      description:
        'Chefe exclusivo de masmorra com elmo coroado, montante rúnica roxa e correntes com lanternas de almas ciano.',
      promptDetail:
        'Unique dark fantasy dungeon boss Lord Malakor wearing ornate black-gold horned crown armor with glowing violet eyes, tattered royal purple cape, massive purple runic greatsword, and glowing turquoise soul-lantern chains.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/boss-lord-malakor.png',
      aspectRatio: '1:1',
      width: 560,
      height: 541,
      recommendedSizeCells: 2,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'prop-altar-arcano',
      name: 'Altar de Cristais Arcanos',
      category: 'prop',
      description:
        'Objeto de cenário isométrico em pedra esculpida com runas douradas, cristais roxos/ciano e braseiros flamejantes.',
      promptDetail:
        'Isometric fantasy dungeon ritual stone altar dais with engraved golden runes, towering glowing purple and turquoise crystal cluster at center, and twin burning golden fire braziers.',
      status: 'completed',
      generatedByAi: 1,
      aiModel: 'gemini-3.1-flash-lite-image',
      fileUrl: '/library-assets/prop-altar-arcano.png',
      aspectRatio: '4:3',
      width: 512,
      height: 370,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },

    /* ================= FILA PENDENTE — PRIMEIRO LOTE (AGUARDANDO GERAÇÃO POR IA) ================= */
    // --- 6 MAPAS PENDENTES (completam os 10 mapas) ---
    {
      id: 'map-coliseu-sombrio',
      name: 'Coliseu: Arena dos Campeões',
      category: 'map',
      description:
        'Arena circular de combate com arquibancadas de pedra antiga, grades de ferro, estandartes carmesim e braseiros acesos.',
      promptDetail:
        'Isometric dark fantasy stone gladiator coliseum arena with sandy stone floor, iron portcullis gates, tiered stone arches, crimson banners, blazing golden braziers, and carved runic center medallion.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '16:9',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },
    {
      id: 'map-caverna-cristais',
      name: 'Caverna: Gruta dos Cristais Abissais',
      category: 'map',
      description:
        'Caverna subterrânea de estalactites com rios subterrâneos turquesa, pontes de pedra e aglomerados de cristais violeta.',
      promptDetail:
        'Isometric dark fantasy underground crystal cavern with flat stone combat ledges, glowing turquoise subterranean river, towering glowing purple crystal clusters, wooden mining bridges, and warm torch sconces.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '16:9',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },
    {
      id: 'map-castelo-salao',
      name: 'Castelo: Salão do Trono Rúnico',
      category: 'map',
      description:
        'Grande salão gótico de castelo com tapete carmesim, pilares de mármore escuro, vitrais turquesa e trono dourado.',
      promptDetail:
        'Isometric dark fantasy castle throne hall battlemap with checkered dark stone floor, royal crimson carpet leading to elevated golden throne dais, tall gothic columns, glowing stained glass windows, and iron chandeliers.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '16:9',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },
    {
      id: 'map-vila-medieval',
      name: 'Vila Medieval: Praça da Taverna',
      category: 'map',
      description:
        'Praça de vila medieval à noite com calçamento de pedra, chafariz central, fachadas de enxaimel e lampiões dourados.',
      promptDetail:
        'Isometric dark fantasy medieval village cobblestone square at twilight with stone fountain, timber-framed tavern and smithy eaves framing the edges, market barrels, glowing warm lanterns, and subtle teal moonlight.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '16:9',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },
    {
      id: 'map-pantano-nevoa',
      name: 'Pântano: Charco da Névoa Turquesa',
      category: 'map',
      description:
        'Pântano sombrio com passarelas de tábuas, raízes retorcidas, águas luminescentes esmeralda e totens de ossos.',
      promptDetail:
        'Isometric dark fantasy haunted swamp marsh battlemap with muddy islands connected by weathered wooden boardwalks, glowing teal-emerald bog water, gnarled dead cypress trees, glowing purple swamp spores, and hanging lanterns.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '16:9',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },
    {
      id: 'map-campo-batalha',
      name: 'Campo de Batalha: Planície de Ferro',
      category: 'map',
      description:
        'Campo de guerra devastado com barricadas de madeira, estandartes rasgados, espadas cravadas e crateras fumegantes.',
      promptDetail:
        'Isometric dark fantasy scarred battlefield clearing with muddy stone road, wooden spiked barricades, shattered siege wagon, crimson and teal tattered war banners, glowing arcane crater fissure, and flickering camp braziers.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '16:9',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 0,
    },

    // --- 12 MONSTROS PENDENTES (completam os 15 monstros) ---
    {
      id: 'mon-goblin-saqueador',
      name: 'Goblin Saqueador',
      category: 'monster',
      description:
        'Goblin ágil com pele verde-petróleo, adaga serrilhada, elmo improvisado e bolsa de moedas roubadas.',
      promptDetail:
        'Agile dark fantasy Goblin Raider with olive-teal skin, pointed ears, tattered crimson scarf, stitched leather armor, wielding a jagged curved dagger and small buckler.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-goblin-xama',
      name: 'Goblin Xamã Arcano',
      category: 'monster',
      description:
        'Goblin conjurador com máscara de crânio, manto carmesim e cajado totêmico com chama turquesa.',
      promptDetail:
        'Dark fantasy Goblin Shaman wearing a horned bone skull mask, ragged crimson cloak, feathers and talismans, wielding a gnarled totem staff blazing with glowing turquoise arcane fire.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-orc-lanceiro',
      name: 'Orc Lanceiro da Horda',
      category: 'monster',
      description:
        'Orc de linha de frente com escudo de ferro com runas e lança longa de ponta larga.',
      promptDetail:
        'Armored Orc Lancer warrior with dark teal skin, burnished bronze shoulder guard, crimson loincloth, wielding a heavy spiked war spear and jagged iron tower shield.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-esqueleto-guerreiro',
      name: 'Esqueleto Guerreiro Rúnico',
      category: 'monster',
      description:
        'Morto-vivo de armadura antiga oxidada com brilho ciano nas órbitas, espada quebrada e escudo rúnico.',
      promptDetail:
        'Undead Skeleton Warrior in corroded teal-bronze plate armor with glowing turquoise eye sockets, tattered purple cape, wielding a notched ancient broadsword and cracked round shield.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-esqueleto-arqueiro',
      name: 'Esqueleto Arqueiro Sombrio',
      category: 'monster',
      description:
        'Arqueiro esquelético encapuzado disparando flechas imbuídas em energia espectral violeta.',
      promptDetail:
        'Undead Skeleton Archer wearing tattered deep purple hood and leather quiver, glowing violet eyes, drawing an ancient recurve bone bow nocked with a glowing purple spectral arrow.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-troll-cavernas',
      name: 'Troll das Cavernas',
      category: 'monster',
      description:
        'Bruto gigante de pele rochosa azulada, presas salientes, musgo nas costas e clava colossal de pedra.',
      promptDetail:
        'Hulking dark fantasy Cave Troll monster with stony blue-teal hide, mossy rocky shoulders, jagged tusks, tattered iron chains around wrists, wielding a massive rune-carved stone club.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 2,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-lobo-atroz',
      name: 'Lobo Atroz das Sombras',
      category: 'monster',
      description:
        'Predador colossal de pelagem negra e cinza com cicatrizes rubras, olhos âmbar e presas afiadas.',
      promptDetail:
        'Massive Dire Wolf predator in snarling leaping stance, bristling charcoal and deep teal-black fur, battle scars, glowing amber eyes, jagged ivory fangs and crimson leather war collar.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-lobo-espectral',
      name: 'Lobo Espectral Turquesa',
      category: 'monster',
      description:
        'Criatura mágica lupina feita de névoa arcana turquesa com runas douradas flutuando sobre o dorso.',
      promptDetail:
        'Ethereal Spectral Arcane Wolf creature formed from swirling glowing turquoise spirit mist and deep indigo shadows, radiant cyan eyes, golden glowing runes hovering along its mane.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-mimico-arcano',
      name: 'Mímico do Baú Rúnico',
      category: 'monster',
      description:
        'Baú de tesouro monstruoso escancarado revelando fileiras de presas, olhos roxos e língua viscosa turquesa.',
      promptDetail:
        'Monstrous dark fantasy Treasure Chest Mimic springing open with burnished gold bands, razor teeth, glowing royal purple eyes peeking from the lid, and glowing turquoise tentacle tongue.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-elemental-mares',
      name: 'Elemental das Marés Abissais',
      category: 'monster',
      description:
        'Entidade mágica de água viva turquesa, corais dourados e redemoinho arcano.',
      promptDetail:
        'Towering Abyssal Water Elemental magical creature sculpted from surging luminous turquoise sea waves, armored with jagged obsidian coral plates and glowing golden runic core.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 2,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-espectro-cripta',
      name: 'Espectro da Cripta',
      category: 'monster',
      description:
        'Aparição flutuante encapuzada em mortalha violeta empunhando foice espectral ciano.',
      promptDetail:
        'Floating Crypt Wraith ghost creature draped in tattered royal purple burial shrouds, hollow hooded cowl with glowing turquoise eyes, wielding a crescent spectral cyan scythe.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'mon-hidra-profundezas',
      name: 'Hidra das Profundezas',
      category: 'monster',
      description:
        'Monstro abissal de três cabeças serpentinas com barbatanas bioluminescentes e escamas verde-petróleo.',
      promptDetail:
        'Three-headed abyssal sea hydra monster with deep teal armored scales, glowing turquoise bioluminescent fins, fierce golden eyes, and purple venomous mist curling around its jaws.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 2,
      nativeFacing: 1,
      transparentBackground: 1,
    },

    // --- 2 DRAGÕES DISTINTOS PENDENTES (completam os 5 dragões) ---
    {
      id: 'dragon-esmeralda-pantano',
      name: 'Venomyr, Dragão Esmeralda do Pântano',
      category: 'dragon',
      description:
        'Dragão venenoso de escamas jade-petróleo, chifres retorcidos em espiral, barbatanas pantanosas e névoa ácida roxa.',
      promptDetail:
        'Colossal Swamp Venom Dragon with dark jade-teal armored scales, spiraled bone horns, ragged webbed wings dripping luminous acid purple-cyan venom mist, fierce amber eyes.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '4:3',
      width: null,
      height: null,
      recommendedSizeCells: 3,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'dragon-necrotico-ossos',
      name: 'Morthos, Dragão Esquelético Necrótico',
      category: 'dragon',
      description:
        'Dragão morto-vivo colossal de ossos antigos, costelas preenchidas por fogo espectral violeta e asas rasgadas de sombras.',
      promptDetail:
        'Colossal Undead Bone Dracolich dragon made of ancient ivory-obsidian ribs and horned skull, glowing royal purple necrotic soulfire blazing inside ribcage and jaws, tattered spectral purple-teal wing membranes.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '4:3',
      width: null,
      height: null,
      recommendedSizeCells: 3,
      nativeFacing: 1,
      transparentBackground: 1,
    },

    // --- OUTROS ITENS DE APOIO (NPCs, HERÓIS, CHEFE, PROPS) ---
    {
      id: 'char-bardo-espectral',
      name: 'Kaelen, Bardo das Runas',
      category: 'character',
      description:
        'Bardo aventureiro com capa bordô, chapéu de aba larga e alaúde encantado com notas de luz turquesa.',
      promptDetail:
        'Stylized fantasy adventurer bard with crimson asymmetrical cloak, dark teal tunic with golden trim, feathered tricorn hat, playing an ornate lute glowing with turquoise arcane musical runes.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'boss-rainha-mares',
      name: 'Vespera, Rainha das Marés Negras',
      category: 'boss',
      description:
        'Soberana abissal com coroa de corais dourados, tridente arcano gigante e manto flutuante de sombras turquesa.',
      promptDetail:
        'Legendary dark fantasy boss Queen Vespera with golden coral crown, ornate deep purple and teal sea-witch armor, towering glowing turquoise arcane trident, and swirling spectral water cloak.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 2,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'npc-mercador-reliquias',
      name: 'Vorn, Mercador de Relíquias',
      category: 'npc',
      description:
        'Mercador misterioso com mochila abarrotada de pergaminhos, poções brilhantes e lampião dourado.',
      promptDetail:
        'Charismatic fantasy relic merchant NPC wearing layered teal traveler coat, crimson scarf, overflowing leather backpack with glowing cyan potions and rolled scrolls, holding a warm golden lantern.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
    {
      id: 'prop-bau-tesouro-runico',
      name: 'Baú do Tesouro Rúnico',
      category: 'prop',
      description:
        'Baú reforçado em ferro escuro e ouro transbordando moedas, gemas violeta e luz arcana.',
      promptDetail:
        'Isometric dark fantasy treasure chest reinforced with burnished gold bands and teal steel, slightly cracked open revealing glowing cyan and purple gemstones and gold coins.',
      status: 'pending',
      generatedByAi: 0,
      aiModel: null,
      fileUrl: null,
      aspectRatio: '1:1',
      width: null,
      height: null,
      recommendedSizeCells: 1,
      nativeFacing: 1,
      transparentBackground: 1,
    },
  ];

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO grimoire_library_assets (
      id, name, category, description, prompt_detail, art_direction,
      status, generated_by_ai, ai_model, file_url, aspect_ratio,
      width, height, recommended_size_cells, native_facing,
      transparent_background, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Promove itens recém-gerados em disco caso já existissem como 'pending' no banco persistente
  const promoteCompletedStmt = db.prepare(`
    UPDATE grimoire_library_assets
    SET name = ?,
        description = ?,
        prompt_detail = ?,
        status = 'completed',
        generated_by_ai = 1,
        ai_model = ?,
        file_url = ?,
        width = ?,
        height = ?,
        recommended_size_cells = ?,
        updated_at = ?
    WHERE id = ? AND (status != 'completed' OR file_url IS NULL OR file_url != ?)
  `);

  const seedTx = db.transaction(() => {
    for (const s of seeds) {
      insertStmt.run(
        s.id,
        s.name,
        s.category,
        s.description,
        s.promptDetail,
        ART_DIRECTION_ID,
        s.status,
        s.generatedByAi,
        s.aiModel,
        s.fileUrl,
        s.aspectRatio,
        s.width,
        s.height,
        s.recommendedSizeCells,
        s.nativeFacing,
        s.transparentBackground,
        now,
        now
      );

      if (s.status === 'completed' && s.fileUrl) {
        promoteCompletedStmt.run(
          s.name,
          s.description,
          s.promptDetail,
          s.aiModel,
          s.fileUrl,
          s.width,
          s.height,
          s.recommendedSizeCells,
          now,
          s.id,
          s.fileUrl
        );
      }
    }
  });

  seedTx();
}

export function listLibraryAssets(): GrimoireLibraryAsset[] {
  ensureLibrarySeeded();
  const rows = db
    .prepare(
      `SELECT * FROM grimoire_library_assets
       ORDER BY CASE WHEN status = 'completed' THEN 0 ELSE 1 END,
                CASE category
                  WHEN 'map' THEN 1
                  WHEN 'character' THEN 2
                  WHEN 'monster' THEN 3
                  WHEN 'dragon' THEN 4
                  WHEN 'boss' THEN 5
                  WHEN 'npc' THEN 6
                  ELSE 7
                END,
                updated_at DESC`
    )
    .all() as LibraryAssetRow[];

  return rows.map(mapAssetRow);
}

export function getLibraryAssetById(assetId: string): GrimoireLibraryAsset | null {
  ensureLibrarySeeded();
  const row = db
    .prepare(`SELECT * FROM grimoire_library_assets WHERE id = ?`)
    .get(assetId) as LibraryAssetRow | undefined;
  return row ? mapAssetRow(row) : null;
}

export function createLibraryAssetBlueprint(input: {
  name: string;
  category: GrimoireAssetCategory;
  description: string;
  promptDetail?: string;
  recommendedSizeCells?: number;
}): GrimoireLibraryAsset {
  ensureLibrarySeeded();

  const name = input.name.trim().slice(0, 80);
  if (name.length < 2) {
    throw new Error('Informe um nome entre 2 e 80 caracteres para o recurso.');
  }
  if (!VALID_CATEGORIES.includes(input.category)) {
    throw new Error('Categoria de recurso inválida.');
  }

  const description = input.description.trim().slice(0, 400);
  const promptDetail = (input.promptDetail?.trim() || description).slice(0, 800);
  const sizeCells = Number.isFinite(Number(input.recommendedSizeCells))
    ? Math.max(1, Math.min(3, Math.round(Number(input.recommendedSizeCells))))
    : getDefaultSizeCellsForCategory(input.category);

  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  const id = `${input.category}-${slug || 'asset'}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const aspectRatio = getDefaultAspectForCategory(input.category);
  const transparentBackground = input.category === 'map' ? 0 : 1;

  db.prepare(
    `INSERT INTO grimoire_library_assets (
      id, name, category, description, prompt_detail, art_direction,
      status, generated_by_ai, ai_model, file_url, aspect_ratio,
      width, height, recommended_size_cells, native_facing,
      transparent_background, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, NULL, NULL, ?, NULL, NULL, ?, 1, ?, ?, ?)`
  ).run(
    id,
    name,
    input.category,
    description,
    promptDetail,
    ART_DIRECTION_ID,
    aspectRatio,
    sizeCells,
    transparentBackground,
    now,
    now
  );

  return getLibraryAssetById(id)!;
}

export function deleteLibraryAsset(assetId: string): void {
  ensureLibrarySeeded();
  if (PROTECTED_CORE_ASSET_IDS.has(assetId)) {
    throw new Error('Os ativos centrais da Biblioteca do Grimório não podem ser excluídos.');
  }
  const existing = getLibraryAssetById(assetId);
  if (!existing) {
    throw new Error('Recurso não encontrado na biblioteca.');
  }

  if (existing.fileUrl && existing.fileUrl.startsWith('/library-assets/')) {
    try {
      const targetPath = resolveSafeLibraryFilePath(path.basename(existing.fileUrl));
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
    } catch {
      // Ignora erro de remoção de arquivo ausente
    }
  }

  db.prepare(`DELETE FROM grimoire_library_assets WHERE id = ?`).run(assetId);
}

/**
 * Remove fundo verde chroma-key (#00FF00) de miniaturas/criaturas/objetos gerados pela IA
 * preservando magias turquesa/ciano (onde o canal azul é alto) e recorta a silhueta em PNG RGBA.
 */
function postProcessTransparentPng(
  rawBuffer: Buffer,
  destPngPath: string,
  maxEdgePx: number
): { width: number; height: number } {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grimorio-ai-'));
  const rawInputPath = path.join(tmpDir, 'input.img');
  const rgbaPath = path.join(tmpDir, 'pixels.rgba');
  const cleanRgbaPath = path.join(tmpDir, 'clean.rgba');

  try {
    fs.writeFileSync(rawInputPath, rawBuffer);

    // 1. Lê dimensões originais com ImageMagick identify (execFileSync sem shell)
    const dimText = execFileSync('identify', ['-format', '%w %h', rawInputPath], {
      encoding: 'utf8',
    }).trim();
    const [origW, origH] = dimText.split(/\s+/).map(Number);
    if (!Number.isFinite(origW) || !Number.isFinite(origH) || origW <= 0 || origH <= 0) {
      throw new Error('Não foi possível ler as dimensões da imagem gerada.');
    }

    // 2. Converte para buffer RGBA 8-bit
    execFileSync('convert', [rawInputPath, '-alpha', 'on', '-depth', '8', `rgba:${rgbaPath}`]);
    const pixels = fs.readFileSync(rgbaPath);

    // 3. Chroma-key verde com proteção de brilho ciano/turquesa (g - max(r, b))
    const hardKey = 68;
    const softKey = 24;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const maxRB = r > b ? r : b;
      const gDom = g - maxRB;

      if (gDom > hardKey) {
        pixels[i + 3] = 0;
      } else if (gDom > softKey) {
        const t = (gDom - softKey) / (hardKey - softKey);
        pixels[i + 3] = Math.round(pixels[i + 3] * (1 - t));
        pixels[i + 1] = Math.min(g, maxRB + 6);
      } else if (gDom > 14 && pixels[i + 3] < 245) {
        pixels[i + 1] = Math.min(g, maxRB + 8);
      }
    }

    fs.writeFileSync(cleanRgbaPath, pixels);

    // 4. Reempacota em PNG recortado com margem suave e redimensionamento proporcional
    execFileSync('convert', [
      '-size',
      `${origW}x${origH}`,
      '-depth',
      '8',
      `rgba:${cleanRgbaPath}`,
      '-trim',
      '+repage',
      '-bordercolor',
      'none',
      '-border',
      '12',
      '-resize',
      `${maxEdgePx}x${maxEdgePx}>`,
      `PNG32:${destPngPath}`,
    ]);

    const finalDimText = execFileSync('identify', ['-format', '%w %h', destPngPath], {
      encoding: 'utf8',
    }).trim();
    const [finalW, finalH] = finalDimText.split(/\s+/).map(Number);

    return {
      width: Number.isFinite(finalW) ? finalW : origW,
      height: Number.isFinite(finalH) ? finalH : origH,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Otimiza um mapa isométrico individual em JPEG de alta qualidade e retorna suas dimensões reais.
 */
function postProcessMapImage(
  rawBuffer: Buffer,
  destJpgPath: string
): { width: number; height: number } {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grimorio-map-'));
  const rawInputPath = path.join(tmpDir, 'input.img');

  try {
    fs.writeFileSync(rawInputPath, rawBuffer);
    execFileSync('convert', [
      rawInputPath,
      '-resize',
      '1600x900>',
      '-quality',
      '90',
      destJpgPath,
    ]);
    const finalDimText = execFileSync('identify', ['-format', '%w %h', destJpgPath], {
      encoding: 'utf8',
    }).trim();
    const [finalW, finalH] = finalDimText.split(/\s+/).map(Number);
    return {
      width: Number.isFinite(finalW) ? finalW : 1376,
      height: Number.isFinite(finalH) ? finalH : 768,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function formatAiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('api_key') || lower.includes('api key') || lower.includes('401') || lower.includes('403')) {
    return 'Chave GEMINI_API_KEY ausente ou sem permissão para geração de imagens. Configure uma chave válida em Settings > Secrets para gerar novos recursos com Nano Banana.';
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('billing')) {
    return 'Limite de cota ou faturamento da API de geração de imagens atingido. Verifique o faturamento da sua chave GEMINI_API_KEY em Settings > Secrets.';
  }
  if (lower.includes('safety') || lower.includes('blocked')) {
    return 'A imagem foi bloqueada pelo filtro de segurança do modelo. Ajuste a descrição do recurso e tente novamente.';
  }
  return `Falha na geração visual por IA: ${raw.slice(0, 220)}`;
}

/**
 * Gera UM ativo individual usando Google AI Studio (Nano Banana) via @google/genai,
 * aplica pós-processamento individual (transparência para miniaturas/objetos ou 16:9 para mapas),
 * salva de forma persistente em /public/library-assets/ e atualiza o SQLite.
 */
export async function generateSingleLibraryAsset(
  assetId: string,
  requestedModel?: GrimoireAiModelId
): Promise<GrimoireLibraryAsset> {
  const asset = getLibraryAssetById(assetId);
  if (!asset) {
    throw new Error('Recurso não encontrado na Biblioteca do Grimório.');
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Chave GEMINI_API_KEY não configurada no servidor. Adicione sua chave em Settings > Secrets para gerar novos ativos com o modelo Nano Banana.'
    );
  }

  const allowedModels: GrimoireAiModelId[] = [
    'gemini-3.1-flash-lite-image',
    'gemini-nano-banana-2.1',
  ];
  const model: GrimoireAiModelId =
    requestedModel && allowedModels.includes(requestedModel)
      ? requestedModel
      : 'gemini-3.1-flash-lite-image';

  const prompt = buildMarkOfTheDeepPrompt(asset);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  let imageBase64: string | null = null;
  try {
    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [{ text: prompt }],
      },
      config: {
        imageConfig: {
          aspectRatio: asset.aspectRatio as '1:1' | '4:3' | '16:9',
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        imageBase64 = part.inlineData.data;
        break;
      }
    }
  } catch (err) {
    throw new Error(formatAiErrorMessage(err));
  }

  if (!imageBase64) {
    throw new Error(
      'O modelo de IA não retornou dados de imagem para este recurso. Tente novamente ou ajuste a descrição.'
    );
  }

  const rawBuffer = Buffer.from(imageBase64, 'base64');
  const isMap = asset.category === 'map';
  const ext = isMap ? 'jpg' : 'png';
  const safeFileName = `${asset.id}.${ext}`;
  const destPath = resolveSafeLibraryFilePath(safeFileName);

  let dims: { width: number; height: number };
  if (isMap) {
    dims = postProcessMapImage(rawBuffer, destPath);
  } else {
    const maxEdge =
      asset.category === 'dragon' ? 680 : asset.category === 'boss' ? 580 : 520;
    dims = postProcessTransparentPng(rawBuffer, destPath, maxEdge);
  }

  const now = new Date().toISOString();
  const publicUrl = `/library-assets/${safeFileName}`;

  db.prepare(
    `UPDATE grimoire_library_assets
     SET status = 'completed',
         generated_by_ai = 1,
         ai_model = ?,
         file_url = ?,
         width = ?,
         height = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(model, publicUrl, dims.width, dims.height, now, asset.id);

  return getLibraryAssetById(asset.id)!;
}
