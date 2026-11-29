/**
 * Motor leve de animações 3D de combate baseadas em ARMA para o Grimório VTT.
 *
 * REGRA PRINCIPAL:
 * Nenhum ataque é executado com cabeçadas, ombradas ou colisões corporais.
 * O corpo da miniatura permanece plantado em postura marcial firme (apenas leve
 * rotação de tronco/quadril de apoio), enquanto o rig articulado da arma
 * (`weaponRig3D.ts`) executa o golpe específico orientado diretamente ao inimigo:
 *
 * 1. Espada (`sword`): ergue a lâmina e desfere corte diagonal/horizontal com arco metálico.
 * 2. Duas Adagas (`dual_daggers`): dois golpes rápidos consecutivos alternando mão direita e esquerda.
 * 3. Machado (`axe`): ergue o machado acima da cabeça e desfere machadada ampla descendente.
 * 4. Lança (`spear`): recua a haste e projeta a ponta para frente em estocada linear precisa.
 * 5. Magia (`magic`): ergue/estende o cajado e dispara projétil mágico até o alvo.
 * 6. Escudo (`shield`): levanta o escudo 3D à frente do corpo para bloquear o ataque.
 *
 * Reutiliza integralmente os modelos existentes (`MiniatureHandle` de `miniatureBuilder.ts`),
 * preserva a orientação da miniatura, exibe efeito de impacto apenas em acertos/bloqueios,
 * retorna exatamente à posição/rotação original e mantém miniaturas com 0 PV caídas.
 */

import * as THREE from 'three';
import type {
  CombatActionEvent,
  CombatAnimationType,
  CombatWeaponStyle,
  MapToken,
} from '../shared/types';
import { applyMiniatureCombatFacing, type MiniatureHandle } from './miniatureBuilder';
import {
  buildCombatWeaponRig3D,
  setWeaponRigOpacity,
  type WeaponRigHandle,
} from './weaponRig3D';

interface ActiveTokenAnimation {
  id: string;
  type: Exclude<CombatAnimationType, 'defeated'>;
  weaponStyle: CombatWeaponStyle;
  priority: number;
  startTimeMs: number;
  durationMs: number;
  dirX: number;
  dirZ: number;
  strikeYaw: number;
  targetWorldX?: number;
  targetWorldZ?: number;
  vfxColor: string;
  vfxSpawned: boolean;
  secondaryVfxSpawned: boolean;
  impactHitSpawned: boolean;
  shouldSpawnHitImpact: boolean;
  isBlockImpact: boolean;
  facingSign: 1 | -1;
  weaponRig?: WeaponRigHandle;
  scale: number;
}

interface TransientVfx {
  mesh: THREE.Object3D;
  startTimeMs: number;
  durationMs: number;
  update: (t: number) => void;
  dispose: () => void;
}

const ANIMATION_PRIORITY: Record<Exclude<CombatAnimationType, 'defeated'>, number> = {
  sword_attack: 20,
  spell_cast: 20,
  monster_attack: 20,
  shield_defend: 24,
  take_damage: 32,
};

