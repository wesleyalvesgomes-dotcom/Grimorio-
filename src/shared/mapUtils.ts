/**
 * Utilitários geométricos, sanitização de dados de mapa e filtro de segurança
 * para visão dos jogadores.
 *
 * REGRA DE SEGURANÇA:
 * Informações secretas, armadilhas ocultas, tokens invisíveis e elementos em
 * áreas não reveladas pela névoa de guerra são removidos antes de chegar ao
 * cliente do jogador.
 */

import type {
  CombatActionEvent,
  FogRevealZone,
  MapElement,
  MapState,
  MapToken,
  SessionEventRecord,
} from './types.ts';

export const DEFAULT_MAP_WIDTH = 1440;
export const DEFAULT_MAP_HEIGHT = 912;

export function createEmptyMapState(gridSizePx = 48, gridVisible = true): MapState {
  return {
    width: DEFAULT_MAP_WIDTH,
    height: DEFAULT_MAP_HEIGHT,
    backgroundImageUrl: null,
    backgroundOpacity: 1,
    gridVisible,
    gridSizePx,
    snapToGrid: true,
    fogOfWarEnabled: true,
    revealedZones: [],
    elements: [],
    tokens: [],
    updatedAt: new Date().toISOString(),
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function snapValue(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 0) return Math.round(value);
  return Math.round(value / gridSize) * gridSize;
}

export function snapCoord(value: number, gridSize: number): number {
  return snapValue(value, gridSize, true);
}

export function snapToCellCenter(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 0) return Math.round(value);
  return Math.floor(value / gridSize) * gridSize + gridSize / 2;
}

export function getElementBounds(el: MapElement): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (el.type === 'wall' || el.type === 'door') {
    const x1 = el.x1 ?? 0;
    const y1 = el.y1 ?? 0;
    const x2 = el.x2 ?? x1;
    const y2 = el.y2 ?? y1;
    return {
      minX: Math.min(x1, x2) - 6,
      minY: Math.min(y1, y2) - 6,
      maxX: Math.max(x1, x2) + 6,
      maxY: Math.max(y1, y2) + 6,
    };
  }

  if (el.type === 'freeArea' && el.points && el.points.length > 0) {
    let minX = el.points[0].x;
    let minY = el.points[0].y;
    let maxX = el.points[0].x;
    let maxY = el.points[0].y;
    for (const pt of el.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    return { minX, minY, maxX, maxY };
  }

  const x = el.x ?? 0;
  const y = el.y ?? 0;
  const w = el.width ?? 48;
  const h = el.height ?? 48;
  return {
    minX: Math.min(x, x + w),
    minY: Math.min(y, y + h),
    maxX: Math.max(x, x + w),
    maxY: Math.max(y, y + h),
  };
}

export function isPointInZone(x: number, y: number, zone: FogRevealZone): boolean {
  const zx1 = Math.min(zone.x, zone.x + zone.width);
  const zy1 = Math.min(zone.y, zone.y + zone.height);
  const zx2 = Math.max(zone.x, zone.x + zone.width);
  const zy2 = Math.max(zone.y, zone.y + zone.height);
  return x >= zx1 && x <= zx2 && y >= zy1 && y <= zy2;
}

export function isPointInRevealedZones(x: number, y: number, zones: FogRevealZone[]): boolean {
  for (const zone of zones) {
    if (isPointInZone(x, y, zone)) return true;
  }
  return false;
}

export function isPointRevealed(x: number, y: number, zones: FogRevealZone[]): boolean {
  return isPointInRevealedZones(x, y, zones);
}

export function doesBoundsIntersectZone(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  zone: FogRevealZone
): boolean {
  const zx1 = Math.min(zone.x, zone.x + zone.width);
  const zy1 = Math.min(zone.y, zone.y + zone.height);
  const zx2 = Math.max(zone.x, zone.x + zone.width);
  const zy2 = Math.max(zone.y, zone.y + zone.height);

  return bounds.minX <= zx2 && bounds.maxX >= zx1 && bounds.minY <= zy2 && bounds.maxY >= zy1;
}

export function isElementRevealed(el: MapElement, zones: FogRevealZone[]): boolean {
  const bounds = getElementBounds(el);
  for (const zone of zones) {
    if (doesBoundsIntersectZone(bounds, zone)) return true;
  }
  return false;
}

/**
 * Subtrai um retângulo de ocultação das zonas reveladas existentes, dividindo
 * zonas parcialmente sobrepostas em até 4 sub-retângulos remanescentes.
 */
