/**
 * Construtor de miniaturas estilizadas de RPG (direção artística Mark of the Deep)
 * montadas sobre bases circulares 3D de tabuleiro com iluminação, sombras recortadas
 * por silhueta real e orientação completa de combate em 4 quadrantes isométricos.
 *
 * Heróis utilizam poses traseiras 3/4 de combate ao encarar inimigos à frente/acima
 * no mapa (cabeça, rosto em perfil, tronco, pernas, escudo e armas apontados para
 * o monstro — nunca voltados para a câmera) e alternam automaticamente para pose
 * frontal 3/4 quando flanqueiam por cima/atrás do adversário.
 */

import * as THREE from 'three';
import miniArcherRearUrl from '../assets/miniatures/mini_archer_rear.png';
import miniBossUrl from '../assets/miniatures/mini_boss.png';
import miniCaptainRearUrl from '../assets/miniatures/mini_captain_rear.png';
import miniGoblinScoutUrl from '../assets/miniatures/mini_goblin_scout.png';
import miniGoblinUrl from '../assets/miniatures/mini_goblin.png';
import miniMageRearUrl from '../assets/miniatures/mini_mage_rear.png';
import miniNecromancerUrl from '../assets/miniatures/mini_necromancer.png';
import miniPaladinRearUrl from '../assets/miniatures/mini_paladin_rear.png';
import miniPaladinUrl from '../assets/miniatures/mini_paladin.png';
import miniRogueRearUrl from '../assets/miniatures/mini_rogue_rear.png';
import miniWarriorRearUrl from '../assets/miniatures/mini_warrior_rear.png';
import miniWarriorUrl from '../assets/miniatures/mini_warrior.png';
import type { MapToken, MiniatureArchetype } from '../shared/types';

interface PoseAssetSpec {
  url: string;
  /** Proporção exata largura/altura do PNG recortado (sem distorção) */
  aspect: number;
  /** +1 se a arte olha/ataca para a direita (+X), -1 se olha/ataca para a esquerda (-X) */
  nativeFacing: 1 | -1;
  /** Deslocamento horizontal (fração da largura do sprite) para centralizar os pés exatamente na base 3D */
  footOffsetX?: number;
}

interface MiniatureArchetypeSpec {
  /** Pose frontal 3/4 (usada quando o alvo está abaixo/sul na tela) */
  front: PoseAssetSpec;
  /** Pose traseira/lateral 3/4 de combate (usada quando o alvo está acima/norte ou à frente na arena) */
  rear?: PoseAssetSpec;
  /** Variação alternativa opcional (ex.: segundo Goblin distinto para evitar clones na arena) */
  altFront?: PoseAssetSpec;
  /** Altura base em unidades de célula para token 1x1 */
  baseHeight: number;
  /** Pequeno encaixe vertical para os pés repousarem firmemente sobre o topo da base 3D */
  footSink: number;
}

export interface MiniatureHandle {
  group: THREE.Group;
  hitProxy: THREE.Mesh;
  selectionRing: THREE.Mesh;
  baseGlowRing: THREE.Mesh;
  magicOrb?: THREE.Object3D;
  /** Pivô da base 3D com seta direcional voltada exatamente ao oponente (rotaciona em Y) */
  facingBasePivot: THREE.Group;
  /** Pivô do corpo estilizado com espelhamento horizontal e leve rotação tática conforme o combate */
  bodyPivot: THREE.Group;
  /** Malha frontal 3/4 (alvo ao sul/abaixo) */
  frontMesh?: THREE.Mesh;
  frontNativeFacing: 1 | -1;
  /** Malha traseira/lateral 3/4 voltada ao interior da arena (alvo ao norte/acima) */
  rearMesh?: THREE.Mesh;
  rearNativeFacing?: 1 | -1;
  /** Pose ativa no momento ('rear' | 'front') */
  activePose: 'rear' | 'front';
  /** Ângulo atual de combate em radianos (0 = +Z, +PI/2 = +X direita, -PI/2 = -X esquerda) */
  combatYaw: number;
  /** Altura visual da miniatura no mundo 3D para posicionamento preciso do badge */
  visualHeight: number;
  /** Facção do token para fallback determinístico quando alvo está exatamente ao norte/sul */
  tokenKind: MapToken['kind'];
  /** Verdadeiro para objetos de cenário (props) da Biblioteca do Grimório */
  isProp?: boolean;
}

