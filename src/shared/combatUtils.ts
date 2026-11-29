/**
 * Resolução autoritativa e compartilhada de ações de combate do Grimório VTT.
 *
 * Usada no servidor Express (`server.ts`), no Cloudflare Worker (`worker/index.ts`)
 * e no modo Demonstração (`src/App.tsx`) para garantir que ataque, magia, defesa,
 * dano e queda a 0 PV produzam exatamente o mesmo resultado e animação 3D
 * para o Mestre e todos os Jogadores.
 */

import type {
  Character,
  CombatActionEvent,
  CombatActionKind,
  CombatActionPayload,
  CombatOutcome,
  CombatWeaponStyle,
  DieType,
  MapToken,
} from './types.ts';

export interface TokenCombatStats {
  hpCurrent: number;
  hpMax: number;
  armorClass: number;
  attackBonus: number;
  damageDiceCount: number;
  damageDieSides: number;
  damageBonus: number;
  defeated: boolean;
  canShieldBlock: boolean;
}

export interface CombatResolutionResult {
  combatAction: CombatActionEvent;
  updatedTokens: MapToken[];
  updatedTargetCharacter?: {
    characterId: string;
    newHp: number;
    hpMax: number;
  };
  diceRoll?: {
    die: DieType;
    count: number;
    modifier: number;
    individualResults: number[];
    total: number;
    label: string;
  };
  chatContent: string;
  eventSummary: string;
  gmOnly: boolean;
}

const ARCHETYPE_DEFAULTS: Record<
  string,
  {
    hpMax: number;
    armorClass: number;
    attackBonus: number;
    damageDiceCount: number;
    damageDieSides: number;
    damageBonus: number;
    canShieldBlock: boolean;
  }
> = {
  warrior: {
    hpMax: 38,
    armorClass: 16,
    attackBonus: 5,
    damageDiceCount: 1,
    damageDieSides: 8,
    damageBonus: 3,
    canShieldBlock: true,
  },
  paladin: {
    hpMax: 42,
    armorClass: 17,
    attackBonus: 5,
    damageDiceCount: 1,
    damageDieSides: 8,
    damageBonus: 3,
    canShieldBlock: true,
  },
  captain: {
    hpMax: 40,
    armorClass: 16,
    attackBonus: 5,
    damageDiceCount: 1,
    damageDieSides: 8,
    damageBonus: 3,
    canShieldBlock: true,
  },
  rogue: {
    hpMax: 28,
    armorClass: 14,
    attackBonus: 5,
    damageDiceCount: 1,
    damageDieSides: 6,
    damageBonus: 3,
    canShieldBlock: false,
  },
  archer: {
    hpMax: 30,
    armorClass: 14,
    attackBonus: 5,
    damageDiceCount: 1,
    damageDieSides: 8,
    damageBonus: 3,
    canShieldBlock: false,
  },
  mage: {
    hpMax: 24,
    armorClass: 12,
    attackBonus: 5,
    damageDiceCount: 1,
    damageDieSides: 10,
    damageBonus: 3,
    canShieldBlock: false,
  },
  boss: {
    hpMax: 68,
    armorClass: 15,
    attackBonus: 6,
    damageDiceCount: 1,
    damageDieSides: 12,
    damageBonus: 4,
    canShieldBlock: false,
  },
  goblin: {
    hpMax: 14,
    armorClass: 13,
    attackBonus: 4,
    damageDiceCount: 1,
    damageDieSides: 6,
    damageBonus: 2,
    canShieldBlock: true,
  },
  necromancer: {
    hpMax: 42,
    armorClass: 13,
    attackBonus: 6,
    damageDiceCount: 2,
    damageDieSides: 6,
    damageBonus: 3,
    canShieldBlock: false,
  },
  npc: {
    hpMax: 24,
    armorClass: 12,
    attackBonus: 3,
    damageDiceCount: 1,
    damageDieSides: 6,
    damageBonus: 1,
    canShieldBlock: false,
  },
};

export function findLinkedCharacterForToken(
  token: MapToken,
  characters: Character[]
): Character | undefined {
  if (!characters.length) return undefined;
  return characters.find(
    (c) =>
      (token.characterId && c.id === token.characterId) ||
      (token.ownerUserId &&
        token.kind === 'pc' &&
        !c.isNpc &&
        c.ownerUserId === token.ownerUserId &&
        c.name.toLowerCase() === token.name.toLowerCase()) ||
      c.name.toLowerCase() === token.name.toLowerCase()
  );
}