export function subtractRectFromZones(
  zones: FogRevealZone[],
  hideRect: { x: number; y: number; width: number; height: number }
): FogRevealZone[] {
  const hx1 = Math.min(hideRect.x, hideRect.x + hideRect.width);
  const hy1 = Math.min(hideRect.y, hideRect.y + hideRect.height);
  const hx2 = Math.max(hideRect.x, hideRect.x + hideRect.width);
  const hy2 = Math.max(hideRect.y, hideRect.y + hideRect.height);

  if (hx2 - hx1 < 4 || hy2 - hy1 < 4) return zones;

  const result: FogRevealZone[] = [];
  const MIN_SIZE = 8;
  let seq = 0;

  for (const z of zones) {
    const zx1 = Math.min(z.x, z.x + z.width);
    const zy1 = Math.min(z.y, z.y + z.height);
    const zx2 = Math.max(z.x, z.x + z.width);
    const zy2 = Math.max(z.y, z.y + z.height);

    // Sem interseção: mantém intacto
    if (hx2 <= zx1 || hx1 >= zx2 || hy2 <= zy1 || hy1 >= zy2) {
      result.push(z);
      continue;
    }

    const ix1 = Math.max(zx1, hx1);
    const iy1 = Math.max(zy1, hy1);
    const ix2 = Math.min(zx2, hx2);
    const iy2 = Math.min(zy2, hy2);

    // Faixa superior
    if (iy1 - zy1 >= MIN_SIZE) {
      result.push({
        id: `${z.id}-t${++seq}`,
        x: zx1,
        y: zy1,
        width: zx2 - zx1,
        height: iy1 - zy1,
      });
    }
    // Faixa inferior
    if (zy2 - iy2 >= MIN_SIZE) {
      result.push({
        id: `${z.id}-b${++seq}`,
        x: zx1,
        y: iy2,
        width: zx2 - zx1,
        height: zy2 - iy2,
      });
    }
    // Faixa esquerda (entre iy1 e iy2)
    if (ix1 - zx1 >= MIN_SIZE && iy2 - iy1 >= MIN_SIZE) {
      result.push({
        id: `${z.id}-l${++seq}`,
        x: zx1,
        y: iy1,
        width: ix1 - zx1,
        height: iy2 - iy1,
      });
    }
    // Faixa direita (entre iy1 e iy2)
    if (zx2 - ix2 >= MIN_SIZE && iy2 - iy1 >= MIN_SIZE) {
      result.push({
        id: `${z.id}-r${++seq}`,
        x: ix2,
        y: iy1,
        width: zx2 - ix2,
        height: iy2 - iy1,
      });
    }
  }

  return result;
}

/**
 * Filtra estritamente o estado do mapa antes de entregá-lo a um cliente Jogador:
 * - Remove armadilhas e elementos marcados como ocultos dos jogadores.
 * - Com névoa de guerra ativa, remove elementos e tokens que estejam fora das
 *   zonas reveladas (mantendo apenas o próprio token do jogador).
 * - Remove todas as anotações privadas do Mestre (`gmNote`).
 */
export function sanitizeMapStateForPlayer(
  mapState: MapState,
  playerUserId: string
): MapState {
  const safeElements: MapElement[] = mapState.elements
    .filter((el) => {
      if (el.hiddenFromPlayers || el.type === 'trap') return false;
      if (mapState.fogOfWarEnabled && !isElementRevealed(el, mapState.revealedZones)) {
        return false;
      }
      return true;
    })
    .map((el) => {
      const { gmNote: _omitted, ...rest } = el;
      return rest;
    });

  const safeTokens: MapToken[] = mapState.tokens
    .filter((token) => {
      if (!token.visibleToPlayers) return false;
      const isOwnPc = token.kind === 'pc' && token.ownerUserId === playerUserId;
      if (isOwnPc) return true;
      if (mapState.fogOfWarEnabled && !isPointInRevealedZones(token.x, token.y, mapState.revealedZones)) {
        return false;
      }
      return true;
    })
    .map((token) => {
      const { gmNote: _omitted, ...rest } = token;
      return rest;
    });

  const visibleTokenIds = new Set(safeTokens.map((t) => t.id));
  let safeLastCombatAction: CombatActionEvent | null | undefined = undefined;
  if (mapState.lastCombatAction && !mapState.lastCombatAction.gmOnly) {
    const attackerVisible = visibleTokenIds.has(mapState.lastCombatAction.attackerTokenId);
    const targetVisible =
      !mapState.lastCombatAction.targetTokenId ||
      visibleTokenIds.has(mapState.lastCombatAction.targetTokenId);
    if (attackerVisible && targetVisible) {
      safeLastCombatAction = mapState.lastCombatAction;
    }
  }

  return {
    ...mapState,
    elements: safeElements,
    tokens: safeTokens,
    lastCombatAction: safeLastCombatAction ?? null,
  };
}

/**
 * Remove registros secretos do Mestre do histórico de eventos antes de enviar aos jogadores.
 */