const ARCHETYPE_SPECS: Record<Exclude<MiniatureArchetype, 'marker'>, MiniatureArchetypeSpec> = {
  warrior: {
    rear: {
      url: miniWarriorRearUrl,
      aspect: 498 / 512,
      nativeFacing: -1,
      footOffsetX: 0.14,
    },
    front: {
      url: miniWarriorUrl,
      aspect: 464 / 488,
      nativeFacing: 1,
      footOffsetX: -0.04,
    },
    baseHeight: 2.08,
    footSink: 0.05,
  },
  paladin: {
    rear: {
      url: miniPaladinRearUrl,
      aspect: 435 / 512,
      nativeFacing: -1,
      footOffsetX: -0.02,
    },
    front: {
      url: miniPaladinUrl,
      aspect: 452 / 502,
      nativeFacing: 1,
    },
    baseHeight: 2.18,
    footSink: 0.05,
  },
  mage: {
    rear: {
      url: miniMageRearUrl,
      aspect: 403 / 512,
      nativeFacing: 1,
    },
    front: {
      url: miniMageRearUrl,
      aspect: 403 / 512,
      nativeFacing: 1,
    },
    baseHeight: 2.24,
    footSink: 0.05,
  },
  rogue: {
    rear: {
      url: miniRogueRearUrl,
      aspect: 512 / 429,
      nativeFacing: 1,
      footOffsetX: -0.05,
    },
    front: {
      url: miniRogueRearUrl,
      aspect: 512 / 429,
      nativeFacing: 1,
      footOffsetX: -0.05,
    },
    baseHeight: 1.82,
    footSink: 0.05,
  },
  archer: {
    rear: {
      url: miniArcherRearUrl,
      aspect: 427 / 512,
      nativeFacing: -1,
      footOffsetX: -0.06,
    },
    front: {
      url: miniArcherRearUrl,
      aspect: 427 / 512,
      nativeFacing: -1,
      footOffsetX: -0.06,
    },
    baseHeight: 2.12,
    footSink: 0.05,
  },
  captain: {
    rear: {
      url: miniCaptainRearUrl,
      aspect: 512 / 461,
      nativeFacing: -1,
      footOffsetX: -0.06,
    },
    front: {
      url: miniCaptainRearUrl,
      aspect: 512 / 461,
      nativeFacing: -1,
      footOffsetX: -0.06,
    },
    baseHeight: 2.12,
    footSink: 0.05,
  },
  npc: {
    rear: {
      url: miniCaptainRearUrl,
      aspect: 512 / 461,
      nativeFacing: -1,
      footOffsetX: -0.06,
    },
    front: {
      url: miniCaptainRearUrl,
      aspect: 512 / 461,
      nativeFacing: -1,
      footOffsetX: -0.06,
    },
    baseHeight: 2.12,
    footSink: 0.05,
  },
  goblin: {
    front: {
      url: miniGoblinUrl,
      aspect: 512 / 451,
      nativeFacing: 1,
      footOffsetX: 0.09,
    },
    altFront: {
      url: miniGoblinScoutUrl,
      aspect: 504 / 512,
      nativeFacing: 1,
      footOffsetX: 0.04,
    },
    baseHeight: 1.56,
    footSink: 0.05,
  },
  boss: {
    front: {
      url: miniBossUrl,
      aspect: 512 / 428,
      nativeFacing: 1,
      footOffsetX: 0.14,
    },
    baseHeight: 2.48,
    footSink: 0.07,
  },
  necromancer: {
    front: {
      url: miniNecromancerUrl,
      aspect: 459 / 512,
      nativeFacing: -1,
      footOffsetX: -0.04,
    },
    baseHeight: 2.34,
    footSink: 0.05,
  },
};

// Cache global de texturas das miniaturas (carregadas uma única vez e reutilizadas)
const textureLoader = new THREE.TextureLoader();
const spriteTextureCache = new Map<string, THREE.Texture>();

function getMiniatureTexture(url: string): THREE.Texture {
  const existing = spriteTextureCache.get(url);
  if (existing) return existing;

  const tex = textureLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.userData = { sharedAsset: true };
  spriteTextureCache.set(url, tex);
  return tex;
}