export function getDefaultTokenCombatStats(
  token: MapToken,
  linkedChar?: Character
): TokenCombatStats {
  const archKey = token.archetype ?? (token.kind === 'monster' ? 'goblin' : 'warrior');
  const defaults = ARCHETYPE_DEFAULTS[archKey] ?? ARCHETYPE_DEFAULTS.warrior;

  const hpRes = linkedChar?.sheet.resources.find((r) => r.key === 'hp');
  const acRes = linkedChar?.sheet.resources.find(
    (r) =>
      r.key.toLowerCase() === 'ac' ||
      r.key.toLowerCase() === 'ca' ||
      r.label.toLowerCase().includes('armadura') ||
      r.label.toLowerCase() === 'ca'
  );

  const hpMax =
    hpRes && hpRes.max > 0
      ? hpRes.max
      : typeof token.hpMax === 'number' && token.hpMax > 0
        ? token.hpMax
        : defaults.hpMax;

  const hpCurrent =
    hpRes !== undefined
      ? Math.max(0, Math.min(hpMax, hpRes.current))
      : typeof token.hpCurrent === 'number'
        ? Math.max(0, Math.min(hpMax, token.hpCurrent))
        : token.defeated
          ? 0
          : hpMax;

  const armorClass =
    acRes && acRes.current > 0
      ? acRes.current
      : typeof token.armorClass === 'number' && token.armorClass > 0
        ? token.armorClass
        : defaults.armorClass;

  const hasShieldInInventory = Boolean(
    linkedChar?.sheet.inventory.some((it) => it.name.toLowerCase().includes('escudo'))
  );
  const canShieldBlock =
    defaults.canShieldBlock ||
    hasShieldInInventory ||
    token.conditions?.includes('Defendendo') === true;

  const defeated = token.defeated === true || hpCurrent <= 0;

  return {
    hpCurrent,
    hpMax,
    armorClass,
    attackBonus: defaults.attackBonus,
    damageDiceCount: defaults.damageDiceCount,
    damageDieSides: defaults.damageDieSides,
    damageBonus: defaults.damageBonus,
    defeated,
    canShieldBlock,
  };
}

export function isTokenDefeated(token: MapToken, linkedChar?: Character): boolean {
  if (token.defeated) return true;
  if (typeof token.hpCurrent === 'number' && token.hpCurrent <= 0) return true;
  const hpRes = linkedChar?.sheet.resources.find((r) => r.key === 'hp');
  if (hpRes && hpRes.current <= 0) return true;
  return false;
}

export function inferTokenAttackType(
  token: MapToken,
  linkedChar?: Character
): 'sword_attack' | 'spell_cast' | 'monster_attack' {
  const lowerName = token.name.toLowerCase();
  const classId = linkedChar?.sheet.dnd5e?.classId?.toLowerCase() ?? '';
  const concept = linkedChar?.sheet.concept?.toLowerCase() ?? '';

  if (
    token.archetype === 'necromancer' ||
    token.archetype === 'mage' ||
    classId === 'mago' ||
    classId === 'feiticeiro' ||
    classId === 'bruxo' ||
    lowerName.includes('mago') ||
    lowerName.includes('necromant') ||
    lowerName.includes('feitic') ||
    concept.includes('mago') ||
    concept.includes('arcano')
  ) {
    return 'spell_cast';
  }

  if (token.kind === 'monster') {
    return 'monster_attack';
  }

  return 'sword_attack';
}

