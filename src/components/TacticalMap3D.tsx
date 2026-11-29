import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  DoorClosed,
  DoorOpen,
  Eye,
  EyeOff,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import fortalezaDungeonMapUrl from '../assets/images/fortaleza_dungeon_map_1795827302450.jpg';
import {
  createDungeonTextures,
  createMapSurfaceDetailMaps,
  type DungeonTextureSet,
  type MapSurfaceDetailMaps,
} from '../scene/textures';
import {
  applyMiniatureCombatFacing,
  buildMiniature3D,
  computeCombatFacing,
  type MiniatureHandle,
} from '../scene/miniatureBuilder';
import { CombatAnimationController } from '../scene/combatAnimations';
import {
  clamp,
  isPointRevealed,
  snapCoord,
  subtractRectFromZones,
} from '../shared/mapUtils';
import { findLinkedCharacterForToken, isTokenDefeated } from '../shared/combatUtils';
import type {
  Character,
  CombatActionEvent,
  MapElement,
  MapState,
  MapToken,
  MapToolId,
  MiniatureArchetype,
  SessionEventCategory,
} from '../shared/types';

export interface TacticalMap3DProps {
  mapState: MapState;
  mode: 'gm' | 'player';
  currentUserId: string;
  allowPlayerMovement: boolean;
  activeTool: MapToolId;
  characters: Character[];
  selectedTokenId: string | null;
  onSelectToken: (tokenId: string | null) => void;
  selectedElementId: string | null;
  onSelectElement: (elementId: string | null) => void;
  attackPulseTokenId?: string | null;
  combatAction?: CombatActionEvent | null;
  focusRequest?: { tokenId: string; nonce: number } | null;
  onCommitMap?: (
    nextMap: MapState,
    meta?: { eventSummary?: string; eventCategory?: SessionEventCategory; gmOnly?: boolean }
  ) => void;
  onMoveToken: (tokenId: string, x: number, y: number, facingAngle?: number) => void;
  onRequestTokenModal?: (x: number, y: number) => void;
  onMapPing?: (x: number, y: number) => void;
}

interface ScreenBadge {
  tokenId: string;
  name: string;
  x: number;
  y: number;
  hpCurrent?: number;
  hpMax?: number;
  kind: MapToken['kind'];
  conditions?: string[];
  isSelected: boolean;
  isActiveTurn: boolean;
}

interface DragPreviewRect {
  startPx: number;
  startPy: number;
  curPx: number;
  curPy: number;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
    if (mesh.customDepthMaterial) {
      mesh.customDepthMaterial.dispose();
    }
  });
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
  return /swiftshader|llvmpipe|software|angle.*warp/i.test(rendererName);
}

const ARCHETYPE_OPTIONS: Array<{ value: MiniatureArchetype; label: string }> = [
  { value: 'warrior', label: 'Guerreiro' },
  { value: 'mage', label: 'Mago' },
  { value: 'rogue', label: 'Ladino' },
  { value: 'archer', label: 'Arqueiro' },
  { value: 'paladin', label: 'Paladino' },
  { value: 'boss', label: 'Chefe / Minotauro' },
  { value: 'goblin', label: 'Goblin' },
  { value: 'necromancer', label: 'Necromante' },
  { value: 'captain', label: 'Capitão / Aliado' },
  { value: 'marker', label: 'Marcador Arcano' },
];

/** Fator de compensação de profundidade Z para projeção isométrica fiel ao mapa ilustrado 16:9 */
const ISO_Z_COMP = 1.38;

