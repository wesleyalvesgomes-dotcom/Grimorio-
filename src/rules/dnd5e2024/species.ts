/**
 * 9 Espécies oficiais do SRD 5.2.1 (D&D 2024).
 *
 * Regra oficial de 2024: Espécies NÃO concedem bônus fixos de atributos
 * (os aumentos de atributos vêm exclusivamente do Antecedente).
 * Aasimar não faz parte do SRD 5.2.1 e não é incluído.
 */

import type { SpeciesDefinition, SpeciesId } from './types';

export const SRD_SPECIES: SpeciesDefinition[] = [
  {
    id: 'dwarf',
    name: 'Anão',
    englishName: 'Dwarf',
    description:
      'Forjados na resiliência das montanhas e forjas ancestrais, anões combinam resistência lendária contra venenos com vitalidade acima da média.',
    creatureType: 'Humanoide',
    sizeOptions: ['Médio'],
    defaultSize: 'Médio',
    speedFt: 30,
    darkvisionFt: 120,
    resistances: ['Veneno'],
    hpBonusPerLevel: 1,
    traits: [
      {
        name: 'Visão no Escuro (36 m)',
        summary: 'Enxerga na penumbra como luz plena e na escuridão como penumbra até 36 metros (120 pés).',
      },
      {
        name: 'Resiliência Anã',
        summary: 'Resistência a dano de Veneno e Vantagem em salvaguardas para evitar ou encerrar a condição Envenenado.',
      },
      {
        name: 'Tenacidade Anã',
        summary: 'Seu máximo de Pontos de Vida aumenta em 1 e aumenta em +1 adicional sempre que você sobe de nível.',
      },
      {
        name: 'Sentido Sísmico (Pedra)',
        summary: 'Ação Bônus: ganha Sentido Sísmico de 18 m por 10 minutos enquanto toca superfícies de pedra (usos = Bônus de Proficiência por Descanso Longo).',
      },
    ],
  },
  {
    id: 'dragonborn',
    name: 'Draconato',
    englishName: 'Dragonborn',
    description:
      'Descendentes de linhagens dracônicas, possuem escamas resistentes, arma de sopro elemental e a capacidade de manifestar asas espectrais.',
    creatureType: 'Humanoide',
    sizeOptions: ['Médio'],
    defaultSize: 'Médio',
    speedFt: 30,
    darkvisionFt: 60,
    resistances: [],
    suboptionLabel: 'Ancestralidade Dracônica',
    suboptions: [
      { id: 'red', name: 'Dragão Vermelho (Fogo)', summary: 'Resistência a Fogo e Sopro de Fogo.', damageResistance: 'Fogo' },
      { id: 'gold', name: 'Dragão Dourado (Fogo)', summary: 'Resistência a Fogo e Sopro de Fogo.', damageResistance: 'Fogo' },
      { id: 'blue', name: 'Dragão Azul (Elétrico)', summary: 'Resistência a Elétrico e Sopro Elétrico.', damageResistance: 'Elétrico' },
      { id: 'bronze', name: 'Dragão de Bronze (Elétrico)', summary: 'Resistência a Elétrico e Sopro Elétrico.', damageResistance: 'Elétrico' },
      { id: 'white', name: 'Dragão Branco (Frio)', summary: 'Resistência a Frio e Sopro de Frio.', damageResistance: 'Frio' },
      { id: 'silver', name: 'Dragão Prateado (Frio)', summary: 'Resistência a Frio e Sopro de Frio.', damageResistance: 'Frio' },
      { id: 'black', name: 'Dragão Negro (Ácido)', summary: 'Resistência a Ácido e Sopro Ácido.', damageResistance: 'Ácido' },
      { id: 'copper', name: 'Dragão de Cobre (Ácido)', summary: 'Resistência a Ácido e Sopro Ácido.', damageResistance: 'Ácido' },
      { id: 'green', name: 'Dragão Verde (Veneno)', summary: 'Resistência a Veneno e Sopro Venenoso.', damageResistance: 'Veneno' },
      { id: 'brass', name: 'Dragão de Latão (Fogo)', summary: 'Resistência a Fogo e Sopro de Fogo.', damageResistance: 'Fogo' },
    ],
    traits: [
      {
        name: 'Ancestralidade Dracônica',
        summary: 'Define o tipo de dano da sua Resistência a Dano e da sua Arma de Sopro.',
      },
      {
        name: 'Arma de Sopro',
        summary: 'Substitui um ataque para exalar energia elemental (cone 4,5 m ou linha 9 m). Dano 1d10 (escala em níveis 5, 11 e 17), CD 8 + CON + Proficiência.',
      },
      {
        name: 'Resistência a Dano',
        summary: 'Resistência ao tipo de dano associado à sua Ancestralidade Dracônica.',
      },
      {
        name: 'Visão no Escuro (18 m)',
        summary: 'Enxerga na escuridão até 18 metros (60 pés).',
      },
      {
        name: 'Voo Dracônico',
        minLevel: 5,
        summary: 'No nível 5+, Ação Bônus: manifesta asas espectrais por 10 minutos com deslocamento de voo igual ao seu deslocamento (1×/Descanso Longo).',
      },
    ],
  },
  {
    id: 'elf',
    name: 'Elfo',
    englishName: 'Elf',
    description:
      'Seres longevos de linhagem feérica, dotados de sentidos aguçados, transe meditativo e magia inata herdada de sua estirpe élfica.',
    creatureType: 'Humanoide',
    sizeOptions: ['Médio'],
    defaultSize: 'Médio',
    speedFt: 30,
    darkvisionFt: 60,
    resistances: [],
    suboptionLabel: 'Linhagem Élfica',
    suboptions: [
      {
        id: 'high_elf',
        name: 'Alto Elfo',
        summary: 'Truque Prestidigitação (trocável após Descanso Longo), Detectar Magia (nível 3) e Passo Nebuloso (nível 5).',
        innateSpellIds: ['prestidigitation', 'detect_magic', 'misty_step'],
      },
      {
        id: 'wood_elf',
        name: 'Elfo da Floresta',
        summary: 'Deslocamento aumenta para 10,5 m (35 pés), Truque Arte Druídica, Passos Largos (nível 3) e Passos Sem Pegadas (nível 5).',
        speedBonusFt: 5,
        innateSpellIds: ['druidcraft', 'longstrider'],
      },
      {
        id: 'drow',
        name: 'Drow',
        summary: 'Visão no Escuro ampliada para 36 m (120 pés), Truque Globos de Luz, Fogo das Fadas (nível 3) e Escuridão (nível 5).',
        darkvisionFt: 120,
        innateSpellIds: ['dancing_lights', 'faerie_fire', 'darkness'],
      },
    ],
    traits: [
      {
        name: 'Ancestralidade Feérica',
        summary: 'Vantagem em salvaguardas para evitar ou encerrar a condição Enfeitiçado.',
      },
      {
        name: 'Sentidos Aguçados',
        summary: 'Proficiência em uma perícia à escolha entre Intuição, Percepção ou Sobrevivência.',
      },
      {
        name: 'Transe',
        summary: 'Magia não pode colocá-lo para dormir; completa um Descanso Longo em 4 horas de meditação consciente.',
      },
      {
        name: 'Visão no Escuro',
        summary: 'Enxerga na escuridão até 18 metros (ou 36 metros para linhagem Drow).',
      },
    ],
  },
  {
    id: 'gnome',
    name: 'Gnomo',
    englishName: 'Gnome',
    description:
      'Inventivos e astutos, gnomos possuem mente extraordinariamente resistente à magia e afinidade natural com ilusões ou engenhocas.',
    creatureType: 'Humanoide',
    sizeOptions: ['Pequeno'],
    defaultSize: 'Pequeno',
    speedFt: 30,
    darkvisionFt: 60,
    resistances: [],
    suboptionLabel: 'Linhagem Gnômica',
    suboptions: [
      {
        id: 'forest_gnome',
        name: 'Gnomo da Floresta',
        summary: 'Truque Ilusão Menor e Falar com Animais preparado (pode conjurar sem gastar espaço vezes = Proficiência).',
        innateSpellIds: ['minor_illusion', 'speak_with_animals'],
      },
      {
        id: 'rock_gnome',
        name: 'Gnomo das Rochas',
        summary: 'Truques Consertar e Prestidigitação, podendo criar pequenos dispositivos mecânicos temporários.',
        innateSpellIds: ['mending', 'prestidigitation'],
      },
    ],
    traits: [
      {
        name: 'Astúcia Gnômica',
        summary: 'Vantagem em todas as salvaguardas de Inteligência, Sabedoria e Carisma.',
      },
      {
        name: 'Visão no Escuro (18 m)',
        summary: 'Enxerga na escuridão até 18 metros (60 pés).',
      },
    ],
  },
  {
    id: 'goliath',
    name: 'Golias',
    englishName: 'Goliath',
    description:
      'Imponentes descendentes de gigantes, combinam vigor físico descomunal, passo acelerado e dons elementais herdados de sua ancestralidade.',
    creatureType: 'Humanoide',
    sizeOptions: ['Médio'],
    defaultSize: 'Médio',
    speedFt: 35,
    darkvisionFt: 0,
    resistances: [],
    doubleCarryingCapacity: true,
    suboptionLabel: 'Ancestralidade Gigante',
    suboptions: [
      { id: 'cloud', name: 'Salto das Nuvens (Gigante das Nuvens)', summary: 'Ação Bônus: teletransporta-se até 9 m para espaço desocupado visível.' },
      { id: 'fire', name: 'Queimadura de Fogo (Gigante do Fogo)', summary: 'Ao acertar um ataque, causa +1d10 de dano de Fogo extra.' },
      { id: 'frost', name: 'Frio Gélido (Gigante do Gelo)', summary: 'Ao acertar um ataque, causa +1d6 de dano de Frio e reduz o deslocamento do alvo em 3 m.' },
      { id: 'hill', name: 'Tombo da Colina (Gigante da Colina)', summary: 'Ao acertar criatura Grande ou menor, pode deixá-la Caída.' },
      { id: 'stone', name: 'Resistência da Pedra (Gigante de Pedra)', summary: 'Reação ao sofrer dano: reduz o dano em 1d12 + modificador de CON.' },
      { id: 'storm', name: 'Trovão da Tempestade (Gigante da Tempestade)', summary: 'Reação ao sofrer dano a até 18 m: causa 1d8 de dano Trovejante ao atacante.' },
    ],
    traits: [
      {
        name: 'Ancestralidade Gigante',
        summary: 'Usa o dom da sua linhagem gigante um número de vezes igual ao seu Bônus de Proficiência por Descanso Longo.',
      },
      {
        name: 'Forma Grande',
        minLevel: 5,
        summary: 'No nível 5+, Ação Bônus: torna-se Grande por 10 minutos, ganhando Vantagem em testes de Força e +3 m de deslocamento (1×/Descanso Longo).',
      },
      {
        name: 'Constituição Poderosa',
        summary: 'Vantagem para encerrar a condição Agarrado e conta como um tamanho maior para capacidade de carga (2×).',
      },
    ],
  },
  {
    id: 'halfling',
    name: 'Halfling',
    englishName: 'Halfling',
    description:
      'Ágeis, corajosos e abençoados por sorte notável, halflings esgueiram-se entre criaturas maiores e superam o medo com facilidade.',
    creatureType: 'Humanoide',
    sizeOptions: ['Pequeno'],
    defaultSize: 'Pequeno',
    speedFt: 30,
    darkvisionFt: 0,
    resistances: [],
    traits: [
      {
        name: 'Bravura',
        summary: 'Vantagem em salvaguardas para evitar ou encerrar a condição Amedrontado.',
      },
      {
        name: 'Agilidade Halfling',
        summary: 'Pode se mover através do espaço de qualquer criatura de tamanho maior que o seu.',
      },
      {
        name: 'Sortudo',
        summary: 'Ao rolar 1 natural em um d20 de ataque, teste de atributo ou salvaguarda, pode rolar novamente o dado.',
      },
      {
        name: 'Furtividade Natural',
        summary: 'Pode executar a ação Esconder-se mesmo obscurecido apenas por uma criatura ao menos um tamanho maior.',
      },
    ],
  },
  {
    id: 'human',
    name: 'Humano',
    englishName: 'Human',
    description:
      'Adaptáveis e determinados, humanos destacam-se por sua versatilidade, ganhando perícia adicional, Inspiração Heroica e um Talento de Origem extra.',
    creatureType: 'Humanoide',
    sizeOptions: ['Médio', 'Pequeno'],
    defaultSize: 'Médio',
    speedFt: 30,
    darkvisionFt: 0,
    resistances: [],
    extraOriginFeat: true,
    extraSkillProficiency: true,
    traits: [
      {
        name: 'Cheio de Recursos',
        summary: 'Ganha Inspiração Heroica sempre que termina um Descanso Longo.',
      },
      {
        name: 'Habilidoso',
        summary: 'Ganha proficiência em uma perícia adicional à sua escolha.',
      },
      {
        name: 'Versátil',
        summary: 'Ganha um Talento de Origem adicional de sua escolha no 1º nível.',
      },
    ],
  },
  {
    id: 'orc',
    name: 'Orc',
    englishName: 'Orc',
    description:
      'Guerreiros incansáveis dotados de resistência feroz, explosões de adrenalina e visão apurada nas trevas mais profundas.',
    creatureType: 'Humanoide',
    sizeOptions: ['Médio'],
    defaultSize: 'Médio',
    speedFt: 30,
    darkvisionFt: 120,
    resistances: [],
    traits: [
      {
        name: 'Descarga de Adrenalina',
        summary: 'Ação Bônus: usa a ação Disparada e ganha Pontos de Vida Temporários iguais ao seu Bônus de Proficiência (usos = Proficiência por Descanso Curto/Longo).',
      },
      {
        name: 'Visão no Escuro (36 m)',
        summary: 'Enxerga na escuridão até 36 metros (120 pés).',
      },
      {
        name: 'Resistência Implacável',
        summary: 'Ao cair para 0 PV sem morrer instantaneamente, pode ficar com 1 PV (1× por Descanso Longo).',
      },
    ],
  },
  {
    id: 'tiefling',
    name: 'Tiefling',
    englishName: 'Tiefling',
    description:
      'Marcados por planos inferiores em sua linhagem, tieflings carregam resistência elemental e magias inatas ligadas ao seu legado infernal, abissal ou ctônico.',
    creatureType: 'Humanoide',
    sizeOptions: ['Médio', 'Pequeno'],
    defaultSize: 'Médio',
    speedFt: 30,
    darkvisionFt: 60,
    resistances: [],
    suboptionLabel: 'Legado Fiêndico',
    suboptions: [
      {
        id: 'abyssal',
        name: 'Legado Abissal (Veneno)',
        summary: 'Resistência a Veneno; Rajada de Veneno, Raio Adoecente (nível 3) e Imobilizar Pessoa (nível 5).',
        damageResistance: 'Veneno',
        innateSpellIds: ['poison_spray', 'hold_person'],
      },
      {
        id: 'chthonic',
        name: 'Legado Ctônico (Necrótico)',
        summary: 'Resistência a Necrótico; Toque Arrepiante, Vitalidade Falsa (nível 3) e Raio de Enfraquecimento (nível 5).',
        damageResistance: 'Necrótico',
        innateSpellIds: ['chill_touch', 'false_life'],
      },
      {
        id: 'infernal',
        name: 'Legado Infernal (Fogo)',
        summary: 'Resistência a Fogo; Raio de Fogo, Repreensão Infernal (nível 3) e Escuridão (nível 5).',
        damageResistance: 'Fogo',
        innateSpellIds: ['fire_bolt', 'hellish_rebuke', 'darkness'],
      },
    ],
    traits: [
      {
        name: 'Visão no Escuro (18 m)',
        summary: 'Enxerga na escuridão até 18 metros (60 pés).',
      },
      {
        name: 'Legado Fiêndico',
        summary: 'Concede resistência a um tipo de dano e magias inatas desbloqueadas nos níveis 1, 3 e 5.',
      },
      {
        name: 'Presença de Outro Mundo',
        summary: 'Você conhece o truque Taumaturgia (conjurado com INT, SAB ou CAR).',
      },
    ],
  },
];

export const SRD_SPECIES_MAP: Record<SpeciesId, SpeciesDefinition> = Object.fromEntries(
  SRD_SPECIES.map((s) => [s.id, s])
) as Record<SpeciesId, SpeciesDefinition>;

export function getSpeciesById(id: SpeciesId): SpeciesDefinition {
  return SRD_SPECIES_MAP[id] ?? SRD_SPECIES_MAP.human;
}