function classifyWeaponText(text: string): CombatWeaponStyle | null {
  const lower = text.toLowerCase();
  if (
    lower.includes('duas adagas') ||
    lower.includes('adagas') ||
    lower.includes('adaga') ||
    lower.includes('dagger')
  ) {
    return 'dual_daggers';
  }
  if (
    lower.includes('machado') ||
    lower.includes('machadinha') ||
    lower.includes('greataxe') ||
    lower.includes('battleaxe') ||
    lower.includes('handaxe') ||
    lower.includes('alabarda') ||
    lower.includes('halberd') ||
    lower.includes('malho') ||
    lower.includes('martelo')
  ) {
    return 'axe';
  }
  if (
    lower.includes('lança') ||
    lower.includes('lanca') ||
    lower.includes('spear') ||
    lower.includes('azagaia') ||
    lower.includes('javelin') ||
    lower.includes('pique') ||
    lower.includes('tridente') ||
    lower.includes('rapieira') ||
    lower.includes('rapier')
  ) {
    return 'spear';
  }
  if (
    lower.includes('cajado') ||
    lower.includes('bordão') ||
    lower.includes('bordao') ||
    lower.includes('quarterstaff') ||
    lower.includes('varinha') ||
    lower.includes('foco arcano') ||
    lower.includes('magia') ||
    lower.includes('raio') ||
    lower.includes('bola de fogo') ||
    lower.includes('míssil') ||
    lower.includes('missil')
  ) {
    return 'magic';
  }
  if (
    lower.includes('espada') ||
    lower.includes('sword') ||
    lower.includes('cimitarra') ||
    lower.includes('scimitar') ||
    lower.includes('sabre')
  ) {
    return 'sword';
  }
  if (lower.includes('escudo') || lower.includes('shield')) {
    return 'shield';
  }
  return null;
}

/**
 * Identifica a arma equipada na ficha do personagem (ou arquétipo do monstro)
 * para garantir que cada tipo de arma reproduza seu movimento específico.
 */
export function resolveEquippedWeaponStyle(
  token: MapToken,
  linkedChar?: Character,
  actionType?: CombatActionKind,
  labelHint?: string,
  explicitStyle?: CombatWeaponStyle
): CombatWeaponStyle {
  if (actionType === 'shield_defend') return 'shield';
  if (actionType === 'spell_cast') return 'magic';
  if (explicitStyle) return explicitStyle;

  // 1. Verifica a dica do ataque/arma selecionada (ex.: label do ataque primário)
  if (labelHint) {
    const fromLabel = classifyWeaponText(labelHint);
    if (fromLabel && fromLabel !== 'shield') {
      return fromLabel;
    }
  }

  // 2. Verifica as armas equipadas na ficha (prioridade: equipped === true, depois inventário)
  const inventory = linkedChar?.sheet.inventory ?? [];
  const equippedWeapons = inventory.filter(
    (it) =>
      it.quantity > 0 &&
      (it.equipped ||
        it.category?.startsWith('weapon_') ||
        classifyWeaponText(`${it.itemId ?? ''} ${it.name}`) !== null)
  );

  // Ordena priorizando itens explicitamente marcados como equipados
  const prioritized = [...equippedWeapons].sort((a, b) => Number(Boolean(b.equipped)) - Number(Boolean(a.equipped)));

  // Conta adagas / lâminas leves para identificar combate com duas adagas
  let daggerCount = 0;
  for (const item of prioritized) {
    const key = `${item.itemId ?? ''} ${item.name}`.toLowerCase();
    if (key.includes('adaga') || key.includes('dagger')) {
      daggerCount += Math.max(1, item.quantity);
    }
  }
  if (daggerCount >= 2) {
    // Se a arma prioritária equipada for adaga (ou não houver arma marcial pesada equipada antes)
    const firstNonShield = prioritized.find(
      (it) => classifyWeaponText(`${it.itemId ?? ''} ${it.name}`) !== 'shield'
    );
    if (
      !firstNonShield ||
      `${firstNonShield.itemId ?? ''} ${firstNonShield.name}`.toLowerCase().includes('adaga') ||
      `${firstNonShield.itemId ?? ''} ${firstNonShield.name}`.toLowerCase().includes('dagger')
    ) {
      return 'dual_daggers';
    }
  }

  for (const item of prioritized) {
    const style = classifyWeaponText(`${item.itemId ?? ''} ${item.name}`);
    if (style && style !== 'shield') {
      return style;
    }
  }

  // 3. Verifica classe D&D 5e 2024 ou arquétipo da miniatura
  const classId = linkedChar?.sheet.dnd5e?.classId?.toLowerCase() ?? '';
  if (classId === 'barbaro') return 'axe';
  if (classId === 'ladino') return 'dual_daggers';
  if (classId === 'mago' || classId === 'feiticeiro' || classId === 'bruxo') return 'magic';

  if (token.archetype === 'rogue') return 'dual_daggers';
  if (token.archetype === 'boss') return 'axe';
  if (token.archetype === 'mage' || token.archetype === 'necromancer') return 'magic';
  if (token.archetype === 'goblin') {
    return /batedor|2$|ii\b/i.test(token.name) ? 'dual_daggers' : 'sword';
  }
  if (token.archetype === 'captain') return 'spear';

  return 'sword';
}

