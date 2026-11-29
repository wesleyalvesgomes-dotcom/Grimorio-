/**
 * Camada de armazenamento Cloudflare R2 (binding ASSETS_BUCKET) para:
 * - Mapas gerados por IA
 * - Miniaturas e retratos
 * - Monstros, dragões, chefes, NPCs e objetos de cenário
 *
 * Valida estritamente chaves, MIME types e tamanho máximo para prevenir
 * path traversal e uploads maliciosos.
 */

import type { GrimoireAssetCategory } from '../src/shared/types';
import type { R2Bucket } from './types';

export const MAX_R2_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const VALID_PREFIXES = new Set([
  'maps',
  'characters',
  'portraits',
  'monsters',
  'dragons',
  'bosses',
  'npcs',
  'props',
]);

export function categoryToR2Folder(category: GrimoireAssetCategory | 'portrait'): string {
  switch (category) {
    case 'map':
      return 'maps';
    case 'character':
      return 'characters';
    case 'portrait':
      return 'portraits';
    case 'monster':
      return 'monsters';
    case 'dragon':
      return 'dragons';
    case 'boss':
      return 'bosses';
    case 'npc':
      return 'npcs';
    case 'prop':
      return 'props';
  }
}

export function isSafeR2Key(key: string): boolean {
  if (!key || key.length > 200) return false;
  if (key.includes('..') || key.startsWith('/') || key.includes('\\')) return false;
  const segments = key.split('/');
  if (segments.length !== 2) return false;
  const [folder, fileName] = segments;
  if (!VALID_PREFIXES.has(folder)) return false;
  return /^[a-z0-9._-]+\.(png|jpe?g|webp)$/i.test(fileName);
}

export function buildR2PublicUrl(r2Key: string): string {
  return `/r2-assets/${r2Key}`;
}

export function parseDataUrlImage(dataUrl: string): {
  bytes: Uint8Array;
  mimeType: string;
  extension: string;
} {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Formato de imagem inválido. Utilize PNG, JPEG ou WebP em base64.');
  }
  const mimeType = match[1];
  const base64 = match[2];
  const extension = ALLOWED_MIME_TO_EXT[mimeType];
  if (!extension) {
    throw new Error('Tipo MIME de imagem não permitido.');
  }

  const binary = atob(base64);
  if (binary.length === 0 || binary.length > MAX_R2_IMAGE_BYTES) {
    throw new Error('Tamanho de imagem inválido (máximo permitido: 5 MB).');
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, mimeType, extension };
}

export async function putImageInR2(
  bucket: R2Bucket,
  params: {
    folder: string;
    fileId: string;
    bytes: Uint8Array;
    mimeType: string;
    customMetadata?: Record<string, string>;
  }
): Promise<{ r2Key: string; fileUrl: string }> {
  const ext = ALLOWED_MIME_TO_EXT[params.mimeType];
  if (!ext) {
    throw new Error('Tipo MIME não suportado para armazenamento no R2.');
  }
  if (params.bytes.byteLength === 0 || params.bytes.byteLength > MAX_R2_IMAGE_BYTES) {
    throw new Error('Imagem excede o limite de 5 MB.');
  }

  const safeId = params.fileId.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 72);
  const r2Key = `${params.folder}/${safeId}.${ext}`;
  if (!isSafeR2Key(r2Key)) {
    throw new Error('Chave de objeto R2 inválida.');
  }

  await bucket.put(r2Key, params.bytes, {
    httpMetadata: {
      contentType: params.mimeType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
    customMetadata: params.customMetadata,
  });

  return {
    r2Key,
    fileUrl: buildR2PublicUrl(r2Key),
  };
}

export async function serveR2Asset(bucket: R2Bucket, rawKey: string): Promise<Response> {
  let key: string;
  try {
    key = decodeURIComponent(rawKey).replace(/^\/+/, '');
  } catch {
    return new Response('Chave inválida.', { status: 400 });
  }

  if (!isSafeR2Key(key)) {
    return new Response('Ativo não autorizado.', { status: 400 });
  }

  const object = await bucket.get(key);
  if (!object) {
    return new Response('Ativo não encontrado no armazenamento R2.', { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  headers.set('X-Content-Type-Options', 'nosniff');
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  }

  return new Response(object.body, { status: 200, headers });
}
