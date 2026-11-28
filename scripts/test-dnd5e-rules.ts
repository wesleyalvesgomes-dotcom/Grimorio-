/**
 * Suite automatizada de verificação das regras oficiais D&D 5ª Edição (2024 · SRD 5.2.1).
 * Executa: npx tsx scripts/test-dnd5e-rules.ts
 */
import assert from 'node:assert/strict';
import {
  DEFAULT_CAMPAIGN_DND5E_RULES,
  POINT_BUY_BUDGET,
  SRD_521_ATTRIBUTION_TEXT,
  SRD_BACKGROUNDS,
  SRD_CLASSES,
  SRD_FEATS,
  SRD_SKILLS,
  SRD_SPECIES,
  SRD_SPELLS,
  STANDARD_ARRAY,
  applyDnd5eLevelUp,
  applyDnd5eRest,
  computeCharacterSheet,
  computeModifier,
  computePointBuySpent,
  computeProficiencyBonus,
  createDnd5eCharacterState,
  roll4d6DropLowestSet,
  sanitizeCampaignDnd5eRules,
  syncSheetFromDnd5e,
} from '../src/rules/dnd5e2024';

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

test('1. Catálogo oficial SRD 5.2.1: 12 classes, 12 subclasses, 9 espécies (sem Aasimar), 4 antecedentes, 18 perícias', () => {
  assert.equal(SRD_CLASSES.length, 12, 'Deve haver exatamente 12 classes oficiais');
  for (const cls of SRD_CLASSES) {
    assert.ok(cls.subclass && cls.subclass.id, `Classe ${cls.name} deve possuir subclasse SRD`);
    assert.ok(cls.subclass.features.some((f) => f.level === 3), `Subclasse de ${cls.name} deve destravar no nível 3`);
  }

  assert.equal(SRD_SPECIES.length, 9, 'SRD 5.2.1 possui exatamente 9 espécies');
  const speciesIds = SRD_SPECIES.map((s) => s.id as string);
  assert.ok(!speciesIds.includes('aasimar'), 'Aasimar NÃO faz parte do SRD 5.2.1');
  for (const sp of SRD_SPECIES) {
    assert.equal('abilityBonuses' in sp, false, `Espécie ${sp.name} não pode ter bônus raciais de atributo em 2024`);
  }

  assert.equal(SRD_BACKGROUNDS.length, 4, 'SRD 5.2.1 possui exatamente 4 antecedentes');
  assert.deepEqual(
    SRD_BACKGROUNDS.map((b) => b.id).sort(),
    ['acolyte', 'criminal', 'sage', 'soldier'],
    'Antecedentes devem ser Acólito, Criminoso, Sábio e Soldado'
  );

  assert.equal(SRD_SKILLS.length, 18, 'Devem existir exatamente 18 perícias oficiais');
  assert.ok(SRD_FEATS.some((f) => f.category === 'epic_boon' && f.minLevel === 19), 'Deve conter Dádivas Épicas de nível 19');
  assert.ok(SRD_SPELLS.some((s) => s.level === 0) && SRD_SPELLS.some((s) => s.level === 9), 'Catálogo deve cobrir Truques até 9º Círculo');
  assert.ok(
    SRD_521_ATTRIBUTION_TEXT.includes('Creative Commons Attribution 4.0') &&
      SRD_521_ATTRIBUTION_TEXT.includes('SRD 5.2.1'),
    'Deve incluir atribuição Creative Commons Attribution 4.0 oficial do SRD 5.2.1'
  );
});

test('2. Geração de Atributos: Array Padrão, Compra de 27 Pontos e 4d6 descarta menor', () => {
  assert.deepEqual(STANDARD_ARRAY, [15, 14, 13, 12, 10, 8]);
  assert.equal(POINT_BUY_BUDGET, 27);

  // Array padrão no point buy custa exatamente 27 pontos (9+7+5+4+2+0 = 27)
  const pbStd = computePointBuySpent({ str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 });
  assert.equal(pbStd.spent, 27);
  assert.equal(pbStd.valid, true);

  // 15,15,15,8,8,8 = 9+9+9 = 27
  const pbMax = computePointBuySpent({ str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 });
  assert.equal(pbMax.spent, 27);
  assert.equal(pbMax.valid, true);

  // Excedendo 27 pontos
  const pbOver = computePointBuySpent({ str: 15, dex: 15, con: 15, int: 10, wis: 8, cha: 8 });
  assert.ok(pbOver.spent > 27);
  assert.equal(pbOver.valid, false);

  const rolled = roll4d6DropLowestSet();
  assert.equal(rolled.length, 6);
  for (const r of rolled) {
    assert.equal(r.rolls.length, 4);
    assert.ok(r.total >= 3 && r.total <= 18, `Valor 4d6d1 fora de 3..18: ${r.total}`);
  }
});

