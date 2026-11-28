/**
 * Talentos de Origem, Estilos de Luta, Talentos Gerais e Dádivas Épicas (SRD 5.2.1 · D&D 2024).
 */

import type { FeatDefinition } from './types';

export const SRD_FEATS: FeatDefinition[] = [
  // Talentos de Origem (Nível 1+)
  {
    id: 'alert',
    name: 'Alerta',
    englishName: 'Alert',
    category: 'origin',
    minLevel: 1,
    summary:
      'Adiciona seu Bônus de Proficiência às rolagens de Iniciativa e permite trocar sua Iniciativa com um aliado voluntário imediatamente após rolar.',
    mechanicalNote: '+Bônus de Proficiência na Iniciativa (calculado automaticamente).',
    initiativeAddProficiency: true,
  },
  {
    id: 'magic_initiate_cleric',
    name: 'Iniciado em Magia (Clérigo)',
    englishName: 'Magic Initiate (Cleric)',
    category: 'origin',
    minLevel: 1,
    summary:
      'Você aprende 2 truques da lista de Clérigo e prepara 1 magia de 1º círculo de Clérigo (conjurável 1× sem espaço por Descanso Longo).',
    grantsSpellList: 'cleric',
  },
  {
    id: 'magic_initiate_druid',
    name: 'Iniciado em Magia (Druida)',
    englishName: 'Magic Initiate (Druid)',
    category: 'origin',
    minLevel: 1,
    summary:
      'Você aprende 2 truques da lista de Druida e prepara 1 magia de 1º círculo de Druida (conjurável 1× sem espaço por Descanso Longo).',
    grantsSpellList: 'druid',
  },
  {
    id: 'magic_initiate_wizard',
    name: 'Iniciado em Magia (Mago)',
    englishName: 'Magic Initiate (Wizard)',
    category: 'origin',
    minLevel: 1,
    summary:
      'Você aprende 2 truques da lista de Mago e prepara 1 magia de 1º círculo de Mago (conjurável 1× sem espaço por Descanso Longo).',
    grantsSpellList: 'wizard',
  },
  {
    id: 'savage_attacker',
    name: 'Atacante Selvagem',
    englishName: 'Savage Attacker',
    category: 'origin',
    minLevel: 1,
    summary:
      'Uma vez por turno, ao acertar um alvo com uma arma, você pode rolar os dados de dano da arma duas vezes e escolher qual resultado usar.',
  },
  {
    id: 'skilled',
    name: 'Habilidoso',
    englishName: 'Skilled',
    category: 'origin',
    minLevel: 1,
    summary:
      'Você ganha proficiência em qualquer combinação de 3 perícias ou ferramentas à sua escolha.',
    extraSkillCount: 3,
  },
  {
    id: 'tough',
    name: 'Robusto',
    englishName: 'Tough',
    category: 'origin',
    minLevel: 1,
    summary:
      'Seu máximo de Pontos de Vida aumenta em 2 × seu nível atual e aumenta em +2 adicionais sempre que você sobe de nível.',
    mechanicalNote: '+2 PV máximos por nível (calculado automaticamente).',
    hpPerLevelBonus: 2,
  },
  {
    id: 'healer',
    name: 'Curandeiro',
    englishName: 'Healer',
    category: 'origin',
    minLevel: 1,
    summary:
      'Use um Kit de Curandeiro para restaurar PV gastando Dados de Vida de um aliado e rerrole resultados 1 em dados de cura.',
  },
  {
    id: 'lucky',
    name: 'Sortudo',
    englishName: 'Lucky',
    category: 'origin',
    minLevel: 1,
    summary:
      'Você recebe Pontos de Sorte iguais ao seu Bônus de Proficiência para ganhar Vantagem em testes d20 ou impor Desvantagem a ataques contra você.',
  },
  {
    id: 'musician',
    name: 'Músico',
    englishName: 'Musician',
    category: 'origin',
    minLevel: 1,
    summary:
      'Proficiência em 3 instrumentos musicais e concede Inspiração Heroica a aliados após Descanso Curto ou Longo.',
  },
  {
    id: 'tavern_brawler',
    name: 'Briguento de Taverna',
    englishName: 'Tavern Brawler',
    category: 'origin',
    minLevel: 1,
    summary:
      'Seus ataques desarmados causam 1d4 + FOR, permitem rerrolar 1 no dano, empurrar 1,5 m e conferem proficiência com armas improvisadas.',
  },

  // Estilos de Luta (Fighting Styles - SRD 5.2.1)
  {
    id: 'fighting_style_archery',
    name: 'Estilo de Luta: Arquearia',
    englishName: 'Archery',
    category: 'fighting_style',
    minLevel: 1,
    prerequisite: 'Recurso Estilo de Luta',
    summary: 'Você ganha +2 de bônus nas jogadas de ataque feitas com armas à distância.',
    mechanicalNote: '+2 ataque com armas à distância (calculado automaticamente).',
    rangedAttackBonus: 2,
  },
  {
    id: 'fighting_style_defense',
    name: 'Estilo de Luta: Defesa',
    englishName: 'Defense',
    category: 'fighting_style',
    minLevel: 1,
    prerequisite: 'Recurso Estilo de Luta',
    summary: 'Enquanto estiver vestindo armadura leve, média ou pesada, você ganha +1 de bônus na Classe de Armadura.',
    mechanicalNote: '+1 CA com armadura equipada (calculado automaticamente).',
    acBonusWithArmor: 1,
  },
  {
    id: 'fighting_style_dueling',
    name: 'Estilo de Luta: Duelismo',
    englishName: 'Dueling',
    category: 'fighting_style',
    minLevel: 1,
    prerequisite: 'Recurso Estilo de Luta',
    summary: 'Ao empunhar uma arma corpo a corpo em uma mão e nenhuma outra arma, você ganha +2 nas jogadas de dano com essa arma.',
    mechanicalNote: '+2 dano com arma corpo a corpo de uma mão (calculado automaticamente).',
    duelingDamageBonus: 2,
  },
  {
    id: 'fighting_style_great_weapon',
    name: 'Estilo de Luta: Combate com Armas Grandes',
    englishName: 'Great Weapon Fighting',
    category: 'fighting_style',
    minLevel: 1,
    prerequisite: 'Recurso Estilo de Luta',
    summary: 'Ao rolar 1 ou 2 em um dado de dano de uma arma Duas Mãos ou Versátil empunhada com duas mãos, trate o resultado como 3.',
  },
  {
    id: 'fighting_style_two_weapon',
    name: 'Estilo de Luta: Combate com Duas Armas',
    englishName: 'Two-Weapon Fighting',
    category: 'fighting_style',
    minLevel: 1,
    prerequisite: 'Recurso Estilo de Luta',
    summary: 'Ao realizar o ataque adicional da propriedade Leve, você pode somar seu modificador de atributo ao dano do segundo ataque.',
  },

  // Talentos Gerais (Nível 4+)
  {
    id: 'ability_score_improvement',
    name: 'Melhoria de Atributo',
    englishName: 'Ability Score Improvement',
    category: 'general',
    minLevel: 4,
    summary: 'Aumente um atributo em +2 ou dois atributos diferentes em +1 (até o máximo de 20).',
  },
  {
    id: 'grappler',
    name: 'Agarrador',
    englishName: 'Grappler',
    category: 'general',
    minLevel: 4,
    prerequisite: 'FOR ou DES 13+',
    summary:
      '+1 em FOR ou DES; ao acertar Ataque Desarmado pode causar dano e Agarrar no mesmo golpe; Vantagem em ataques contra criatura Agarrada por você.',
  },

  // Dádivas Épicas (Nível 19+ · SRD 5.2.1)
  {
    id: 'boon_of_combat_prowess',
    name: 'Dádiva da Proeza em Combate',
    englishName: 'Boon of Combat Prowess',
    category: 'epic_boon',
    minLevel: 19,
    prerequisite: 'Nível 19+',
    summary: '+1 em um atributo (máx. 30). Uma vez por turno, ao errar uma jogada de ataque, você pode decidir acertá-la.',
  },
  {
    id: 'boon_of_dimensional_travel',
    name: 'Dádiva da Viagem Dimensional',
    englishName: 'Boon of Dimensional Travel',
    category: 'epic_boon',
    minLevel: 19,
    prerequisite: 'Nível 19+',
    summary: '+1 em um atributo (máx. 30). Imediatamente após usar a ação Atacar ou Conjurar, você pode se teletransportar até 9 metros.',
  },
  {
    id: 'boon_of_fate',
    name: 'Dádiva do Destino',
    englishName: 'Boon of Fate',
    category: 'epic_boon',
    minLevel: 19,
    prerequisite: 'Nível 19+',
    summary: '+1 em um atributo (máx. 30). Pode adicionar ou subtrair 2d4 de um teste d20 a até 18 metros (recarrega ao rolar Iniciativa ou descanso).',
  },
  {
    id: 'boon_of_irresistible_offense',
    name: 'Dádiva da Ofensiva Irresistível',
    englishName: 'Boon of Irresistible Offense',
    category: 'epic_boon',
    minLevel: 19,
    prerequisite: 'Nível 19+',
    summary: '+1 em FOR ou DES (máx. 30). Seus ataques ignoram Resistência a dano contundente, cortante e perfurante e causam dano extra em 20 natural.',
  },
  {
    id: 'boon_of_spell_recall',
    name: 'Dádiva da Recuperação Arcana',
    englishName: 'Boon of Spell Recall',
    category: 'epic_boon',
    minLevel: 19,
    prerequisite: 'Nível 19+, Conjuração',
    summary: '+1 em INT, SAB ou CAR (máx. 30). Ao conjurar magia de 1º a 4º círculo, role 1d4: se o resultado igualar o círculo, não gasta o espaço.',
  },
  {
    id: 'boon_of_the_night_spirit',
    name: 'Dádiva do Espírito Noturno',
    englishName: 'Boon of the Night Spirit',
    category: 'epic_boon',
    minLevel: 19,
    prerequisite: 'Nível 19+',
    summary: '+1 em um atributo (máx. 30). Na penumbra ou escuridão, pode ficar Invisível como Ação Bônus e ganha resistência a todos os danos exceto psíquico e radiante.',
  },
  {
    id: 'boon_of_truesight',
    name: 'Dádiva da Visão Verdadeira',
    englishName: 'Boon of Truesight',
    category: 'epic_boon',
    minLevel: 19,
    prerequisite: 'Nível 19+',
    summary: '+1 em um atributo (máx. 30). Você ganha Visão Verdadeira com alcance de 18 metros.',
  },
];

export const SRD_FEATS_MAP: Record<string, FeatDefinition> = Object.fromEntries(
  SRD_FEATS.map((f) => [f.id, f])
);

export function getFeatById(id: string): FeatDefinition | undefined {
  return SRD_FEATS_MAP[id];
}
