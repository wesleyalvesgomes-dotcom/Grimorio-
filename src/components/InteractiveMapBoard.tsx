/**
 * Editor e Tabuleiro Interativo da Mesa Virtual RPG (Etapa 2).
 *
 * - Para o Mestre (`role === 'gm'`): oferece grade configurável, zoom/pan,
 *   desenho de salas, corredores, paredes, obstáculos, portas (abertas/fechadas),
 *   áreas livres, armadilhas ocultas, posicionamento/arraste de tokens,
 *   importação de imagem de cenário e controle de Névoa de Guerra.
 * - Para o Jogador (`role === 'player'`): exibe somente áreas reveladas e
 *   elementos/tokens autorizados, com arraste do próprio personagem quando
 *   permitido pelo Mestre.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  CloudFog,
  DoorClosed,
  DoorOpen,
  Eye,
  EyeOff,
  Grid3X3,
  Hand,
  ImagePlus,
  Lock,
  Magnet,
  MapPin,
  Maximize2,
  MousePointer2,
  Pencil,
  Plus,
  Route,
  Save,
  Slash,
  Square,
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getElementBounds,
  isSafeImageUrl,
  snapToCellCenter,
  snapValue,
  subtractRectFromZones,
} from '../shared/mapUtils';
import { TokenModal } from './TokenModal';
import type {
  CampaignMember,
  CampaignRole,
  Character,
  FogRevealZone,
  MapElement,
  MapPoint,
  MapState,
  MapToken,
  MapToolId,
  SessionEventCategory,
} from '../shared/types';

interface InteractiveMapBoardProps {
  role: CampaignRole;
  currentUserId: string;
  sceneTitle: string;
  sceneDescription: string;
  allowPlayerMovement: boolean;
  mapState: MapState;
  characters: Character[];
  members: CampaignMember[];
  onCommitMap?: (
    nextMap: MapState,
    meta?: { eventSummary?: string; eventCategory?: SessionEventCategory; gmOnly?: boolean }
  ) => Promise<void>;
  onMoveToken: (tokenId: string, x: number, y: number) => Promise<void>;
}

const DEFAULT_SLATE_SURFACE = '/src/assets/images/tabletop_slate_surface_1795803441054.jpg';

const GM_TOOLS: Array<{
  id: MapToolId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'nav' | 'build' | 'fog';
}> = [
  { id: 'select', label: 'Selecionar', icon: MousePointer2, group: 'nav' },
  { id: 'pan', label: 'Mover Mapa', icon: Hand, group: 'nav' },
  { id: 'room', label: 'Sala', icon: Square, group: 'build' },
  { id: 'corridor', label: 'Corredor', icon: Route, group: 'build' },
  { id: 'wall', label: 'Parede', icon: Slash, group: 'build' },
  { id: 'obstacle', label: 'Obstáculo', icon: Box, group: 'build' },
  { id: 'door', label: 'Porta', icon: DoorClosed, group: 'build' },
  { id: 'freeArea', label: 'Área Livre', icon: Pencil, group: 'build' },
  { id: 'trap', label: 'Armadilha', icon: AlertTriangle, group: 'build' },
  { id: 'token', label: 'Posicionar Token', icon: MapPin, group: 'build' },
  { id: 'fogReveal', label: 'Revelar Área', icon: Eye, group: 'fog' },
  { id: 'fogHide', label: 'Ocultar Área', icon: EyeOff, group: 'fog' },
];

const ELEMENT_COLORS = ['#241F35', '#2A1D36', '#1E2A2B', '#3A2A1D', '#C2983E', '#7C5CFF', '#6E5528', '#DC2626'];
const TOKEN_COLOR_SWATCHES = ['#D8B45E', '#9E82FF', '#DC2626', '#10B981', '#38BDF8', '#F97316', '#EC4899'];

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function InteractiveMapBoard({
  role,
  currentUserId,
  sceneTitle,
  sceneDescription,
  allowPlayerMovement,
  mapState,
  characters,
  members,
  onCommitMap,
  onMoveToken,
}: InteractiveMapBoardProps) {
  const isGm = role === 'gm';

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fogOffscreenRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const [activeTool, setActiveTool] = useState<MapToolId>('select');
  const [camera, setCamera] = useState({ x: -60, y: -70, zoom: 0.9 });
  const [canvasSize, setCanvasSize] = useState({ width: 900, height: 540 });

  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [tokenModalPoint, setTokenModalPoint] = useState<MapPoint | null>(null);

  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [bgUploadError, setBgUploadError] = useState<string | null>(null);

  // Estado transitório de interação (arraste/desenho)
  const [draftShape, setDraftShape] = useState<{
    tool: MapToolId;
    start: MapPoint;
    current: MapPoint;
    points?: MapPoint[];
  } | null>(null);

  const [draggingToken, setDraggingToken] = useState<{
    id: string;
    originX: number;
    originY: number;
    x: number;
    y: number;
  } | null>(null);

  const [draggingElement, setDraggingElement] = useState<{
    id: string;
    originMouse: MapPoint;
    dx: number;
    dy: number;
  } | null>(null);

  const panStateRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    originCamX: number;
    originCamY: number;
  } | null>(null);

  const flashStatus = useCallback((msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  // Carrega e faz cache de imagens (fundo e avatares)
  const ensureImageLoaded = useCallback((url: string | null | undefined): HTMLImageElement | null => {
    if (!url) return null;
    const cached = imageCacheRef.current.get(url);
    if (cached) {
      return cached.complete && cached.naturalWidth > 0 ? cached : null;
    }
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => setImageVersion((v) => v + 1);
    img.src = url;
    imageCacheRef.current.set(url, img);
    return null;
  }, []);

  // Observa tamanho do container do canvas
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Limpa seleção ao trocar para modo jogador ou se o item não existir mais
  useEffect(() => {
    if (!isGm) {
      setSelectedElementId(null);
      setActiveTool('select');
    }
  }, [isGm]);

  useEffect(() => {
    if (selectedElementId && !mapState.elements.some((e) => e.id === selectedElementId)) {
      setSelectedElementId(null);
    }
    if (selectedTokenId && !mapState.tokens.some((t) => t.id === selectedTokenId)) {
      setSelectedTokenId(null);
    }
  }, [mapState.elements, mapState.tokens, selectedElementId, selectedTokenId]);

  const commitMap = useCallback(
    async (
      nextMap: MapState,
      meta?: { eventSummary?: string; eventCategory?: SessionEventCategory; gmOnly?: boolean }
    ) => {
      if (!onCommitMap) return;
      await onCommitMap({ ...nextMap, updatedAt: new Date().toISOString() }, meta);
    },
    [onCommitMap]
  );

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): MapPoint => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - camera.x) / camera.zoom,
        y: (sy - camera.y) / camera.zoom,
      };
    },
    [camera]
  );

  // Hit-testing de tokens (do topo para baixo)
  const findTokenAt = useCallback(
    (wx: number, wy: number): MapToken | null => {
      for (let i = mapState.tokens.length - 1; i >= 0; i--) {
        const t = mapState.tokens[i];
        const radius = (t.sizeCells * mapState.gridSizePx) / 2;
        if (Math.hypot(wx - t.x, wy - t.y) <= Math.max(18, radius)) {
          return t;
        }
      }
      return null;
    },
    [mapState.tokens, mapState.gridSizePx]
  );

  // Hit-testing de elementos arquiteturais (somente Mestre)
  const findElementAt = useCallback(
    (wx: number, wy: number): MapElement | null => {
      for (let i = mapState.elements.length - 1; i >= 0; i--) {
        const el = mapState.elements[i];
        if (el.type === 'wall' || el.type === 'door') {
          const dist = pointToSegmentDistance(
            wx,
            wy,
            el.x1 ?? 0,
            el.y1 ?? 0,
            el.x2 ?? 0,
            el.y2 ?? 0
          );
          if (dist <= 12) return el;
        } else {
          const b = getElementBounds(el);
          if (wx >= b.minX && wx <= b.maxX && wy >= b.minY && wy <= b.maxY) {
            return el;
          }
        }
      }
      return null;
    },
    [mapState.elements]
  );

  /* ---------------------------------------------------------------------- */
  /* Renderização HTML5 2D Canvas                                           */
  /* ---------------------------------------------------------------------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(canvasSize.width * dpr);
    canvas.height = Math.floor(canvasSize.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Fundo externo do viewport
    ctx.fillStyle = '#09080D';
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    // 1. Base do Tabuleiro + Imagem de Fundo
    ctx.fillStyle = '#12101A';
    ctx.fillRect(0, 0, mapState.width, mapState.height);

    const bgImg = ensureImageLoaded(mapState.backgroundImageUrl || DEFAULT_SLATE_SURFACE);
    if (bgImg) {
      ctx.save();
      ctx.globalAlpha = mapState.backgroundImageUrl ? mapState.backgroundOpacity : 0.42;
      ctx.drawImage(bgImg, 0, 0, mapState.width, mapState.height);
      ctx.restore();
    }

    // Borda dourada sutil do tabuleiro
    ctx.strokeStyle = 'rgba(216, 180, 94, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, mapState.width, mapState.height);

    // Helper para deslocamento ao arrastar um elemento
    const getDragOffset = (elId: string) =>
      draggingElement && draggingElement.id === elId
        ? { dx: draggingElement.dx, dy: draggingElement.dy }
        : { dx: 0, dy: 0 };

    // 2. Camada de Chão: Salas, Corredores e Áreas Livres
    for (const el of mapState.elements) {
      if (el.type !== 'room' && el.type !== 'corridor' && el.type !== 'freeArea') continue;
      const { dx, dy } = getDragOffset(el.id);

      ctx.save();
      if (el.hiddenFromPlayers) {
        ctx.globalAlpha = 0.65;
      }

      if (el.type === 'freeArea' && el.points && el.points.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(el.points[0].x + dx, el.points[0].y + dy);
        for (let i = 1; i < el.points.length; i++) {
          ctx.lineTo(el.points[i].x + dx, el.points[i].y + dy);
        }
        ctx.closePath();
        ctx.fillStyle = el.color ? `${el.color}AA` : 'rgba(46, 38, 72, 0.65)';
        ctx.fill();
        ctx.strokeStyle = el.hiddenFromPlayers ? '#9E82FF' : 'rgba(216, 180, 94, 0.55)';
        ctx.lineWidth = 2;
        if (el.hiddenFromPlayers) ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const rx = (el.x ?? 0) + dx;
        const ry = (el.y ?? 0) + dy;
        const rw = el.width ?? 96;
        const rh = el.height ?? 96;

        ctx.fillStyle = el.color || (el.type === 'room' ? '#241F35' : '#1D192B');
        ctx.fillRect(rx, ry, rw, rh);

        ctx.strokeStyle =
          el.type === 'room' ? 'rgba(216, 180, 94, 0.6)' : 'rgba(158, 130, 255, 0.45)';
        ctx.lineWidth = el.type === 'room' ? 2.5 : 1.5;
        if (el.hiddenFromPlayers) ctx.setLineDash([7, 5]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);

        if (el.label) {
          ctx.fillStyle = 'rgba(240, 217, 153, 0.9)';
          ctx.font = '600 13px "Spectral SC", Georgia, "Times New Roman", serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(el.label, rx + 10, ry + 8);
        }
      }
      ctx.restore();
    }

    // 3. Grade Configurável
    if (mapState.gridVisible && mapState.gridSizePx >= 16) {
      ctx.save();
      ctx.strokeStyle = 'rgba(216, 180, 94, 0.13)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 0; gx <= mapState.width; gx += mapState.gridSizePx) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, mapState.height);
      }
      for (let gy = 0; gy <= mapState.height; gy += mapState.gridSizePx) {
        ctx.moveTo(0, gy);
        ctx.lineTo(mapState.width, gy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4. Obstáculos e Armadilhas Ocultas (armadilhas só existem no estado do Mestre)
    for (const el of mapState.elements) {
      if (el.type !== 'obstacle' && el.type !== 'trap') continue;
      const { dx, dy } = getDragOffset(el.id);
      const rx = (el.x ?? 0) + dx;
      const ry = (el.y ?? 0) + dy;
      const rw = el.width ?? 48;
      const rh = el.height ?? 48;

      ctx.save();
      if (el.type === 'trap') {
        ctx.fillStyle = 'rgba(225, 29, 72, 0.24)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);
        ctx.fillStyle = '#FECDD3';
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(el.label || 'Armadilha', rx + rw / 2, ry + rh / 2);
      } else {
        ctx.fillStyle = el.color || '#574636';
        ctx.fillRect(rx + 2, ry + 2, rw - 4, rh - 4);
        ctx.strokeStyle = '#D8B45E';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);

        if (el.label) {
          ctx.fillStyle = '#F6F1E6';
          ctx.font = '500 11px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(el.label, rx + rw / 2, ry + rh / 2);
        }
      }
      ctx.restore();
    }

    // 5. Paredes e Portas
    for (const el of mapState.elements) {
      if (el.type !== 'wall' && el.type !== 'door') continue;
      const { dx, dy } = getDragOffset(el.id);
      const x1 = (el.x1 ?? 0) + dx;
      const y1 = (el.y1 ?? 0) + dy;
      const x2 = (el.x2 ?? 0) + dx;
      const y2 = (el.y2 ?? 0) + dy;

      ctx.save();
      if (el.type === 'wall') {
        ctx.strokeStyle = el.color || '#C2983E';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        if (el.hiddenFromPlayers) ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Porta aberta ou fechada
        if (el.doorOpen) {
          ctx.strokeStyle = 'rgba(110, 231, 183, 0.5)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Folha da porta aberta (rotacionada ~60 graus)
          const angle = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 3;
          const length = Math.hypot(x2 - x1, y2 - y1);
          ctx.strokeStyle = '#6EE7B7';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 + Math.cos(angle) * length, y1 + Math.sin(angle) * length);
          ctx.stroke();
        } else {
          ctx.strokeStyle = el.color || '#D8B45E';
          ctx.lineWidth = 7;
          ctx.lineCap = 'butt';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          // Fechadura central
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2;
          ctx.fillStyle = '#121019';
          ctx.beginPath();
          ctx.arc(mx, my, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Helper para desenhar um token no tabuleiro
    const drawToken = (token: MapToken) => {
      const tx = draggingToken?.id === token.id ? draggingToken.x : token.x;
      const ty = draggingToken?.id === token.id ? draggingToken.y : token.y;
      const radius = Math.max(16, (token.sizeCells * mapState.gridSizePx) / 2 - 4);
      const isSelected = selectedTokenId === token.id;
      const isOwnPc = token.kind === 'pc' && token.ownerUserId === currentUserId;

      ctx.save();
      if (!token.visibleToPlayers) {
        ctx.globalAlpha = 0.55;
      }

      if (token.kind === 'marker') {
        // Marcador de posição em formato losango/farol distinto
        const r = Math.max(14, radius * 0.82);
        if (isSelected) {
          ctx.beginPath();
          ctx.moveTo(tx, ty - r - 6);
          ctx.lineTo(tx + r + 6, ty);
          ctx.lineTo(tx, ty + r + 6);
          ctx.lineTo(tx - r - 6, ty);
          ctx.closePath();
          ctx.strokeStyle = '#F0D999';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(tx, ty - r);
        ctx.lineTo(tx + r, ty);
        ctx.lineTo(tx, ty + r);
        ctx.lineTo(tx - r, ty);
        ctx.closePath();
        ctx.fillStyle = '#151224';
        ctx.fill();
        ctx.strokeStyle = token.color;
        ctx.lineWidth = 2.5;
        if (!token.visibleToPlayers) ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = token.color;
        ctx.beginPath();
        ctx.arc(tx, ty, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Halo de destaque para token selecionado ou controlado pelo jogador
        if (isSelected || (!isGm && isOwnPc)) {
          ctx.beginPath();
          ctx.arc(tx, ty, radius + 5, 0, Math.PI * 2);
          ctx.strokeStyle = isSelected ? '#F0D999' : '#9E82FF';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        // Base circular do token
        ctx.beginPath();
        ctx.arc(tx, ty, radius, 0, Math.PI * 2);
        ctx.fillStyle = '#161321';
        ctx.fill();

        // Avatar ou Iniciais
        const avatarImg = ensureImageLoaded(token.avatarUrl);
        if (avatarImg) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(tx, ty, radius - 2, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(avatarImg, tx - radius, ty - radius, radius * 2, radius * 2);
          ctx.restore();
        } else {
          ctx.fillStyle = token.color;
          ctx.font = `700 ${Math.max(12, Math.round(radius * 0.72))}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(getInitials(token.name), tx, ty);
        }

        // Anel de identificação de cor (por jogador ou categoria)
        ctx.beginPath();
        ctx.arc(tx, ty, radius, 0, Math.PI * 2);
        ctx.strokeStyle = token.color;
        ctx.lineWidth = token.kind === 'pc' ? 3.5 : 3;
        if (!token.visibleToPlayers) ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Pequeno indicador discreto de categoria no canto superior direito
        if (token.kind === 'monster') {
          ctx.beginPath();
          ctx.arc(tx + radius * 0.7, ty - radius * 0.7, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#DC2626';
          ctx.fill();
          ctx.strokeStyle = '#12101A';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Etiqueta de nome legível abaixo do token (com identificação do jogador quando PC)
      const ownerSuffix =
        token.kind === 'pc' && token.ownerName ? ` · ${token.ownerName.split(' ')[0]}` : '';
      const labelText = !token.visibleToPlayers
        ? `${token.name} (oculto)`
        : `${token.name}${ownerSuffix}`;
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      const metrics = ctx.measureText(labelText);
      const pillW = metrics.width + 12;
      const pillH = 18;
      const pillX = tx - pillW / 2;
      const pillY = ty + radius + 5;

      ctx.fillStyle = 'rgba(11, 10, 15, 0.9)';
      ctx.fillRect(pillX, pillY, pillW, pillH);
      ctx.strokeStyle =
        token.kind === 'pc' ? `${token.color}88` : 'rgba(216, 180, 94, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(pillX, pillY, pillW, pillH);

      ctx.fillStyle = '#F6F1E6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, tx, pillY + pillH / 2);

      ctx.restore();
    };

    // 6. Tokens (Personagens, NPCs, Monstros e Marcadores)
    for (const token of mapState.tokens) {
      drawToken(token);
    }

    // 7. Camada de Névoa de Guerra
    if (mapState.fogOfWarEnabled) {
      if (!fogOffscreenRef.current) {
        fogOffscreenRef.current = document.createElement('canvas');
      }
      const fogCanvas = fogOffscreenRef.current;
      if (fogCanvas.width !== mapState.width || fogCanvas.height !== mapState.height) {
        fogCanvas.width = mapState.width;
        fogCanvas.height = mapState.height;
      }
      const fctx = fogCanvas.getContext('2d');
      if (fctx) {
        fctx.clearRect(0, 0, mapState.width, mapState.height);
        // Jogador vê escuridão opaca absoluta; Mestre vê véu translúcido para manter visão completa
        fctx.fillStyle = isGm ? 'rgba(9, 7, 16, 0.62)' : '#08070D';
        fctx.fillRect(0, 0, mapState.width, mapState.height);

        fctx.globalCompositeOperation = 'destination-out';
        for (const z of mapState.revealedZones) {
          fctx.fillRect(z.x, z.y, z.width, z.height);
        }
        fctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(fogCanvas, 0, 0);
      }

      // Contorno sutil das áreas reveladas somente para o Mestre
      if (isGm) {
        ctx.save();
        ctx.strokeStyle = 'rgba(158, 130, 255, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        for (const z of mapState.revealedZones) {
          ctx.strokeRect(z.x, z.y, z.width, z.height);
        }
        ctx.restore();
      } else {
        // Garante que o próprio token do jogador nunca seja cortado pela borda da névoa
        for (const token of mapState.tokens) {
          if (token.kind === 'pc' && token.ownerUserId === currentUserId) {
            drawToken(token);
          }
        }
      }
    }

    // 8. Destaque de Elemento Selecionado (Mestre)
    if (isGm && selectedElementId) {
      const el = mapState.elements.find((item) => item.id === selectedElementId);
      if (el) {
        const { dx, dy } = getDragOffset(el.id);
        const b = getElementBounds(el);
        ctx.save();
        ctx.strokeStyle = '#F0D999';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(
          b.minX + dx - 3,
          b.minY + dy - 3,
          b.maxX - b.minX + 6,
          b.maxY - b.minY + 6
        );
        ctx.restore();
      }
    }

    // 9. Pré-visualização de Desenho em Tempo Real
    if (draftShape) {
      ctx.save();
      const { tool, start, current, points } = draftShape;
      if (tool === 'wall' || tool === 'door') {
        ctx.strokeStyle = tool === 'door' ? '#6EE7B7' : '#F0D999';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(current.x, current.y);
        ctx.stroke();
      } else if (tool === 'freeArea' && points && points.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i].x, points[i].y);
        }
        ctx.strokeStyle = '#9E82FF';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        const rx = Math.min(start.x, current.x);
        const ry = Math.min(start.y, current.y);
        const rw = Math.abs(current.x - start.x);
        const rh = Math.abs(current.y - start.y);

        ctx.fillStyle =
          tool === 'fogReveal'
            ? 'rgba(110, 231, 183, 0.22)'
            : tool === 'fogHide'
              ? 'rgba(225, 29, 72, 0.28)'
              : tool === 'trap'
                ? 'rgba(225, 29, 72, 0.25)'
                : 'rgba(216, 180, 94, 0.18)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle =
          tool === 'fogReveal'
            ? '#6EE7B7'
            : tool === 'fogHide' || tool === 'trap'
              ? '#FB7185'
              : '#F0D999';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.setLineDash([]);

        if (rw > 20 && rh > 20) {
          const cellsW = Math.max(1, Math.round(rw / mapState.gridSizePx));
          const cellsH = Math.max(1, Math.round(rh / mapState.gridSizePx));
          ctx.fillStyle = '#F6F1E6';
          ctx.font = '600 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${cellsW}×${cellsH}`, rx + rw / 2, ry + rh / 2);
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }, [
    canvasSize,
    camera,
    mapState,
    isGm,
    currentUserId,
    selectedElementId,
    selectedTokenId,
    draftShape,
    draggingToken,
    draggingElement,
    imageVersion,
    ensureImageLoaded,
  ]);

  /* ---------------------------------------------------------------------- */
  /* Eventos de Mouse / Ponteiro no Canvas                                  */
  /* ---------------------------------------------------------------------- */

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);

    // Botão do meio ou ferramenta Mover Mapa: Pan
    if (e.button === 1 || activeTool === 'pan') {
      panStateRef.current = {
        active: true,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originCamX: camera.x,
        originCamY: camera.y,
      };
      return;
    }

    if (e.button !== 0) return;

    const world = clientToWorld(e.clientX, e.clientY);

    // Modo Jogador: apenas seleciona/arrasta seu próprio token ou move a câmera
    if (!isGm) {
      const hitToken = findTokenAt(world.x, world.y);
      if (hitToken && hitToken.kind === 'pc' && hitToken.ownerUserId === currentUserId) {
        if (!allowPlayerMovement) {
          flashStatus('Movimentação bloqueada pelo Mestre no momento.');
          return;
        }
        setSelectedTokenId(hitToken.id);
        setDraggingToken({
          id: hitToken.id,
          originX: hitToken.x,
          originY: hitToken.y,
          x: hitToken.x,
          y: hitToken.y,
        });
        return;
      }
      // Arrastar no espaço vazio move a câmera suavemente para o jogador
      panStateRef.current = {
        active: true,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originCamX: camera.x,
        originCamY: camera.y,
      };
      return;
    }

    // Modo Mestre — Posicionar Token exatamente onde clicar no tabuleiro
    if (activeTool === 'token') {
      const tx = snapToCellCenter(world.x, mapState.gridSizePx, mapState.snapToGrid);
      const ty = snapToCellCenter(world.y, mapState.gridSizePx, mapState.snapToGrid);
      setTokenModalPoint({
        x: Math.max(24, Math.min(mapState.width - 24, tx)),
        y: Math.max(24, Math.min(mapState.height - 24, ty)),
      });
      return;
    }

    // Modo Mestre — Seleção / Movimentação
    if (activeTool === 'select') {
      const hitToken = findTokenAt(world.x, world.y);
      if (hitToken) {
        setSelectedTokenId(hitToken.id);
        setSelectedElementId(null);
        setDraggingToken({
          id: hitToken.id,
          originX: hitToken.x,
          originY: hitToken.y,
          x: hitToken.x,
          y: hitToken.y,
        });
        return;
      }
      const hitElement = findElementAt(world.x, world.y);
      if (hitElement) {
        setSelectedElementId(hitElement.id);
        setSelectedTokenId(null);
        setDraggingElement({
          id: hitElement.id,
          originMouse: world,
          dx: 0,
          dy: 0,
        });
        return;
      }
      setSelectedElementId(null);
      setSelectedTokenId(null);
      panStateRef.current = {
        active: true,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originCamX: camera.x,
        originCamY: camera.y,
      };
      return;
    }

    // Ferramentas de desenho / névoa do Mestre
    const snapped =
      activeTool === 'freeArea'
        ? { x: Math.round(world.x), y: Math.round(world.y) }
        : {
            x: snapValue(world.x, mapState.gridSizePx, mapState.snapToGrid),
            y: snapValue(world.y, mapState.gridSizePx, mapState.snapToGrid),
          };

    setDraftShape({
      tool: activeTool,
      start: snapped,
      current: snapped,
      points: activeTool === 'freeArea' ? [snapped] : undefined,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panStateRef.current?.active) {
      const dx = e.clientX - panStateRef.current.startClientX;
      const dy = e.clientY - panStateRef.current.startClientY;
      setCamera((prev) => ({
        ...prev,
        x: panStateRef.current!.originCamX + dx,
        y: panStateRef.current!.originCamY + dy,
      }));
      return;
    }

    const world = clientToWorld(e.clientX, e.clientY);

    if (draggingToken) {
      const nextX = snapToCellCenter(world.x, mapState.gridSizePx, mapState.snapToGrid);
      const nextY = snapToCellCenter(world.y, mapState.gridSizePx, mapState.snapToGrid);
      setDraggingToken((prev) =>
        prev
          ? {
              ...prev,
              x: Math.max(16, Math.min(mapState.width - 16, nextX)),
              y: Math.max(16, Math.min(mapState.height - 16, nextY)),
            }
          : null
      );
      return;
    }

    if (draggingElement) {
      const rawDx = world.x - draggingElement.originMouse.x;
      const rawDy = world.y - draggingElement.originMouse.y;
      const dx = snapValue(rawDx, mapState.gridSizePx, mapState.snapToGrid);
      const dy = snapValue(rawDy, mapState.gridSizePx, mapState.snapToGrid);
      setDraggingElement((prev) => (prev ? { ...prev, dx, dy } : null));
      return;
    }

    if (draftShape) {
      if (draftShape.tool === 'freeArea') {
        const pt = { x: Math.round(world.x), y: Math.round(world.y) };
        const pts = draftShape.points ?? [];
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 10) {
          setDraftShape((prev) =>
            prev ? { ...prev, current: pt, points: [...(prev.points ?? []), pt] } : null
          );
        }
      } else {
        const snapped = {
          x: snapValue(world.x, mapState.gridSizePx, mapState.snapToGrid),
          y: snapValue(world.y, mapState.gridSizePx, mapState.snapToGrid),
        };
        setDraftShape((prev) => (prev ? { ...prev, current: snapped } : null));
      }
    }
  };

  const handlePointerUp = async () => {
    if (panStateRef.current?.active) {
      panStateRef.current = null;
      return;
    }

    if (draggingToken) {
      const finished = draggingToken;
      setDraggingToken(null);
      // Só confirma movimentação se o token realmente mudou de posição
      if (finished.x !== finished.originX || finished.y !== finished.originY) {
        await onMoveToken(finished.id, finished.x, finished.y);
      }
      return;
    }

    if (draggingElement) {
      const finished = draggingElement;
      setDraggingElement(null);
      if (finished.dx !== 0 || finished.dy !== 0) {
        const updatedElements = mapState.elements.map((el) => {
          if (el.id !== finished.id) return el;
          if (el.type === 'wall' || el.type === 'door') {
            return {
              ...el,
              x1: (el.x1 ?? 0) + finished.dx,
              y1: (el.y1 ?? 0) + finished.dy,
              x2: (el.x2 ?? 0) + finished.dx,
              y2: (el.y2 ?? 0) + finished.dy,
            };
          }
          if (el.type === 'freeArea' && el.points) {
            return {
              ...el,
              points: el.points.map((pt) => ({
                x: pt.x + finished.dx,
                y: pt.y + finished.dy,
              })),
            };
          }
          return {
            ...el,
            x: (el.x ?? 0) + finished.dx,
            y: (el.y ?? 0) + finished.dy,
          };
        });
        await commitMap(
          { ...mapState, elements: updatedElements },
          { eventSummary: 'Reposicionou elemento no tabuleiro.', eventCategory: 'map' }
        );
      }
      return;
    }

    if (draftShape) {
      const { tool, start, current, points } = draftShape;
      setDraftShape(null);

      // Névoa: Revelar área retangular
      if (tool === 'fogReveal') {
        const rx = Math.min(start.x, current.x);
        const ry = Math.min(start.y, current.y);
        const rw = Math.abs(current.x - start.x);
        const rh = Math.abs(current.y - start.y);
        if (rw < 16 || rh < 16) return;

        const newZone: FogRevealZone = {
          id: `fog-${Date.now()}`,
          x: rx,
          y: ry,
          width: rw,
          height: rh,
        };
        await commitMap(
          {
            ...mapState,
            fogOfWarEnabled: true,
            revealedZones: [...mapState.revealedZones, newZone],
          },
          { eventSummary: 'Revelou uma nova área do mapa aos jogadores.', eventCategory: 'fog' }
        );
        flashStatus('Área revelada aos jogadores.');
        return;
      }

      // Névoa: Ocultar exatamente o retângulo desenhado (subtração geométrica)
      if (tool === 'fogHide') {
        const rx = Math.min(start.x, current.x);
        const ry = Math.min(start.y, current.y);
        const rw = Math.abs(current.x - start.x);
        const rh = Math.abs(current.y - start.y);
        if (rw < 12 || rh < 12) return;

        const remaining = subtractRectFromZones(mapState.revealedZones, {
          x: rx,
          y: ry,
          width: rw,
          height: rh,
        });

        await commitMap(
          { ...mapState, fogOfWarEnabled: true, revealedZones: remaining },
          { eventSummary: 'Ocultou novamente uma área sob névoa de guerra.', eventCategory: 'fog' }
        );
        flashStatus('Área ocultada sob névoa de guerra.');
        return;
      }

      // Parede ou Porta
      if (tool === 'wall' || tool === 'door') {
        if (Math.hypot(current.x - start.x, current.y - start.y) < 16) return;
        const newEl: MapElement = {
          id: `el-${Date.now()}`,
          type: tool,
          x1: start.x,
          y1: start.y,
          x2: current.x,
          y2: current.y,
          doorOpen: tool === 'door' ? false : undefined,
          label: tool === 'door' ? 'Porta' : undefined,
          color: tool === 'door' ? '#D8B45E' : '#C2983E',
        };
        setSelectedElementId(newEl.id);
        await commitMap(
          { ...mapState, elements: [...mapState.elements, newEl] },
          {
            eventSummary: tool === 'door' ? 'Posicionou uma porta no mapa.' : 'Desenhou uma parede no mapa.',
            eventCategory: 'map',
          }
        );
        return;
      }

      // Área Livre (polígono à mão livre)
      if (tool === 'freeArea' && points && points.length >= 3) {
        const newEl: MapElement = {
          id: `el-${Date.now()}`,
          type: 'freeArea',
          points,
          label: 'Área Livre',
          color: '#2A2240',
        };
        setSelectedElementId(newEl.id);
        await commitMap(
          { ...mapState, elements: [...mapState.elements, newEl] },
          { eventSummary: 'Desenhou uma área livre no cenário.', eventCategory: 'map' }
        );
        return;
      }

      // Sala, Corredor, Obstáculo ou Armadilha Oculta
      if (tool === 'room' || tool === 'corridor' || tool === 'obstacle' || tool === 'trap') {
        const rx = Math.min(start.x, current.x);
        const ry = Math.min(start.y, current.y);
        const rw = Math.max(mapState.gridSizePx, Math.abs(current.x - start.x));
        const rh = Math.max(mapState.gridSizePx, Math.abs(current.y - start.y));

        const defaults: Record<
          'room' | 'corridor' | 'obstacle' | 'trap',
          { label: string; color: string; hidden: boolean; summary: string }
        > = {
          room: { label: 'Nova Sala', color: '#241F35', hidden: false, summary: 'Criou uma sala no mapa.' },
          corridor: {
            label: 'Corredor',
            color: '#1E1A2D',
            hidden: false,
            summary: 'Desenhou um corredor no mapa.',
          },
          obstacle: {
            label: 'Obstáculo',
            color: '#5B4834',
            hidden: false,
            summary: 'Adicionou um obstáculo no tabuleiro.',
          },
          trap: {
            label: 'Armadilha Oculta',
            color: '#E11D48',
            hidden: true,
            summary: 'Posicionou uma armadilha oculta no mapa.',
          },
        };

        const cfg = defaults[tool];
        const newEl: MapElement = {
          id: `el-${Date.now()}`,
          type: tool,
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          label: cfg.label,
          color: cfg.color,
          hiddenFromPlayers: cfg.hidden,
        };
        setSelectedElementId(newEl.id);
        await commitMap(
          { ...mapState, elements: [...mapState.elements, newEl] },
          { eventSummary: cfg.summary, eventCategory: 'map', gmOnly: cfg.hidden }
        );
      }
    }
  };

  // Duplo clique em porta alterna Aberta/Fechada (Mestre)
  const handleDoubleClick = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isGm) return;
    const world = clientToWorld(e.clientX, e.clientY);
    const hit = findElementAt(world.x, world.y);
    if (hit && hit.type === 'door') {
      const nextOpen = !hit.doorOpen;
      await commitMap(
        {
          ...mapState,
          elements: mapState.elements.map((el) =>
            el.id === hit.id ? { ...el, doorOpen: nextOpen } : el
          ),
        },
        {
          eventSummary: `${nextOpen ? 'Abriu' : 'Fechou'} a porta ${hit.label || ''}.`.trim(),
          eventCategory: 'map',
          gmOnly: Boolean(hit.hiddenFromPlayers),
        }
      );
      flashStatus(nextOpen ? 'Porta aberta.' : 'Porta fechada.');
    }
  };

  // Zoom suave centrado no cursor com listener não-passivo (evita rolagem acidental da página)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      setCamera((prev) => {
        const nextZoom = Math.max(0.4, Math.min(2.2, Number((prev.zoom * factor).toFixed(2))));
        if (nextZoom === prev.zoom) return prev;
        const wx = (sx - prev.x) / prev.zoom;
        const wy = (sy - prev.y) / prev.zoom;
        return {
          zoom: nextZoom,
          x: Math.round(sx - wx * nextZoom),
          y: Math.round(sy - wy * nextZoom),
        };
      });
    };
    canvas.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onNativeWheel);
  }, []);

  /* ---------------------------------------------------------------------- */
  /* Ações da Barra de Ferramentas e Inspetor                               */
  /* ---------------------------------------------------------------------- */

  const handleBackgroundImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    setBgUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setBgUploadError('Importe uma imagem PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 2_500_000) {
      setBgUploadError('A imagem de cenário deve ter no máximo 2,5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!isSafeImageUrl(dataUrl)) {
        setBgUploadError('Arquivo de imagem inválido.');
        return;
      }
      await commitMap(
        { ...mapState, backgroundImageUrl: dataUrl },
        { eventSummary: 'Importou uma imagem de cenário para o mapa.', eventCategory: 'map' }
      );
      flashStatus('Cenário importado com sucesso.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const selectedElement = mapState.elements.find((e) => e.id === selectedElementId) ?? null;
  const selectedToken = mapState.tokens.find((t) => t.id === selectedTokenId) ?? null;

  const updateSelectedElement = async (
    patch: Partial<MapElement>,
    summary?: string
  ) => {
    if (!selectedElement) return;
    const nextElements = mapState.elements.map((el) =>
      el.id === selectedElement.id ? { ...el, ...patch } : el
    );
    await commitMap(
      { ...mapState, elements: nextElements },
      summary
        ? {
            eventSummary: summary,
            eventCategory: 'map',
            gmOnly: Boolean(patch.hiddenFromPlayers ?? selectedElement.hiddenFromPlayers),
          }
        : undefined
    );
  };

  const deleteSelectedElement = async () => {
    if (!selectedElement) return;
    await commitMap(
      {
        ...mapState,
        elements: mapState.elements.filter((el) => el.id !== selectedElement.id),
      },
      {
        eventSummary: `Removeu ${selectedElement.label || 'elemento'} do mapa.`,
        eventCategory: 'map',
        gmOnly: Boolean(selectedElement.hiddenFromPlayers),
      }
    );
    setSelectedElementId(null);
  };

  const updateSelectedToken = async (patch: Partial<MapToken>, summary?: string) => {
    if (!selectedToken) return;
    const nextTokens = mapState.tokens.map((t) =>
      t.id === selectedToken.id ? { ...t, ...patch } : t
    );
    await commitMap(
      { ...mapState, tokens: nextTokens },
      summary
        ? {
            eventSummary: summary,
            eventCategory: 'token',
            gmOnly: !(patch.visibleToPlayers ?? selectedToken.visibleToPlayers),
          }
        : undefined
    );
  };

  const deleteSelectedToken = async () => {
    if (!selectedToken) return;
    await commitMap(
      {
        ...mapState,
        tokens: mapState.tokens.filter((t) => t.id !== selectedToken.id),
      },
      {
        eventSummary: `Removeu o token ${selectedToken.name} do tabuleiro.`,
        eventCategory: 'token',
        gmOnly: !selectedToken.visibleToPlayers,
      }
    );
    setSelectedTokenId(null);
  };

  // Atalho de teclado Delete / Backspace para excluir elemento ou token selecionado (Mestre)
  useEffect(() => {
    if (!isGm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (selectedTokenId) {
        e.preventDefault();
        void deleteSelectedToken();
      } else if (selectedElementId) {
        e.preventDefault();
        void deleteSelectedElement();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSelectedTokenAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedToken) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1_500_000) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (isSafeImageUrl(result)) {
        void updateSelectedToken({ avatarUrl: result }, `Atualizou o avatar de ${selectedToken.name}.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const openTokenModalCenter = () => {
    const cx = snapToCellCenter(
      (canvasSize.width / 2 - camera.x) / camera.zoom,
      mapState.gridSizePx,
      mapState.snapToGrid
    );
    const cy = snapToCellCenter(
      (canvasSize.height / 2 - camera.y) / camera.zoom,
      mapState.gridSizePx,
      mapState.snapToGrid
    );
    setTokenModalPoint({
      x: Math.max(48, Math.min(mapState.width - 48, cx)),
      y: Math.max(48, Math.min(mapState.height - 48, cy)),
    });
  };

  return (
    <div className="rounded-xl overflow-hidden border border-[#2B253D] bg-[#14111D] flex flex-col">
      {/* Cabeçalho do Tabuleiro: Contexto da Cena + Controles de Câmera e Grade */}
      <div className="px-4 py-3 border-b border-[#241F33] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#A99EC0]">
            <span className="font-display text-sm font-semibold text-[#F6F1E6] truncate">
              {sceneTitle}
            </span>
            <span aria-hidden="true" className="text-[#4E4663]">
              ·
            </span>
            <span className="inline-flex items-center gap-1">
              {allowPlayerMovement ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-[#6EE7B7]" />
                  <span>Movimentação liberada</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-[#F0D999]" />
                  <span>Movimentação travada</span>
                </>
              )}
            </span>
          </div>
          {sceneDescription && (
            <p className="text-xs text-[#9C92B2] mt-0.5 line-clamp-1">{sceneDescription}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Controles de Zoom */}
          <div className="inline-flex items-center rounded-lg bg-[#0D0B14] border border-[#262038] p-0.5">
            <button
              type="button"
              onClick={() =>
                setCamera((c) => ({ ...c, zoom: Math.max(0.4, Number((c.zoom - 0.15).toFixed(2))) }))
              }
              title="Diminuir zoom"
              aria-label="Diminuir zoom"
              className="p-1.5 text-[#B8B0C4] hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 font-mono text-[11px] text-[#D8D1E2] tabular-nums">
              {Math.round(camera.zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setCamera((c) => ({ ...c, zoom: Math.min(2.2, Number((c.zoom + 0.15).toFixed(2))) }))
              }
              title="Aumentar zoom"
              aria-label="Aumentar zoom"
              className="p-1.5 text-[#B8B0C4] hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCamera({ x: -60, y: -70, zoom: 0.9 })}
              title="Centralizar mapa"
              aria-label="Centralizar mapa"
              className="p-1.5 text-[#B8B0C4] hover:text-[#F0D999] border-l border-[#241F33] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Grade & Snap (Mestre) */}
          {isGm && (
            <>
              <button
                type="button"
                onClick={() => void commitMap({ ...mapState, gridVisible: !mapState.gridVisible })}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                  mapState.gridVisible
                    ? 'bg-[#211C33] border-[#3E355C] text-[#F0D999]'
                    : 'bg-[#0D0B14] border-[#262038] text-[#8F85A6]'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>Grade</span>
              </button>

              <select
                aria-label="Tamanho da grade"
                value={mapState.gridSizePx}
                onChange={(e) =>
                  void commitMap({ ...mapState, gridSizePx: Number(e.target.value) })
                }
                className="px-2 py-1.5 rounded-lg bg-[#0D0B14] border border-[#262038] font-mono text-xs text-[#D8D1E2] focus:border-[#D8B45E] focus:outline-none"
              >
                {[32, 40, 48, 64, 80].map((size) => (
                  <option key={size} value={size}>
                    {size}px
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void commitMap({ ...mapState, snapToGrid: !mapState.snapToGrid })}
                title="Alinhar elementos e tokens à grade"
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  mapState.snapToGrid
                    ? 'bg-[#211C33] border-[#3E355C] text-[#9E82FF]'
                    : 'bg-[#0D0B14] border-[#262038] text-[#746B8A]'
                }`}
              >
                <Magnet className="w-3.5 h-3.5" />
              </button>

              <label
                title="Importar imagem de cenário de fundo"
                className="px-2.5 py-1.5 rounded-lg border border-[#2E2842] bg-[#0D0B14] hover:border-[#D8B45E] text-xs font-medium text-[#D8D1E2] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#D8B45E]" />
                <span>Cenário</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleBackgroundImport}
                  className="hidden"
                />
              </label>

              {mapState.backgroundImageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    void commitMap(
                      { ...mapState, backgroundImageUrl: null },
                      { eventSummary: 'Removeu a imagem de fundo do mapa.', eventCategory: 'map' }
                    )
                  }
                  className="px-2 py-1.5 rounded-lg border border-[#3E2430] text-xs text-[#F7B8C4] hover:bg-[#2A141B] cursor-pointer whitespace-nowrap"
                >
                  Limpar Fundo
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  void commitMap(mapState, {
                    eventSummary: 'Publicou a versão atual do tabuleiro aos jogadores.',
                    eventCategory: 'map',
                  });
                  flashStatus('Mapa publicado aos jogadores.');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Publicar Mapa</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Barra de Ferramentas do Editor do Mestre */}
      {isGm && (
        <div className="px-4 py-2.5 border-b border-[#241F33] bg-[#100E18] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {GM_TOOLS.map((tool, index) => {
              const Icon = tool.icon;
              const prevGroup = index > 0 ? GM_TOOLS[index - 1].group : tool.group;
              const active = activeTool === tool.id;
              return (
                <React.Fragment key={tool.id}>
                  {index > 0 && prevGroup !== tool.group && (
                    <span className="w-px h-5 bg-[#2A243D] mx-1" aria-hidden="true" />
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTool(tool.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      active
                        ? tool.group === 'fog'
                          ? 'bg-[#7C5CFF] text-white'
                          : 'bg-[#2B2442] text-[#F0D999] ring-1 ring-[#D8B45E]/50'
                        : 'text-[#B8B0C4] hover:bg-[#1B1729] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tool.label}</span>
                  </button>
                </React.Fragment>
              );
            })}

            <span className="w-px h-5 bg-[#2A243D] mx-1" aria-hidden="true" />

            <button
              type="button"
              onClick={openTokenModalCenter}
              className="px-2.5 py-1.5 rounded-md bg-[#231D38] text-[#F0D999] hover:bg-[#31294D] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Token</span>
            </button>
          </div>

          {/* Controles Rápidos de Névoa de Guerra */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void commitMap(
                  { ...mapState, fogOfWarEnabled: !mapState.fogOfWarEnabled },
                  {
                    eventSummary: mapState.fogOfWarEnabled
                      ? 'Desativou a névoa de guerra no mapa.'
                      : 'Ativou a névoa de guerra no mapa.',
                    eventCategory: 'fog',
                  }
                )
              }
              className={`px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                mapState.fogOfWarEnabled
                  ? 'bg-[#1F1733] border-[#603FD9] text-[#C5B3FF]'
                  : 'bg-[#0D0B14] border-[#262038] text-[#8F85A6]'
              }`}
            >
              <CloudFog className="w-3.5 h-3.5" />
              <span>{mapState.fogOfWarEnabled ? 'Névoa Ativa' : 'Névoa Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void commitMap(
                  {
                    ...mapState,
                    fogOfWarEnabled: true,
                    revealedZones: [
                      {
                        id: `fog-all-${Date.now()}`,
                        x: 0,
                        y: 0,
                        width: mapState.width,
                        height: mapState.height,
                      },
                    ],
                  },
                  { eventSummary: 'Revelou todo o mapa aos jogadores.', eventCategory: 'fog' }
                );
                flashStatus('Mapa inteiro revelado aos jogadores.');
              }}
              className="px-2.5 py-1.5 rounded-md border border-[#2C2640] text-xs text-[#B8B0C4] hover:text-[#6EE7B7] hover:border-[#346E5A] whitespace-nowrap cursor-pointer"
            >
              Revelar Tudo
            </button>

            <button
              type="button"
              onClick={() => {
                void commitMap(
                  { ...mapState, fogOfWarEnabled: true, revealedZones: [] },
                  { eventSummary: 'Ocultou todo o mapa sob névoa de guerra.', eventCategory: 'fog' }
                );
                flashStatus('Mapa inteiro coberto por névoa.');
              }}
              className="px-2.5 py-1.5 rounded-md border border-[#2C2640] text-xs text-[#B8B0C4] hover:text-[#F7B8C4] hover:border-[#6E2A3A] whitespace-nowrap cursor-pointer"
            >
              Ocultar Tudo
            </button>
          </div>
        </div>
      )}

      {bgUploadError && (
        <div className="px-4 py-2 bg-[#2A141B] border-b border-[#6E2A3A] text-xs text-[#F7B8C4]">
          {bgUploadError}
        </div>
      )}

      {/* Viewport do Canvas Interativo */}
      <div
        ref={containerRef}
        className="relative w-full h-[500px] sm:h-[560px] bg-[#09080D] select-none overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => void handlePointerUp()}
          onDoubleClick={(e) => void handleDoubleClick(e)}
          className={`block w-full h-full touch-none ${
            activeTool === 'pan'
              ? 'cursor-grab active:cursor-grabbing'
              : activeTool === 'select'
                ? 'cursor-default'
                : 'cursor-crosshair'
          }`}
        />

        {/* Dica discreta e feedback de ação no canto inferior esquerdo */}
        <div className="absolute bottom-3 left-3 right-3 pointer-events-none flex items-center justify-between gap-3">
          <div className="px-3 py-1.5 rounded-lg bg-[#0D0B14]/90 border border-[#28223A] text-[11px] text-[#BEB6CA]">
            {isGm
              ? activeTool === 'select'
                ? 'Clique para selecionar · Arraste tokens/elementos · Duplo clique em portas · Del exclui'
                : activeTool === 'token'
                  ? 'Clique em qualquer célula do tabuleiro para posicionar um novo token'
                  : activeTool === 'fogReveal'
                    ? 'Clique e arraste um retângulo para revelar a área aos jogadores'
                    : activeTool === 'fogHide'
                      ? 'Clique e arraste para cobrir exatamente a área selecionada com névoa'
                      : 'Clique e arraste no tabuleiro para desenhar'
              : allowPlayerMovement
                ? 'Arraste o token do seu personagem para mover · Arraste o fundo para navegar no mapa'
                : 'Visualização sincronizada · Arraste o fundo para mover a câmera'}
          </div>

          {statusFeedback && (
            <div className="px-3 py-1.5 rounded-lg bg-[#1A2621]/95 border border-[#3B7A5E] text-xs font-medium text-[#A7F3D0] flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              <span>{statusFeedback}</span>
            </div>
          )}
        </div>
      </div>

      {/* Inspetor Contextual de Elemento Selecionado (Mestre) */}
      {isGm && selectedElement && (
        <div className="px-4 py-3 border-t border-[#241F33] bg-[#100E18] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
            <input
              type="text"
              value={selectedElement.label ?? ''}
              onChange={(e) => void updateSelectedElement({ label: e.target.value })}
              placeholder="Rótulo do elemento..."
              className="px-2.5 py-1.5 rounded-lg bg-[#0D0B14] border border-[#2C2640] text-xs text-[#F6F1E6] w-44 focus:border-[#D8B45E] focus:outline-none"
            />

            <div className="flex items-center gap-1.5">
              {ELEMENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => void updateSelectedElement({ color: c })}
                  aria-label={`Cor ${c}`}
                  className={`w-5 h-5 rounded-full border cursor-pointer ${
                    selectedElement.color === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            {selectedElement.type === 'door' && (
              <button
                type="button"
                onClick={() =>
                  void updateSelectedElement(
                    { doorOpen: !selectedElement.doorOpen },
                    `${!selectedElement.doorOpen ? 'Abriu' : 'Fechou'} a porta ${selectedElement.label || ''}.`.trim()
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-[#231E36] text-xs font-medium text-[#F0D999] hover:bg-[#31294D] flex items-center gap-1.5 cursor-pointer"
              >
                {selectedElement.doorOpen ? (
                  <>
                    <DoorOpen className="w-3.5 h-3.5 text-[#6EE7B7]" />
                    <span>Porta Aberta</span>
                  </>
                ) : (
                  <>
                    <DoorClosed className="w-3.5 h-3.5 text-[#D8B45E]" />
                    <span>Porta Fechada</span>
                  </>
                )}
              </button>
            )}

            <label className="flex items-center gap-2 text-xs text-[#D8D1E2] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(selectedElement.hiddenFromPlayers)}
                onChange={(e) =>
                  void updateSelectedElement(
                    { hiddenFromPlayers: e.target.checked },
                    e.target.checked
                      ? 'Marcou um elemento como oculto dos jogadores.'
                      : 'Tornou um elemento visível aos jogadores.'
                  )
                }
                className="accent-[#9E82FF] w-3.5 h-3.5"
              />
              <span>Oculto dos jogadores</span>
            </label>

            <input
              type="text"
              value={selectedElement.gmNote ?? ''}
              onChange={(e) => void updateSelectedElement({ gmNote: e.target.value })}
              placeholder="Nota secreta do Mestre..."
              maxLength={300}
              className="px-2.5 py-1.5 rounded-lg bg-[#0D0B14] border border-[#3B2E52] text-xs text-[#C5B3FF] placeholder-[#6E6680] w-52 focus:border-[#9E82FF] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void deleteSelectedElement()}
            className="px-3 py-1.5 rounded-lg border border-[#6E2A3A] text-xs font-medium text-[#F7B8C4] hover:bg-[#2A141B] flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir</span>
          </button>
        </div>
      )}

      {/* Inspetor Contextual de Token Selecionado (Mestre) */}
      {isGm && selectedToken && (
        <div className="px-4 py-3 border-t border-[#241F33] bg-[#100E18] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
            <input
              type="text"
              value={selectedToken.name}
              onChange={(e) => void updateSelectedToken({ name: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg bg-[#0D0B14] border border-[#2C2640] text-xs text-[#F6F1E6] w-40 focus:border-[#D8B45E] focus:outline-none"
            />

            <select
              aria-label="Tamanho do token"
              value={selectedToken.sizeCells}
              onChange={(e) =>
                void updateSelectedToken({ sizeCells: Number(e.target.value) })
              }
              className="px-2 py-1.5 rounded-lg bg-[#0D0B14] border border-[#2C2640] text-xs text-[#EAE6DF] focus:border-[#D8B45E] focus:outline-none"
            >
              <option value={1}>1×1</option>
              <option value={2}>2×2</option>
              <option value={3}>3×3</option>
            </select>

            {selectedToken.kind === 'pc' && (
              <select
                aria-label="Jogador responsável pelo token"
                value={selectedToken.ownerUserId ?? ''}
                onChange={(e) => {
                  const nextOwnerId = e.target.value || undefined;
                  const ownerMember = members.find((m) => m.userId === nextOwnerId);
                  void updateSelectedToken(
                    { ownerUserId: nextOwnerId, ownerName: ownerMember?.name },
                    `Atualizou o jogador responsável pelo token ${selectedToken.name}.`
                  );
                }}
                className="px-2 py-1.5 rounded-lg bg-[#0D0B14] border border-[#2C2640] text-xs text-[#EAE6DF] focus:border-[#9E82FF] focus:outline-none"
              >
                <option value="">Apenas Mestre</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1">
              {TOKEN_COLOR_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => void updateSelectedToken({ color: c })}
                  aria-label={`Cor do token ${c}`}
                  className={`w-4 h-4 rounded-full border cursor-pointer ${
                    selectedToken.color === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-[#D8D1E2] cursor-pointer">
              <input
                type="checkbox"
                checked={selectedToken.visibleToPlayers}
                onChange={(e) =>
                  void updateSelectedToken(
                    { visibleToPlayers: e.target.checked },
                    e.target.checked
                      ? `Tornou o token ${selectedToken.name} visível aos jogadores.`
                      : `Ocultou o token ${selectedToken.name} dos jogadores.`
                  )
                }
                className="accent-[#D8B45E] w-3.5 h-3.5"
              />
              <span>Visível</span>
            </label>

            <label className="px-2.5 py-1.5 rounded-lg border border-[#2E2842] text-xs text-[#D8D1E2] hover:border-[#D8B45E] flex items-center gap-1.5 cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5 text-[#D8B45E]" />
              <span>Avatar</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleSelectedTokenAvatar}
                className="hidden"
              />
            </label>

            <input
              type="text"
              value={selectedToken.gmNote ?? ''}
              onChange={(e) => void updateSelectedToken({ gmNote: e.target.value })}
              placeholder="Nota privada do Mestre..."
              maxLength={300}
              className="px-2.5 py-1.5 rounded-lg bg-[#0D0B14] border border-[#3B2E52] text-xs text-[#C5B3FF] placeholder-[#6E6680] w-48 focus:border-[#9E82FF] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void deleteSelectedToken()}
            className="px-3 py-1.5 rounded-lg border border-[#6E2A3A] text-xs font-medium text-[#F7B8C4] hover:bg-[#2A141B] flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir Token</span>
          </button>
        </div>
      )}

      {/* Modal de Criação de Token */}
      {isGm && tokenModalPoint && (
        <TokenModal
          characters={characters}
          members={members}
          initialX={tokenModalPoint.x}
          initialY={tokenModalPoint.y}
          onClose={() => setTokenModalPoint(null)}
          onCreateToken={(tokenData) => {
            const newToken: MapToken = {
              ...tokenData,
              id: `tok-${Date.now()}`,
            };
            setSelectedTokenId(newToken.id);
            setSelectedElementId(null);
            void commitMap(
              { ...mapState, tokens: [...mapState.tokens, newToken] },
              {
                eventSummary: `Posicionou o token ${newToken.name} no tabuleiro.`,
                eventCategory: 'token',
                gmOnly: !newToken.visibleToPlayers,
              }
            );
            flashStatus(`Token ${newToken.name} adicionado.`);
          }}
        />
      )}
    </div>
  );
}