test('3. Modificadores de Atributo e Bônus de Proficiência (Níveis 1 a 20)', () => {
  assert.equal(computeModifier(8), -1);
  assert.equal(computeModifier(10), 0);
  assert.equal(computeModifier(15), 2);
  assert.equal(computeModifier(18), 4);
  assert.equal(computeModifier(20), 5);

  assert.equal(computeProficiencyBonus(1), 2);
  assert.equal(computeProficiencyBonus(4), 2);
  assert.equal(computeProficiencyBonus(5), 3);
  assert.equal(computeProficiencyBonus(8), 3);
  assert.equal(computeProficiencyBonus(9), 4);
  assert.equal(computeProficiencyBonus(13), 5);
  assert.equal(computeProficiencyBonus(17), 6);
  assert.equal(computeProficiencyBonus(20), 6);
});

test('4. Cálculos de Guerreiro Nv.1 (Armadura + Escudo + Defesa + Ataques + Maestrias + HP Anão/Robusto)', () => {
  const fighter = createDnd5eCharacterState({
    classId: 'fighter',
    speciesId: 'dwarf',
    backgroundId: 'soldier',
    level: 1,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 15, dex: 14, con: 13, int: 10, wis: 12, cha: 8 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'str', plusOne: 'con' }, // STR 17 (+3), CON 14 (+2)
    selectedClassSkills: ['perception', 'survival'],
    fightingStyleId: 'fighting_style_defense',
  });
  fighter.featIds.push('tough'); // soma ao savage_attacker do Soldado para testar bônus de HP

  // Equipar cota de malha (CA 16) + escudo (+2) + Estilo Defesa (+1) = CA 19
  fighter.equipment = [
    { instanceId: 'eq-1', itemId: 'chain_mail', name: 'Cota de Malha', category: 'armor_heavy', quantity: 1, weightLb: 55, equipped: true, attuned: false },
    { instanceId: 'eq-2', itemId: 'shield', name: 'Escudo', category: 'shield', quantity: 1, weightLb: 6, equipped: true, attuned: false },
    { instanceId: 'eq-3', itemId: 'longsword', name: 'Espada Longa', category: 'weapon_martial_melee', quantity: 1, weightLb: 3, equipped: true, attuned: false },
  ];
  fighter.weaponMasteryIds = ['longsword'];

  const sheet = computeCharacterSheet(fighter);
  assert.equal(sheet.finalAbilities.str, 17);
  assert.equal(sheet.finalAbilities.con, 14);
  assert.equal(sheet.proficiencyBonus, 2);
  // HP Nv.1: d10 (10) + CON (+2) + Tenacidade Anã (+1) + Robusto (+2) = 15
  assert.equal(sheet.maxHp, 15, `HP esperado 15, obtido ${sheet.maxHp}`);
  // CA: 16 (Cota de Malha) + 2 (Escudo) + 1 (Estilo Defesa) = 19
  assert.equal(sheet.armorClass, 19, `CA esperada 19, obtida ${sheet.armorClass}`);
  // Ataque Espada Longa: +3 (FOR) +2 (PB) = +5; dano 1d8 + 3; Maestria Enfraquecer (sap) destravada
  const ls = sheet.attacks.find((a) => a.name.includes('Espada Longa'));
  assert.ok(ls, 'Espada Longa deve aparecer nos ataques');
  assert.equal(ls.attackBonus, 5);
  assert.equal(ls.damageFormula, '1d8 + 3');
  assert.equal(ls.mastery, 'sap');
  assert.equal(ls.masteryUnlocked, true);
  // Capacidade de carga: 17 * 15 = 255 lb
  assert.equal(sheet.carryingCapacityLb, 255);
});