export function sanitizeEventsForPlayer(events: SessionEventRecord[]): SessionEventRecord[] {
  return events.filter((ev) => !ev.gmOnly);
}

/**
 * Valida URLs de imagem seguras (PNG/JPEG/WebP em Data URL ou ativos locais/HTTPS),
 * bloqueando SVG embutido, javascript: ou HTML.
 */
export function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  if (typeof url !== 'string' || url.length > 3_200_000) return false;
  if (url.includes('..')) return false;
  if (/^\/src\/assets\/[A-Za-z0-9/_.-]+\.(png|jpe?g|webp)$/i.test(url)) return true;
  if (
    /^\/library-assets\/(?:(?:maps|characters|monsters|dragons|bosses|npcs|props)\/)?[A-Za-z0-9_.-]+\.(png|jpe?g|webp)(\?v=[0-9]+)?$/i.test(
      url
    )
  ) {
    return true;
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Sanitiza e limita o payload completo de MapState recebido do Mestre no servidor.
 */
export function sanitizeIncomingMapState(raw: unknown, fallbackGridSize = 48): MapState {
  const base = createEmptyMapState(fallbackGridSize, true);
  if (!raw || typeof raw !== 'object') return base;
  const input = raw as Partial<MapState>;

  const validTypes = new Set([
    'room',
    'corridor',
    'wall',
    'obstacle',
    'door',
    'freeArea',
    'trap',
  ]);
  const validTokenKinds = new Set(['pc', 'npc', 'monster', 'marker']);
  const validArchetypes = new Set([
    'warrior',
    'mage',
    'rogue',
    'archer',
    'paladin',
    'boss',
    'goblin',
    'necromancer',
    'captain',
    'npc',
    'marker',
  ]);

  const bgUrl =
    typeof input.backgroundImageUrl === 'string' && isSafeImageUrl(input.backgroundImageUrl)
      ? input.backgroundImageUrl
      : null;

  const elements: MapElement[] = Array.isArray(input.elements)
    ? input.elements
        .slice(0, 400)
        .filter((el) => el && typeof el === 'object' && validTypes.has(String(el.type)))
        .map((el, idx) => ({
          id: String(el.id || `el-${idx + 1}`).slice(0, 64),
          type: el.type,
          x: Number.isFinite(Number(el.x)) ? Math.round(Number(el.x)) : undefined,
          y: Number.isFinite(Number(el.y)) ? Math.round(Number(el.y)) : undefined,
          width: Number.isFinite(Number(el.width)) ? Math.round(Number(el.width)) : undefined,
          height: Number.isFinite(Number(el.height)) ? Math.round(Number(el.height)) : undefined,
          x1: Number.isFinite(Number(el.x1)) ? Math.round(Number(el.x1)) : undefined,
          y1: Number.isFinite(Number(el.y1)) ? Math.round(Number(el.y1)) : undefined,
          x2: Number.isFinite(Number(el.x2)) ? Math.round(Number(el.x2)) : undefined,
          y2: Number.isFinite(Number(el.y2)) ? Math.round(Number(el.y2)) : undefined,
          points: Array.isArray(el.points)
            ? el.points.slice(0, 300).map((pt) => ({
                x: Number.isFinite(Number(pt?.x)) ? Math.round(Number(pt.x)) : 0,
                y: Number.isFinite(Number(pt?.y)) ? Math.round(Number(pt.y)) : 0,
              }))
            : undefined,
          doorOpen: typeof el.doorOpen === 'boolean' ? el.doorOpen : undefined,
          label: typeof el.label === 'string' ? el.label.slice(0, 64) : undefined,
          color: typeof el.color === 'string' ? el.color.slice(0, 32) : undefined,
          hiddenFromPlayers: Boolean(el.hiddenFromPlayers),
          gmNote: typeof el.gmNote === 'string' ? el.gmNote.slice(0, 500) : undefined,
        }))
    : [];

  const tokens: MapToken[] = Array.isArray(input.tokens)
    ? input.tokens
        .slice(0, 120)
        .filter((t) => t && typeof t === 'object' && validTokenKinds.has(String(t.kind)))
        .map((t, idx) => ({
          id: String(t.id || `tok-${idx + 1}`).slice(0, 64),
          name: String(t.name || 'Token').slice(0, 48),
          kind: t.kind,
          archetype:
            typeof t.archetype === 'string' && validArchetypes.has(t.archetype)
              ? t.archetype
              : undefined,
          characterId: typeof t.characterId === 'string' ? t.characterId.slice(0, 64) : undefined,
          ownerUserId: typeof t.ownerUserId === 'string' ? t.ownerUserId.slice(0, 64) : undefined,
          ownerName: typeof t.ownerName === 'string' ? t.ownerName.slice(0, 60) : undefined,
          color: typeof t.color === 'string' ? t.color.slice(0, 32) : '#D8B45E',
          avatarUrl:
            typeof t.avatarUrl === 'string' && isSafeImageUrl(t.avatarUrl)
              ? t.avatarUrl
              : undefined,
          customImageUrl:
            typeof t.customImageUrl === 'string' && isSafeImageUrl(t.customImageUrl)
              ? t.customImageUrl
              : undefined,
          customImageAspect:
            Number.isFinite(Number(t.customImageAspect)) &&
            Number(t.customImageAspect) > 0.25 &&
            Number(t.customImageAspect) < 3.5
              ? Number(t.customImageAspect)
              : undefined,
          customNativeFacing:
            t.customNativeFacing === 1 || t.customNativeFacing === -1
              ? t.customNativeFacing
              : undefined,
          isProp: typeof t.isProp === 'boolean' ? t.isProp : undefined,
          x: Number.isFinite(Number(t.x)) ? Math.max(0, Math.min(3000, Math.round(Number(t.x)))) : 96,
          y: Number.isFinite(Number(t.y)) ? Math.max(0, Math.min(3000, Math.round(Number(t.y)))) : 96,
          facingAngle: Number.isFinite(Number(t.facingAngle)) ? Number(t.facingAngle) : undefined,
          sizeCells: Number.isFinite(Number(t.sizeCells))
            ? Math.max(1, Math.min(4, Math.round(Number(t.sizeCells))))
            : 1,
          conditions: Array.isArray(t.conditions)
            ? t.conditions.slice(0, 12).map((c) => String(c).slice(0, 32))
            : undefined,
          initiative: Number.isFinite(Number(t.initiative))
            ? Math.max(-20, Math.min(99, Math.round(Number(t.initiative))))
            : undefined,
          hpCurrent: Number.isFinite(Number(t.hpCurrent))
            ? Math.max(0, Math.min(9999, Math.round(Number(t.hpCurrent))))
            : undefined,
          hpMax: Number.isFinite(Number(t.hpMax))
            ? Math.max(1, Math.min(9999, Math.round(Number(t.hpMax))))
            : undefined,
          armorClass: Number.isFinite(Number(t.armorClass))
            ? Math.max(1, Math.min(40, Math.round(Number(t.armorClass))))
            : undefined,
          defeated: typeof t.defeated === 'boolean' ? t.defeated : undefined,
          visibleToPlayers: t.visibleToPlayers !== false,
          gmNote: typeof t.gmNote === 'string' ? t.gmNote.slice(0, 500) : undefined,
        }))
    : [];

  const revealedZones: FogRevealZone[] = Array.isArray(input.revealedZones)
    ? input.revealedZones.slice(0, 200).map((z, idx) => ({
        id: String(z?.id || `fog-${idx + 1}`).slice(0, 64),
        x: Number.isFinite(Number(z?.x)) ? Math.round(Number(z.x)) : 0,
        y: Number.isFinite(Number(z?.y)) ? Math.round(Number(z.y)) : 0,
        width: Number.isFinite(Number(z?.width)) ? Math.round(Number(z.width)) : 48,
        height: Number.isFinite(Number(z?.height)) ? Math.round(Number(z.height)) : 48,
      }))
    : [];

  return {
    width: Number.isFinite(Number(input.width))
      ? Math.max(480, Math.min(2880, Math.round(Number(input.width))))
      : DEFAULT_MAP_WIDTH,
    height: Number.isFinite(Number(input.height))
      ? Math.max(360, Math.min(2160, Math.round(Number(input.height))))
      : DEFAULT_MAP_HEIGHT,
    backgroundImageUrl: bgUrl,
    backgroundOpacity: Number.isFinite(Number(input.backgroundOpacity))
      ? Math.max(0.1, Math.min(1, Number(input.backgroundOpacity)))
      : 0.72,
    gridVisible: input.gridVisible !== false,
    gridSizePx: Number.isFinite(Number(input.gridSizePx))
      ? Math.max(24, Math.min(96, Math.round(Number(input.gridSizePx))))
      : fallbackGridSize,
    snapToGrid: input.snapToGrid !== false,
    fogOfWarEnabled: input.fogOfWarEnabled !== false,
    revealedZones,
    elements,
    tokens,
    combatRound: Number.isFinite(Number(input.combatRound))
      ? Math.max(1, Math.min(999, Math.round(Number(input.combatRound))))
      : 1,
    activeTurnTokenId:
      typeof input.activeTurnTokenId === 'string' ? input.activeTurnTokenId.slice(0, 64) : null,
    lastCombatAction:
      input.lastCombatAction && typeof input.lastCombatAction === 'object'
        ? input.lastCombatAction
        : null,
    updatedAt: new Date().toISOString(),
  };
}
