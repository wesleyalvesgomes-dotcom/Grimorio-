/**
 * Construtor de rigs 3D leves de armas articuladas por pivô de braço/mão
 * para as animações de combate do Grimório VTT.
 *
 * NOTA TÉCNICA IMPORTANTE:
 * As miniaturas existentes do Grimório VTT (`miniatureBuilder.ts`) são sprites 2.5D
 * recortados (PNG em PlaneGeometry) sobre bases 3D circulares — elas não possuem
 * esqueleto 3D com ossos de braços/mãos/armas separáveis.
 *
 * Para preservar integralmente as miniaturas existentes e garantir que o ataque seja
 * executado pela ARMA (nunca com cabeçadas ou colisões corporais), este módulo cria
 * armas 3D estilizadas montadas em pivôs articulados de braço/mão orientados exatamente
 * para o inimigo, com descarte completo de geometrias e materiais ao fim da ação.
 */

import * as THREE from 'three';
import type { CombatWeaponStyle } from '../shared/types';

export interface WeaponRigHandle {
  style: CombatWeaponStyle;
  /** Raiz colocada na posição da miniatura e rotacionada em Y para o inimigo (+Z = alvo) */
  root: THREE.Group;
  /** Pivô principal da mão/braço direito (espada, machado, lança, cajado ou escudo) */
  primaryArmPivot: THREE.Group;
  /** Pivô secundário da mão/braço esquerdo (usado em duas adagas alternadas) */
  secondaryArmPivot?: THREE.Group;
  /** Ponto de emissão de projétil mágico na ponta do cajado/mão */
  casterTip?: THREE.Object3D;
  /** Todos os materiais que devem acompanhar fade-in/fade-out suave */
  fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }>;
  /** Libera todas as geometrias e materiais criados para esta instância */
  dispose: () => void;
}

function registerMaterial(
  list: Array<{ mat: THREE.Material; baseOpacity: number }>,
  mat: THREE.Material,
  baseOpacity = 1
): THREE.Material {
  mat.transparent = true;
  mat.opacity = 0;
  list.push({ mat, baseOpacity });
  return mat;
}

function createArmoredGrip(
  scale: number,
  fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }>
): THREE.Group {
  const hand = new THREE.Group();
  const gauntletMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#3B3647',
      roughness: 0.42,
      metalness: 0.65,
    })
  );
  const cuffMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#C79B42',
      roughness: 0.35,
      metalness: 0.78,
    })
  );

  const fist = new THREE.Mesh(
    new THREE.BoxGeometry(0.11 * scale, 0.11 * scale, 0.13 * scale),
    gauntletMat
  );
  const bracer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055 * scale, 0.068 * scale, 0.22 * scale, 8),
    gauntletMat
  );
  bracer.rotation.x = Math.PI / 2;
  bracer.position.z = -0.15 * scale;

  const cuff = new THREE.Mesh(
    new THREE.TorusGeometry(0.062 * scale, 0.015 * scale, 6, 12),
    cuffMat
  );
  cuff.position.z = -0.05 * scale;

  hand.add(fist, bracer, cuff);
  return hand;
}

function createSwordMesh(
  scale: number,
  fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }>
): THREE.Group {
  const sword = new THREE.Group();

  const gripMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({ color: '#4A2C1D', roughness: 0.82, metalness: 0.1 })
  );
  const goldMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#E2B857',
      emissive: '#5C4312',
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.85,
    })
  );
  const bladeMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#E5EEF8',
      emissive: '#7AA7D8',
      emissiveIntensity: 0.26,
      roughness: 0.18,
      metalness: 0.9,
    })
  );

  // Empunhadura e pomo
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024 * scale, 0.026 * scale, 0.22 * scale, 8),
    gripMat
  );
  grip.position.y = -0.04 * scale;

  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.046 * scale, 0), goldMat);
  pommel.position.y = -0.17 * scale;

  // Guarda-mão dourado
  const crossguard = new THREE.Mesh(
    new THREE.BoxGeometry(0.28 * scale, 0.045 * scale, 0.055 * scale),
    goldMat
  );
  crossguard.position.y = 0.08 * scale;

  // Lâmina chanfrada de aço polido (apontada para cima em +Y no espaço da mão)
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.085 * scale, 0.84 * scale, 0.026 * scale),
    bladeMat
  );
  blade.position.y = 0.52 * scale;

  const fuller = new THREE.Mesh(
    new THREE.BoxGeometry(0.022 * scale, 0.68 * scale, 0.032 * scale),
    goldMat
  );
  fuller.position.y = 0.44 * scale;

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.058 * scale, 0.22 * scale, 4), bladeMat);
  tip.rotation.y = Math.PI / 4;
  tip.scale.set(1.05, 1, 0.38);
  tip.position.y = 1.04 * scale;

  sword.add(grip, pommel, crossguard, blade, fuller, tip);
  return sword;
}