export function findBestCombatTarget(
  attacker: MapToken,
  allTokens: MapToken[],
  preferredTargetId?: string | null,
  characters: Character[] = []
): MapToken | undefined {
  const isOpposing = (candidate: MapToken) => {
    if (candidate.id === attacker.id || candidate.kind === 'marker' || candidate.isProp) {
      return false;
    }
    if (attacker.kind === 'monster') {
      return candidate.kind === 'pc' || candidate.kind === 'npc';
    }
    return candidate.kind === 'monster';
  };

  if (preferredTargetId) {
    const preferred = allTokens.find((t) => t.id === preferredTargetId);
    if (preferred && preferred.id !== attacker.id && preferred.kind !== 'marker' && !preferred.isProp) {
      const char = findLinkedCharacterForToken(preferred, characters);
      if (!isTokenDefeated(preferred, char)) {
        return preferred;
      }
    }
  }

  const candidates = allTokens.filter((t) => {
    if (!isOpposing(t)) return false;
    const char = findLinkedCharacterForToken(t, characters);
    return !isTokenDefeated(t, char);
  });

  if (candidates.length === 0) return undefined;

  let nearest = candidates[0];
  let bestDistSq = Infinity;
  for (const c of candidates) {
    const dx = c.x - attacker.x;
    const dy = c.y - attacker.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      nearest = c;
    }
  }
  return nearest;
}

export function parseDamageFormula(formula?: string): {
  count: number;
  sides: number;
  bonus: number;
} {
  if (!formula) return { count: 1, sides: 8, bonus: 3 };
  const match = /(\d+)\s*d\s*(\d+)\s*([+-]\s*\d+)?/i.exec(formula);
  if (!match) return { count: 1, sides: 8, bonus: 3 };
  const count = Math.max(1, Math.min(6, Number(match[1]) || 1));
  const sides = Math.max(4, Math.min(20, Number(match[2]) || 8));
  const bonus = match[3] ? Number(match[3].replace(/\s+/g, '')) || 0 : 0;
  return { count, sides, bonus };
}

function addCondition(conditions: string[] | undefined, cond: string): string[] {
  const list = conditions ? [...conditions] : [];
  if (!list.includes(cond)) list.push(cond);
  return list;
}

function removeCondition(conditions: string[] | undefined, cond: string): string[] {
  if (!conditions) return [];
  return conditions.filter((c) => c !== cond);
}

/**
 * Resolve uma ação de combate de forma determinística (usando `rollDie` injetado),
 * atualizando PV, condição Defendendo, estado Derrotado (0 PV) e gerando o
 * `CombatActionEvent` pronto para broadcast/sincronização 3D.
 */