test('5. Defesas Sem Armadura (Bárbaro e Monge) + Itens Mágicos (+1, Manto de Proteção, Mochila de Carga) + Golias', () => {
  const barb = createDnd5eCharacterState({
    classId: 'barbarian',
    speciesId: 'goliath',
    backgroundId: 'soldier',
    level: 1,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 15, dex: 14, con: 14, int: 8, wis: 10, cha: 12 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'str', plusOne: 'con' }, // STR 17, DEX 14 (+2), CON 15 (+2)
    selectedClassSkills: ['perception', 'survival'],
  });
  barb.equipment = [
    { instanceId: 'eq-b1', itemId: 'greataxe_plus_1', name: 'Machado Grande +1', category: 'magic_item', quantity: 1, weightLb: 7, equipped: true, attuned: false },
    { instanceId: 'eq-b2', itemId: 'cloak_of_protection', name: 'Manto de Proteção', category: 'magic_item', quantity: 1, weightLb: 1, equipped: true, attuned: true },
    { instanceId: 'eq-b3', itemId: 'bag_of_holding', name: 'Mochila de Carga', category: 'magic_item', quantity: 1, weightLb: 15, equipped: true, attuned: false },
  ];
  const barbSheet = computeCharacterSheet(barb);
  // CA Bárbaro: 10 + 2 (DES) + 2 (CON) + 1 (Manto) = 15
  assert.equal(barbSheet.armorClass, 15, `CA Bárbaro esperada 15, obtida ${barbSheet.armorClass}`);
  // Capacidade de carga Golias (2x) + Mochila de Carga (+500): (17 * 15 * 2) + 500 = 1010 lb
  assert.equal(barbSheet.carryingCapacityLb, 1010);

  const monk = createDnd5eCharacterState({
    classId: 'monk',
    speciesId: 'human',
    backgroundId: 'criminal',
    level: 1,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 10, dex: 15, con: 12, int: 8, wis: 14, cha: 13 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'dex', plusOne: 'con' }, // DEX 17 (+3), WIS 14 (+2)
    selectedClassSkills: ['acrobatics', 'insight'],
  });
  monk.equipment = [];
  const monkSheet = computeCharacterSheet(monk);
  // CA Monge: 10 + 3 (DES) + 2 (SAB) = 15
  assert.equal(monkSheet.armorClass, 15);
  assert.equal(monkSheet.martialArtsDie, '1d6');
});

test('6. Conjuração 2024: Full Caster (Mago), Half Caster Nv.1+ (Paladino 2024) e Pact Magic (Bruxo)', () => {
  const wizard = createDnd5eCharacterState({
    classId: 'wizard',
    speciesId: 'elf',
    backgroundId: 'sage',
    level: 5,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'int', plusOne: 'con' }, // INT 17 (+3)
    selectedClassSkills: ['investigation', 'insight'],
    cantripIds: ['fire_bolt', 'mage_hand', 'ray_of_frost', 'prestidigitation'],
    preparedSpellIds: ['magic_missile', 'shield_spell', 'fireball'],
  });
  const wizSheet = computeCharacterSheet(wizard);
  // PB L5 = +3; INT mod = +3 -> CD = 8 + 3 + 3 = 14; Ataque Mágico = +6
  assert.equal(wizSheet.spellSaveDc, 14);
  assert.equal(wizSheet.spellAttackBonus, 6);
  assert.equal(wizSheet.spellSlots.standard[1], 4);
  assert.equal(wizSheet.spellSlots.standard[2], 3);
  assert.equal(wizSheet.spellSlots.standard[3], 2);

  // Paladino Nv.1 em 2024 JÁ TEM 2 espaços de 1º círculo!
  const paladinL1 = createDnd5eCharacterState({
    classId: 'paladin',
    speciesId: 'human',
    backgroundId: 'soldier',
    level: 1,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 15, dex: 10, con: 14, int: 8, wis: 12, cha: 13 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'str', plusOne: 'con' },
    selectedClassSkills: ['persuasion', 'religion'],
  });
  const palL1Sheet = computeCharacterSheet(paladinL1);
  assert.equal(palL1Sheet.spellSlots.standard[1], 2, 'Paladino 2024 deve ter 2 espaços de 1º círculo no nível 1');

  // Bruxo Nv.5: 2 espaços de Pacto de 3º círculo
  const warlockL5 = createDnd5eCharacterState({
    classId: 'warlock',
    speciesId: 'tiefling',
    backgroundId: 'acolyte',
    level: 5,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'cha', plusOne: 'wis' },
    selectedClassSkills: ['arcana', 'deception'],
  });
  const warSheet = computeCharacterSheet(warlockL5);
  assert.equal(warSheet.spellSlots.pactSlots, 2);
  assert.equal(warSheet.spellSlots.pactSlotLevel, 3);
});

