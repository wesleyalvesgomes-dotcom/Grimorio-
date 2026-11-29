/**
 * Construtor 3D de dados poliédricos reais de RPG (D4, D6, D8, D10, D12, D20)
 * em Three.js, com geometria correspondente, texturas numeradas gravadas em ouro
 * sobre ametista escura e vetores normais por face para alinhamento exato do
 * resultado oficial na face superior ao final da animação física.
 */

import * as THREE from 'three';
import type { DieType } from '../shared/types';

export interface PolyhedralDieBuild {
  mesh: THREE.Group;
  /** Mapeia o valor da face (1..N) para o vetor normal local (unitário) dessa face */
  faceNormals: Record<number, THREE.Vector3>;
  dispose: () => void;
}

const FACE_COUNT: Record<DieType, number> = {
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10,
  d12: 12,
  d20: 20,
};

/**
 * Cria textura PBR de face numerada (ametista escura facetada + borda rúnica + número dourado).
 */
function createFaceTexture(
  value: number,
  shape: 'triangle' | 'square' | 'pentagon' | 'kite',
  isCrit: boolean
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Fundo ametista escuro radial
  const grad = ctx.createRadialGradient(size * 0.45, size * 0.42, 14, size * 0.5, size * 0.5, size * 0.65);
  if (isCrit) {
    grad.addColorStop(0, '#5B21B6');
    grad.addColorStop(0.6, '#3B1178');
    grad.addColorStop(1, '#1A0836');
  } else {
    grad.addColorStop(0, '#4C1D95');
    grad.addColorStop(0.65, '#2A1154');
    grad.addColorStop(1, '#120826');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Moldura geométrica luminosa
  ctx.strokeStyle = isCrit ? '#F5CB69' : '#A855F7';
  ctx.lineWidth = 7;
  ctx.beginPath();
  if (shape === 'square') {
    ctx.roundRect(14, 14, size - 28, size - 28, 16);
  } else if (shape === 'triangle') {
    ctx.moveTo(size * 0.5, 22);
    ctx.lineTo(size - 24, size - 28);
    ctx.lineTo(24, size - 28);
    ctx.closePath();
  } else if (shape === 'pentagon') {
    const r = size * 0.42;
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      const x = size * 0.5 + Math.cos(a) * r;
      const y = size * 0.52 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else {
    ctx.moveTo(size * 0.5, 18);
    ctx.lineTo(size * 0.84, size * 0.46);
    ctx.lineTo(size * 0.5, size - 18);
    ctx.lineTo(size * 0.16, size * 0.46);
    ctx.closePath();
  }
  ctx.stroke();

  // Brilho interno sutil
  ctx.strokeStyle = 'rgba(244, 213, 141, 0.32)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Número gravado em ouro com sombra
  const label = String(value);
  const cy = shape === 'triangle' ? size * 0.64 : size * 0.52;
  ctx.font = `700 ${label.length > 1 ? 84 : 96}px "Spectral SC", Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.fillText(label, size * 0.5 + 3, cy + 4);

  const textGrad = ctx.createLinearGradient(0, cy - 45, 0, cy + 45);
  textGrad.addColorStop(0, '#FFF4CC');
  textGrad.addColorStop(0.5, '#F4D58D');
  textGrad.addColorStop(1, '#C2983E');
  ctx.fillStyle = textGrad;
  ctx.fillText(label, size * 0.5, cy);

  // Traço diferenciador sob 6 e 9
  if (value === 6 || value === 9) {
    ctx.fillStyle = '#F4D58D';
    ctx.fillRect(size * 0.5 - 24, cy + 44, 48, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Gera geometria verdadeira de trapezoedro pentagonal (D10 — 10 faces em pipa).
 */
function createD10Geometry(radius = 1.15): {
  geometry: THREE.BufferGeometry;
  faceNormals: THREE.Vector3[];
} {
  const sides = 5;
  const hPole = radius * 1.05;
  const hRing = radius * 0.125;
  const topPole = new THREE.Vector3(0, hPole, 0);
  const botPole = new THREE.Vector3(0, -hPole, 0);

  const upperRing: THREE.Vector3[] = [];
  const lowerRing: THREE.Vector3[] = [];
  for (let i = 0; i < sides; i++) {
    const aUpper = (i * Math.PI * 2) / sides;
    const aLower = aUpper + Math.PI / sides;
    upperRing.push(new THREE.Vector3(Math.cos(aUpper) * radius, hRing, Math.sin(aUpper) * radius));
    lowerRing.push(new THREE.Vector3(Math.cos(aLower) * radius, -hRing, Math.sin(aLower) * radius));
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const faceNormals: THREE.Vector3[] = [];

  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    uva: [number, number],
    uvb: [number, number],
    uvc: [number, number]
  ) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
  };

  // 5 pipas superiores + 5 pipas inferiores = 10 faces (20 triângulos, 2 por grupo)
  const geo = new THREE.BufferGeometry();

  // Superiores (grupos 0..4)
  for (let i = 0; i < sides; i++) {
    const u0 = upperRing[i];
    const u1 = upperRing[(i + 1) % sides];
    const l0 = lowerRing[i];

    const startVertex = positions.length / 3;
    pushTri(topPole, u1, l0, [0.5, 0.94], [0.85, 0.54], [0.5, 0.08]);
    pushTri(topPole, l0, u0, [0.5, 0.94], [0.5, 0.08], [0.15, 0.54]);
    geo.addGroup(startVertex, 6, i);

    const n = new THREE.Vector3()
      .subVectors(u1, topPole)
      .cross(new THREE.Vector3().subVectors(l0, topPole))
      .normalize();
    if (n.dot(l0) < 0) n.negate();
    faceNormals.push(n);
  }

  // Inferiores (grupos 5..9)
  for (let i = 0; i < sides; i++) {
    const l0 = lowerRing[i];
    const l1 = lowerRing[(i + 1) % sides];
    const u1 = upperRing[(i + 1) % sides];

    const startVertex = positions.length / 3;
    pushTri(botPole, l0, u1, [0.5, 0.94], [0.85, 0.54], [0.5, 0.08]);
    pushTri(botPole, u1, l1, [0.5, 0.94], [0.5, 0.08], [0.15, 0.54]);
    geo.addGroup(startVertex, 6, sides + i);

    const n = new THREE.Vector3()
      .subVectors(l0, botPole)
      .cross(new THREE.Vector3().subVectors(u1, botPole))
      .normalize();
    if (n.dot(u1) < 0) n.negate();
    faceNormals.push(n);
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();

  return { geometry: geo, faceNormals };
}

/**
 * Agrupa triângulos coplanares de uma geometria não-indexada (Tetraedro, Octaedro,
 * Dodecaedro, Icosaedro) em faces lógicas (1..N), recalcula UVs centralizados por face
 * para o número ficar sempre nítido e reto, e retorna as normais unitárias por face.
 */
function preparePolyhedronFaces(
  rawGeo: THREE.BufferGeometry,
  expectedFaces: number
): { geometry: THREE.BufferGeometry; faceNormals: THREE.Vector3[] } {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const triCount = pos.count / 3;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  interface FaceBucket {
    normal: THREE.Vector3;
    triIndices: number[];
    centroid: THREE.Vector3;
  }

  const buckets: FaceBucket[] = [];

  for (let t = 0; t < triCount; t++) {
    vA.fromBufferAttribute(pos, t * 3);
    vB.fromBufferAttribute(pos, t * 3 + 1);
    vC.fromBufferAttribute(pos, t * 3 + 2);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
    const c = new THREE.Vector3().add(vA).add(vB).add(vC).multiplyScalar(1 / 3);
    if (n.dot(c) < 0) n.negate();

    let found = buckets.find((b) => b.normal.dot(n) > 0.985);
    if (!found) {
      found = { normal: n.clone(), triIndices: [], centroid: new THREE.Vector3() };
      buckets.push(found);
    }
    found.triIndices.push(t);
    found.centroid.add(c);
  }

  // Reordena vértices por bucket para usar material groups limpos
  const newPositions: number[] = [];
  const newUvs: number[] = [];
  const faceNormals: THREE.Vector3[] = [];
  const outGeo = new THREE.BufferGeometry();

  const worldUp = new THREE.Vector3(0, 1, 0);
  const altUp = new THREE.Vector3(1, 0, 0);

  buckets.slice(0, expectedFaces).forEach((bucket, faceIdx) => {
    bucket.centroid.multiplyScalar(1 / bucket.triIndices.length);
    const n = bucket.normal.clone().normalize();
    faceNormals.push(n);

    // Base ortonormal local no plano da face para projetar UV sem distorção
    const refUp = Math.abs(n.dot(worldUp)) > 0.92 ? altUp : worldUp;
    const tangentX = new THREE.Vector3().crossVectors(refUp, n).normalize();
    const tangentY = new THREE.Vector3().crossVectors(n, tangentX).normalize();

    // Encontra o raio máximo dos vértices dessa face para normalizar UV em [0.08, 0.92]
    let maxR = 0.001;
    const verts: THREE.Vector3[] = [];
    for (const t of bucket.triIndices) {
      for (let k = 0; k < 3; k++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, t * 3 + k);
        verts.push(v);
        const rel = v.clone().sub(bucket.centroid);
        const r = Math.hypot(rel.dot(tangentX), rel.dot(tangentY));
        if (r > maxR) maxR = r;
      }
    }

    const startVertex = newPositions.length / 3;
    for (const v of verts) {
      newPositions.push(v.x, v.y, v.z);
      const rel = v.clone().sub(bucket.centroid);
      const u = 0.5 + (rel.dot(tangentX) / (maxR * 2.15));
      const vv = 0.5 + (rel.dot(tangentY) / (maxR * 2.15));
      newUvs.push(u, vv);
    }
    outGeo.addGroup(startVertex, verts.length, faceIdx);
  });

  outGeo.setAttribute('position', new THREE.Float32BufferAttribute(newPositions, 3));
  outGeo.setAttribute('uv', new THREE.Float32BufferAttribute(newUvs, 2));
  outGeo.computeVertexNormals();

  geo.dispose();
  return { geometry: outGeo, faceNormals };
}

/**
 * Constrói o dado 3D completo com moldura de arestas douradas e faces numeradas.
 */
export function buildPolyhedralDie3D(die: DieType): PolyhedralDieBuild {
  const sides = FACE_COUNT[die];
  const textures: THREE.CanvasTexture[] = [];
  const materials: THREE.MeshStandardMaterial[] = [];

  let geometry: THREE.BufferGeometry;
  let normalsList: THREE.Vector3[];
  let faceShape: 'triangle' | 'square' | 'pentagon' | 'kite' = 'triangle';

  if (die === 'd6') {
    faceShape = 'square';
    geometry = new THREE.BoxGeometry(1.32, 1.32, 1.32);
    // Ordem padrão dos 6 grupos do BoxGeometry: +X, -X, +Y, -Y, +Z, -Z
    normalsList = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, -1),
    ];
  } else if (die === 'd10') {
    faceShape = 'kite';
    const d10 = createD10Geometry(1.18);
    geometry = d10.geometry;
    normalsList = d10.faceNormals;
  } else if (die === 'd4') {
    faceShape = 'triangle';
    const raw = new THREE.TetrahedronGeometry(1.22);
    const prep = preparePolyhedronFaces(raw, 4);
    raw.dispose();
    geometry = prep.geometry;
    normalsList = prep.faceNormals;
  } else if (die === 'd8') {
    faceShape = 'triangle';
    const raw = new THREE.OctahedronGeometry(1.18);
    const prep = preparePolyhedronFaces(raw, 8);
    raw.dispose();
    geometry = prep.geometry;
    normalsList = prep.faceNormals;
  } else if (die === 'd12') {
    faceShape = 'pentagon';
    const raw = new THREE.DodecahedronGeometry(1.15);
    const prep = preparePolyhedronFaces(raw, 12);
    raw.dispose();
    geometry = prep.geometry;
    normalsList = prep.faceNormals;
  } else {
    faceShape = 'triangle';
    const raw = new THREE.IcosahedronGeometry(1.2);
    const prep = preparePolyhedronFaces(raw, 20);
    raw.dispose();
    geometry = prep.geometry;
    normalsList = prep.faceNormals;
  }

  const faceNormals: Record<number, THREE.Vector3> = {};
  for (let i = 0; i < sides; i++) {
    const faceValue = i + 1;
    const isCrit = faceValue === sides;
    const tex = createFaceTexture(faceValue, faceShape, isCrit);
    textures.push(tex);
    materials.push(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.28,
        metalness: 0.35,
        emissive: new THREE.Color(isCrit ? '#4C1D95' : '#1E0B3B'),
        emissiveIntensity: isCrit ? 0.42 : 0.22,
      })
    );
    if (normalsList[i]) {
      faceNormals[faceValue] = normalsList[i].clone().normalize();
    }
  }

  const group = new THREE.Group();
  const bodyMesh = new THREE.Mesh(geometry, materials);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Arestas douradas sutis para realçar todas as facetas 3D
  const edgesGeo = new THREE.EdgesGeometry(geometry, 18);
  const edgesMat = new THREE.LineBasicMaterial({
    color: '#E6BE68',
    transparent: true,
    opacity: 0.72,
  });
  const edgesLines = new THREE.LineSegments(edgesGeo, edgesMat);
  edgesLines.scale.setScalar(1.006);
  group.add(edgesLines);

  return {
    mesh: group,
    faceNormals,
    dispose: () => {
      geometry.dispose();
      edgesGeo.dispose();
      edgesMat.dispose();
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