function createPoseMesh(
  pose: PoseAssetSpec,
  spriteH: number,
  footSink: number
): THREE.Mesh {
  const spriteW = spriteH * pose.aspect;
  const tex = getMiniatureTexture(pose.url);
  const geo = new THREE.PlaneGeometry(spriteW, spriteH);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: new THREE.Color('#ffffff'),
    emissiveMap: tex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.08,
    transparent: false,
    alphaTest: 0.45,
    depthWrite: true,
    side: THREE.FrontSide,
    roughness: 0.68,
    metalness: 0.06,
    envMapIntensity: 0.14,
  });

  const mesh = new THREE.Mesh(geo, mat);
  const offsetX = (pose.footOffsetX ?? 0) * spriteW;
  mesh.position.set(offsetX, spriteH * 0.5 - footSink, 0);
  mesh.rotation.x = -0.32;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.userData = { baseOffsetX: offsetX, uvFlipped: false };
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: tex,
    alphaTest: 0.45,
  });
  return mesh;
}

/**
 * Espelha horizontalmente a arte da miniatura via coordenadas UV (sem escala negativa),
 * mantendo o winding CCW e as normais sempre voltadas para a iluminação principal.
 */
function setPoseMeshHorizontalFlip(mesh: THREE.Mesh | undefined, flipped: boolean): void {
  if (!mesh) return;
  const baseOffsetX = typeof mesh.userData.baseOffsetX === 'number' ? mesh.userData.baseOffsetX : 0;
  mesh.position.x = flipped ? -baseOffsetX : baseOffsetX;

  if (mesh.userData.uvFlipped === flipped) return;
  const uvAttr = mesh.geometry.getAttribute('uv');
  if (uvAttr && uvAttr.count >= 4) {
    // PlaneGeometry padrão tem UVs [0,1], [1,1], [0,0], [1,0]
    uvAttr.setX(0, flipped ? 1 : 0);
    uvAttr.setX(1, flipped ? 0 : 1);
    uvAttr.setX(2, flipped ? 1 : 0);
    uvAttr.setX(3, flipped ? 0 : 1);
    uvAttr.needsUpdate = true;
  }
  mesh.userData.uvFlipped = flipped;
}

/**
 * Infere o arquétipo visual a partir do token quando não informado explicitamente.
 */
export function resolveMiniatureArchetype(token: MapToken): MiniatureArchetype {
  if (token.archetype) return token.archetype;
  const lower = token.name.toLowerCase();
  if (token.kind === 'marker') return 'marker';
  if (lower.includes('guerreir') || lower.includes('bárbar') || lower.includes('barbar')) return 'warrior';
  if (lower.includes('mag') || lower.includes('arcan') || lower.includes('feitic') || lower.includes('lyra')) return 'mage';
  if (lower.includes('arqueir') || lower.includes('caçador') || lower.includes('ranger')) return 'archer';
  if (lower.includes('ladin') || lower.includes('assass') || lower.includes('batedor')) return 'rogue';
  if (lower.includes('paladin') || lower.includes('clérig') || lower.includes('aldric')) return 'paladin';
  if (lower.includes('necromant') || lower.includes('drakar') || lower.includes('lich')) return 'necromancer';
  if (lower.includes('goblin') || lower.includes('orc') || lower.includes('kobold')) return 'goblin';
  if (lower.includes('capit') || lower.includes('guarda') || lower.includes('roderic')) return 'captain';
  if (token.kind === 'monster' && token.sizeCells >= 2) return 'boss';
  if (token.kind === 'monster') return 'goblin';
  if (token.kind === 'npc') return 'captain';
  return 'warrior';
}

/**
 * Calcula a orientação de combate (em radianos ao redor de Y, onde 0 = +Z) para
 * que todos os heróis encarem seus adversários (priorizando o inimigo mais próximo
 * e visível na arena) e todos os monstros encarem os heróis — nunca olhando para a câmera.
 */