test('7. Progressão completa Nível 1 → 20, Subclasse Nv.3, Aura de Proteção Nv.6, Dádiva Épica Nv.19 e Descansos', () => {
  let state = createDnd5eCharacterState({
    classId: 'paladin',
    speciesId: 'dragonborn',
    backgroundId: 'soldier',
    level: 1,
    abilityMethod: 'standard_array',
    baseAbilities: { str: 15, dex: 10, con: 14, int: 8, wis: 12, cha: 14 },
    backgroundAbilities: { mode: '2-1', plusTwo: 'str', plusOne: 'con' }, // STR 17, CON 15, CHA 14 (+2)
    selectedClassSkills: ['persuasion', 'insight'],
  });

  for (let nextLvl = 2; nextLvl <= 20; nextLvl += 1) {
    state = applyDnd5eLevelUp(state, {
      hpMethod: 'average',
      selectSubclass: nextLvl === 3,
      fightingStyleId: nextLvl === 2 ? 'fighting_style_dueling' : undefined,
      asiChoice:
        nextLvl === 4
          ? { type: 'asi', increases: { cha: 2 } }
          : nextLvl === 8
            ? { type: 'asi', increases: { str: 2 } }
            : nextLvl === 19
              ? { type: 'feat', featId: 'boon_of_combat_prowess', extraAbilityIncrease: 'str' }
              : undefined,
    });
  }

  assert.equal(state.level, 20);
  assert.equal(state.subclassId, 'devotion', 'Subclasse SRD do Paladino deve estar desbloqueada');
  assert.ok(state.featIds.includes('boon_of_combat_prowess'), 'Dádiva Épica de Nível 19 deve estar aplicada');

  const sheet20 = computeCharacterSheet(state);
  assert.equal(sheet20.proficiencyBonus, 6);
  // CHA = 14 + 2 (ASI L4) = 16 (+3). Aura de Proteção adiciona +3 em todos os salvamentos!
  const dexSave = sheet20.savingThrows.find((s) => s.ability === 'dex');
  assert.equal(dexSave?.bonus, 3, 'Aura de Proteção do Paladino Nv.6+ deve somar +CAR (+3) em DES save');

  // Testar gasto de HP/Slots e recuperação via Descanso Longo
  state.currentHp = 10;
  state.spellSlotsUsed = { 1: 4, 2: 3 };
  state = applyDnd5eRest(state, 'long');
  assert.equal(state.currentHp, sheet20.maxHp, 'Descanso Longo deve restaurar PV ao máximo');
  assert.deepEqual(state.spellSlotsUsed, {}, 'Descanso Longo deve restaurar todos os espaços de magia');

  // Testar sincronização com CharacterSheetData do VTT
  const synced = syncSheetFromDnd5e(state);
  assert.equal(synced.levelOrRank, 'Nível 20');
  assert.equal(synced.skills.length, 18);
  assert.equal(synced.resources.find((r) => r.key === 'hp')?.max, sheet20.maxHp);
  assert.equal(synced.resources.find((r) => r.key === 'ac')?.current, sheet20.armorClass);
});

test('8. Sanitização de Regras da Campanha pelo Mestre', () => {
  const sanitized = sanitizeCampaignDnd5eRules({
    allowedAbilityMethods: [],
    hpGainMode: 'invalid' as never,
    allowPlayerLevelUp: false,
    progressionMode: 'xp',
    startingLevel: 99,
    allowMagicItemsCatalog: false,
  });
  assert.deepEqual(sanitized.allowedAbilityMethods, ['standard_array']);
  assert.equal(sanitized.hpGainMode, 'player_choice');
  assert.equal(sanitized.allowPlayerLevelUp, false);
  assert.equal(sanitized.progressionMode, 'xp');
  assert.equal(sanitized.startingLevel, 20);
  assert.equal(sanitized.allowMagicItemsCatalog, false);
});

console.log(`\n✅ Todos os ${passed} grupos de testes oficiais D&D 2024 (SRD 5.2.1) passaram!`);
