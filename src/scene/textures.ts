/**
 * Geradores 100% procedurais de texturas PBR (CanvasTexture) para o
 * tabuleiro isométrico 3D do Grimório VTT.
 *
 * Sem dependências de arquivos externos (zero 404). Todas as texturas de cor
 * utilizam SRGBColorSpace e anisotropia configurável para nitidez em ângulos rasos.
 */

import * as THREE from 'three';

export interface DungeonTextureSet {
  floorFlagstone: THREE.CanvasTexture;
  wallBrick: THREE.CanvasTexture;
  waterCanal: THREE.CanvasTexture;
  arcaneCircle: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  bannerCloth: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lajes de pedra azul-ardósia com juntas escuras, desgaste de borda e variação tonal.
 */
function createFloorFlagstoneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size);

  // Argamassa profunda
  ctx.fillStyle = '#151B2B';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  const shades = ['#2B374E', '#31405A', '#283349', '#344460', '#2D3A52', '#384A66'];

  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const x = col * step + 4;
      const y = row * step + 4;
      const w = step - 8;
      const h = step - 8;
      const shade = shades[(row * 5 + col * 3) % shades.length];

      ctx.fillStyle = shade;
      ctx.fillRect(x, y, w, h);

      // Chanfro superior iluminado
      ctx.fillStyle = 'rgba(155, 195, 240, 0.14)';
      ctx.fillRect(x, y, w, 5);
      ctx.fillRect(x, y, 5, h);

      // Sombra inferior do chanfro
      ctx.fillStyle = 'rgba(8, 11, 20, 0.42)';
      ctx.fillRect(x, y + h - 5, w, 5);
      ctx.fillRect(x + w - 5, y, 5, h);

      // Granulação sutil da pedra
      for (let i = 0; i < 24; i++) {
        const px = x + ((row * 37 + col * 53 + i * 29) % Math.max(1, w - 4));
        const py = y + ((row * 61 + col * 19 + i * 43) % Math.max(1, h - 4));
        ctx.fillStyle = i % 2 === 0 ? 'rgba(200, 225, 255, 0.05)' : 'rgba(6, 9, 16, 0.12)';
        ctx.fillRect(px, py, 4, 3);
      }
    }
  }

  return finalizeTexture(canvas, maxAnisotropy, 6, 4, true);
}

/**
 * Blocos de alvenaria medieval azul-acinzentada para paredes da masmorra.
 */
function createWallBrickTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);

  ctx.fillStyle = '#121726';
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const palette = ['#2F3C56', '#384866', '#28334B', '#3D4F70'];

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : colW / 2;
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset + 3;
      const by = r * rowH + 3;
      const bw = colW - 6;
      const bh = rowH - 6;
      ctx.fillStyle = palette[(r * 3 + c + 8) % palette.length];
      ctx.fillRect(bx, by, bw, bh);

      ctx.fillStyle = 'rgba(180, 210, 245, 0.14)';
      ctx.fillRect(bx, by, bw, 4);
      ctx.fillStyle = 'rgba(5, 8, 16, 0.38)';
      ctx.fillRect(bx, by + bh - 4, bw, 4);
    }
  }

  return finalizeTexture(canvas, maxAnisotropy, 2, 1, true);
}

/**
 * Canal de água turquesa bioluminescente sob a ponte da masmorra.
 */
function createWaterCanalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#0B6E8C');
  grad.addColorStop(0.5, '#19B5D8');
  grad.addColorStop(1, '#0A5572');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(165, 248, 255, 0.35)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    const y = (i / 14) * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(size * 0.3, y - 10, size * 0.7, y + 10, size, y);
    ctx.stroke();
  }

  return finalizeTexture(canvas, maxAnisotropy, 2, 4, true);
}

/**
 * Círculo rúnico arcano luminoso no canto da câmara (referência visual).
 */
function createArcaneCircleTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, 235);
  glow.addColorStop(0, 'rgba(168, 85, 247, 0.42)');
  glow.addColorStop(0.65, 'rgba(124, 58, 237, 0.28)');
  glow.addColorStop(1, 'rgba(124, 58, 237, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#C084FC';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 210, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 170, 0, Math.PI * 2);
  ctx.stroke();

  // Estrela de 6 pontas arcana
  ctx.strokeStyle = '#E879F9';
  ctx.lineWidth = 4;
  for (let t = 0; t < 2; t++) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + (t * Math.PI) / 3 - Math.PI / 2;
      const px = cx + Math.cos(a) * 164;
      const py = cy + Math.sin(a) * 164;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Glifos ao redor do anel
  ctx.fillStyle = '#F5D0FE';
  ctx.font = '700 22px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const glyphs = ['ᛟ', 'ᚨ', 'ᚱ', 'ᚦ', 'ᛉ', 'ᛊ', 'ᛏ', 'ᛗ', 'ᛚ', 'ᛜ', 'ᛞ', 'ᛇ'];
  for (let i = 0; i < glyphs.length; i++) {
    const a = (i / glyphs.length) * Math.PI * 2;
    ctx.fillText(glyphs[i], cx + Math.cos(a) * 190, cy + Math.sin(a) * 190);
  }

  return finalizeTexture(canvas, maxAnisotropy, 1, 1, true);
}

/**
 * Sombra de contato radial em dois estágios (oclusão ambiental próxima + penumbra suave)
 * sob as bases circulares das miniaturas 3D para ancoragem realista no piso.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 6, half, half, half);
  grad.addColorStop(0, 'rgba(3, 2, 7, 0.94)');
  grad.addColorStop(0.38, 'rgba(3, 2, 7, 0.88)');
  grad.addColorStop(0.54, 'rgba(4, 3, 9, 0.56)');
  grad.addColorStop(0.74, 'rgba(4, 3, 9, 0.22)');
  grad.addColorStop(0.9, 'rgba(4, 3, 9, 0.06)');
  grad.addColorStop(1, 'rgba(4, 3, 9, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export interface MapSurfaceDetailMaps {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Deriva mapas lineares sutis de relevo (bump) e rugosidade (roughness) diretamente
 * a partir da imagem original do cenário, preservando integralmente a arte enquanto
 * realça juntas de pedra, paredes, baús e reflexos das tochas.
 */
export function createMapSurfaceDetailMaps(
  image: CanvasImageSource | undefined,
  maxAnisotropy: number
): MapSurfaceDetailMaps | null {
  if (!image) return null;

  const rawW =
    'naturalWidth' in image && typeof image.naturalWidth === 'number' && image.naturalWidth > 0
      ? image.naturalWidth
      : 'width' in image && typeof image.width === 'number'
        ? image.width
        : 0;
  const rawH =
    'naturalHeight' in image && typeof image.naturalHeight === 'number' && image.naturalHeight > 0
      ? image.naturalHeight
      : 'height' in image && typeof image.height === 'number'
        ? image.height
        : 0;

  if (rawW < 16 || rawH < 16) return null;

  const scale = Math.min(1, 1024 / Math.max(rawW, rawH));
  const w = Math.max(32, Math.round(rawW * scale));
  const h = Math.max(32, Math.round(rawH * scale));

  try {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = w;
    srcCanvas.height = h;
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) return null;
    srcCtx.drawImage(image, 0, 0, w, h);
    const srcData = srcCtx.getImageData(0, 0, w, h).data;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w;
    bumpCanvas.height = h;
    const bumpCtx = bumpCanvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = w;
    roughCanvas.height = h;
    const roughCtx = roughCanvas.getContext('2d');

    if (!bumpCtx || !roughCtx) return null;

    const bumpImg = bumpCtx.createImageData(w, h);
    const roughImg = roughCtx.createImageData(w, h);
    const bOut = bumpImg.data;
    const rOut = roughImg.data;

    for (let i = 0; i < srcData.length; i += 4) {
      const r = srcData[i];
      const g = srcData[i + 1];
      const b = srcData[i + 2];
      // Luminância perceptiva normalizada (0..1)
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      // Saturação aproximada para destacar água/metais/runas com leve brilho especular
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = (maxC - minC) / 255;

      // Relevo: fendas escuras afundam, bordas iluminadas de pedras e objetos se elevam
      const heightVal = Math.max(0, Math.min(255, Math.round(Math.pow(lum, 0.82) * 255)));
      bOut[i] = heightVal;
      bOut[i + 1] = heightVal;
      bOut[i + 2] = heightVal;
      bOut[i + 3] = 255;

      // Rugosidade: fendas foscas (~0.96), pedras polidas/água/baús mais responsivos à luz (~0.56..0.78)
      const smoothFactor = Math.min(1, lum * 0.62 + chroma * 0.48);
      const roughNorm = 0.96 - smoothFactor * 0.36;
      const roughVal = Math.max(125, Math.min(250, Math.round(roughNorm * 255)));
      rOut[i] = roughVal;
      rOut[i + 1] = roughVal;
      rOut[i + 2] = roughVal;
      rOut[i + 3] = 255;
    }

    bumpCtx.putImageData(bumpImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);

    const aniso = Math.min(16, Math.max(1, maxAnisotropy));

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.colorSpace = THREE.NoColorSpace;
    bumpMap.wrapS = THREE.ClampToEdgeWrapping;
    bumpMap.wrapT = THREE.ClampToEdgeWrapping;
    bumpMap.anisotropy = aniso;
    bumpMap.needsUpdate = true;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
    roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
    roughnessMap.anisotropy = aniso;
    roughnessMap.needsUpdate = true;

    return {
      bumpMap,
      roughnessMap,
      dispose: () => {
        bumpMap.dispose();
        roughnessMap.dispose();
      },
    };
  } catch {
    return null;
  }
}