// Objetos pré-alocados no módulo para zero GC por frame
const _scratchColor = new THREE.Color();
const _damageTint = new THREE.Color('#DC2626');
const _spellTint = new THREE.Color('#38BDF8');
const _shieldTint = new THREE.Color('#60A5FA');
const _blackColor = new THREE.Color(0x000000);
const _defeatedRingColor = new THREE.Color('#475569');
const _tipWorldPos = new THREE.Vector3();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutQuad(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function easeOutQuad(t: number): number {
  const x = clamp01(t);
  return 1 - (1 - x) * (1 - x);
}

interface MiniatureRestState {
  baseBodyY: number;
  baseBodyYaw: number;
  baseFacingYaw: number;
  baseGlowHex: number;
  baseGlowOpacity: number;
}

function getOrCaptureRestState(handle: MiniatureHandle): MiniatureRestState {
  const ud = handle.bodyPivot.userData as { restState?: MiniatureRestState };
  if (!ud.restState) {
    const glowMat = handle.baseGlowRing.material as THREE.MeshBasicMaterial;
    ud.restState = {
      baseBodyY: handle.bodyPivot.position.y,
      baseBodyYaw: handle.bodyPivot.rotation.y,
      baseFacingYaw: handle.facingBasePivot.rotation.y,
      baseGlowHex: glowMat.color.getHex(),
      baseGlowOpacity: glowMat.opacity,
    };
  }
  return ud.restState;
}

function applyEmissiveToSprites(
  handle: MiniatureHandle,
  color: THREE.Color,
  intensity: number
): void {
  if (handle.frontMesh) {
    const frontMat = handle.frontMesh.material as THREE.MeshStandardMaterial;
    frontMat.emissive.copy(color);
    frontMat.emissiveIntensity = intensity;
  }
  if (handle.rearMesh) {
    const rearMat = handle.rearMesh.material as THREE.MeshStandardMaterial;
    rearMat.emissive.copy(color);
    rearMat.emissiveIntensity = intensity;
  }
}

function restoreMiniatureExactRest(handle: MiniatureHandle): void {
  const rest = getOrCaptureRestState(handle);
  applyMiniatureCombatFacing(handle, rest.baseFacingYaw);
  handle.bodyPivot.position.set(0, rest.baseBodyY, 0);
  handle.bodyPivot.rotation.set(0, rest.baseBodyYaw, 0);
  handle.bodyPivot.scale.set(1, 1, 1);
  handle.facingBasePivot.rotation.y = rest.baseFacingYaw;
  applyEmissiveToSprites(handle, _blackColor, 0);

  const glowMat = handle.baseGlowRing.material as THREE.MeshBasicMaterial;
  glowMat.color.setHex(rest.baseGlowHex);
  glowMat.opacity = rest.baseGlowOpacity;

  if (handle.frontMesh) {
    (handle.frontMesh.material as THREE.MeshStandardMaterial).color.setHex(0xffffff);
  }
  if (handle.rearMesh) {
    (handle.rearMesh.material as THREE.MeshStandardMaterial).color.setHex(0xdfd8cf);
  }
}

function inferFallbackWeaponStyle(
  action: CombatActionEvent,
  attackerToken?: MapToken
): CombatWeaponStyle {
  if (action.weaponStyle) return action.weaponStyle;
  if (action.attackerAnimation === 'shield_defend') return 'shield';
  if (action.attackerAnimation === 'spell_cast') return 'magic';
  if (attackerToken?.archetype === 'rogue') return 'dual_daggers';
  if (attackerToken?.archetype === 'boss') return 'axe';
  if (attackerToken?.archetype === 'mage' || attackerToken?.archetype === 'necromancer') {
    return 'magic';
  }
  if (attackerToken?.archetype === 'captain') return 'spear';
  return 'sword';
}

export class CombatAnimationController {
  private vfxGroup: THREE.Group;
  private activeAnimations = new Map<string, ActiveTokenAnimation>();
  private defeatedTargets = new Map<string, boolean>();
  private defeatedProgress = new Map<string, number>();
  private defeatedFallDelay = new Map<string, number>();
  private transientVfx: TransientVfx[] = [];
  private processedActionIds = new Set<string>();

  constructor(vfxGroup: THREE.Group) {
    this.vfxGroup = vfxGroup;
  }

  private removeAndDisposeActiveAnim(tokenId: string): void {
    const existing = this.activeAnimations.get(tokenId);
    if (!existing) return;
    if (existing.weaponRig) {
      this.vfxGroup.remove(existing.weaponRig.root);
      existing.weaponRig.dispose();
      existing.weaponRig = undefined;
    }
    this.activeAnimations.delete(tokenId);
  }

  /**
   * Atualiza o estado de derrota (0 PV) de todas as miniaturas presentes no tabuleiro.
   * Enquanto `isDefeated === true`, a miniatura permanece caída e bloqueia outras animações.
   */
  public syncDefeatedStates(
    defeatedByTokenId: Map<string, boolean>,
    nowMs: number,
    immediateInitial = false
  ): void {
    for (const [tokenId, isDefeated] of defeatedByTokenId.entries()) {
      const prev = this.defeatedTargets.get(tokenId);
      this.defeatedTargets.set(tokenId, isDefeated);

      if (isDefeated) {
        this.removeAndDisposeActiveAnim(tokenId);
        if (prev === undefined && immediateInitial) {
          this.defeatedProgress.set(tokenId, 1);
        } else if (!this.defeatedProgress.has(tokenId)) {
          this.defeatedProgress.set(tokenId, 0);
        }
      } else {
        this.defeatedFallDelay.delete(tokenId);
        if (prev === undefined) {
          this.defeatedProgress.set(tokenId, 0);
        }
      }
    }

    for (const tokenId of Array.from(this.defeatedTargets.keys())) {
      if (!defeatedByTokenId.has(tokenId)) {
        this.defeatedTargets.delete(tokenId);
        this.defeatedProgress.delete(tokenId);
        this.defeatedFallDelay.delete(tokenId);
        this.removeAndDisposeActiveAnim(tokenId);
      }
    }

    void nowMs;
  }

  /**
   * Enfileira uma ação de combate sincronizada vinda do servidor/Worker.
   * Garante deduplicação por `action.id` para nunca repetir animações.
   */
  public triggerCombatAction(
    action: CombatActionEvent,
    miniatures: Map<string, MiniatureHandle>,
    tokens: MapToken[],
    nowMs: number
  ): boolean {
    if (!action?.id || this.processedActionIds.has(action.id)) {
      return false;
    }
    this.processedActionIds.add(action.id);
    if (this.processedActionIds.size > 160) {
      const first = this.processedActionIds.values().next().value;
      if (first) this.processedActionIds.delete(first);
    }

    const attackerHandle = miniatures.get(action.attackerTokenId);
    const targetHandle = action.targetTokenId ? miniatures.get(action.targetTokenId) : undefined;
    const attackerToken = tokens.find((t) => t.id === action.attackerTokenId);

    // Direção exata do ataque no plano XZ rumo ao inimigo
    let dirX = 1;
    let dirZ = 0;
    let targetWorldX: number | undefined;
    let targetWorldZ: number | undefined;

    if (attackerHandle && targetHandle) {
      const dx = targetHandle.group.position.x - attackerHandle.group.position.x;
      const dz = targetHandle.group.position.z - attackerHandle.group.position.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.001) {
        dirX = dx / len;
        dirZ = dz / len;
      }
      targetWorldX = targetHandle.group.position.x;
      targetWorldZ = targetHandle.group.position.z;
    } else if (attackerHandle) {
      dirX = Math.sin(attackerHandle.combatYaw);
      dirZ = Math.cos(attackerHandle.combatYaw);
    }

    const strikeYaw = Math.atan2(dirX, dirZ);
    const facingSign: 1 | -1 = dirX >= 0 ? 1 : -1;

    // Caso 1: Reação direta de dano ou queda aplicada pelo Mestre
    if (action.attackerAnimation === 'defeated') {
      this.defeatedTargets.set(action.attackerTokenId, true);
      this.defeatedFallDelay.set(action.attackerTokenId, nowMs);
      this.removeAndDisposeActiveAnim(action.attackerTokenId);
      if (attackerHandle) {
        this.spawnHitImpactVfx(
          attackerHandle.group.position.x,
          0.95,
          attackerHandle.group.position.z,
          '#DC2626',
          nowMs,
          0.95
        );
      }
      return true;
    }

    if (action.attackerAnimation === 'take_damage') {
      if (!this.isTokenLockedDefeated(action.attackerTokenId)) {
        this.scheduleAnimation(action.attackerTokenId, {
          id: `${action.id}:dmg`,
          type: 'take_damage',
          weaponStyle: 'sword',
          priority: ANIMATION_PRIORITY.take_damage,
          startTimeMs: nowMs,
          durationMs: 620,
          dirX: -dirX,
          dirZ: -dirZ,
          strikeYaw,
          vfxColor: action.vfxColor || '#DC2626',
          vfxSpawned: false,
          secondaryVfxSpawned: false,
          impactHitSpawned: false,
          shouldSpawnHitImpact: true,
          isBlockImpact: false,
          facingSign,
          scale: 1,
        });
      }
      return true;
    }

    // Caso 2: Ação principal com arma (espada, duas adagas, machado, lança, magia ou escudo)
    const weaponStyle = inferFallbackWeaponStyle(action, attackerToken);
    const didHitTarget = action.outcome === 'hit' || action.outcome === 'defeated';

    if (!this.isTokenLockedDefeated(action.attackerTokenId)) {
      const animType = action.attackerAnimation;
      const durationMs =
        weaponStyle === 'shield'
          ? 880
          : weaponStyle === 'magic'
            ? 980
            : weaponStyle === 'axe'
              ? 1040
              : weaponStyle === 'dual_daggers'
                ? 960
                : weaponStyle === 'spear'
                  ? 860
                  : 920;

      const accentColor =
        action.vfxColor ||
        (weaponStyle === 'magic'
          ? '#38BDF8'
          : weaponStyle === 'shield'
            ? '#60A5FA'
            : weaponStyle === 'axe'
              ? '#FB923C'
              : weaponStyle === 'dual_daggers'
                ? '#67E8F9'
                : weaponStyle === 'spear'
                  ? '#93C5FD'
                  : '#F4D58D');

      const visualHeight = attackerHandle?.visualHeight ?? 2.0;
      const scale = Math.max(0.75, Math.min(1.55, visualHeight / 2.0));
      const weaponRig = buildCombatWeaponRig3D(weaponStyle, visualHeight, accentColor);
      if (attackerHandle) {
        weaponRig.root.position.copy(attackerHandle.group.position);
      }
      weaponRig.root.rotation.y = strikeYaw;
      this.vfxGroup.add(weaponRig.root);

      this.scheduleAnimation(action.attackerTokenId, {
        id: `${action.id}:atk`,
        type: animType,
        weaponStyle,
        priority: ANIMATION_PRIORITY[animType],
        startTimeMs: nowMs,
        durationMs,
        dirX,
        dirZ,
        strikeYaw,
        targetWorldX,
        targetWorldZ,
        vfxColor: accentColor,
        vfxSpawned: false,
        secondaryVfxSpawned: false,
        impactHitSpawned: false,
        shouldSpawnHitImpact: didHitTarget,
        isBlockImpact: false,
        facingSign,
        weaponRig,
        scale,
      });
    }

    // Caso 3: Reação sincronizada do alvo exatamente no instante do impacto da arma
    if (action.targetTokenId && action.targetAnimation) {
      const impactDelayMs =
        weaponStyle === 'magic'
          ? 560
          : weaponStyle === 'axe'
            ? 460
            : weaponStyle === 'dual_daggers'
              ? 300
              : weaponStyle === 'spear'
                ? 320
                : 350;

      if (action.targetAnimation === 'defeated') {
        this.defeatedTargets.set(action.targetTokenId, true);
        this.defeatedFallDelay.set(action.targetTokenId, nowMs + impactDelayMs);
        this.removeAndDisposeActiveAnim(action.targetTokenId);
        if (targetHandle) {
          this.spawnHitImpactVfx(
            targetHandle.group.position.x,
            1.02,
            targetHandle.group.position.z,
            '#DC2626',
            nowMs + impactDelayMs,
            1.18
          );
        }
      } else if (action.targetAnimation === 'take_damage') {
        if (!this.isTokenLockedDefeated(action.targetTokenId)) {
          this.scheduleAnimation(action.targetTokenId, {
            id: `${action.id}:hit`,
            type: 'take_damage',
            weaponStyle: 'sword',
            priority: ANIMATION_PRIORITY.take_damage,
            startTimeMs: nowMs + impactDelayMs,
            durationMs: 620,
            dirX,
            dirZ,
            strikeYaw: Math.atan2(-dirX, -dirZ),
            vfxColor: '#DC2626',
            vfxSpawned: false,
            secondaryVfxSpawned: false,
            impactHitSpawned: false,
            shouldSpawnHitImpact: true,
            isBlockImpact: false,
            facingSign: facingSign === 1 ? -1 : 1,
            scale: 1,
          });
        }
      } else if (action.targetAnimation === 'shield_defend') {
        if (!this.isTokenLockedDefeated(action.targetTokenId)) {
          const blockYaw = Math.atan2(-dirX, -dirZ);
          const visualHeight = targetHandle?.visualHeight ?? 2.0;
          const scale = Math.max(0.75, Math.min(1.55, visualHeight / 2.0));
          const shieldRig = buildCombatWeaponRig3D('shield', visualHeight, '#60A5FA');
          if (targetHandle) {
            shieldRig.root.position.copy(targetHandle.group.position);
          }
          shieldRig.root.rotation.y = blockYaw;
          this.vfxGroup.add(shieldRig.root);

          this.scheduleAnimation(action.targetTokenId, {
            id: `${action.id}:blk`,
            type: 'shield_defend',
            weaponStyle: 'shield',
            priority: ANIMATION_PRIORITY.shield_defend,
            startTimeMs: nowMs + Math.max(60, impactDelayMs - 150),
            durationMs: 840,
            dirX: -dirX,
            dirZ: -dirZ,
            strikeYaw: blockYaw,
            vfxColor: '#60A5FA',
            vfxSpawned: false,
            secondaryVfxSpawned: false,
            impactHitSpawned: false,
            shouldSpawnHitImpact: false,
            isBlockImpact: true,
            facingSign: facingSign === 1 ? -1 : 1,
            weaponRig: shieldRig,
            scale,
          });
        }
      }
    }

    return true;
  }

  /**
   * Compatibilidade para pulso simples legado: usa golpe de espada real (nunca cabeçada).
   */
  public triggerSimplePulse(
    tokenId: string,
    miniatures: Map<string, MiniatureHandle>,
    nowMs: number,
    weaponStyle: CombatWeaponStyle = 'sword'
  ): void {
    if (this.isTokenLockedDefeated(tokenId)) return;
    const handle = miniatures.get(tokenId);
    const strikeYaw = handle ? handle.combatYaw : Math.PI / 2;
    const dirX = Math.sin(strikeYaw);
    const dirZ = Math.cos(strikeYaw);
    const visualHeight = handle?.visualHeight ?? 2.0;
    const scale = Math.max(0.75, Math.min(1.55, visualHeight / 2.0));
    const rig = buildCombatWeaponRig3D(weaponStyle, visualHeight, '#F4D58D');
    if (handle) {
      rig.root.position.copy(handle.group.position);
    }
    rig.root.rotation.y = strikeYaw;
    this.vfxGroup.add(rig.root);

    this.scheduleAnimation(tokenId, {
      id: `pulse:${tokenId}:${nowMs}`,
      type: weaponStyle === 'magic' ? 'spell_cast' : weaponStyle === 'shield' ? 'shield_defend' : 'sword_attack',
      weaponStyle,
      priority: ANIMATION_PRIORITY.sword_attack,
      startTimeMs: nowMs,
      durationMs: 920,
      dirX,
      dirZ,
      strikeYaw,
      vfxColor: '#F4D58D',
      vfxSpawned: false,
      secondaryVfxSpawned: false,
      impactHitSpawned: false,
      shouldSpawnHitImpact: false,
      isBlockImpact: false,
      facingSign: dirX >= 0 ? 1 : -1,
      weaponRig: rig,
      scale,
    });
  }

  public isAnimatingOrDefeated(tokenId: string): boolean {
    if (this.activeAnimations.has(tokenId)) return true;
    if (this.defeatedTargets.get(tokenId)) return true;
    return (this.defeatedProgress.get(tokenId) ?? 0) > 0.005;
  }

  public isTokenLockedDefeated(tokenId: string): boolean {
    return this.defeatedTargets.get(tokenId) === true;
  }

  private scheduleAnimation(tokenId: string, next: ActiveTokenAnimation): void {
    const existing = this.activeAnimations.get(tokenId);
    if (existing && existing.priority > next.priority) {
      if (next.weaponRig) {
        this.vfxGroup.remove(next.weaponRig.root);
        next.weaponRig.dispose();
      }
      return;
    }
    this.removeAndDisposeActiveAnim(tokenId);
    this.activeAnimations.set(tokenId, next);
  }

  /**
   * Atualiza um frame de todas as animações 3D de combate e efeitos visuais ativos.
   */
  public update(
    nowMs: number,
    dtSec: number,
    miniatures: Map<string, MiniatureHandle>
  ): Set<string> {
    const controlledTokens = new Set<string>();
    const clampedDt = Math.min(0.08, Math.max(0.001, dtSec));

    for (const [tokenId, handle] of miniatures.entries()) {
      const rest = getOrCaptureRestState(handle);
      const isDefeated = this.defeatedTargets.get(tokenId) === true;
      let defProg = this.defeatedProgress.get(tokenId) ?? 0;

      // 1. Prioridade absoluta: estado Derrotado (0 PV) ou transição de queda/levantar
      if (isDefeated || defProg > 0.001) {
        const delayUntil = this.defeatedFallDelay.get(tokenId) ?? 0;
        if (isDefeated) {
          if (nowMs >= delayUntil) {
            defProg = Math.min(1, defProg + clampedDt / 0.62);
            this.defeatedProgress.set(tokenId, defProg);
          }
          controlledTokens.add(tokenId);
          this.applyDefeatedPose(handle, rest, defProg);
          continue;
        } else {
          defProg = Math.max(0, defProg - clampedDt / 0.52);
          this.defeatedProgress.set(tokenId, defProg);
          if (defProg > 0.001) {
            controlledTokens.add(tokenId);
            this.applyDefeatedPose(handle, rest, defProg);
            continue;
          } else {
            restoreMiniatureExactRest(handle);
          }
        }
      }

      // 2. Animação ativa neste token
      const anim = this.activeAnimations.get(tokenId);
      if (!anim) continue;

      if (nowMs < anim.startTimeMs) {
        if (anim.weaponRig) setWeaponRigOpacity(anim.weaponRig, 0);
        continue;
      }

      const elapsed = nowMs - anim.startTimeMs;
      if (elapsed >= anim.durationMs) {
        restoreMiniatureExactRest(handle);
        this.removeAndDisposeActiveAnim(tokenId);
        continue;
      }

      controlledTokens.add(tokenId);
      const p = clamp01(elapsed / anim.durationMs);
      this.applyActiveAnimationPose(handle, rest, anim, p, nowMs);
    }

    // 3. Atualiza e limpa efeitos visuais transitórios
    for (let i = this.transientVfx.length - 1; i >= 0; i -= 1) {
      const fx = this.transientVfx[i];
      if (nowMs < fx.startTimeMs) {
        fx.mesh.visible = false;
        continue;
      }
      const elapsed = nowMs - fx.startTimeMs;
      if (elapsed >= fx.durationMs) {
        this.vfxGroup.remove(fx.mesh);
        fx.dispose();
        this.transientVfx.splice(i, 1);
      } else {
        fx.mesh.visible = true;
        fx.update(clamp01(elapsed / fx.durationMs));
      }
    }

    return controlledTokens;
  }

  private applyDefeatedPose(
    handle: MiniatureHandle,
    rest: MiniatureRestState,
    progress: number
  ): void {
    const p = clamp01(progress);
    const fallCurve =
      p < 0.82 ? Math.pow(p / 0.82, 1.85) : 1 - Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.04;
    const fall = clamp01(fallCurve);

    handle.bodyPivot.position.set(
      0,
      THREE.MathUtils.lerp(rest.baseBodyY, 0.16, fall),
      THREE.MathUtils.lerp(0, 0.18, fall)
    );
    handle.bodyPivot.rotation.set(
      THREE.MathUtils.lerp(0, 1.38, fall),
      rest.baseBodyYaw,
      THREE.MathUtils.lerp(0, 0.12, fall)
    );
    handle.bodyPivot.scale.set(1, 1, 1);
    handle.facingBasePivot.rotation.y = rest.baseFacingYaw;

    const flash = p < 0.28 ? Math.sin((p / 0.28) * Math.PI) * 0.45 : 0;
    applyEmissiveToSprites(handle, _damageTint, flash);

    const dim = THREE.MathUtils.lerp(1.0, 0.68, fall);
    if (handle.frontMesh) {
      (handle.frontMesh.material as THREE.MeshStandardMaterial).color.setRGB(
        dim,
        dim * 0.96,
        dim * 0.96
      );
    }
    if (handle.rearMesh) {
      (handle.rearMesh.material as THREE.MeshStandardMaterial).color.setRGB(
        dim * 0.88,
        dim * 0.84,
        dim * 0.84
      );
    }

    const glowMat = handle.baseGlowRing.material as THREE.MeshBasicMaterial;
    _scratchColor.setHex(rest.baseGlowHex).lerp(_defeatedRingColor, fall);
    glowMat.color.copy(_scratchColor);
    glowMat.opacity = THREE.MathUtils.lerp(rest.baseGlowOpacity, 0.28, fall);
  }

  private applyActiveAnimationPose(
    handle: MiniatureHandle,
    rest: MiniatureRestState,
    anim: ActiveTokenAnimation,
    p: number,
    nowMs: number
  ): void {
    // Reação ao receber dano (sem arma: recuo leve e pulso carmesim)
    if (anim.type === 'take_damage') {
      let recoil = 0;
      let tiltZ = 0;
      let flash = 0;

      if (p < 0.26) {
        const t = easeOutCubic(p / 0.26);
        recoil = 0.18 * t;
        tiltZ = -0.18 * anim.facingSign * t;
        flash = 0.52 * t;
        if (!anim.vfxSpawned) {
          anim.vfxSpawned = true;
          this.spawnHitImpactVfx(
            handle.group.position.x,
            1.05,
            handle.group.position.z,
            '#DC2626',
            nowMs,
            0.85
          );
        }
      } else {
        const t = easeInOutQuad((p - 0.26) / 0.74);
        recoil = THREE.MathUtils.lerp(0.18, 0, t);
        tiltZ = THREE.MathUtils.lerp(-0.18, 0, t) * anim.facingSign;
        flash = THREE.MathUtils.lerp(0.52, 0, easeOutQuad((p - 0.26) / 0.55));
      }

      handle.bodyPivot.position.set(anim.dirX * recoil, rest.baseBodyY, anim.dirZ * recoil);
      handle.bodyPivot.rotation.set(0, rest.baseBodyYaw, -tiltZ);
      handle.bodyPivot.scale.set(1, 1, 1);
      applyEmissiveToSprites(handle, _damageTint, clamp01(flash));
      return;
    }

    // Orienta a miniatura e o rig exatamente na direção do inimigo durante a ação
    applyMiniatureCombatFacing(handle, anim.strikeYaw);
    const activeBaseYaw = handle.bodyPivot.rotation.y;

    const rig = anim.weaponRig;
    const sc = anim.scale;
    if (rig) {
      rig.root.position.copy(handle.group.position);
      rig.root.rotation.y = anim.strikeYaw;
      // Fade-in rápido no início e fade-out suave no retorno
      const alpha = p < 0.12 ? p / 0.12 : p > 0.84 ? (1 - p) / 0.16 : 1;
      setWeaponRigOpacity(rig, alpha);
    }

    // Pés firmes no tabuleiro — NUNCA avança o corpo/cabeça para dar cabeçada!
    handle.bodyPivot.position.set(0, rest.baseBodyY, 0);
    handle.bodyPivot.scale.set(1, 1, 1);
    applyEmissiveToSprites(handle, _blackColor, 0);

    // =========================================================================
    // 1. ESPADA — Ergue a espada e desfere golpe diagonal/horizontal visível
    // =========================================================================
    if (anim.weaponStyle === 'sword') {
      let torsoTwistY = 0;
      if (rig) {
        const arm = rig.primaryArmPivot;
        if (p < 0.26) {
          // Ergue a espada para trás/acima do ombro
          const t = easeOutQuad(p / 0.26);
          arm.position.set(
            THREE.MathUtils.lerp(-0.34, -0.44, t) * sc,
            THREE.MathUtils.lerp(1.04, 1.38, t) * sc,
            THREE.MathUtils.lerp(0.14, -0.06, t) * sc
          );
          arm.rotation.set(
            THREE.MathUtils.lerp(0.15, -1.05, t),
            THREE.MathUtils.lerp(-0.2, -0.88, t),
            THREE.MathUtils.lerp(-0.15, -0.52, t)
          );
          torsoTwistY = -0.11 * t;
        } else if (p < 0.54) {
          // Golpe diagonal/horizontal cortante em direção ao inimigo
          const t = easeOutCubic((p - 0.26) / 0.28);
          arm.position.set(
            THREE.MathUtils.lerp(-0.44, 0.34, t) * sc,
            THREE.MathUtils.lerp(1.38, 0.88, t) * sc,
            THREE.MathUtils.lerp(-0.06, 0.62, t) * sc
          );
          arm.rotation.set(
            THREE.MathUtils.lerp(-1.05, 0.92, t),
            THREE.MathUtils.lerp(-0.88, 0.96, t),
            THREE.MathUtils.lerp(-0.52, 0.58, t)
          );
          torsoTwistY = THREE.MathUtils.lerp(-0.11, 0.14, t);

          if (!anim.vfxSpawned && p >= 0.32) {
            anim.vfxSpawned = true;
            this.spawnWeaponSlashArcVfx(
              handle.group.position.x + anim.dirX * 0.72 * sc,
              1.08 * sc,
              handle.group.position.z + anim.dirZ * 0.72 * sc,
              anim.strikeYaw,
              0.38, // inclinação diagonal do corte de espada
              0.42 * sc,
              0.68 * sc,
              anim.vfxColor,
              nowMs,
              260
            );
          }
          if (anim.shouldSpawnHitImpact && !anim.impactHitSpawned && p >= 0.42) {
            anim.impactHitSpawned = true;
            const ix = anim.targetWorldX ?? handle.group.position.x + anim.dirX * 1.15 * sc;
            const iz = anim.targetWorldZ ?? handle.group.position.z + anim.dirZ * 1.15 * sc;
            this.spawnHitImpactVfx(ix, 1.04, iz, '#FDE68A', nowMs, 0.92);
          }
        } else {
          // Retorno controlado à postura inicial
          const t = easeInOutQuad((p - 0.54) / 0.46);
          arm.position.set(
            THREE.MathUtils.lerp(0.34, -0.34, t) * sc,
            THREE.MathUtils.lerp(0.88, 1.04, t) * sc,
            THREE.MathUtils.lerp(0.62, 0.14, t) * sc
          );
          arm.rotation.set(
            THREE.MathUtils.lerp(0.92, 0.15, t),
            THREE.MathUtils.lerp(0.96, -0.2, t),
            THREE.MathUtils.lerp(0.58, -0.15, t)
          );
          torsoTwistY = THREE.MathUtils.lerp(0.14, 0, t);
        }
      }
      handle.bodyPivot.rotation.set(0, activeBaseYaw + torsoTwistY, 0);
      return;
    }

    // =========================================================================
    // 2. DUAS ADAGAS — Dois golpes rápidos e consecutivos alternando as mãos
    // =========================================================================
    if (anim.weaponStyle === 'dual_daggers') {
      let torsoTwistY = 0;
      if (rig && rig.secondaryArmPivot) {
        const rightArm = rig.primaryArmPivot;
        const leftArm = rig.secondaryArmPivot;

        // Mão direita: golpe 1 (0.00 -> 0.48)
        if (p < 0.14) {
          const t = easeOutQuad(p / 0.14);
          rightArm.position.set(
            THREE.MathUtils.lerp(-0.32, -0.44, t) * sc,
            THREE.MathUtils.lerp(0.96, 1.16, t) * sc,
            THREE.MathUtils.lerp(0.16, 0.02, t) * sc
          );
          rightArm.rotation.set(
            THREE.MathUtils.lerp(0.3, -0.65, t),
            THREE.MathUtils.lerp(-0.2, -0.75, t),
            THREE.MathUtils.lerp(-0.2, -0.55, t)
          );
          torsoTwistY = -0.10 * t;
        } else if (p < 0.36) {
          const t = easeOutCubic((p - 0.14) / 0.22);
          rightArm.position.set(
            THREE.MathUtils.lerp(-0.44, 0.24, t) * sc,
            THREE.MathUtils.lerp(1.16, 0.88, t) * sc,
            THREE.MathUtils.lerp(0.02, 0.64, t) * sc
          );
          rightArm.rotation.set(
            THREE.MathUtils.lerp(-0.65, 1.05, t),
            THREE.MathUtils.lerp(-0.75, 0.85, t),
            THREE.MathUtils.lerp(-0.55, 0.52, t)
          );
          torsoTwistY = THREE.MathUtils.lerp(-0.10, 0.12, t);

          if (!anim.vfxSpawned && p >= 0.20) {
            anim.vfxSpawned = true;
            this.spawnWeaponSlashArcVfx(
              handle.group.position.x + anim.dirX * 0.68 * sc,
              1.02 * sc,
              handle.group.position.z + anim.dirZ * 0.68 * sc,
              anim.strikeYaw,
              0.52,
              0.26 * sc,
              0.44 * sc,
              anim.vfxColor,
              nowMs,
              210
            );
          }
        } else {
          const t = easeInOutQuad(Math.min(1, (p - 0.36) / 0.32));
          rightArm.position.set(
            THREE.MathUtils.lerp(0.24, -0.32, t) * sc,
            THREE.MathUtils.lerp(0.88, 0.96, t) * sc,
            THREE.MathUtils.lerp(0.64, 0.16, t) * sc
          );
          rightArm.rotation.set(
            THREE.MathUtils.lerp(1.05, 0.3, t),
            THREE.MathUtils.lerp(0.85, -0.2, t),
            THREE.MathUtils.lerp(0.52, -0.2, t)
          );
        }

        // Mão esquerda: golpe 2 consecutivo em X (0.34 -> 0.86)
        if (p < 0.34) {
          leftArm.position.set(0.32 * sc, 0.96 * sc, 0.16 * sc);
          leftArm.rotation.set(0.3, 0.2, 0.2);
        } else if (p < 0.48) {
          const t = easeOutQuad((p - 0.34) / 0.14);
          leftArm.position.set(
            THREE.MathUtils.lerp(0.32, 0.46, t) * sc,
            THREE.MathUtils.lerp(0.96, 1.18, t) * sc,
            THREE.MathUtils.lerp(0.16, 0.02, t) * sc
          );
          leftArm.rotation.set(
            THREE.MathUtils.lerp(0.3, -0.68, t),
            THREE.MathUtils.lerp(0.2, 0.78, t),
            THREE.MathUtils.lerp(0.2, 0.56, t)
          );
          torsoTwistY = THREE.MathUtils.lerp(0.12, 0.10, t);
        } else if (p < 0.70) {
          const t = easeOutCubic((p - 0.48) / 0.22);
          leftArm.position.set(
            THREE.MathUtils.lerp(0.46, -0.24, t) * sc,
            THREE.MathUtils.lerp(1.18, 0.88, t) * sc,
            THREE.MathUtils.lerp(0.02, 0.66, t) * sc
          );
          leftArm.rotation.set(
            THREE.MathUtils.lerp(-0.68, 1.08, t),
            THREE.MathUtils.lerp(0.78, -0.86, t),
            THREE.MathUtils.lerp(0.56, -0.52, t)
          );
          torsoTwistY = THREE.MathUtils.lerp(0.10, -0.12, t);

          if (!anim.secondaryVfxSpawned && p >= 0.53) {
            anim.secondaryVfxSpawned = true;
            this.spawnWeaponSlashArcVfx(
              handle.group.position.x + anim.dirX * 0.72 * sc,
              1.04 * sc,
              handle.group.position.z + anim.dirZ * 0.72 * sc,
              anim.strikeYaw,
              -0.52, // cruzamento oposto formando X rápido
              0.26 * sc,
              0.44 * sc,
              anim.vfxColor,
              nowMs,
              210
            );
          }
          if (anim.shouldSpawnHitImpact && !anim.impactHitSpawned && p >= 0.58) {
            anim.impactHitSpawned = true;
            const ix = anim.targetWorldX ?? handle.group.position.x + anim.dirX * 1.1 * sc;
            const iz = anim.targetWorldZ ?? handle.group.position.z + anim.dirZ * 1.1 * sc;
            this.spawnHitImpactVfx(ix, 1.0, iz, '#67E8F9', nowMs, 0.88);
          }
        } else {
          const t = easeInOutQuad((p - 0.70) / 0.30);
          leftArm.position.set(
            THREE.MathUtils.lerp(-0.24, 0.32, t) * sc,
            THREE.MathUtils.lerp(0.88, 0.96, t) * sc,
            THREE.MathUtils.lerp(0.66, 0.16, t) * sc
          );
          leftArm.rotation.set(
            THREE.MathUtils.lerp(1.08, 0.3, t),
            THREE.MathUtils.lerp(-0.86, 0.2, t),
            THREE.MathUtils.lerp(-0.52, 0.2, t)
          );
          torsoTwistY = THREE.MathUtils.lerp(-0.12, 0, t);
        }
      }
      handle.bodyPivot.rotation.set(0, activeBaseYaw + torsoTwistY, 0);
      return;
    }

    // =========================================================================
    // 3. MACHADO — Ergue alto acima da cabeça e desfere machadada ampla descendente
    // =========================================================================
    if (anim.weaponStyle === 'axe') {
      let torsoTwistY = 0;
      let stanceScaleY = 1;
      if (rig) {
        const arm = rig.primaryArmPivot;
        if (p < 0.34) {
          // Elevação ampla do machado acima da cabeça
          const t = easeOutQuad(p / 0.34);
          arm.position.set(
            THREE.MathUtils.lerp(-0.28, -0.10, t) * sc,
            THREE.MathUtils.lerp(1.12, 1.56, t) * sc,
            THREE.MathUtils.lerp(0.10, -0.16, t) * sc
          );
          arm.rotation.set(
            THREE.MathUtils.lerp(0.1, -1.78, t),
            THREE.MathUtils.lerp(-0.1, -0.22, t),
            THREE.MathUtils.lerp(-0.1, -0.16, t)
          );
          stanceScaleY = 1 + 0.03 * t;
          torsoTwistY = -0.09 * t;
        } else if (p < 0.58) {
          // Descida pesada e ampla em arco vertical-diagonal
          const t = easeOutCubic((p - 0.34) / 0.24);
          arm.position.set(
            THREE.MathUtils.lerp(-0.10, 0.06, t) * sc,
            THREE.MathUtils.lerp(1.56, 0.68, t) * sc,
            THREE.MathUtils.lerp(-0.16, 0.56, t) * sc
          );
          arm.rotation.set(
            THREE.MathUtils.lerp(-1.78, 1.24, t),
            THREE.MathUtils.lerp(-0.22, 0.22, t),
            THREE.MathUtils.lerp(-0.16, 0.12, t)
          );
          stanceScaleY = THREE.MathUtils.lerp(1.03, 0.96, t);
          torsoTwistY = THREE.MathUtils.lerp(-0.09, 0.12, t);

          if (!anim.vfxSpawned && p >= 0.40) {
            anim.vfxSpawned = true;
            this.spawnAxeCleaveArcVfx(
              handle.group.position.x + anim.dirX * 0.72 * sc,
              1.12 * sc,
              handle.group.position.z + anim.dirZ * 0.72 * sc,
              anim.strikeYaw,
              0.52 * sc,
              0.84 * sc,
              anim.vfxColor,
              nowMs
            );
          }
          if (anim.shouldSpawnHitImpact && !anim.impactHitSpawned && p >= 0.49) {
            anim.impactHitSpawned = true;
            const ix = anim.targetWorldX ?? handle.group.position.x + anim.dirX * 1.18 * sc;
            const iz = anim.targetWorldZ ?? handle.group.position.z + anim.dirZ * 1.18 * sc;
            this.spawnHitImpactVfx(ix, 0.92, iz, '#FB923C', nowMs, 1.12);
          }
        } else {
          // Retorno firme à posição original
          const t = easeInOutQuad((p - 0.58) / 0.42);
          arm.position.set(
            THREE.MathUtils.lerp(0.06, -0.28, t) * sc,
            THREE.MathUtils.lerp(0.68, 1.12, t) * sc,
            THREE.MathUtils.lerp(0.56, 0.10, t) * sc
          );
          arm.rotation.set(
            THREE.MathUtils.lerp(1.24, 0.1, t),
            THREE.MathUtils.lerp(0.22, -0.1, t),
            THREE.MathUtils.lerp(0.12, -0.1, t)
          );
          stanceScaleY = THREE.MathUtils.lerp(0.96, 1, t);
          torsoTwistY = THREE.MathUtils.lerp(0.12, 0, t);
        }
      }
      handle.bodyPivot.rotation.set(0, activeBaseYaw + torsoTwistY, 0);
      handle.bodyPivot.scale.set(1, stanceScaleY, 1);
      return;
    }

    // =========================================================================
    // 4. LANÇA — Recua a haste e projeta a lança para frente (estocada linear)
    // =========================================================================
    if (anim.weaponStyle === 'spear') {
      let torsoTwistY = 0;
      if (rig) {
        const arm = rig.primaryArmPivot;
        if (p < 0.24) {
          // Recuo linear preparando a estocada
          const t = easeOutQuad(p / 0.24);
          arm.position.set(
            -0.28 * sc,
            THREE.MathUtils.lerp(0.98, 1.02, t) * sc,
            THREE.MathUtils.lerp(0.06, -0.38, t) * sc
          );
          arm.rotation.set(0.04 * t, 0, 0);
          torsoTwistY = -0.10 * t;
        } else if (p < 0.48) {
          // Projeção linear rápida da lança rumo ao inimigo
          const t = easeOutCubic((p - 0.24) / 0.24);
          arm.position.set(
            THREE.MathUtils.lerp(-0.28, -0.14, t) * sc,
            1.02 * sc,
            THREE.MathUtils.lerp(-0.38, 0.92, t) * sc
          );
          arm.rotation.set(0, 0, 0);
          torsoTwistY = THREE.MathUtils.lerp(-0.10, 0.10, t);

          if (!anim.vfxSpawned && p >= 0.30) {
            anim.vfxSpawned = true;
            this.spawnSpearThrustStreakVfx(
              handle.group.position.x + anim.dirX * 1.15 * sc,
              1.02 * sc,
              handle.group.position.z + anim.dirZ * 1.15 * sc,
              anim.strikeYaw,
              1.15 * sc,
              anim.vfxColor,
              nowMs
            );
          }
          if (anim.shouldSpawnHitImpact && !anim.impactHitSpawned && p >= 0.40) {
            anim.impactHitSpawned = true;
            const ix = anim.targetWorldX ?? handle.group.position.x + anim.dirX * 1.45 * sc;
            const iz = anim.targetWorldZ ?? handle.group.position.z + anim.dirZ * 1.45 * sc;
            this.spawnHitImpactVfx(ix, 1.02, iz, '#93C5FD', nowMs, 0.86);
          }
        } else {
          // Recolhimento controlado da lança
          const t = easeInOutQuad((p - 0.48) / 0.52);
          arm.position.set(
            THREE.MathUtils.lerp(-0.14, -0.28, t) * sc,
            THREE.MathUtils.lerp(1.02, 0.98, t) * sc,
            THREE.MathUtils.lerp(0.92, 0.06, t) * sc
          );
          arm.rotation.set(0, 0, 0);
          torsoTwistY = THREE.MathUtils.lerp(0.10, 0, t);
        }
      }
      handle.bodyPivot.rotation.set(0, activeBaseYaw + torsoTwistY, 0);
      return;
    }

    // =========================================================================
    // 5. MAGIA — Ergue e estende o cajado/mão e dispara projétil mágico
    // =========================================================================
    if (anim.weaponStyle === 'magic') {
      let glowIntensity = 0;
      if (rig) {
        const arm = rig.primaryArmPivot;
        if (p < 0.30) {
          // Preparação: ergue o cajado acumulando energia arcana na ponta
          const t = easeOutQuad(p / 0.30);
          arm.position.set(
            -0.28 * sc,
            THREE.MathUtils.lerp(1.02, 1.24, t) * sc,
            THREE.MathUtils.lerp(0.14, 0.18, t) * sc
          );
          arm.rotation.set(THREE.MathUtils.lerp(0, -0.22, t), 0, 0);
          glowIntensity = 0.24 * t;
        } else if (p < 0.58) {
          // Extensão do cajado/mão apontado ao inimigo + disparo do projétil
          const t = easeOutCubic((p - 0.30) / 0.28);
          arm.position.set(
            -0.24 * sc,
            THREE.MathUtils.lerp(1.24, 1.12, t) * sc,
            THREE.MathUtils.lerp(0.18, 0.48, t) * sc
          );
          arm.rotation.set(THREE.MathUtils.lerp(-0.22, 0.68, t), 0, 0);
          glowIntensity = THREE.MathUtils.lerp(0.28, 0.08, t);

          if (!anim.vfxSpawned && p >= 0.36) {
            anim.vfxSpawned = true;
            rig.root.updateMatrixWorld(true);
            if (rig.casterTip) {
              rig.casterTip.getWorldPosition(_tipWorldPos);
            } else {
              _tipWorldPos.set(
                handle.group.position.x + anim.dirX * 0.55 * sc,
                1.35 * sc,
                handle.group.position.z + anim.dirZ * 0.55 * sc
              );
            }
            const endX = anim.targetWorldX ?? handle.group.position.x + anim.dirX * 2.2 * sc;
            const endZ = anim.targetWorldZ ?? handle.group.position.z + anim.dirZ * 2.2 * sc;
            this.spawnSpellProjectileVfx(
              _tipWorldPos.x,
              Math.max(1.0, _tipWorldPos.y),
              _tipWorldPos.z,
              endX,
              1.05,
              endZ,
              anim.vfxColor,
              anim.shouldSpawnHitImpact,
              nowMs
            );
          }
        } else {
          const t = easeInOutQuad((p - 0.58) / 0.42);
          arm.position.set(
            THREE.MathUtils.lerp(-0.24, -0.28, t) * sc,
            THREE.MathUtils.lerp(1.12, 1.02, t) * sc,
            THREE.MathUtils.lerp(0.48, 0.14, t) * sc
          );
          arm.rotation.set(THREE.MathUtils.lerp(0.68, 0, t), 0, 0);
          glowIntensity = THREE.MathUtils.lerp(0.08, 0, t);
        }
      }
      handle.bodyPivot.rotation.set(0, activeBaseYaw, 0);
      _spellTint.set(anim.vfxColor);
      applyEmissiveToSprites(handle, _spellTint, glowIntensity);
      return;
    }

    // =========================================================================
    // 6. ESCUDO — Levanta o escudo 3D à frente do corpo para bloquear o ataque
    // =========================================================================
    if (anim.weaponStyle === 'shield') {
      let brace = 0;
      let blockKick = 0;
      let glowIntensity = 0;

      if (p < 0.22) {
        brace = easeOutCubic(p / 0.22);
        glowIntensity = 0.14 * brace;
        if (!anim.vfxSpawned && p >= 0.14) {
          anim.vfxSpawned = true;
          this.spawnShieldWardVfx(
            handle.group.position.x + anim.dirX * 0.54 * sc,
            1.04 * sc,
            handle.group.position.z + anim.dirZ * 0.54 * sc,
            anim.strikeYaw,
            anim.vfxColor,
            anim.isBlockImpact,
            nowMs
          );
        }
      } else if (p < 0.70) {
        brace = 1;
        glowIntensity = 0.14;
        if (anim.isBlockImpact && p >= 0.30 && p <= 0.52) {
          const hitT = (p - 0.30) / 0.22;
          blockKick = Math.sin(hitT * Math.PI) * 0.10;
          glowIntensity = 0.14 + Math.sin(hitT * Math.PI) * 0.24;
        }
      } else {
        const t = easeInOutQuad((p - 0.70) / 0.30);
        brace = 1 - t;
        glowIntensity = 0.14 * brace;
      }

      if (rig) {
        const arm = rig.primaryArmPivot;
        // Traz o escudo lateralmente para a frente do torso, erguido contra o atacante
        arm.position.set(
          THREE.MathUtils.lerp(0.32, 0.04, brace) * sc,
          THREE.MathUtils.lerp(0.88, 1.06, brace) * sc,
          (THREE.MathUtils.lerp(0.18, 0.48, brace) - blockKick) * sc
        );
        arm.rotation.set(
          -0.08 * brace - blockKick * 0.9,
          THREE.MathUtils.lerp(0.38, 0.04, brace),
          0
        );
      }

      handle.bodyPivot.position.set(0, rest.baseBodyY - 0.03 * brace, 0);
      handle.bodyPivot.rotation.set(0, activeBaseYaw, 0);
      handle.bodyPivot.scale.set(1, 1 - 0.03 * brace, 1);

      _shieldTint.set(anim.vfxColor);
      applyEmissiveToSprites(handle, _shieldTint, glowIntensity);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Efeitos visuais leves de trajetória de arma e impacto (com descarte)     */
  /* ------------------------------------------------------------------------ */

  private spawnWeaponSlashArcVfx(
    x: number,
    y: number,
    z: number,
    yaw: number,
    diagonalTilt: number,
    innerR: number,
    outerR: number,
    colorHex: string,
    startTimeMs: number,
    durationMs: number
  ): void {
    const geom = new THREE.RingGeometry(innerR, outerR, 20, 1, -Math.PI * 0.42, Math.PI * 0.84);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(Math.PI * 0.44, yaw, diagonalTilt);
    this.vfxGroup.add(mesh);

    this.transientVfx.push({
      mesh,
      startTimeMs,
      durationMs,
      update: (t) => {
        mesh.rotation.y = yaw + THREE.MathUtils.lerp(-0.55, 0.55, easeOutCubic(t));
        const sc = THREE.MathUtils.lerp(0.84, 1.16, easeOutQuad(t));
        mesh.scale.setScalar(sc);
        mat.opacity = 0.88 * (1 - t * t);
      },
      dispose: () => {
        geom.dispose();
        mat.dispose();
      },
    });
  }

  private spawnAxeCleaveArcVfx(
    x: number,
    y: number,
    z: number,
    yaw: number,
    innerR: number,
    outerR: number,
    colorHex: string,
    startTimeMs: number
  ): void {
    // Arco vertical-descendente amplo acompanhando a descida do machado
    const geom = new THREE.RingGeometry(innerR, outerR, 22, 1, -Math.PI * 0.18, Math.PI * 0.72);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(0, yaw + Math.PI / 2, 0.25);
    this.vfxGroup.add(mesh);

    this.transientVfx.push({
      mesh,
      startTimeMs,
      durationMs: 280,
      update: (t) => {
        mesh.rotation.z = THREE.MathUtils.lerp(0.65, -0.55, easeOutCubic(t));
        const sc = THREE.MathUtils.lerp(0.85, 1.18, easeOutQuad(t));
        mesh.scale.setScalar(sc);
        mat.opacity = 0.85 * (1 - t * t);
      },
      dispose: () => {
        geom.dispose();
        mat.dispose();
      },
    });
  }

  private spawnSpearThrustStreakVfx(
    x: number,
    y: number,
    z: number,
    yaw: number,
    length: number,
    colorHex: string,
    startTimeMs: number
  ): void {
    // Rastro linear perfurante acompanhando a estocada da lança ao longo do eixo +Z
    const geom = new THREE.ConeGeometry(0.11, length, 8, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(Math.PI / 2, yaw, 0);
    this.vfxGroup.add(mesh);

    this.transientVfx.push({
      mesh,
      startTimeMs,
      durationMs: 220,
      update: (t) => {
        mesh.scale.set(1 - t * 0.45, THREE.MathUtils.lerp(0.7, 1.25, easeOutCubic(t)), 1 - t * 0.45);
        mat.opacity = 0.86 * (1 - t * t);
      },
      dispose: () => {
        geom.dispose();
        mat.dispose();
      },
    });
  }

  private spawnSpellProjectileVfx(
    startX: number,
    startY: number,
    startZ: number,
    endX: number,
    endY: number,
    endZ: number,
    colorHex: string,
    spawnImpactOnArrival: boolean,
    startTimeMs: number
  ): void {
    const group = new THREE.Group();
    const color = new THREE.Color(colorHex);

    const coreGeom = new THREE.SphereGeometry(0.14, 14, 12);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(coreGeom, coreMat);

    const haloGeom = new THREE.SphereGeometry(0.24, 14, 12);
    const haloMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeom, haloMat);

    group.add(core, halo);
    group.position.set(startX, startY, startZ);
    this.vfxGroup.add(group);

    const flightDurationMs = 340;

    this.transientVfx.push({
      mesh: group,
      startTimeMs,
      durationMs: flightDurationMs,
      update: (t) => {
        const eased = easeOutQuad(t);
        const arcY = Math.sin(t * Math.PI) * 0.28;
        group.position.set(
          THREE.MathUtils.lerp(startX, endX, eased),
          THREE.MathUtils.lerp(startY, endY, eased) + arcY,
          THREE.MathUtils.lerp(startZ, endZ, eased)
        );
        const pulse = 1 + Math.sin(t * Math.PI) * 0.24;
        group.scale.setScalar(pulse);
        const fadeOut = t > 0.85 ? (1 - t) / 0.15 : 1;
        coreMat.opacity = 0.95 * fadeOut;
        haloMat.opacity = 0.58 * fadeOut;
      },
      dispose: () => {
        coreGeom.dispose();
        coreMat.dispose();
        haloGeom.dispose();
        haloMat.dispose();
      },
    });

    if (spawnImpactOnArrival) {
      this.spawnHitImpactVfx(endX, endY, endZ, colorHex, startTimeMs + flightDurationMs - 30, 0.96);
    }
  }

  private spawnShieldWardVfx(
    x: number,
    y: number,
    z: number,
    yaw: number,
    colorHex: string,
    withBlockSpark: boolean,
    startTimeMs: number
  ): void {
    const geom = new THREE.RingGeometry(0.32, 0.44, 24, 1, -Math.PI * 0.45, Math.PI * 0.9);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, yaw, 0);
    this.vfxGroup.add(mesh);

    this.transientVfx.push({
      mesh,
      startTimeMs,
      durationMs: 720,
      update: (t) => {
        const fade = t < 0.2 ? t / 0.2 : t > 0.72 ? (1 - t) / 0.28 : 1;
        const sc = THREE.MathUtils.lerp(0.86, 1.08, easeOutCubic(Math.min(1, t * 2.5)));
        mesh.scale.setScalar(sc);
        mat.opacity = 0.52 * clamp01(fade);
      },
      dispose: () => {
        geom.dispose();
        mat.dispose();
      },
    });

    if (withBlockSpark) {
      this.spawnHitImpactVfx(x, y + 0.06, z, '#FDE047', startTimeMs + 150, 0.8);
    }
  }

  private spawnHitImpactVfx(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    startTimeMs: number,
    maxScale = 1.0
  ): void {
    const group = new THREE.Group();
    const color = new THREE.Color(colorHex);

    const ringGeom = new THREE.RingGeometry(0.16, 0.28, 22);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeom, ringMat);
    ring.rotation.x = -Math.PI / 2;

    // Pequeno flash estrela no ponto exato do impacto
    const sparkGeom = new THREE.OctahedronGeometry(0.16, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const spark = new THREE.Mesh(sparkGeom, sparkMat);

    group.add(ring, spark);
    group.position.set(x, y, z);
    this.vfxGroup.add(group);

    this.transientVfx.push({
      mesh: group,
      startTimeMs,
      durationMs: 300,
      update: (t) => {
        const sc = THREE.MathUtils.lerp(0.45, maxScale * 1.42, easeOutCubic(t));
        ring.scale.setScalar(sc);
        ringMat.opacity = 0.86 * (1 - t);
        spark.scale.setScalar(THREE.MathUtils.lerp(1.25, 0.1, easeOutCubic(t)));
        spark.rotation.y = t * 4.5;
        sparkMat.opacity = 0.92 * (1 - t * t);
      },
      dispose: () => {
        ringGeom.dispose();
        ringMat.dispose();
        sparkGeom.dispose();
        sparkMat.dispose();
      },
    });
  }

  public dispose(): void {
    for (const tokenId of Array.from(this.activeAnimations.keys())) {
      this.removeAndDisposeActiveAnim(tokenId);
    }
    for (const fx of this.transientVfx) {
      this.vfxGroup.remove(fx.mesh);
      fx.dispose();
    }
    this.transientVfx = [];
    this.defeatedTargets.clear();
    this.defeatedProgress.clear();
    this.defeatedFallDelay.clear();
  }
}