export function resolveCombatAction(params: {
  sessionId: string;
  actionId: string;
  nowIso: string;
  payload: CombatActionPayload;
  tokens: MapToken[];
  characters: Character[];
  rollDie: (sides: number) => number;
}): { ok: true; result: CombatResolutionResult } | { ok: false; error: string; status: number } {
  const { sessionId, actionId, nowIso, payload, tokens, characters, rollDie } = params;

  const attacker = tokens.find((t) => t.id === payload.attackerTokenId);
  if (!attacker) {
    return { ok: false, error: 'Miniatura de origem não encontrada no tabuleiro.', status: 404 };
  }

  const attackerChar = findLinkedCharacterForToken(attacker, characters);
  const attackerStats = getDefaultTokenCombatStats(attacker, attackerChar);

  // Reação direta de dano aplicada pelo Mestre (ex.: ajuste -5 PV no painel)
  if (payload.actionType === 'damage_reaction') {
    const damage = Math.max(0, Math.min(999, Math.round(Number(payload.forcedDamage) || 0)));
    const newHp = Math.max(0, attackerStats.hpCurrent - damage);
    const becameDefeated = newHp <= 0;

    const updatedTokens = tokens.map((t) => {
      if (t.id !== attacker.id) return t;
      let nextConditions = t.conditions ? [...t.conditions] : [];
      if (becameDefeated) {
        nextConditions = removeCondition(nextConditions, 'Defendendo');
        nextConditions = addCondition(nextConditions, 'Derrotado');
      }
      return {
        ...t,
        hpCurrent: newHp,
        hpMax: attackerStats.hpMax,
        armorClass: attackerStats.armorClass,
        defeated: becameDefeated,
        conditions: nextConditions,
      };
    });

    const label =
      payload.label?.trim().slice(0, 64) ||
      (becameDefeated ? `${attacker.name} caiu derrotado` : `${attacker.name} sofreu dano`);

    const combatAction: CombatActionEvent = {
      id: actionId,
      sessionId,
      createdAt: nowIso,
      attackerTokenId: attacker.id,
      attackerName: attacker.name,
      attackerAnimation: becameDefeated ? 'defeated' : 'take_damage',
      outcome: becameDefeated ? 'defeated' : 'damage',
      damage,
      targetHpAfter: newHp,
      targetHpMax: attackerStats.hpMax,
      label,
      vfxColor: '#DC2626',
      gmOnly: !attacker.visibleToPlayers,
    };

    return {
      ok: true,
      result: {
        combatAction,
        updatedTokens,
        updatedTargetCharacter: attackerChar
          ? { characterId: attackerChar.id, newHp, hpMax: attackerStats.hpMax }
          : undefined,
        chatContent: becameDefeated
          ? `💀 ${attacker.name} sofreu ${damage} de dano e caiu derrotado (0/${attackerStats.hpMax} PV)!`
          : `🩸 ${attacker.name} sofreu ${damage} de dano (${newHp}/${attackerStats.hpMax} PV).`,
        eventSummary: becameDefeated
          ? `${attacker.name} chegou a 0 PV e foi derrotado.`
          : `${attacker.name} recebeu ${damage} de dano.`,
        gmOnly: !attacker.visibleToPlayers,
      },
    };
  }

  // Miniaturas derrotadas (0 PV) não podem atacar nem defender até serem curadas
  if (attackerStats.defeated) {
    return {
      ok: false,
      error: `${attacker.name} está derrotado (0 PV) e não pode agir até recuperar pontos de vida.`,
      status: 400,
    };
  }

  // Postura Defensiva / Defesa com Escudo
  if (payload.actionType === 'shield_defend') {
    const updatedTokens = tokens.map((t) =>
      t.id === attacker.id
        ? {
            ...t,
            hpCurrent: attackerStats.hpCurrent,
            hpMax: attackerStats.hpMax,
            armorClass: attackerStats.armorClass,
            defeated: false,
            conditions: addCondition(t.conditions, 'Defendendo'),
          }
        : t
    );

    const label = payload.label?.trim().slice(0, 64) || 'Defesa com Escudo';
    const combatAction: CombatActionEvent = {
      id: actionId,
      sessionId,
      createdAt: nowIso,
      attackerTokenId: attacker.id,
      attackerName: attacker.name,
      attackerAnimation: 'shield_defend',
      weaponStyle: 'shield',
      outcome: 'defend',
      label,
      vfxColor: payload.vfxColor || '#60A5FA',
      gmOnly: !attacker.visibleToPlayers,
    };

    return {
      ok: true,
      result: {
        combatAction,
        updatedTokens,
        chatContent: `🛡️ ${attacker.name} ergue o escudo e assume postura defensiva (+2 CA até o próximo ataque).`,
        eventSummary: `${attacker.name} assumiu postura defensiva.`,
        gmOnly: !attacker.visibleToPlayers,
      },
    };
  }

  // Ataque com Espada, Lançamento de Magia ou Ataque de Monstro
  const target =
    (payload.targetTokenId ? tokens.find((t) => t.id === payload.targetTokenId) : undefined) ??
    findBestCombatTarget(attacker, tokens, payload.targetTokenId, characters);

  const actionAnim: 'sword_attack' | 'spell_cast' | 'monster_attack' =
    payload.actionType === 'spell_cast'
      ? 'spell_cast'
      : payload.actionType === 'monster_attack'
        ? 'monster_attack'
        : 'sword_attack';

  const weaponStyle = resolveEquippedWeaponStyle(
    attacker,
    attackerChar,
    payload.actionType,
    payload.label,
    payload.weaponStyle
  );

  const attackBonus = Number.isFinite(Number(payload.attackBonus))
    ? Math.max(-10, Math.min(25, Math.round(Number(payload.attackBonus))))
    : attackerStats.attackBonus;

  const damageDiceCount = Number.isFinite(Number(payload.damageDiceCount))
    ? Math.max(1, Math.min(6, Math.round(Number(payload.damageDiceCount))))
    : attackerStats.damageDiceCount;

  const damageDieSides = Number.isFinite(Number(payload.damageDieSides))
    ? Math.max(4, Math.min(20, Math.round(Number(payload.damageDieSides))))
    : attackerStats.damageDieSides;

  const damageBonus = Number.isFinite(Number(payload.damageBonus))
    ? Math.max(-5, Math.min(20, Math.round(Number(payload.damageBonus))))
    : attackerStats.damageBonus;

  const d20 = Math.max(1, Math.min(20, rollDie(20)));
  const attackTotal = d20 + attackBonus;
  const defaultLabelByWeapon: Record<CombatWeaponStyle, string> = {
    sword: 'Golpe de Espada',
    dual_daggers: 'Golpe Duplo de Adagas',
    axe: 'Machadada Descendente',
    spear: 'Estocada de Lança',
    magic: 'Lançamento de Magia',
    shield: 'Defesa com Escudo',
  };
  const label = payload.label?.trim().slice(0, 64) || defaultLabelByWeapon[weaponStyle];

  const vfxColor =
    payload.vfxColor ||
    (weaponStyle === 'magic'
      ? attacker.archetype === 'necromancer'
        ? '#A855F7'
        : '#38BDF8'
      : weaponStyle === 'axe'
        ? '#FB923C'
        : weaponStyle === 'dual_daggers'
          ? '#67E8F9'
          : weaponStyle === 'spear'
            ? '#93C5FD'
            : '#F4D58D');

  // Se não houver alvo vivo no tabuleiro, executa o golpe sem causar dano
  if (!target) {
    const updatedTokens = tokens.map((t) =>
      t.id === attacker.id
        ? { ...t, conditions: removeCondition(t.conditions, 'Defendendo') }
        : t
    );

    const combatAction: CombatActionEvent = {
      id: actionId,
      sessionId,
      createdAt: nowIso,
      attackerTokenId: attacker.id,
      attackerName: attacker.name,
      attackerAnimation: weaponStyle === 'magic' ? 'spell_cast' : actionAnim,
      weaponStyle,
      outcome: 'miss',
      attackRoll: d20,
      attackTotal,
      damage: 0,
      label,
      vfxColor,
      gmOnly: !attacker.visibleToPlayers,
    };

    return {
      ok: true,
      result: {
        combatAction,
        updatedTokens,
        diceRoll: {
          die: 'd20',
          count: 1,
          modifier: attackBonus,
          individualResults: [d20],
          total: attackTotal,
          label,
        },
        chatContent:
          actionAnim === 'spell_cast'
            ? `✨ ${attacker.name} conjura ${label} (Rolagem ${attackTotal}).`
            : `⚔️ ${attacker.name} executa ${label} (Rolagem ${attackTotal}).`,
        eventSummary: `${attacker.name} executou ${label} (${attackTotal}).`,
        gmOnly: !attacker.visibleToPlayers,
      },
    };
  }

  const targetChar = findLinkedCharacterForToken(target, characters);
  const targetStats = getDefaultTokenCombatStats(target, targetChar);
  const targetDefending = target.conditions?.includes('Defendendo') === true;
  const effectiveAc = targetStats.armorClass + (targetDefending ? 2 : 0);

  const isCrit = d20 === 20;
  const isAutoMiss = d20 === 1;
  const isHit = !isAutoMiss && (isCrit || attackTotal >= effectiveAc);

  let outcome: CombatOutcome = 'miss';
  let damage = 0;
  let newHp = targetStats.hpCurrent;
  let becameDefeated = targetStats.defeated;
  let targetAnimation: CombatActionEvent['targetAnimation'] = undefined;

  if (isHit) {
    const diceCount = isCrit ? damageDiceCount * 2 : damageDiceCount;
    let rolledDmg = 0;
    for (let i = 0; i < diceCount; i += 1) {
      rolledDmg += Math.max(1, rollDie(damageDieSides));
    }
    damage = Math.max(1, rolledDmg + damageBonus);
    newHp = Math.max(0, targetStats.hpCurrent - damage);
    becameDefeated = newHp <= 0;
    outcome = becameDefeated ? 'defeated' : 'hit';
    targetAnimation = becameDefeated ? 'defeated' : 'take_damage';
  } else {
    // Errou o ataque: ZERO dano e NUNCA reproduz animação de take_damage!
    const blockedByShield =
      targetDefending ||
      (targetStats.canShieldBlock && !isAutoMiss && attackTotal >= targetStats.armorClass - 2);
    if (blockedByShield) {
      outcome = 'blocked';
      targetAnimation = 'shield_defend';
    } else {
      outcome = 'miss';
      targetAnimation = undefined;
    }
  }

  const updatedTokens = tokens.map((t) => {
    if (t.id === attacker.id) {
      return {
        ...t,
        hpCurrent: attackerStats.hpCurrent,
        hpMax: attackerStats.hpMax,
        armorClass: attackerStats.armorClass,
        conditions: removeCondition(t.conditions, 'Defendendo'),
      };
    }
    if (t.id === target.id) {
      let nextConditions = t.conditions ? [...t.conditions] : [];
      if (becameDefeated) {
        nextConditions = removeCondition(nextConditions, 'Defendendo');
        nextConditions = addCondition(nextConditions, 'Derrotado');
      } else if (outcome === 'blocked' && targetDefending) {
        // Postura defensiva absorveu o impacto
        nextConditions = removeCondition(nextConditions, 'Defendendo');
      }
      return {
        ...t,
        hpCurrent: newHp,
        hpMax: targetStats.hpMax,
        armorClass: targetStats.armorClass,
        defeated: becameDefeated,
        conditions: nextConditions,
      };
    }
    return t;
  });

  const gmOnly = !attacker.visibleToPlayers || !target.visibleToPlayers;

  const combatAction: CombatActionEvent = {
    id: actionId,
    sessionId,
    createdAt: nowIso,
    attackerTokenId: attacker.id,
    attackerName: attacker.name,
    attackerAnimation: weaponStyle === 'magic' ? 'spell_cast' : actionAnim,
    weaponStyle,
    targetTokenId: target.id,
    targetName: target.name,
    targetAnimation,
    outcome,
    attackRoll: d20,
    attackTotal,
    targetAc: effectiveAc,
    damage,
    targetHpAfter: newHp,
    targetHpMax: targetStats.hpMax,
    label,
    vfxColor,
    gmOnly,
  };

  let chatContent: string;
  let eventSummary: string;
  const icon = actionAnim === 'spell_cast' ? '✨' : '⚔️';

  if (outcome === 'defeated') {
    chatContent = `${icon} ${attacker.name} acertou ${target.name} com ${label}${
      isCrit ? ' (CRÍTICO!)' : ''
    } [${attackTotal} vs CA ${effectiveAc}], causando ${damage} de dano — 💀 ${target.name} foi derrotado (0/${targetStats.hpMax} PV)!`;
    eventSummary = `${attacker.name} derrotou ${target.name} com ${label} (${damage} dano).`;
  } else if (outcome === 'hit') {
    chatContent = `${icon} ${attacker.name} acertou ${target.name} com ${label}${
      isCrit ? ' (CRÍTICO!)' : ''
    } [${attackTotal} vs CA ${effectiveAc}], causando ${damage} de dano (${newHp}/${targetStats.hpMax} PV).`;
    eventSummary = `${attacker.name} acertou ${target.name} (${damage} de dano).`;
  } else if (outcome === 'blocked') {
    chatContent = `🛡️ ${target.name} bloqueou ${label} de ${attacker.name} com o escudo [${attackTotal} vs CA ${effectiveAc}] — 0 de dano!`;
    eventSummary = `${target.name} bloqueou o ataque de ${attacker.name}.`;
  } else {
    chatContent = `${icon} ${attacker.name} tentou ${label} contra ${target.name} [${attackTotal} vs CA ${effectiveAc}] e errou (0 de dano).`;
    eventSummary = `${attacker.name} errou o ataque contra ${target.name}.`;
  }

  return {
    ok: true,
    result: {
      combatAction,
      updatedTokens,
      updatedTargetCharacter:
        isHit && targetChar
          ? { characterId: targetChar.id, newHp, hpMax: targetStats.hpMax }
          : undefined,
      diceRoll: {
        die: 'd20',
        count: 1,
        modifier: attackBonus,
        individualResults: [d20],
        total: attackTotal,
        label: `${label} → ${target.name}`,
      },
      chatContent,
      eventSummary,
      gmOnly,
    },
  };
}
