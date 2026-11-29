/**
 * Integração server-side com a API Gemini (@google/genai) no Cloudflare Worker.
 *
 * A variável secreta GEMINI_API_KEY é lida exclusivamente de `env.GEMINI_API_KEY`
 * no backend e NUNCA é exposta ao navegador.
 *
 * Não depende de Cloudflare R2 ou serviços pagos adicionais: ativos estáticos
 * vivem em `/public/library-assets/{categoria}/` (servidos por `env.ASSETS`) e
 * novos ativos gerados sob demanda podem ser gravados como Data URL validada no D1.
 */

import { GoogleGenAI } from '@google/genai';
import type {
  GrimoireAiModelId,
  GrimoireAssetCategory,
  GrimoireLibraryAsset,
} from '../src/shared/types';
import type { WorkerEnv } from './types';

export const ART_DIRECTION_ID = 'mark-of-the-deep';

/** Limite seguro para armazenamento inline em uma coluna TEXT do Cloudflare D1 (~900 KB) */
export const MAX_D1_INLINE_DATA_URL_CHARS = 920_000;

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

export function isGeminiConfigured(env: WorkerEnv): boolean {
  const key = env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length >= 20 && key !== 'MY_GEMINI_API_KEY');
}

export function validateInlineImageDataUrl(
  rawDataUrl: string,
  maxChars = MAX_D1_INLINE_DATA_URL_CHARS
): { dataUrl: string; mimeType: string } {
  const trimmed = rawDataUrl.trim();
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
  if (!match) {
    throw new Error('Formato de imagem inválido. Utilize PNG, JPEG ou WebP em base64.');
  }
  if (trimmed.length > maxChars) {
    throw new Error(
      'Imagem muito grande para persistência inline no D1. Reduza a resolução ou inclua o arquivo na pasta estática public/library-assets/.'
    );
  }
  return {
    dataUrl: trimmed,
    mimeType: match[1],
  };
}

function createGeminiClient(env: WorkerEnv): GoogleGenAI {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY não configurada no Cloudflare Worker. Cadastre o segredo com "npx wrangler secret put GEMINI_API_KEY".'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildMarkOfTheDeepPrompt(asset: {
  name: string;
  category: GrimoireAssetCategory;
  description: string;
  promptDetail: string;
}): string {
  const styleCore =
    'Stylized 3D dark-fantasy game art inspired by Mark of the Deep: crisp cel-shaded painterly shading, expressive silhouettes, rich teal/turquoise, deep purple, crimson, and burnished gold palette, dramatic atmospheric rim lighting, no text, no watermark, no UI.';

  if (asset.category === 'map') {
    return `${styleCore} Clean top-down / high-angle isometric tactical RPG battlemap scene: ${asset.name}. ${asset.description} ${asset.promptDetail}. Walkable clear tactical combat area, zero characters or tokens on the map, full-bleed detailed illustrated environment.`;
  }

  return `${styleCore} Single standalone tabletop RPG miniature figurine on a circular dark stone miniature base: ${asset.name} (${asset.category}). ${asset.description} ${asset.promptDetail}. Full-body heroic three-quarter combat pose facing right, centered on a clean solid dark chroma backdrop for easy isolation, single subject only.`;
}

/**
 * Gera uma imagem individual via Gemini no servidor (usando GEMINI_API_KEY) e
 * atualiza o registro no D1 sem depender de Cloudflare R2.
 */
export async function generateLibraryAssetWithGemini(
  env: WorkerEnv,
  asset: GrimoireLibraryAsset,
  requestedModel?: GrimoireAiModelId
): Promise<GrimoireLibraryAsset> {
  const model: GrimoireAiModelId =
    requestedModel === 'gemini-nano-banana-2.1'
      ? 'gemini-nano-banana-2.1'
      : 'gemini-3.1-flash-lite-image';

  const ai = createGeminiClient(env);
  const prompt = buildMarkOfTheDeepPrompt(asset);

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseModalities: ['IMAGE'],
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const imagePart = parts.find(
    (p) => p.inlineData?.data && p.inlineData?.mimeType?.startsWith('image/')
  );

  if (!imagePart?.inlineData?.data) {
    throw new Error('O modelo Gemini não retornou uma imagem válida para este ativo.');
  }

  const mimeType =
    imagePart.inlineData.mimeType === 'image/jpeg'
      ? 'image/jpeg'
      : imagePart.inlineData.mimeType === 'image/webp'
        ? 'image/webp'
        : 'image/png';

  const cleanBase64 = imagePart.inlineData.data.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    throw new Error('Payload de imagem inválido retornado pelo modelo Gemini.');
  }

  const dataUrl = `data:${mimeType};base64,${cleanBase64}`;
  const now = new Date().toISOString();

  // Persiste no D1 se couber no limite seguro de coluna; caso contrário, retorna
  // a imagem gerada na resposta para uso imediato na sessão sem exigir R2.
  if (dataUrl.length <= MAX_D1_INLINE_DATA_URL_CHARS) {
    await env.DB.prepare(
      `UPDATE grimoire_library_assets
       SET status = 'completed',
           generated_by_ai = 1,
           ai_model = ?,
           file_url = ?,
           updated_at = ?
       WHERE id = ?`
    )
      .bind(model, dataUrl, now, asset.id)
      .run();
  }

  return {
    ...asset,
    status: 'completed',
    generatedByAi: true,
    aiModel: model,
    fileUrl: dataUrl,
    updatedAt: now,
  };
}

/**
 * Rota de assistência narrativa server-side (exclusiva do Mestre) usando Gemini 4 Hydrogen.
 */
export async function generateGmNarrativeAssist(
  env: WorkerEnv,
  prompt: string,
  campaignContext: string
): Promise<string> {
  const ai = createGeminiClient(env);
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Contexto da campanha:\n${campaignContext}\n\nSolicitação do Mestre:\n${prompt}`,
    config: {
      systemInstruction:
        'Você é um assistente de preparação para Mestres de RPG de mesa (D&D 5e 2024 · SRD 5.2.1) em português do Brasil. Responda de forma objetiva, evocativa e pronta para uso em mesa.',
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Nenhuma resposta gerada pelo modelo Gemini.');
  }
  return text;
}