function createDaggerMesh(
  scale: number,
  fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }>
): THREE.Group {
  const dagger = new THREE.Group();

  const gripMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({ color: '#2B1F2E', roughness: 0.8, metalness: 0.15 })
  );
  const guardMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({ color: '#C69F4E', roughness: 0.32, metalness: 0.82 })
  );
  const bladeMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#D8F3FF',
      emissive: '#38BDF8',
      emissiveIntensity: 0.28,
      roughness: 0.16,
      metalness: 0.92,
    })
  );

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02 * scale, 0.022 * scale, 0.15 * scale, 8),
    gripMat
  );
  const guard = new THREE.Mesh(
    new THREE.BoxGeometry(0.16 * scale, 0.032 * scale, 0.04 * scale),
    guardMat
  );
  guard.position.y = 0.08 * scale;

  const blade = new THREE.Mesh(
    new THREE.ConeGeometry(0.046 * scale, 0.48 * scale, 4),
    bladeMat
  );
  blade.rotation.y = Math.PI / 4;
  blade.scale.set(1.0, 1, 0.35);
  blade.position.y = 0.34 * scale;

  dagger.add(grip, guard, blade);
  return dagger;
}

function createAxeMesh(
  scale: number,
  fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }>
): THREE.Group {
  const axe = new THREE.Group();

  const haftMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({ color: '#5A3720', roughness: 0.82, metalness: 0.1 })
  );
  const ironMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#64748B',
      roughness: 0.36,
      metalness: 0.84,
    })
  );
  const edgeMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      emissive: '#FB923C',
      emissiveIntensity: 0.22,
      roughness: 0.18,
      metalness: 0.92,
    })
  );

  // Cabo longo de madeira reforçado
  const haft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03 * scale, 0.034 * scale, 1.18 * scale, 8),
    haftMat
  );
  haft.position.y = 0.44 * scale;

  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.11 * scale, 0.22 * scale, 0.11 * scale),
    ironMat
  );
  collar.position.y = 0.92 * scale;

  // Cabeça larga do machado voltada para frente (+Z no plano da descida)
  const headBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.042 * scale, 0.36 * scale, 0.28 * scale),
    ironMat
  );
  headBody.position.set(0, 0.92 * scale, 0.15 * scale);

  // Gume curvo brilhante do machado
  const cuttingEdge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24 * scale, 0.24 * scale, 0.036 * scale, 12, 1, false, -0.75, 1.5),
    edgeMat
  );
  cuttingEdge.rotation.z = Math.PI / 2;
  cuttingEdge.position.set(0, 0.92 * scale, 0.16 * scale);

  // Ponta traseira contrapeso
  const backSpike = new THREE.Mesh(new THREE.ConeGeometry(0.055 * scale, 0.18 * scale, 4), ironMat);
  backSpike.rotation.x = -Math.PI / 2;
  backSpike.position.set(0, 0.94 * scale, -0.12 * scale);

  axe.add(haft, collar, headBody, cuttingEdge, backSpike);
  return axe;
}