/**
 * Madeira reforçada com ferro para baús, caixas e portas da masmorra.
 */
function createWoodCrateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);

  ctx.fillStyle = '#5C3A21';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6; i++) {
    const y = i * (size / 6);
    ctx.fillStyle = i % 2 === 0 ? '#6A4426' : '#53331C';
    ctx.fillRect(0, y, size, size / 6 - 3);
  }

  // Moldura de ferro/latão
  ctx.strokeStyle = '#3B2F2A';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, size - 14, size - 14);
  ctx.strokeStyle = '#C99B3B';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  return finalizeTexture(canvas, maxAnisotropy, 1, 1, true);
}

/**
 * Estandarte carmesim com símbolo prateado pendurado nas paredes da masmorra.
 */
function createBannerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);

  ctx.fillStyle = '#7E1D2D';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#D4A84A';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  // Tridente/Brasão estilizado
  ctx.strokeStyle = '#E6D6C4';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size / 2, 48);
  ctx.lineTo(size / 2, 208);
  ctx.moveTo(size / 2 - 42, 72);
  ctx.lineTo(size / 2 - 42, 118);
  ctx.lineTo(size / 2 + 42, 118);
  ctx.lineTo(size / 2 + 42, 72);
  ctx.stroke();

  return finalizeTexture(canvas, maxAnisotropy, 1, 1, true);
}

export function createDungeonTextures(maxAnisotropy: number): DungeonTextureSet {
  const floorFlagstone = createFloorFlagstoneTexture(maxAnisotropy);
  const wallBrick = createWallBrickTexture(maxAnisotropy);
  const waterCanal = createWaterCanalTexture(maxAnisotropy);
  const arcaneCircle = createArcaneCircleTexture(maxAnisotropy);
  const contactShadow = createContactShadowTexture();
  const woodCrate = createWoodCrateTexture(maxAnisotropy);
  const bannerCloth = createBannerTexture(maxAnisotropy);

  return {
    floorFlagstone,
    wallBrick,
    waterCanal,
    arcaneCircle,
    contactShadow,
    woodCrate,
    bannerCloth,
    dispose: () => {
      floorFlagstone.dispose();
      wallBrick.dispose();
      waterCanal.dispose();
      arcaneCircle.dispose();
      contactShadow.dispose();
      woodCrate.dispose();
      bannerCloth.dispose();
    },
  };
}