export function computeCombatFacing(token: MapToken, allTokens: MapToken[]): number {
  if (typeof token.facingAngle === 'number' && Number.isFinite(token.facingAngle)) {
    return token.facingAngle;
  }

  const opponents = allTokens.filter((other) => {
    if (other.id === token.id) return false;
    if (token.kind === 'monster') return other.kind === 'pc' || other.kind === 'npc';
    if (token.kind === 'pc' || token.kind === 'npc') {
      // Heróis encaram apenas inimigos visíveis na arena (ignoram chefes secretos ocultos)
      return other.kind === 'monster' && other.visibleToPlayers !== false;
    }
    return false;
  });

  if (opponents.length === 0) {
    return token.kind === 'monster' ? Math.PI * 0.35 : -Math.PI * 0.65;
  }

  let nearest = opponents[0];
  let bestDistSq = Infinity;
  for (const opp of opponents) {
    const dx = opp.x - token.x;
    const dy = opp.y - token.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      nearest = opp;
    }
  }

  return Math.atan2(nearest.x - token.x, nearest.y - token.y);
}

/**
 * Aplica a orientação de combate em 4 quadrantes isométricos:
 * - Rotaciona a seta direcional da base circular 3D exatamente para o adversário.
 * - Seleciona automaticamente a pose traseira/lateral 3/4 (voltada ao interior da arena,
 *   de frente para o monstro) quando o oponente está acima ou no mesmo eixo horizontal,
 *   e a pose frontal 3/4 quando o oponente está abaixo na tela.
 * - Espelha horizontalmente para que cabeça, rosto, tronco, pernas, escudo e armas
 *   apontem diretamente na direção do inimigo.
 */
export function applyMiniatureCombatFacing(handle: MiniatureHandle, combatYaw: number): void {
  handle.combatYaw = combatYaw;

  // Objetos de cenário (props) permanecem firmes na perspectiva isométrica sem espelhamento
  if (handle.isProp) {
    handle.facingBasePivot.rotation.y = 0;
    handle.bodyPivot.scale.x = 1;
    handle.bodyPivot.rotation.y = 0;
    return;
  }

  handle.facingBasePivot.rotation.y = combatYaw;

  const sinYaw = Math.sin(combatYaw);
  const cosYaw = Math.cos(combatYaw);

  // +1 = adversário à direita na tela, -1 = adversário à esquerda na tela
  let desiredScreenDir: 1 | -1;
  if (Math.abs(sinYaw) >= 0.08) {
    desiredScreenDir = sinYaw >= 0 ? 1 : -1;
  } else {
    desiredScreenDir = handle.tokenKind === 'monster' ? 1 : -1;
  }

  // Decide pose traseira 3/4 (olhando para cima/frente da arena) vs frontal 3/4 (olhando para baixo)
  const useRearPose = Boolean(handle.rearMesh) && cosYaw <= 0.22;
  handle.activePose = useRearPose ? 'rear' : 'front';

  if (handle.rearMesh) handle.rearMesh.visible = useRearPose;
  if (handle.frontMesh) handle.frontMesh.visible = !useRearPose;

  const activeNativeFacing =
    useRearPose && handle.rearNativeFacing
      ? handle.rearNativeFacing
      : handle.frontNativeFacing;

  // Espelha horizontalmente via UV quando a direção desejada diverge da orientação natural,
  // preservando escala positiva e iluminação frontal consistente em todos os ângulos
  const flipSign = desiredScreenDir * activeNativeFacing;
  handle.bodyPivot.scale.x = 1;
  setPoseMeshHorizontalFlip(handle.frontMesh, desiredScreenDir * handle.frontNativeFacing < 0);
  if (handle.rearMesh && handle.rearNativeFacing) {
    setPoseMeshHorizontalFlip(handle.rearMesh, desiredScreenDir * handle.rearNativeFacing < 0);
  }

  // Sutil ângulo de profundidade acompanhando a linha de combate sem perder volume visual
  const profileYaw = -cosYaw * 0.14 * desiredScreenDir;
  handle.bodyPivot.rotation.y = profileYaw;
  void flipSign;
}

/**
 * Constrói uma miniatura completa inspirada em Mark of the Deep (base circular 3D de RPG
 * + modelo estilizado com transparência real, iluminação e sombra pela silhueta).
 */
