import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Dices, Lock, Sparkles, X } from 'lucide-react';
import { buildPolyhedralDie3D } from '../scene/dice3d';
import type { DiceRollRecord } from '../shared/types';

interface Dice3DOverlayProps {
  roll: DiceRollRecord | null;
  onDismiss: () => void;
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
  return /swiftshader|llvmpipe|software|angle.*warp/i.test(name);
}

/**
 * Bandeja 3D animada sobreposta ao tabuleiro para lançar dados poliédricos reais
 * (D4, D6, D8, D10, D12, D20) com física de queda, quiques, rotação e alinhamento
 * exato da face superior com o resultado oficial processado no servidor.
 */
export function Dice3DOverlay({ roll, onDismiss }: Dice3DOverlayProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (!roll) return;
    setSettled(false);
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let autoDismissTimer = 0;

    try {
      const testCanvas = document.createElement('canvas');
      const testGl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
      if (!testGl) {
        setSettled(true);
        autoDismissTimer = window.setTimeout(onDismiss, 2800);
        return () => clearTimeout(autoDismissTimer);
      }

      const isSoftwareGl = detectSoftwareGl(testGl);
      const width = Math.max(300, mount.clientWidth || 440);
      const height = Math.max(240, mount.clientHeight || 300);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.25;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      mount.innerHTML = '';
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();

      // Ambiente PBR (RoomEnvironment) para reflexos dourados e roxos realistas
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      // Câmera elevada olhando o centro da bandeja (onde o dado para com a face oficial para cima)
      const camera = new THREE.PerspectiveCamera(34, width / height, 0.2, 60);
      camera.position.set(0, 7.6, 5.2);
      camera.lookAt(0, 0.35, 0);

      // Direção exata para a face vencedora ficar perfeitamente legível para o jogador
      const displayUpDir = new THREE.Vector3(0, 0.84, 0.54).normalize();

      // Iluminação de estúdio dark fantasy
      const hemi = new THREE.HemisphereLight('#C4B5FD', '#1A1030', 1.15);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight('#FFE7B8', 2.4);
      keyLight.position.set(4.5, 9, 5);
      scene.add(keyLight);

      const rimLight = new THREE.PointLight('#A855F7', 4.5, 16);
      rimLight.position.set(-4, 3.5, -2.5);
      scene.add(rimLight);

      const warmRim = new THREE.PointLight('#F59E0B', 3.0, 14);
      warmRim.position.set(3.5, 2.5, 3);
      scene.add(warmRim);

      // Sombra de contato radial abaixo do dado
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = 128;
      shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d')!;
      const sg = sctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      sg.addColorStop(0, 'rgba(0,0,0,0.68)');
      sg.addColorStop(0.55, 'rgba(12,6,24,0.34)');
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = sg;
      sctx.fillRect(0, 0, 128, 128);
      const shadowTex = new THREE.CanvasTexture(shadowCanvas);

      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 3.2),
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
        })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = 0.01;
      scene.add(shadowPlane);

      // Anel mágico de impacto quando o dado estabiliza
      const impactRing = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.38, 40),
        new THREE.MeshBasicMaterial({
          color: '#F4D58D',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      impactRing.rotation.x = -Math.PI / 2;
      impactRing.position.y = 0.03;
      scene.add(impactRing);

      // Constrói o dado 3D real correspondente (D4..D20)
      const dieBuild = buildPolyhedralDie3D(roll.die);
      const dieObj = dieBuild.mesh;
      scene.add(dieObj);

      // Calcula quaternion final exato para a face oficial sorteada no servidor
      const rolledFace = roll.individualResults[0] ?? 1;
      const targetLocalNormal = (
        dieBuild.faceNormals[rolledFace] ?? new THREE.Vector3(0, 1, 0)
      )
        .clone()
        .normalize();

      const finalQuat = new THREE.Quaternion().setFromUnitVectors(
        targetLocalNormal,
        displayUpDir
      );
      // Leve giro estético ao redor do eixo de visão para naturalidade
      const twistQuat = new THREE.Quaternion().setFromAxisAngle(displayUpDir, 0.14);
      finalQuat.premultiply(twistQuat);

      // Parâmetros de física do arremesso
      const startPos = new THREE.Vector3(-4.2, 3.4, 2.2);
      const endPos = new THREE.Vector3(0, 0.96, 0);
      const spinAxis = new THREE.Vector3(0.82, 0.44, 0.65).normalize();
      const startQuat = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0.5, 0.2).normalize(),
        Math.PI * 0.75
      );
      const currentQuat = startQuat.clone();
      const settleStartQuat = new THREE.Quaternion();
      let capturedSettleStart = false;

      const throwDurationMs = 1150;
      const settleDurationMs = 340;
      const startedAt = performance.now();
      let prevTime = startedAt;
      let didNotifySettle = false;

      const stepQuat = new THREE.Quaternion();
      const gl = renderer.getContext();

      const afterDraw = (cb: () => void) => {
        if (disposed) return;
        if (!isSoftwareGl) {
          rafId = requestAnimationFrame(cb);
          return;
        }
        timerId = window.setTimeout(cb, 55);
      };

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.05, (now - prevTime) / 1000);
        prevTime = now;
        const elapsed = now - startedAt;

        if (elapsed < throwDurationMs) {
          // Fase 1: Arremesso parabólico + 3 quiques físicos amortecidos + rotação rápida
          const u = elapsed / throwDurationMs;
          const easeOut = 1 - Math.pow(1 - u, 2.4);

          dieObj.position.x = THREE.MathUtils.lerp(startPos.x, endPos.x, easeOut);
          dieObj.position.z = THREE.MathUtils.lerp(startPos.z, endPos.z, easeOut);

          // Curva física de quiques (3 impactos progressivamente menores)
          let bounceY = 0;
          if (u < 0.46) {
            const p = u / 0.46;
            bounceY = (1 - p) * 2.5 + Math.sin(p * Math.PI) * 1.4;
          } else if (u < 0.76) {
            const p = (u - 0.46) / 0.3;
            bounceY = Math.sin(p * Math.PI) * 1.15;
          } else {
            const p = (u - 0.76) / 0.24;
            bounceY = Math.sin(p * Math.PI) * 0.38;
          }
          dieObj.position.y = endPos.y + bounceY;

          // Velocidade angular desacelerando com o atrito dos quiques
          const spinSpeed = (1 - u * 0.72) * 13.5;
          stepQuat.setFromAxisAngle(spinAxis, spinSpeed * dt);
          currentQuat.premultiply(stepQuat).normalize();
          dieObj.quaternion.copy(currentQuat);

          // Sombra acompanha o dado no chão e suaviza com a altura
          shadowPlane.position.set(dieObj.position.x, 0.01, dieObj.position.z);
          const hScale = Math.max(0.5, 1 - bounceY * 0.14);
          shadowPlane.scale.setScalar(hScale);
        } else if (elapsed < throwDurationMs + settleDurationMs) {
          // Fase 2: Estabilização suave na face oficial sorteada no servidor
          if (!capturedSettleStart) {
            settleStartQuat.copy(dieObj.quaternion);
            capturedSettleStart = true;
          }
          const s = (elapsed - throwDurationMs) / settleDurationMs;
          const smooth = 1 - Math.pow(1 - s, 3);
          dieObj.position.set(endPos.x, endPos.y, endPos.z);
          dieObj.quaternion.slerpQuaternions(settleStartQuat, finalQuat, smooth);

          shadowPlane.position.set(endPos.x, 0.01, endPos.z);
          shadowPlane.scale.setScalar(1.0);

          // Flash do anel dourado de impacto
          impactRing.scale.setScalar(0.8 + smooth * 1.15);
          (impactRing.material as THREE.MeshBasicMaterial).opacity = (1 - smooth) * 0.85;
        } else {
          // Fase 3: Dado assentado exibindo claramente a face superior oficial
          dieObj.position.set(endPos.x, endPos.y, endPos.z);
          dieObj.quaternion.copy(finalQuat);
          (impactRing.material as THREE.MeshBasicMaterial).opacity = 0;

          if (!didNotifySettle) {
            didNotifySettle = true;
            setSettled(true);
            autoDismissTimer = window.setTimeout(onDismiss, 3200);
          }
        }

        renderer.render(scene, camera);

        if (!didNotifySettle) {
          afterDraw(tick);
        } else if (gl && typeof gl.finish === 'function') {
          // Renderização final limpa garantida
          renderer.render(scene, camera);
        }
      };

      tick();

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        clearTimeout(timerId);
        clearTimeout(autoDismissTimer);
        dieBuild.dispose();
        shadowPlane.geometry.dispose();
        (shadowPlane.material as THREE.Material).dispose();
        shadowTex.dispose();
        impactRing.geometry.dispose();
        (impactRing.material as THREE.Material).dispose();
        envTex.dispose();
        renderer.dispose();
      };
    } catch {
      setSettled(true);
      autoDismissTimer = window.setTimeout(onDismiss, 2800);
      return () => clearTimeout(autoDismissTimer);
    }
  }, [roll, onDismiss]);

  if (!roll) return null;

  const maxFace = Number(roll.die.replace('d', '')) || 20;
  const raw = roll.individualResults[0] ?? roll.total;
  const isCritSuccess = raw === maxFace;
  const isCritFail = raw === 1;
  const modText =
    roll.modifier === 0 ? '' : roll.modifier > 0 ? ` + ${roll.modifier}` : ` - ${Math.abs(roll.modifier)}`;

  return (
    <div
      onClick={onDismiss}
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-30 flex flex-col items-center justify-center pointer-events-auto bg-radial from-[#0E081F]/55 via-transparent to-transparent cursor-pointer"
    >
      {/* Palco WebGL transparente do dado 3D animado */}
      <div
        ref={mountRef}
        className="w-[340px] sm:w-[440px] h-[240px] sm:h-[290px] pointer-events-none"
      />

      {/* Placa de resultado ao pousar */}
      <div
        className={`mt-1 px-5 py-2.5 rounded-xl vtt-gold-panel flex items-center gap-3.5 transition-all duration-200 ${
          settled ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-2 scale-95'
        }`}
      >
        <div className="w-9 h-9 rounded-lg bg-[#2B174D] border border-[#A855F7]/70 flex items-center justify-center shrink-0">
          <Dices className="w-5 h-5 text-[#F4D58D]" />
        </div>

        <div className="leading-tight">
          <div className="flex items-center gap-1.5 text-xs text-[#D6CEE8]">
            <span className="font-bold text-white">{roll.rollerName}</span>
            <span>
              rolou {roll.count}
              {roll.die.toUpperCase()}
              {modText}
            </span>
            {roll.label && <span className="text-[#F4D58D]">· {roll.label}</span>}
            {roll.isSecretGmRoll && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-[#E9D5FF] bg-[#3B1D6E] px-1.5 py-0.5 rounded">
                <Lock className="w-2.5 h-2.5" />
                Secreta
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 mt-0.5">
            <span
              className={`font-display text-2xl font-bold tabular-nums ${
                isCritSuccess
                  ? 'text-[#4ADE80]'
                  : isCritFail
                    ? 'text-[#F87171]'
                    : 'text-[#F4D58D]'
              }`}
            >
              {roll.total}
            </span>
            {isCritSuccess && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4ADE80]">
                <Sparkles className="w-3.5 h-3.5" />
                Acerto Crítico!
              </span>
            )}
            {isCritFail && (
              <span className="text-xs font-semibold text-[#F87171]">Falha Crítica!</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="Fechar resultado"
          className="ml-1 p-1 text-[#9E93B8] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