function createSpearMesh(
  scale: number,
  fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }>
): THREE.Group {
  const spear = new THREE.Group();

  const shaftMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({ color: '#6B4426', roughness: 0.78, metalness: 0.12 })
  );
  const collarMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({ color: '#D4A84A', roughness: 0.34, metalness: 0.82 })
  );
  const tipMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#EEF6FF',
      emissive: '#93C5FD',
      emissiveIntensity: 0.28,
      roughness: 0.16,
      metalness: 0.92,
    })
  );

  // Haste horizontal apontada diretamente ao longo de +Z (em direção ao inimigo)
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025 * scale, 0.028 * scale, 1.56 * scale, 8),
    shaftMat
  );
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = 0.22 * scale;

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042 * scale, 0.036 * scale, 0.12 * scale, 8),
    collarMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.z = 1.0 * scale;

  // Ponta de lança em formato de folha voltada para +Z
  const spearhead = new THREE.Mesh(
    new THREE.ConeGeometry(0.08 * scale, 0.42 * scale, 4),
    tipMat
  );
  spearhead.rotation.x = Math.PI / 2;
  spearhead.rotation.z = Math.PI / 4;
  spearhead.scale.set(0.95, 1, 0.42);
  spearhead.position.z = 1.24 * scale;

  spear.add(shaft, collar, spearhead);
  return spear;
}

function createMagicStaffMesh(
  scale: number,
  colorHex: string,
  fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }>
): { group: THREE.Group; tip: THREE.Object3D } {
  const staff = new THREE.Group();

  const woodMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({ color: '#3F2846', roughness: 0.72, metalness: 0.2 })
  );
  const goldMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({ color: '#E2B857', roughness: 0.3, metalness: 0.85 })
  );
  const crystalColor = new THREE.Color(colorHex);
  const orbMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshBasicMaterial({
      color: crystalColor,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    0.95
  );

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024 * scale, 0.03 * scale, 1.25 * scale, 8),
    woodMat
  );
  shaft.position.y = 0.34 * scale;

  const finialRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.11 * scale, 0.022 * scale, 8, 16),
    goldMat
  );
  finialRing.position.y = 1.02 * scale;

  const tipOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.095 * scale, 1), orbMat);
  tipOrb.position.y = 1.02 * scale;

  staff.add(shaft, finialRing, tipOrb);
  return { group: staff, tip: tipOrb };
}

function createShieldMesh(
  scale: number,
  colorHex: string,
  fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }>
): THREE.Group {
  const shield = new THREE.Group();

  const plateMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.38,
      metalness: 0.72,
    })
  );
  const rimMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#E2B857',
      emissive: colorHex,
      emissiveIntensity: 0.25,
      roughness: 0.26,
      metalness: 0.88,
    })
  );
  const bossMat = registerMaterial(
    fadeMaterials,
    new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      emissive: colorHex,
      emissiveIntensity: 0.38,
      roughness: 0.22,
      metalness: 0.9,
    })
  );

  // Corpo do escudo (heater shield clássico voltado para +Z)
  const mainBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.56 * scale, 0.68 * scale, 0.06 * scale),
    plateMat
  );
  const lowerPoint = new THREE.Mesh(
    new THREE.ConeGeometry(0.32 * scale, 0.26 * scale, 4),
    plateMat
  );
  lowerPoint.rotation.x = Math.PI;
  lowerPoint.rotation.y = Math.PI / 4;
  lowerPoint.scale.set(1.22, 1, 0.22);
  lowerPoint.position.y = -0.45 * scale;

  // Borda metálica dourada
  const rimTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.60 * scale, 0.06 * scale, 0.075 * scale),
    rimMat
  );
  rimTop.position.y = 0.34 * scale;
  const rimLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.055 * scale, 0.68 * scale, 0.075 * scale),
    rimMat
  );
  rimLeft.position.x = -0.28 * scale;
  const rimRight = new THREE.Mesh(
    new THREE.BoxGeometry(0.055 * scale, 0.68 * scale, 0.075 * scale),
    rimMat
  );
  rimRight.position.x = 0.28 * scale;

  // Umbo central saliente
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 12, 10), bossMat);
  boss.scale.set(1, 1.15, 0.52);
  boss.position.set(0, 0.04 * scale, 0.045 * scale);

  shield.add(mainBody, lowerPoint, rimTop, rimLeft, rimRight, boss);
  return shield;
}