export function buildMiniature3D(
  token: MapToken,
  contactShadowTex: THREE.Texture,
  isSelected: boolean,
  isActiveTurn: boolean
): MiniatureHandle {
  const archetype = resolveMiniatureArchetype(token);
  const group = new THREE.Group();
  group.userData = { tokenId: token.id, archetype };

  const sizeMultiplier = token.sizeCells >= 3 ? 1.55 : token.sizeCells >= 2 ? 1.32 : 1.0;
  const baseRadius = 0.56 * (token.sizeCells >= 3 ? 1.65 : token.sizeCells >= 2 ? 1.38 : 1.0);

  const ringColor =
    token.kind === 'monster'
      ? '#EF4444'
      : token.kind === 'pc'
        ? '#38BDF8'
        : token.kind === 'npc'
          ? '#EAB848'
          : '#C084FC';

  // 1. Sombra de contato realista (AO) ancorando firmemente a base ao piso ilustrado
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(baseRadius * 3.0, baseRadius * 3.0),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.006;
  group.add(contactShadow);

  // 2. Base circular 3D chanfrada de pedra escura + aro metálico embutido + seta direcional
  const facingBasePivot = new THREE.Group();
  group.add(facingBasePivot);

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(baseRadius * 0.94, baseRadius * 1.08, 0.085, 32),
    new THREE.MeshStandardMaterial({
      color: '#17161F',
      roughness: 0.72,
      metalness: 0.24,
      envMapIntensity: 0.3,
    })
  );
  plinth.position.y = 0.0425;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  facingBasePivot.add(plinth);

  const innerStone = new THREE.Mesh(
    new THREE.CylinderGeometry(baseRadius * 0.85, baseRadius * 0.9, 0.02, 28),
    new THREE.MeshStandardMaterial({
      color: '#232430',
      roughness: 0.86,
      metalness: 0.1,
      envMapIntensity: 0.2,
    })
  );
  innerStone.position.y = 0.086;
  innerStone.receiveShadow = true;
  facingBasePivot.add(innerStone);

  const baseGlowRing = new THREE.Mesh(
    new THREE.TorusGeometry(baseRadius * 0.99, 0.032, 12, 36),
    new THREE.MeshStandardMaterial({
      color: ringColor,
      emissive: ringColor,
      emissiveIntensity: isSelected ? 1.15 : isActiveTurn ? 0.92 : 0.42,
      roughness: 0.34,
      metalness: 0.45,
      envMapIntensity: 0.4,
    })
  );
  baseGlowRing.rotation.x = Math.PI / 2;
  baseGlowRing.position.y = 0.052;
  facingBasePivot.add(baseGlowRing);

  const facingNotch = new THREE.Mesh(
    new THREE.ConeGeometry(0.095, 0.18, 3),
    new THREE.MeshStandardMaterial({
      color: isSelected ? '#FDE047' : ringColor,
      emissive: isSelected ? '#FACC15' : ringColor,
      emissiveIntensity: isSelected ? 0.95 : 0.48,
      roughness: 0.36,
      metalness: 0.48,
      envMapIntensity: 0.4,
    })
  );
  facingNotch.rotation.x = Math.PI / 2;
  facingNotch.position.set(0, 0.056, baseRadius * 1.12);
  facingBasePivot.add(facingNotch);

  // Para objetos de cenário (props) da Biblioteca do Grimório, oculta a base circular de combate
  if (token.isProp) {
    plinth.visible = false;
    innerStone.visible = false;
    baseGlowRing.visible = false;
    facingNotch.visible = false;
  }

  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(baseRadius * 1.14, baseRadius * 1.28, 36),
    new THREE.MeshBasicMaterial({
      color: isSelected ? '#FACC15' : '#EAB848',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isSelected ? 0.86 : isActiveTurn ? 0.72 : 0.0,
      depthWrite: false,
    })
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.015;
  group.add(selectionRing);

  // 3. Figura Estilizada Mark of the Deep (asset individual IA ou pose frontal + traseira)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = token.isProp ? 0.015 : 0.085;
  group.add(bodyPivot);

  let magicOrb: THREE.Object3D | undefined;
  let frontMesh: THREE.Mesh | undefined;
  let rearMesh: THREE.Mesh | undefined;
  let frontNativeFacing: 1 | -1 = 1;
  let rearNativeFacing: 1 | -1 | undefined;
  let visualHeight = 2.0 * sizeMultiplier;

  if (token.customImageUrl) {
    // Asset individual gerado por IA na Biblioteca do Grimório (personagem, monstro, dragão, chefe, NPC ou prop)
    const customAspect =
      typeof token.customImageAspect === 'number' &&
      Number.isFinite(token.customImageAspect) &&
      token.customImageAspect > 0.25 &&
      token.customImageAspect < 3.5
        ? token.customImageAspect
        : 1.0;
    const customFacing: 1 | -1 = token.customNativeFacing === -1 ? -1 : 1;
    frontNativeFacing = customFacing;

    const customHeight = token.isProp
      ? token.sizeCells >= 2
        ? 2.15
        : 1.55
      : token.sizeCells >= 3
        ? 3.15
        : token.sizeCells >= 2
          ? 2.65
          : 2.15;
    visualHeight = customHeight;

    frontMesh = createPoseMesh(
      {
        url: token.customImageUrl,
        aspect: customAspect,
        nativeFacing: customFacing,
      },
      customHeight,
      token.isProp ? 0.02 : 0.06
    );
    bodyPivot.add(frontMesh);
  } else if (archetype === 'marker') {
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32 * sizeMultiplier, 0),
      new THREE.MeshStandardMaterial({
        color: '#E9D5FF',
        emissive: '#A855F7',
        emissiveIntensity: 1.45,
        roughness: 0.14,
        metalness: 0.3,
      })
    );
    crystal.position.y = 0.72 * sizeMultiplier;
    crystal.castShadow = true;
    bodyPivot.add(crystal);
    magicOrb = crystal;
    visualHeight = 1.45 * sizeMultiplier;
  } else {
    const spec = ARCHETYPE_SPECS[archetype];
    const useAltFront =
      Boolean(spec.altFront) &&
      (/(?:^|[^0-9])2$|ii\b|batedor|arqueir/i.test(token.id) ||
        /(?:^|[^0-9])2$|ii\b|batedor|arqueir/i.test(token.name));
    const chosenFront = useAltFront && spec.altFront ? spec.altFront : spec.front;

    frontNativeFacing = chosenFront.nativeFacing;
    rearNativeFacing = spec.rear?.nativeFacing;

    const effectiveScale =
      archetype === 'boss'
        ? token.sizeCells >= 3
          ? 1.45
          : token.sizeCells >= 2
            ? 1.24
            : 1.0
        : sizeMultiplier;

    const spriteH = spec.baseHeight * effectiveScale;
    visualHeight = spriteH;

    frontMesh = createPoseMesh(chosenFront, spriteH, spec.footSink);
    bodyPivot.add(frontMesh);

    if (spec.rear) {
      rearMesh = createPoseMesh(spec.rear, spriteH, spec.footSink);
      rearMesh.visible = false;
      bodyPivot.add(rearMesh);
    }

    if (archetype === 'mage' || archetype === 'necromancer') {
      const auraColor = archetype === 'mage' ? '#38BDF8' : '#C084FC';
      const auraDisc = new THREE.Mesh(
        new THREE.RingGeometry(baseRadius * 0.64, baseRadius * 0.8, 28),
        new THREE.MeshBasicMaterial({
          color: auraColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      auraDisc.rotation.x = -Math.PI / 2;
      auraDisc.position.y = 0.022;
      bodyPivot.add(auraDisc);
      magicOrb = auraDisc;
    }
  }

  // 4. Proxy invisível de clique/arraste cobrindo toda a silhueta da miniatura
  const hitH = Math.max(1.45, visualHeight * 0.95);
  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(baseRadius * 1.05, baseRadius * 1.08, hitH, 14),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = hitH / 2;
  hitProxy.userData = { tokenId: token.id };
  group.add(hitProxy);

  // Transparência sutil apenas para miniaturas ocultas visíveis somente ao Mestre
  if (!token.visibleToPlayers) {
    group.traverse((child) => {
      const m = (child as THREE.Mesh).material;
      if (m && !Array.isArray(m) && m !== hitProxy.material && m !== selectionRing.material) {
        m.transparent = true;
        m.opacity = Math.min(m.opacity ?? 1, 0.58);
        m.needsUpdate = true;
      }
    });
  }

  return {
    group,
    hitProxy,
    selectionRing,
    baseGlowRing,
    magicOrb,
    facingBasePivot,
    bodyPivot,
    frontMesh,
    frontNativeFacing,
    rearMesh,
    rearNativeFacing,
    activePose: 'front',
    combatYaw: 0,
    visualHeight,
    tokenKind: token.kind,
    isProp: Boolean(token.isProp),
  };
}
