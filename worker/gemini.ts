/**
 * Integração server-side com a API Gemini (@google/genai) no Cloudflare Worker.
 *
 * A variável secreta GEMINI_API_KEY é lida exclusivamente de `env.GEMINI_API_KEY`
 * no backend e NUNCA é exposta ao navegador.
 */

import { GoogleGenAI } from '@google/genai';
import type {
  GrimoireAiModelId,
  GrimoireAssetCategory,
  GrimoireLibraryAsset,
} from '../src/shared/types';
import { categoryToR2Folder, putImageInR2 } from './storage';
import type { WorkerEnv } from './types';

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

export function isGeminiConfigured(env: WorkerEnv): boolean {
  const key = env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length >= 20 && key !== 'MY_GEMINI_API_KEY');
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

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Gera uma imagem individual via Gemini no servidor, salva no Cloudflare R2
 * (`ASSETS_BUCKET`) e atualiza o registro correspondente no D1.
 */
export async function generateLibraryAssetToR2(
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

  const bytes = decodeBase64ToBytes(imagePart.inlineData.data);
  const folder = categoryToR2Folder(asset.category);

  const stored = await putImageInR2(env.ASSETS_BUCKET, {
    folder,
    fileId: `${asset.id}-${Date.now()}`,
    bytes,
    mimeType,
    customMetadata: {
      assetId: asset.id,
      category: asset.category,
      artDirection: ART_DIRECTION_ID,
      model,
    },
  });

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE grimoire_library_assets
     SET status = 'completed',
         generated_by_ai = 1,
         ai_model = ?,
         r2_key = ?,
         file_url = ?,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(model, stored.r2Key, stored.fileUrl, now, asset.id)
    .run();

  return {
    ...asset,
    status: 'completed',
    generatedByAi: true,
    aiModel: model,
    fileUrl: stored.fileUrl,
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