/**
 * Constrói o rig articulado de arma 3D correspondente ao estilo equipado.
 */
export function buildCombatWeaponRig3D(
  style: CombatWeaponStyle,
  visualHeight: number,
  accentColorHex: string
): WeaponRigHandle {
  const scale = Math.max(0.75, Math.min(1.55, visualHeight / 2.0));
  const root = new THREE.Group();
  root.name = `weapon-rig-${style}`;
  const fadeMaterials: Array<{ mat: THREE.Material; baseOpacity: number }> = [];

  const primaryArmPivot = new THREE.Group();
  let secondaryArmPivot: THREE.Group | undefined;
  let casterTip: THREE.Object3D | undefined;

  if (style === 'sword') {
    primaryArmPivot.position.set(-0.34 * scale, 1.04 * scale, 0.14 * scale);
    const grip = createArmoredGrip(scale, fadeMaterials);
    const sword = createSwordMesh(scale, fadeMaterials);
    sword.position.set(0, 0.02 * scale, 0.08 * scale);
    primaryArmPivot.add(grip, sword);
    root.add(primaryArmPivot);
  } else if (style === 'dual_daggers') {
    primaryArmPivot.position.set(-0.32 * scale, 0.96 * scale, 0.16 * scale);
    const rightGrip = createArmoredGrip(scale * 0.92, fadeMaterials);
    const rightDagger = createDaggerMesh(scale, fadeMaterials);
    rightDagger.position.set(0, 0.02 * scale, 0.08 * scale);
    primaryArmPivot.add(rightGrip, rightDagger);

    secondaryArmPivot = new THREE.Group();
    secondaryArmPivot.position.set(0.32 * scale, 0.96 * scale, 0.16 * scale);
    const leftGrip = createArmoredGrip(scale * 0.92, fadeMaterials);
    const leftDagger = createDaggerMesh(scale, fadeMaterials);
    leftDagger.position.set(0, 0.02 * scale, 0.08 * scale);
    secondaryArmPivot.add(leftGrip, leftDagger);

    root.add(primaryArmPivot, secondaryArmPivot);
  } else if (style === 'axe') {
    primaryArmPivot.position.set(-0.28 * scale, 1.12 * scale, 0.10 * scale);
    const grip = createArmoredGrip(scale * 1.05, fadeMaterials);
    const axe = createAxeMesh(scale, fadeMaterials);
    axe.position.set(0, 0.04 * scale, 0.06 * scale);
    primaryArmPivot.add(grip, axe);
    root.add(primaryArmPivot);
  } else if (style === 'spear') {
    primaryArmPivot.position.set(-0.30 * scale, 0.98 * scale, 0.06 * scale);
    const grip = createArmoredGrip(scale, fadeMaterials);
    const spear = createSpearMesh(scale, fadeMaterials);
    primaryArmPivot.add(grip, spear);
    root.add(primaryArmPivot);
  } else if (style === 'magic') {
    primaryArmPivot.position.set(-0.28 * scale, 1.02 * scale, 0.14 * scale);
    const grip = createArmoredGrip(scale * 0.92, fadeMaterials);
    const { group: staff, tip } = createMagicStaffMesh(scale, accentColorHex, fadeMaterials);
    staff.position.set(0, 0.02 * scale, 0.08 * scale);
    casterTip = tip;
    primaryArmPivot.add(grip, staff);
    root.add(primaryArmPivot);
  } else {
    // shield
    primaryArmPivot.position.set(0.30 * scale, 0.96 * scale, 0.18 * scale);
    const shield = createShieldMesh(scale, accentColorHex, fadeMaterials);
    primaryArmPivot.add(shield);
    root.add(primaryArmPivot);
  }

  return {
    style,
    root,
    primaryArmPivot,
    secondaryArmPivot,
    casterTip,
    fadeMaterials,
    dispose: () => {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
    },
  };
}

export function setWeaponRigOpacity(rig: WeaponRigHandle, alpha: number): void {
  const clamped = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  for (const item of rig.fadeMaterials) {
    item.mat.opacity = item.baseOpacity * clamped;
  }
}