export function TacticalMap3D({
  mapState,
  mode,
  currentUserId,
  allowPlayerMovement,
  activeTool,
  characters,
  selectedTokenId,
  onSelectToken,
  selectedElementId,
  onSelectElement,
  attackPulseTokenId,
  combatAction = null,
  focusRequest,
  onCommitMap,
  onMoveToken,
  onRequestTokenModal,
  onMapPing,
}: TacticalMap3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [zoomPct, setZoomPct] = useState(100);
  const [hoveredTokenId, setHoveredTokenId] = useState<string | null>(null);
  const [badges, setBadges] = useState<ScreenBadge[]>([]);
  const [webglFallback, setWebglFallback] = useState(false);

  const mapStateRef = useRef(mapState);
  mapStateRef.current = mapState;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const selectedTokenIdRef = useRef(selectedTokenId);
  selectedTokenIdRef.current = selectedTokenId;
  const selectedElementIdRef = useRef(selectedElementId);
  selectedElementIdRef.current = selectedElementId;
  const allowMoveRef = useRef(allowPlayerMovement);
  allowMoveRef.current = allowPlayerMovement;
  const currentUserIdRef = useRef(currentUserId);
  currentUserIdRef.current = currentUserId;
  const charactersRef = useRef(characters);
  charactersRef.current = characters;
  const attackPulseRef = useRef<{ tokenId: string; startedAt: number } | null>(null);

  const combatControllerRef = useRef<CombatAnimationController | null>(null);
  const hasSyncedTokensOnceRef = useRef(false);

  const onCommitMapRef = useRef(onCommitMap);
  onCommitMapRef.current = onCommitMap;
  const onMoveTokenRef = useRef(onMoveToken);
  onMoveTokenRef.current = onMoveToken;
  const onSelectTokenRef = useRef(onSelectToken);
  onSelectTokenRef.current = onSelectToken;
  const onSelectElementRef = useRef(onSelectElement);
  onSelectElementRef.current = onSelectElement;
  const onRequestTokenModalRef = useRef(onRequestTokenModal);
  onRequestTokenModalRef.current = onRequestTokenModal;
  const onMapPingRef = useRef(onMapPing);
  onMapPingRef.current = onMapPing;

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const targetRef = useRef(new THREE.Vector3(0, 0, 0));
  const zoomScaleRef = useRef(1.0);
  const miniaturesMapRef = useRef<Map<string, MiniatureHandle>>(new Map());
  const dynamicGroupsRef = useRef<{
    gridGroup: THREE.Group;
    elementsGroup: THREE.Group;
    tokensGroup: THREE.Group;
    fogGroup: THREE.Group;
    previewGroup: THREE.Group;
    pingGroup: THREE.Group;
    illustratedPlane: THREE.Mesh | null;
  } | null>(null);
  const texturesRef = useRef<DungeonTextureSet | null>(null);
  const mapImgTextureRef = useRef<THREE.Texture | null>(null);
  const mapDetailMapsRef = useRef<MapSurfaceDetailMaps | null>(null);
  const maxAnisotropyRef = useRef<number>(8);
  const loadedMapUrlRef = useRef<string | null>(null);
  const activePingsRef = useRef<Array<{ mesh: THREE.Mesh; bornAt: number }>>([]);
  const dragPreviewRef = useRef<DragPreviewRect | null>(null);

  const pxToWorld = (px: number, py: number, state: MapState): { wx: number; wz: number } => {
    const cell = Math.max(24, state.gridSizePx || 48);
    return {
      wx: (px - state.width / 2) / cell,
      wz: ((py - state.height / 2) / cell) * ISO_Z_COMP,
    };
  };

  const worldToPx = (wx: number, wz: number, state: MapState): { px: number; py: number } => {
    const cell = Math.max(24, state.gridSizePx || 48);
    return {
      px: clamp(wx * cell + state.width / 2, 16, state.width - 16),
      py: clamp((wz / ISO_Z_COMP) * cell + state.height / 2, 16, state.height - 16),
    };
  };

  useEffect(() => {
    if (attackPulseTokenId) {
      attackPulseRef.current = { tokenId: attackPulseTokenId, startedAt: performance.now() };
      combatControllerRef.current?.triggerSimplePulse(
        attackPulseTokenId,
        miniaturesMapRef.current,
        performance.now()
      );
    }
  }, [attackPulseTokenId]);

  useEffect(() => {
    const action = combatAction ?? mapState.lastCombatAction ?? null;
    if (!action || !combatControllerRef.current) return;
    // Ignora ações antigas (mais de 15s) ao carregar uma sala já existente
    const ageMs = Date.now() - new Date(action.createdAt).getTime();
    if (Number.isFinite(ageMs) && ageMs > 15000) return;
    combatControllerRef.current.triggerCombatAction(
      action,
      miniaturesMapRef.current,
      mapStateRef.current.tokens,
      performance.now()
    );
  }, [combatAction, mapState.lastCombatAction]);

  useEffect(() => {
    if (!focusRequest) return;
    const tok = mapState.tokens.find((t) => t.id === focusRequest.tokenId);
    if (!tok) return;
    const { wx, wz } = pxToWorld(tok.x, tok.y, mapState);
    targetRef.current.set(clamp(wx, -8, 8), 0, clamp(wz, -6, 6));
  }, [focusRequest, mapState]);

  const applyZoomPct = (nextPct: number) => {
    const clamped = clamp(Math.round(nextPct), 60, 195);
    zoomScaleRef.current = clamped / 100;
    setZoomPct(clamped);
  };

  const resetView = () => {
    targetRef.current.set(0, 0, 0);
    applyZoomPct(100);
  };

  const syncDynamicScene = useRef<() => void>(() => {});

  syncDynamicScene.current = () => {
    const groups = dynamicGroupsRef.current;
    const textures = texturesRef.current;
    if (!groups || !textures) return;

    const state = mapStateRef.current;
    const cell = Math.max(24, state.gridSizePx || 48);
    const cols = Math.max(10, Math.round(state.width / cell));
    const rows = Math.max(6, Math.round(state.height / cell));
    const halfW = cols / 2;
    const halfH = (rows / 2) * ISO_Z_COMP;

    // 1. Cenário Ilustrado de Alta Qualidade (preservando integralmente a imagem original + relevo sutil)
    const desiredMapUrl = state.backgroundImageUrl || fortalezaDungeonMapUrl;
    if (groups.illustratedPlane && loadedMapUrlRef.current !== desiredMapUrl) {
      loadedMapUrlRef.current = desiredMapUrl;
      const loader = new THREE.TextureLoader();
      loader.load(desiredMapUrl, (loadedTex) => {
        if (loadedMapUrlRef.current !== desiredMapUrl || !dynamicGroupsRef.current?.illustratedPlane) {
          loadedTex.dispose();
          return;
        }
        const aniso = Math.min(16, Math.max(1, maxAnisotropyRef.current));
        loadedTex.colorSpace = THREE.SRGBColorSpace;
        loadedTex.anisotropy = aniso;
        loadedTex.generateMipmaps = true;
        loadedTex.minFilter = THREE.LinearMipmapLinearFilter;
        loadedTex.magFilter = THREE.LinearFilter;
        loadedTex.needsUpdate = true;

        if (mapImgTextureRef.current) mapImgTextureRef.current.dispose();
        mapImgTextureRef.current = loadedTex;

        if (mapDetailMapsRef.current) {
          mapDetailMapsRef.current.dispose();
          mapDetailMapsRef.current = null;
        }
        const detailMaps = createMapSurfaceDetailMaps(
          loadedTex.image as CanvasImageSource | undefined,
          aniso
        );
        mapDetailMapsRef.current = detailMaps;

        const mat = dynamicGroupsRef.current.illustratedPlane.material as THREE.MeshStandardMaterial;
        mat.map = loadedTex;
        mat.bumpMap = detailMaps ? detailMaps.bumpMap : null;
        mat.bumpScale = detailMaps ? 0.13 : 0;
        mat.roughnessMap = detailMaps ? detailMaps.roughnessMap : null;
        mat.roughness = detailMaps ? 0.92 : 0.84;
        mat.needsUpdate = true;
      });
    }

    // 2. Grade tática discreta integrada ao piso sem competir com os detalhes do cenário
    while (groups.gridGroup.children.length > 0) {
      const child = groups.gridGroup.children[0];
      groups.gridGroup.remove(child);
      disposeObject3D(child);
    }
    if (state.gridVisible) {
      const linePositions: number[] = [];
      for (let i = 0; i <= cols; i++) {
        const x = -halfW + i;
        linePositions.push(x, 0.011, -halfH, x, 0.011, halfH);
      }
      for (let j = 0; j <= rows; j++) {
        const z = -halfH + j * ISO_Z_COMP;
        linePositions.push(-halfW, 0.011, z, halfW, 0.011, z);
      }
      const gridGeo = new THREE.BufferGeometry();
      gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      const gridMat = new THREE.LineBasicMaterial({
        color: '#B8C5DC',
        transparent: true,
        opacity: 0.085,
        depthWrite: false,
      });
      groups.gridGroup.add(new THREE.LineSegments(gridGeo, gridMat));
    }

    // 3. Elementos táticos dinâmicos criados pelo Mestre (paredes, portas, salas marcadas, obstáculos, armadilhas)
    while (groups.elementsGroup.children.length > 0) {
      const child = groups.elementsGroup.children[0];
      groups.elementsGroup.remove(child);
      disposeObject3D(child);
    }

    for (const el of state.elements) {
      const isSelected = el.id === selectedElementIdRef.current;

      if (
        (el.type === 'room' ||
          el.type === 'corridor' ||
          el.type === 'obstacle' ||
          el.type === 'trap') &&
        typeof el.x === 'number' &&
        typeof el.y === 'number' &&
        typeof el.width === 'number' &&
        typeof el.height === 'number'
      ) {
        const w = Math.max(0.5, el.width / cell);
        const h = Math.max(0.5, (el.height / cell) * ISO_Z_COMP);
        const center = pxToWorld(el.x + el.width / 2, el.y + el.height / 2, state);

        if (el.type === 'room' || el.type === 'corridor') {
          // Marcação sutil no chão (não cobre a arte ilustrada!) — destacada no modo Mestre ou quando selecionada
          if (modeRef.current === 'gm' || isSelected) {
            const border = new THREE.LineSegments(
              new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.05, h)),
              new THREE.LineBasicMaterial({
                color: isSelected
                  ? '#FACC15'
                  : el.id === 'el-room-secret'
                    ? '#A855F7'
                    : '#D4A84A',
                transparent: true,
                opacity: isSelected ? 0.95 : el.id === 'el-room-main' ? 0.2 : 0.55,
              })
            );
            border.position.set(center.wx, 0.03, center.wz);
            border.userData = { elementId: el.id };
            groups.elementsGroup.add(border);
          }
        } else if (el.type === 'obstacle') {
          const isAltar = (el.label ?? '').toLowerCase().includes('altar');
          const isCrate =
            (el.label ?? '').toLowerCase().includes('caixa') ||
            (el.label ?? '').toLowerCase().includes('baú');
          const height = isAltar ? 0.65 : isCrate ? 0.72 : 1.35;
          const obsMesh = new THREE.Mesh(
            new THREE.BoxGeometry(w * 0.85, height, h * 0.72),
            new THREE.MeshStandardMaterial({
              map: isCrate ? textures.woodCrate : textures.wallBrick,
              color: isAltar ? '#9D7B3C' : isCrate ? '#C6996B' : '#7D8AA4',
              roughness: 0.74,
              metalness: isAltar ? 0.35 : 0.12,
              emissive: isSelected ? new THREE.Color('#7C3AED') : new THREE.Color('#000000'),
              emissiveIntensity: isSelected ? 0.45 : 0,
            })
          );
          obsMesh.position.set(center.wx, height / 2 + 0.02, center.wz);
          obsMesh.castShadow = true;
          obsMesh.receiveShadow = true;
          obsMesh.userData = { elementId: el.id };
          groups.elementsGroup.add(obsMesh);
        } else if (el.type === 'trap' && modeRef.current === 'gm') {
          const trapPad = new THREE.Mesh(
            new THREE.BoxGeometry(w * 0.84, 0.05, h * 0.84),
            new THREE.MeshStandardMaterial({
              color: '#DC2626',
              emissive: '#EF4444',
              emissiveIntensity: isSelected ? 1.5 : 0.8,
              transparent: true,
              opacity: 0.62,
              roughness: 0.4,
            })
          );
          trapPad.position.set(center.wx, 0.04, center.wz);
          trapPad.userData = { elementId: el.id };
          groups.elementsGroup.add(trapPad);
        }
      } else if (
        (el.type === 'wall' || el.type === 'door') &&
        typeof el.x1 === 'number' &&
        typeof el.y1 === 'number' &&
        typeof el.x2 === 'number' &&
        typeof el.y2 === 'number'
      ) {
        const p1 = pxToWorld(el.x1, el.y1, state);
        const p2 = pxToWorld(el.x2, el.y2, state);
        const dx = p2.wx - p1.wx;
        const dz = p2.wz - p1.wz;
        const len = Math.max(0.25, Math.hypot(dx, dz));
        const angle = Math.atan2(dz, dx);

        if (el.type === 'wall') {
          const wallH = 1.4;
          const wallMesh = new THREE.Mesh(
            new THREE.BoxGeometry(len, wallH, 0.3),
            new THREE.MeshStandardMaterial({
              map: textures.wallBrick,
              color: '#8EA2C2',
              roughness: 0.84,
              metalness: 0.08,
              emissive: isSelected ? new THREE.Color('#D4A84A') : new THREE.Color('#000000'),
              emissiveIntensity: isSelected ? 0.4 : 0,
            })
          );
          wallMesh.position.set((p1.wx + p2.wx) / 2, wallH / 2, (p1.wz + p2.wz) / 2);
          wallMesh.rotation.y = -angle;
          wallMesh.castShadow = true;
          wallMesh.receiveShadow = true;
          wallMesh.userData = { elementId: el.id };
          groups.elementsGroup.add(wallMesh);
        } else {
          const doorGroup = new THREE.Group();
          doorGroup.position.set(p1.wx, 0, p1.wz);
          doorGroup.rotation.y = -angle;

          const frameMat = new THREE.MeshStandardMaterial({
            color: '#6E5A3E',
            roughness: 0.62,
            metalness: 0.3,
          });
          const postL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.38, 0.34), frameMat);
          postL.position.set(0.09, 0.69, 0);
          const postR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.38, 0.34), frameMat);
          postR.position.set(len - 0.09, 0.69, 0);
          doorGroup.add(postL, postR);

          const leafPivot = new THREE.Group();
          leafPivot.position.set(0.14, 0, 0);
          leafPivot.rotation.y = el.doorOpen ? -Math.PI * 0.48 : 0;

          const leafMesh = new THREE.Mesh(
            new THREE.BoxGeometry(Math.max(0.3, len - 0.28), 1.28, 0.14),
            new THREE.MeshStandardMaterial({
              map: textures.woodCrate,
              color: el.doorOpen ? '#78B890' : '#C99449',
              roughness: 0.6,
              metalness: 0.25,
              emissive: isSelected ? new THREE.Color('#D4A84A') : new THREE.Color('#000000'),
              emissiveIntensity: isSelected ? 0.55 : 0,
            })
          );
          leafMesh.position.set(Math.max(0.3, len - 0.28) / 2, 0.64, 0);
          leafMesh.castShadow = true;
          leafMesh.userData = { elementId: el.id };
          leafPivot.add(leafMesh);
          doorGroup.add(leafPivot);

          groups.elementsGroup.add(doorGroup);
        }
      }
    }

    // 4. Miniaturas 3D estilizadas reais sobre o cenário ilustrado (orientadas para o inimigo!)
    while (groups.tokensGroup.children.length > 0) {
      const child = groups.tokensGroup.children[0];
      groups.tokensGroup.remove(child);
      disposeObject3D(child);
    }
    miniaturesMapRef.current.clear();

    const defeatedMap = new Map<string, boolean>();
    const chars = charactersRef.current;

    for (const tok of state.tokens) {
      const isSelected = tok.id === selectedTokenIdRef.current;
      const isActiveTurn = tok.id === state.activeTurnTokenId;
      const handle = buildMiniature3D(tok, textures.contactShadow, isSelected, isActiveTurn);
      const pos = pxToWorld(tok.x, tok.y, state);
      handle.group.position.set(pos.wx, 0.02, pos.wz);
      applyMiniatureCombatFacing(handle, computeCombatFacing(tok, state.tokens));
      groups.tokensGroup.add(handle.group);
      miniaturesMapRef.current.set(tok.id, handle);

      const linkedChar = findLinkedCharacterForToken(tok, chars);
      defeatedMap.set(tok.id, isTokenDefeated(tok, linkedChar));
    }

    if (combatControllerRef.current) {
      combatControllerRef.current.syncDefeatedStates(
        defeatedMap,
        performance.now(),
        !hasSyncedTokensOnceRef.current
      );
      hasSyncedTokensOnceRef.current = true;
    }

    // 5. Névoa de Guerra 3D (Mestre: demarcação escura rente ao piso sem véu roxo; Jogador: escuridão sólida)
    while (groups.fogGroup.children.length > 0) {
      const child = groups.fogGroup.children[0];
      groups.fogGroup.remove(child);
      disposeObject3D(child);
    }

    if (state.fogOfWarEnabled) {
      const fogStep = cell;
      const isGm = modeRef.current === 'gm';
      const fogMat = new THREE.MeshStandardMaterial({
        color: isGm ? '#090912' : '#05050A',
        emissive: '#000000',
        emissiveIntensity: 0,
        roughness: 0.96,
        metalness: 0,
        envMapIntensity: 0.05,
        transparent: isGm,
        opacity: isGm ? 0.34 : 1.0,
        depthWrite: !isGm,
      });

      const unrevealedCoords: Array<{ wx: number; wz: number }> = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = c * fogStep + fogStep / 2;
          const cy = r * fogStep + fogStep / 2;
          if (!isPointRevealed(cx, cy, state.revealedZones)) {
            unrevealedCoords.push(pxToWorld(cx, cy, state));
          }
        }
      }

      if (unrevealedCoords.length > 0) {
        const fogGeo = new THREE.BoxGeometry(1.02, isGm ? 0.024 : 2.1, ISO_Z_COMP * 1.02);
        const instanced = new THREE.InstancedMesh(fogGeo, fogMat, unrevealedCoords.length);
        const dummy = new THREE.Object3D();
        unrevealedCoords.forEach((pt, idx) => {
          dummy.position.set(pt.wx, isGm ? 0.032 : 1.05, pt.wz);
          dummy.updateMatrix();
          instanced.setMatrixAt(idx, dummy.matrix);
        });
        instanced.instanceMatrix.needsUpdate = true;
        groups.fogGroup.add(instanced);
      }
    }
  };

  useEffect(() => {
    const mount = mountRef.current;
    const container = containerRef.current;
    if (!mount || !container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      const testCanvas = document.createElement('canvas');
      const testGl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
      if (!testGl) {
        setWebglFallback(true);
        return;
      }
      const isSoftwareGl = detectSoftwareGl(testGl);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      mount.innerHTML = '';
      mount.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setWebglFallback(true);
      };
      const handleContextRestored = () => {
        setWebglFallback(false);
        syncDynamicScene.current();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const gl = renderer.getContext();
      const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
      maxAnisotropyRef.current = maxAnisotropy;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#06050B');

      // Reflexo ambiental controlado (apenas brilho metálico sutil nas bases, sem lavar o cenário)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.25;
      pmrem.dispose();

      const width = Math.max(320, container.clientWidth);
      const height = Math.max(260, container.clientHeight);
      const camera = new THREE.PerspectiveCamera(29, width / height, 0.5, 160);
      cameraRef.current = camera;
      renderer.setSize(width, height, false);

      // Iluminação física calibrada: sombras profundas, cores saturadas e contraste nítido
      const hemi = new THREE.HemisphereLight('#92B4E6', '#120F1C', 0.34);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight('#FFE4BA', 2.25);
      keyLight.position.set(7.5, 16.5, 9.5);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 48;
      keyLight.shadow.camera.left = -16;
      keyLight.shadow.camera.right = 16;
      keyLight.shadow.camera.top = 13.5;
      keyLight.shadow.camera.bottom = -13.5;
      keyLight.shadow.bias = -0.00025;
      keyLight.shadow.normalBias = 0.025;
      keyLight.shadow.radius = 2.2;
      scene.add(keyLight);

      // Contraluz fria sutil para dar recorte e volume 3D às miniaturas e bases sem achatar sombras
      const rimFill = new THREE.DirectionalLight('#7CC4FA', 0.42);
      rimFill.position.set(-10, 8.5, -8);
      scene.add(rimFill);

      // Reflexo turquesa localizado apenas sobre o canal de água subterrâneo
      const canalBounce = new THREE.PointLight('#18D4EE', 2.0, 7.2, 2.0);
      canalBounce.position.set(-7.8, 1.3, 6.2);
      scene.add(canalBounce);

      // Brilho arcano contido exatamente sobre o círculo rúnico (sem tingir o restante do piso)
      const runeBounce = new THREE.PointLight('#A855F7', 1.2, 4.6, 2.0);
      runeBounce.position.set(8.4, 1.1, 6.4);
      scene.add(runeBounce);

      // Tochas dinâmicas quentes posicionadas sobre as arandelas reais das paredes do cenário
      const torchLights: Array<{ light: THREE.PointLight; phase: number; baseIntensity: number }> = [];
      const torchCoords = [
        { x: -3.9, z: -10.2, intensity: 5.2 },
        { x: 3.9, z: -10.2, intensity: 5.2 },
        { x: -12.0, z: -4.1, intensity: 4.8 },
        { x: -12.6, z: 2.9, intensity: 4.6 },
        { x: 11.8, z: -4.8, intensity: 4.8 },
        { x: 12.8, z: 1.8, intensity: 4.6 },
      ];
      torchCoords.forEach((tc, i) => {
        const light = new THREE.PointLight('#FF8A22', tc.intensity, 9.2, 2.0);
        light.position.set(tc.x, 2.1, tc.z);
        scene.add(light);
        torchLights.push({ light, phase: i * 1.7, baseIntensity: tc.intensity });
      });

      const textures = createDungeonTextures(maxAnisotropy);
      texturesRef.current = textures;

      // Plano principal do Mapa Ilustrado de Fantasia (aspecto 16:9 perfeitamente compensado!)
      const boardCols = Math.max(
        18,
        Math.round(mapStateRef.current.width / (mapStateRef.current.gridSizePx || 48))
      );
      const boardRows = Math.max(
        10,
        Math.round(mapStateRef.current.height / (mapStateRef.current.gridSizePx || 48))
      );

      const illustratedPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(boardCols, boardRows * ISO_Z_COMP),
        new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          roughness: 0.86,
          metalness: 0.05,
          envMapIntensity: 0.08,
        })
      );
      illustratedPlane.rotation.x = -Math.PI / 2;
      illustratedPlane.position.y = 0;
      illustratedPlane.receiveShadow = true;
      scene.add(illustratedPlane);

      const gridGroup = new THREE.Group();
      const elementsGroup = new THREE.Group();
      const tokensGroup = new THREE.Group();
      const fogGroup = new THREE.Group();
      const previewGroup = new THREE.Group();
      const pingGroup = new THREE.Group();
      const combatVfxGroup = new THREE.Group();
      scene.add(
        gridGroup,
        elementsGroup,
        tokensGroup,
        fogGroup,
        previewGroup,
        pingGroup,
        combatVfxGroup
      );

      combatControllerRef.current = new CombatAnimationController(combatVfxGroup);
      hasSyncedTokensOnceRef.current = false;

      dynamicGroupsRef.current = {
        gridGroup,
        elementsGroup,
        tokensGroup,
        fogGroup,
        previewGroup,
        pingGroup,
        illustratedPlane,
      };

      loadedMapUrlRef.current = null;
      syncDynamicScene.current();

      // Raycasting pré-alocado (zero GC no loop)
      const raycaster = new THREE.Raycaster();
      const pointerNdc = new THREE.Vector2();
      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hitPoint = new THREE.Vector3();
      const projScratch = new THREE.Vector3();

      let draggingTokenId: string | null = null;
      let isPanning = false;
      let panLastX = 0;
      let panLastY = 0;
      let isDrawingRect = false;

      const updatePointer = (ev: PointerEvent | MouseEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      };

      const raycastGround = (): { wx: number; wz: number } | null => {
        raycaster.setFromCamera(pointerNdc, camera);
        const ok = raycaster.ray.intersectPlane(groundPlane, hitPoint);
        if (!ok) return null;
        return { wx: hitPoint.x, wz: hitPoint.z };
      };

      const raycastToken = (): string | null => {
        raycaster.setFromCamera(pointerNdc, camera);
        const proxies: THREE.Object3D[] = [];
        miniaturesMapRef.current.forEach((h) => proxies.push(h.hitProxy));
        const hits = raycaster.intersectObjects(proxies, false);
        if (hits.length > 0) {
          return (hits[0].object.userData.tokenId as string) || null;
        }
        return null;
      };

      const raycastElement = (): string | null => {
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(elementsGroup.children, true);
        for (const hit of hits) {
          const id = hit.object.userData.elementId as string | undefined;
          if (id) return id;
        }
        return null;
      };

      const clearPreview = () => {
        while (previewGroup.children.length > 0) {
          const child = previewGroup.children[0];
          previewGroup.remove(child);
          disposeObject3D(child);
        }
      };

      const updatePreviewMesh = (preview: DragPreviewRect) => {
        clearPreview();
        const state = mapStateRef.current;
        const tool = activeToolRef.current;
        const p1 = pxToWorld(preview.startPx, preview.startPy, state);
        const p2 = pxToWorld(preview.curPx, preview.curPy, state);

        if (tool === 'wall' || tool === 'door') {
          const dx = p2.wx - p1.wx;
          const dz = p2.wz - p1.wz;
          const len = Math.max(0.2, Math.hypot(dx, dz));
          const angle = Math.atan2(dz, dx);
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(len, 1.2, 0.25),
            new THREE.MeshBasicMaterial({
              color: tool === 'door' ? '#FBBF24' : '#9E82FF',
              transparent: true,
              opacity: 0.55,
            })
          );
          mesh.position.set((p1.wx + p2.wx) / 2, 0.6, (p1.wz + p2.wz) / 2);
          mesh.rotation.y = -angle;
          previewGroup.add(mesh);
        } else {
          const w = Math.max(0.3, Math.abs(p2.wx - p1.wx));
          const h = Math.max(0.3, Math.abs(p2.wz - p1.wz));
          const color =
            tool === 'fogReveal'
              ? '#22C55E'
              : tool === 'fogHide'
                ? '#7C3AED'
                : tool === 'trap'
                  ? '#EF4444'
                  : '#D4A84A';
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(w, 0.16, h),
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: 0.42,
            })
          );
          mesh.position.set((p1.wx + p2.wx) / 2, 0.15, (p1.wz + p2.wz) / 2);
          previewGroup.add(mesh);
        }
      };

      const spawnPing = (wx: number, wz: number) => {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.18, 0.34, 28),
          new THREE.MeshBasicMaterial({
            color: '#C084FC',
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.95,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(wx, 0.08, wz);
        pingGroup.add(ring);
        activePingsRef.current.push({ mesh: ring, bornAt: performance.now() });
      };

      const canDragToken = (tok: MapToken): boolean => {
        if (modeRef.current === 'gm') return true;
        return (
          allowMoveRef.current &&
          tok.kind === 'pc' &&
          tok.ownerUserId === currentUserIdRef.current
        );
      };

      const handlePointerDown = (ev: PointerEvent) => {
        updatePointer(ev);
        const state = mapStateRef.current;
        const tool = activeToolRef.current;

        if (ev.button === 2 || ev.button === 1 || tool === 'pan') {
          isPanning = true;
          panLastX = ev.clientX;
          panLastY = ev.clientY;
          renderer.domElement.setPointerCapture(ev.pointerId);
          return;
        }

        if (ev.button !== 0) return;

        if (modeRef.current === 'player' && tool === 'freeArea') {
          const ground = raycastGround();
          if (ground) {
            spawnPing(ground.wx, ground.wz);
            const pxPt = worldToPx(ground.wx, ground.wz, state);
            onMapPingRef.current?.(Math.round(pxPt.px), Math.round(pxPt.py));
          }
          return;
        }

        if (modeRef.current === 'gm' && tool === 'token') {
          const ground = raycastGround();
          if (ground) {
            const pt = worldToPx(ground.wx, ground.wz, state);
            const sx = state.snapToGrid ? snapCoord(pt.px, state.gridSizePx) : Math.round(pt.px);
            const sy = state.snapToGrid ? snapCoord(pt.py, state.gridSizePx) : Math.round(pt.py);
            onRequestTokenModalRef.current?.(sx, sy);
          }
          return;
        }

        if (
          modeRef.current === 'gm' &&
          ['room', 'corridor', 'wall', 'door', 'obstacle', 'trap', 'fogReveal', 'fogHide'].includes(
            tool
          )
        ) {
          const ground = raycastGround();
          if (ground) {
            const pt = worldToPx(ground.wx, ground.wz, state);
            const sx = state.snapToGrid ? snapCoord(pt.px, state.gridSizePx) : Math.round(pt.px);
            const sy = state.snapToGrid ? snapCoord(pt.py, state.gridSizePx) : Math.round(pt.py);
            isDrawingRect = true;
            dragPreviewRef.current = { startPx: sx, startPy: sy, curPx: sx, curPy: sy };
            renderer.domElement.setPointerCapture(ev.pointerId);
          }
          return;
        }

        const hitTokenId = raycastToken();
        if (hitTokenId) {
          onSelectTokenRef.current(hitTokenId);
          onSelectElementRef.current(null);
          const tok = state.tokens.find((t) => t.id === hitTokenId);
          if (tok && canDragToken(tok)) {
            draggingTokenId = hitTokenId;
            renderer.domElement.setPointerCapture(ev.pointerId);
          }
          return;
        }

        if (modeRef.current === 'gm') {
          const hitElId = raycastElement();
          if (hitElId) {
            onSelectElementRef.current(hitElId);
            onSelectTokenRef.current(null);
            return;
          }
        }

        onSelectTokenRef.current(null);
        onSelectElementRef.current(null);
        isPanning = true;
        panLastX = ev.clientX;
        panLastY = ev.clientY;
        renderer.domElement.setPointerCapture(ev.pointerId);
      };

      const handlePointerMove = (ev: PointerEvent) => {
        updatePointer(ev);
        const state = mapStateRef.current;

        if (isPanning) {
          const dx = ev.clientX - panLastX;
          const dy = ev.clientY - panLastY;
          panLastX = ev.clientX;
          panLastY = ev.clientY;
          const panSpeed = 0.025 / zoomScaleRef.current;
          targetRef.current.x = clamp(targetRef.current.x - dx * panSpeed, -9, 9);
          targetRef.current.z = clamp(targetRef.current.z - dy * panSpeed * 1.25, -7, 7);
          return;
        }

        if (draggingTokenId) {
          const ground = raycastGround();
          const handle = miniaturesMapRef.current.get(draggingTokenId);
          if (ground && handle) {
            const pt = worldToPx(ground.wx, ground.wz, state);
            const sx = state.snapToGrid
              ? snapCoord(pt.px, state.gridSizePx) + state.gridSizePx / 2
              : pt.px;
            const sy = state.snapToGrid
              ? snapCoord(pt.py, state.gridSizePx) + state.gridSizePx / 2
              : pt.py;
            const snappedWorld = pxToWorld(sx, sy, state);
            handle.group.position.set(snappedWorld.wx, 0.14, snappedWorld.wz);
            const draggedTok = state.tokens.find((t) => t.id === draggingTokenId);
            if (draggedTok) {
              const liveYaw = computeCombatFacing(
                { ...draggedTok, x: Math.round(sx), y: Math.round(sy), facingAngle: undefined },
                state.tokens
              );
              applyMiniatureCombatFacing(handle, liveYaw);
            }
          }
          return;
        }

        if (isDrawingRect && dragPreviewRef.current) {
          const ground = raycastGround();
          if (ground) {
            const pt = worldToPx(ground.wx, ground.wz, state);
            dragPreviewRef.current.curPx = state.snapToGrid
              ? snapCoord(pt.px, state.gridSizePx)
              : Math.round(pt.px);
            dragPreviewRef.current.curPy = state.snapToGrid
              ? snapCoord(pt.py, state.gridSizePx)
              : Math.round(pt.py);
            updatePreviewMesh(dragPreviewRef.current);
          }
          return;
        }

        const hoverId = raycastToken();
        setHoveredTokenId((prev) => (prev === hoverId ? prev : hoverId));
      };

      const handlePointerUp = (ev: PointerEvent) => {
        if (renderer.domElement.hasPointerCapture(ev.pointerId)) {
          renderer.domElement.releasePointerCapture(ev.pointerId);
        }

        if (isPanning) {
          isPanning = false;
          return;
        }

        const state = mapStateRef.current;

        if (draggingTokenId) {
          const tokId = draggingTokenId;
          draggingTokenId = null;
          const handle = miniaturesMapRef.current.get(tokId);
          if (handle) {
            const pxPt = worldToPx(handle.group.position.x, handle.group.position.z, state);
            const finalX = Math.round(pxPt.px);
            const finalY = Math.round(pxPt.py);
            const tok = state.tokens.find((t) => t.id === tokId);
            const nextFacing = tok
              ? computeCombatFacing({ ...tok, x: finalX, y: finalY, facingAngle: undefined }, state.tokens)
              : undefined;
            handle.group.position.y = 0.02;
            if (typeof nextFacing === 'number') {
              applyMiniatureCombatFacing(handle, nextFacing);
            }
            onMoveTokenRef.current(tokId, finalX, finalY, nextFacing);
          }
          return;
        }

        if (isDrawingRect && dragPreviewRef.current) {
          const preview = dragPreviewRef.current;
          isDrawingRect = false;
          dragPreviewRef.current = null;
          clearPreview();

          const tool = activeToolRef.current;
          const x = Math.min(preview.startPx, preview.curPx);
          const y = Math.min(preview.startPy, preview.curPy);
          const w = Math.abs(preview.curPx - preview.startPx);
          const h = Math.abs(preview.curPy - preview.startPy);

          if (!onCommitMapRef.current) return;

          if (tool === 'fogReveal' && w >= 24 && h >= 24) {
            const nextZones = [
              ...state.revealedZones,
              { id: `fog-${Date.now()}`, x, y, width: w, height: h },
            ];
            onCommitMapRef.current(
              { ...state, revealedZones: nextZones, updatedAt: new Date().toISOString() },
              { eventSummary: 'Revelou uma nova área do mapa na névoa de guerra.', eventCategory: 'fog' }
            );
            return;
          }

          if (tool === 'fogHide' && w >= 24 && h >= 24) {
            const nextZones = subtractRectFromZones(state.revealedZones, { x, y, width: w, height: h });
            onCommitMapRef.current(
              { ...state, revealedZones: nextZones, updatedAt: new Date().toISOString() },
              { eventSummary: 'Ocultou uma área do mapa sob a névoa de guerra.', eventCategory: 'fog' }
            );
            return;
          }

          if ((tool === 'wall' || tool === 'door') && Math.hypot(w, h) >= 20) {
            const newEl: MapElement = {
              id: `el-${Date.now()}`,
              type: tool,
              x1: preview.startPx,
              y1: preview.startPy,
              x2: preview.curPx,
              y2: preview.curPy,
              doorOpen: tool === 'door' ? false : undefined,
              label: tool === 'door' ? 'Porta' : 'Parede',
              color: tool === 'door' ? '#D4A84A' : '#8EA2C2',
            };
            onCommitMapRef.current(
              {
                ...state,
                elements: [...state.elements, newEl],
                updatedAt: new Date().toISOString(),
              },
              {
                eventSummary:
                  tool === 'door'
                    ? 'Adicionou uma porta tática ao tabuleiro.'
                    : 'Ergueu uma parede de pedra no mapa.',
                eventCategory: 'map',
              }
            );
            onSelectElementRef.current(newEl.id);
            return;
          }

          if (
            (tool === 'room' || tool === 'corridor' || tool === 'obstacle' || tool === 'trap') &&
            w >= 24 &&
            h >= 24
          ) {
            const newEl: MapElement = {
              id: `el-${Date.now()}`,
              type: tool,
              x,
              y,
              width: w,
              height: h,
              label:
                tool === 'room'
                  ? 'Nova Sala'
                  : tool === 'corridor'
                    ? 'Corredor'
                    : tool === 'trap'
                      ? 'Armadilha Oculta'
                      : 'Obstáculo',
              hiddenFromPlayers: tool === 'trap',
            };
            onCommitMapRef.current(
              {
                ...state,
                elements: [...state.elements, newEl],
                updatedAt: new Date().toISOString(),
              },
              {
                eventSummary:
                  tool === 'trap'
                    ? 'Posicionou uma armadilha secreta no mapa.'
                    : `Adicionou ${newEl.label?.toLowerCase()} ao tabuleiro.`,
                eventCategory: 'map',
                gmOnly: tool === 'trap',
              }
            );
            onSelectElementRef.current(newEl.id);
          }
        }
      };

      const handleDoubleClick = (ev: MouseEvent) => {
        if (modeRef.current !== 'gm' || !onCommitMapRef.current) return;
        updatePointer(ev);
        const hitElId = raycastElement();
        if (!hitElId) return;
        const state = mapStateRef.current;
        const target = state.elements.find((e) => e.id === hitElId);
        if (target && target.type === 'door') {
          const toggled = !target.doorOpen;
          onCommitMapRef.current(
            {
              ...state,
              elements: state.elements.map((e) =>
                e.id === hitElId ? { ...e, doorOpen: toggled } : e
              ),
              updatedAt: new Date().toISOString(),
            },
            {
              eventSummary: toggled
                ? `Abriu "${target.label || 'Porta'}".`
                : `Fechou "${target.label || 'Porta'}".`,
              eventCategory: 'map',
            }
          );
        }
      };

      const handleWheel = (ev: WheelEvent) => {
        ev.preventDefault();
        const delta = ev.deltaY < 0 ? 10 : -10;
        const next = clamp(Math.round(zoomScaleRef.current * 100) + delta, 60, 195);
        zoomScaleRef.current = next / 100;
        setZoomPct(next);
      };

      const handleContextMenu = (ev: MouseEvent) => ev.preventDefault();

      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      renderer.domElement.addEventListener('pointermove', handlePointerMove);
      renderer.domElement.addEventListener('pointerup', handlePointerUp);
      renderer.domElement.addEventListener('dblclick', handleDoubleClick);
      renderer.domElement.addEventListener('wheel', handleWheel, { passive: false });
      renderer.domElement.addEventListener('contextmenu', handleContextMenu);

      const resizeObserver = new ResizeObserver(() => {
        if (!container) return;
        const w = Math.max(240, container.clientWidth);
        const h = Math.max(220, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      });
      resizeObserver.observe(container);

      let disposed = false;
      let rafId = 0;
      let timerId = 0;
      let lastBadgeSync = 0;

      const afterDraw = (cb: () => void) => {
        if (disposed) return;
        if (!isSoftwareGl) {
          rafId = requestAnimationFrame(cb);
          return;
        }
        const gl2 = gl as WebGL2RenderingContext;
        if (typeof gl2.fenceSync === 'function') {
          const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl2.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl2.deleteSync(sync);
              return;
            }
            if (!sync || gl2.clientWaitSync(sync, 0, 0) !== gl2.TIMEOUT_EXPIRED) {
              if (sync) gl2.deleteSync(sync);
              timerId = window.setTimeout(cb, 75);
            } else {
              timerId = window.setTimeout(poll, 16);
            }
          };
          poll();
        } else {
          timerId = window.setTimeout(cb, 85);
        }
      };

      let lastTickNow = performance.now();

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dtSec = Math.max(0.001, Math.min(0.08, (now - lastTickNow) * 0.001));
        lastTickNow = now;
        const t = now * 0.001;

        // Câmera isométrica calibrada sobre o mapa ilustrado 16:9
        const baseDist = 23.5 / zoomScaleRef.current;
        camera.position.set(
          targetRef.current.x,
          baseDist * 0.68,
          targetRef.current.z + baseDist * 0.72
        );
        camera.lookAt(targetRef.current);

        // Cintilação quente das tochas sobre as pedras, paredes e armaduras das miniaturas
        for (const torch of torchLights) {
          const flicker =
            1 + Math.sin(t * 7.2 + torch.phase) * 0.14 + Math.cos(t * 12.6 + torch.phase) * 0.08;
          torch.light.intensity = torch.baseIntensity * flicker;
        }

        // Controlador 3D de animações de combate (espada, magia, escudo, dano, monstro, derrotado 0 PV)
        const combatControlled = combatControllerRef.current
          ? combatControllerRef.current.update(now, dtSec, miniaturesMapRef.current)
          : null;

        // Animações ociosas reutilizadas (respiração sutil + aura arcana) apenas para miniaturas vivas fora de combate
        let idx = 0;
        miniaturesMapRef.current.forEach((handle, tokId) => {
          idx += 1;
          const isDefeated = combatControllerRef.current?.isTokenLockedDefeated(tokId) ?? false;
          if (handle.magicOrb) {
            handle.magicOrb.visible = !isDefeated;
            if (!isDefeated) {
              handle.magicOrb.rotation.z = t * 1.4;
              const s = 1 + Math.sin(t * 4.2 + idx) * 0.08;
              handle.magicOrb.scale.setScalar(s);
            }
          }

          if (combatControlled && combatControlled.has(tokId)) {
            return;
          }

          handle.bodyPivot.position.set(0, handle.isProp ? 0.015 : 0.085, 0);
          handle.bodyPivot.scale.y = 1 + Math.sin(t * 2.3 + idx * 0.9) * 0.016;
        });

        for (let i = activePingsRef.current.length - 1; i >= 0; i--) {
          const ping = activePingsRef.current[i];
          const age = (now - ping.bornAt) / 1400;
          if (age >= 1) {
            pingGroup.remove(ping.mesh);
            disposeObject3D(ping.mesh);
            activePingsRef.current.splice(i, 1);
          } else {
            ping.mesh.scale.setScalar(1 + age * 4.2);
            (ping.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - age) * 0.9;
          }
        }

        renderer.render(scene, camera);

        if (now - lastBadgeSync > 85) {
          lastBadgeSync = now;
          const rectW = renderer.domElement.clientWidth;
          const rectH = renderer.domElement.clientHeight;
          const nextBadges: ScreenBadge[] = [];
          const chars = charactersRef.current;
          const curState = mapStateRef.current;

          for (const tok of curState.tokens) {
            const handle = miniaturesMapRef.current.get(tok.id);
            if (!handle) continue;
            const linkedChar = findLinkedCharacterForToken(tok, chars);
            const hpRes = linkedChar?.sheet.resources.find((r) => r.key === 'hp');
            const effectiveHpCurrent = hpRes?.current ?? tok.hpCurrent;
            const effectiveHpMax = hpRes?.max ?? tok.hpMax;
            const defeated = isTokenDefeated(tok, linkedChar);

            projScratch.set(
              handle.group.position.x,
              handle.group.position.y + (defeated ? 0.55 : handle.visualHeight + 0.14),
              handle.group.position.z
            );
            projScratch.project(camera);
            if (projScratch.z > 1) continue;
            const sx = (projScratch.x * 0.5 + 0.5) * rectW;
            const sy = (-projScratch.y * 0.5 + 0.5) * rectH;
            if (sx < -40 || sx > rectW + 40 || sy < -30 || sy > rectH + 30) continue;

            nextBadges.push({
              tokenId: tok.id,
              name: tok.name,
              x: sx,
              y: sy,
              hpCurrent: effectiveHpCurrent,
              hpMax: effectiveHpMax,
              kind: tok.kind,
              conditions: tok.conditions,
              isSelected: tok.id === selectedTokenIdRef.current,
              isActiveTurn: tok.id === curState.activeTurnTokenId,
            });
          }
          setBadges(nextBadges);
        }

        afterDraw(tick);
      };

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        clearTimeout(timerId);
        resizeObserver.disconnect();
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener('pointerup', handlePointerUp);
        renderer.domElement.removeEventListener('dblclick', handleDoubleClick);
        renderer.domElement.removeEventListener('wheel', handleWheel);
        renderer.domElement.removeEventListener('contextmenu', handleContextMenu);

        combatControllerRef.current?.dispose();
        combatControllerRef.current = null;
        disposeObject3D(scene);
        envTex.dispose();
        textures.dispose();
        if (mapImgTextureRef.current) {
          mapImgTextureRef.current.dispose();
          mapImgTextureRef.current = null;
        }
        if (mapDetailMapsRef.current) {
          mapDetailMapsRef.current.dispose();
          mapDetailMapsRef.current = null;
        }
        renderer.dispose();
        dynamicGroupsRef.current = null;
      };
    } catch {
      setWebglFallback(true);
    }
  }, []);

  useEffect(() => {
    syncDynamicScene.current();
  }, [mapState, characters, selectedTokenId, selectedElementId, mode]);

  const selectedToken = useMemo(
    () => mapState.tokens.find((t) => t.id === selectedTokenId) ?? null,
    [mapState.tokens, selectedTokenId]
  );

  const selectedElement = useMemo(
    () => mapState.elements.find((e) => e.id === selectedElementId) ?? null,
    [mapState.elements, selectedElementId]
  );

  const mutateSelectedToken = (updater: (tok: MapToken) => MapToken, summary?: string) => {
    if (!selectedToken || !onCommitMap) return;
    const nextTokens = mapState.tokens.map((t) =>
      t.id === selectedToken.id ? updater(t) : t
    );
    onCommitMap(
      { ...mapState, tokens: nextTokens, updatedAt: new Date().toISOString() },
      summary ? { eventSummary: summary, eventCategory: 'token' } : undefined
    );
  };

  const deleteSelectedToken = () => {
    if (!selectedToken || !onCommitMap) return;
    onCommitMap(
      {
        ...mapState,
        tokens: mapState.tokens.filter((t) => t.id !== selectedToken.id),
        updatedAt: new Date().toISOString(),
      },
      { eventSummary: `Removeu a miniatura ${selectedToken.name} do tabuleiro.`, eventCategory: 'token' }
    );
    onSelectToken(null);
  };

  const deleteSelectedElement = () => {
    if (!selectedElement || !onCommitMap) return;
    onCommitMap(
      {
        ...mapState,
        elements: mapState.elements.filter((e) => e.id !== selectedElement.id),
        updatedAt: new Date().toISOString(),
      },
      { eventSummary: `Removeu "${selectedElement.label || selectedElement.type}" do mapa.`, eventCategory: 'map' }
    );
    onSelectElement(null);
  };

  const toggleSelectedDoor = () => {
    if (!selectedElement || selectedElement.type !== 'door' || !onCommitMap) return;
    const nextOpen = !selectedElement.doorOpen;
    onCommitMap(
      {
        ...mapState,
        elements: mapState.elements.map((e) =>
          e.id === selectedElement.id ? { ...e, doorOpen: nextOpen } : e
        ),
        updatedAt: new Date().toISOString(),
      },
      {
        eventSummary: nextOpen
          ? `Abriu a porta "${selectedElement.label || 'Porta'}".`
          : `Fechou a porta "${selectedElement.label || 'Porta'}".`,
        eventCategory: 'map',
      }
    );
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[240px] bg-[#07060D] overflow-hidden select-none"
    >
      {/* Container WebGL isolado — sem filhos React nem backdrop-filter */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {webglFallback && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0D0B16] p-6 text-center">
          <img
            src={mapState.backgroundImageUrl || fortalezaDungeonMapUrl}
            alt="Cenário ilustrado da Fortaleza Perdida"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <p className="relative z-10 px-4 py-2 rounded-lg bg-[#0D0A18]/90 border border-[#D4A84A]/60 text-sm text-[#F4D58D]">
            WebGL indisponível neste navegador. Recarregue ou ative aceleração gráfica para exibir as miniaturas 3D.
          </p>
        </div>
      )}

      {/* Etiquetas projetadas 2D das miniaturas (hover / seleção / turno ativo) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {badges.map((b) => {
          const visible = b.isSelected || b.isActiveTurn || hoveredTokenId === b.tokenId;
          if (!visible) return null;
          const pct =
            typeof b.hpCurrent === 'number' && typeof b.hpMax === 'number' && b.hpMax > 0
              ? Math.max(0, Math.min(100, Math.round((b.hpCurrent / b.hpMax) * 100)))
              : null;

          return (
            <div
              key={b.tokenId}
              className="absolute -translate-x-1/2 -translate-y-full px-2.5 py-1 rounded-md bg-[#0E0B18]/92 border border-[#D4A84A]/65 shadow-lg text-center"
              style={{ left: `${b.x}px`, top: `${b.y}px` }}
            >
              <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    b.kind === 'monster'
                      ? 'bg-[#EF4444]'
                      : b.kind === 'pc'
                        ? 'bg-[#22D3EE]'
                        : 'bg-[#EAB848]'
                  }`}
                />
                <span className="text-[11px] font-semibold text-[#F6F1E6]">{b.name}</span>
                {b.isActiveTurn && (
                  <span className="text-[9px] uppercase tracking-wider px-1 rounded bg-[#D4A84A]/25 text-[#F4D58D] font-semibold">
                    Turno
                  </span>
                )}
              </div>
              {pct !== null && (
                <div className="mt-1 w-24 h-1.5 rounded-full bg-[#1F1A30] overflow-hidden mx-auto">
                  <div
                    className={`h-full rounded-full ${
                      b.kind === 'monster' ? 'bg-[#EF4444]' : 'bg-[#4ADE80]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
              {b.conditions && b.conditions.length > 0 && (
                <div className="mt-0.5 text-[9px] text-[#C4B5FD] truncate max-w-[130px]">
                  {b.conditions.join(' • ')}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pilha de Zoom flutuante no canto inferior direito */}
      <div className="absolute bottom-3 right-3 z-20 flex flex-col items-center rounded-lg bg-[#120F1E]/92 border border-[#4E3F6E]/70 shadow-[0_6px_24px_rgba(0,0,0,0.65)] overflow-hidden">
        <button
          type="button"
          onClick={() => applyZoomPct(zoomPct + 15)}
          title="Aumentar zoom"
          aria-label="Aumentar zoom"
          className="w-8 h-8 flex items-center justify-center text-[#EAE4F4] hover:bg-[#282040] hover:text-[#F4D58D] border-b border-[#2D2446] transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => applyZoomPct(zoomPct - 15)}
          title="Reduzir zoom"
          aria-label="Reduzir zoom"
          className="w-8 h-8 flex items-center justify-center text-[#EAE4F4] hover:bg-[#282040] hover:text-[#F4D58D] border-b border-[#2D2446] transition-colors cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={resetView}
          title="Centralizar mapa (100%)"
          aria-label="Centralizar mapa"
          className="w-8 h-8 flex items-center justify-center text-[#EAE4F4] hover:bg-[#282040] hover:text-[#F4D58D] border-b border-[#2D2446] transition-colors cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <span className="w-8 py-1 text-center text-[10px] font-semibold tabular-nums text-[#E2D9F3]">
          {zoomPct}%
        </span>
      </div>

      {/* Barra contextual de edição da miniatura selecionada (Mestre) */}
      {mode === 'gm' && selectedToken && onCommitMap && (
        <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#120F1E]/95 border border-[#D4A84A]/65 shadow-xl max-w-[calc(100%-64px)]">
          <span className="text-xs font-semibold text-[#F4D58D] pr-1.5 border-r border-[#332A4E]">
            {selectedToken.name}
          </span>

          <select
            aria-label="Modelo 3D da miniatura"
            value={selectedToken.archetype || 'warrior'}
            onChange={(e) =>
              mutateSelectedToken(
                (t) => ({ ...t, archetype: e.target.value as MiniatureArchetype }),
                `Alterou o modelo 3D de ${selectedToken.name}.`
              )
            }
            className="px-1.5 py-1 rounded bg-[#1B162C] border border-[#352C52] text-[11px] text-[#EAE4F4] focus:outline-none focus:border-[#D4A84A]"
          >
            {ARCHETYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Tamanho da miniatura"
            value={selectedToken.sizeCells}
            onChange={(e) =>
              mutateSelectedToken(
                (t) => ({ ...t, sizeCells: Number(e.target.value) }),
                `Redimensionou ${selectedToken.name} no tabuleiro.`
              )
            }
            className="px-1.5 py-1 rounded bg-[#1B162C] border border-[#352C52] text-[11px] text-[#EAE4F4] focus:outline-none focus:border-[#D4A84A]"
          >
            <option value={1}>1×1</option>
            <option value={2}>2×2</option>
            <option value={3}>3×3</option>
          </select>

          <button
            type="button"
            title="Girar miniatura à esquerda"
            onClick={() =>
              mutateSelectedToken((t) => ({
                ...t,
                facingAngle: (t.facingAngle ?? computeCombatFacing(t, mapState.tokens)) + Math.PI / 4,
              }))
            }
            className="p-1 rounded bg-[#1B162C] border border-[#352C52] text-[#D8D1E2] hover:text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            title="Girar miniatura à direita"
            onClick={() =>
              mutateSelectedToken((t) => ({
                ...t,
                facingAngle: (t.facingAngle ?? computeCombatFacing(t, mapState.tokens)) - Math.PI / 4,
              }))
            }
            className="p-1 rounded bg-[#1B162C] border border-[#352C52] text-[#D8D1E2] hover:text-[#F4D58D] hover:border-[#D4A84A] cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            title={selectedToken.visibleToPlayers ? 'Ocultar dos jogadores' : 'Tornar visível aos jogadores'}
            onClick={() =>
              mutateSelectedToken(
                (t) => ({ ...t, visibleToPlayers: !t.visibleToPlayers }),
                selectedToken.visibleToPlayers
                  ? `Ocultou ${selectedToken.name} dos jogadores.`
                  : `Revelou ${selectedToken.name} aos jogadores.`
              )
            }
            className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
              selectedToken.visibleToPlayers
                ? 'bg-[#1B162C] border-[#352C52] text-[#A7F3D0]'
                : 'bg-[#2B193D] border-[#8B5CF6] text-[#DDD6FE]'
            }`}
          >
            {selectedToken.visibleToPlayers ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            <span>{selectedToken.visibleToPlayers ? 'Visível' : 'Oculto'}</span>
          </button>

          <button
            type="button"
            title="Excluir miniatura"
            onClick={deleteSelectedToken}
            className="p-1 rounded bg-[#2B141D] border border-[#7F1D1D] text-[#FCA5A5] hover:bg-[#451A26] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {mode === 'gm' && selectedElement && !selectedToken && onCommitMap && (
        <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#120F1E]/95 border border-[#D4A84A]/65 shadow-xl">
          <span className="text-xs font-semibold text-[#F4D58D]">
            {selectedElement.label || selectedElement.type}
          </span>
          {selectedElement.type === 'door' && (
            <button
              type="button"
              onClick={toggleSelectedDoor}
              className="px-2 py-1 rounded bg-[#1F1A33] border border-[#4D3E78] text-[11px] text-[#EAE4F4] hover:border-[#D4A84A] flex items-center gap-1 cursor-pointer"
            >
              {selectedElement.doorOpen ? (
                <>
                  <DoorClosed className="w-3.5 h-3.5 text-[#F4D58D]" />
                  <span>Fechar Porta</span>
                </>
              ) : (
                <>
                  <DoorOpen className="w-3.5 h-3.5 text-[#4ADE80]" />
                  <span>Abrir Porta</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            title="Excluir elemento"
            onClick={deleteSelectedElement}
            className="p-1 rounded bg-[#2B141D] border border-[#7F1D1D] text-[#FCA5A5] hover:bg-[#451A26] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
