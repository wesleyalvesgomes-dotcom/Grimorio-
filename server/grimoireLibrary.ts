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
import {
  categoryToStaticFolder,
  GRIMOIRE_STATIC_LIBRARY_SEEDS,
  PROTECTED_CORE_ASSET_IDS,
  STATIC_ASSET_FOLDERS,
} from '../src/shared/grimoireStaticCatalog.ts';
import type {
  GrimoireAiModelId,
  GrimoireAssetCategory,
  GrimoireAssetStatus,
  GrimoireLibraryAsset,
} from '../src/shared/types.ts';

export const LIBRARY_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'library-assets');
const ALLOWED_SUBFOLDERS = new Set<string>(STATIC_ASSET_FOLDERS);
if (!fs.existsSync(LIBRARY_ASSETS_DIR)) {
  fs.mkdirSync(LIBRARY_ASSETS_DIR, { recursive: true });
}
for (const folder of STATIC_ASSET_FOLDERS) {
  const dir = path.join(LIBRARY_ASSETS_DIR, folder);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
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
      try {
        const relativePath = effectiveFileUrl.slice('/library-assets/'.length);
        const fullPath = resolveSafeLibraryFilePath(relativePath);
        if (!fs.existsSync(fullPath)) {
          effectiveStatus = 'pending';
          effectiveFileUrl = null;
        }
      } catch {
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
 * dentro de /public/library-assets/ (ou suas subpastas de categoria autorizadas),
 * prevenindo path traversal.
 */
export function resolveSafeLibraryFilePath(relativePath: string): string {
  const normalized = relativePath
    .replace(/^\/library-assets\//, '')
    .replace(/^\/+/, '')
    .replace(/\?.*$/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\\')) {
    throw new Error('Caminho de recurso inválido.');
  }

  const segments = normalized.split('/');
  let resolved: string;
  if (segments.length === 1) {
    const fileName = segments[0];
    if (!/^[a-z0-9._-]+$/i.test(fileName)) {
      throw new Error('Nome de arquivo de recurso inválido.');
    }
    resolved = path.resolve(LIBRARY_ASSETS_DIR, fileName);
  } else if (segments.length === 2) {
    const [folder, fileName] = segments;
    if (!ALLOWED_SUBFOLDERS.has(folder) || !/^[a-z0-9._-]+$/i.test(fileName)) {
      throw new Error('Subpasta ou nome de arquivo de recurso inválido.');
    }
    resolved = path.resolve(LIBRARY_ASSETS_DIR, folder, fileName);
  } else {
    throw new Error('Profundidade de caminho não autorizada na biblioteca.');
  }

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
  const seeds = GRIMOIRE_STATIC_LIBRARY_SEEDS;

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
      const targetPath = resolveSafeLibraryFilePath(existing.fileUrl.slice('/library-assets/'.length));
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
  const folder = categoryToStaticFolder(asset.category);
  const safeFileName = `${asset.id}.${ext}`;
  const relativeFilePath = `${folder}/${safeFileName}`;
  const destPath = resolveSafeLibraryFilePath(relativeFilePath);

  let dims: { width: number; height: number };
  if (isMap) {
    dims = postProcessMapImage(rawBuffer, destPath);
  } else {
    const maxEdge =
      asset.category === 'dragon' ? 680 : asset.category === 'boss' ? 580 : 520;
    dims = postProcessTransparentPng(rawBuffer, destPath, maxEdge);
  }

  const now = new Date().toISOString();
  const publicUrl = `/library-assets/${relativeFilePath}`;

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
