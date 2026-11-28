/**
 * 4 Antecedentes oficiais do SRD 5.2.1 (D&D 2024).
 *
 * Regras oficiais de 2024:
 * - Cada antecedente lista 3 atributos elegíveis para receber (+2/+1) ou (+1/+1/+1).
 * - Concede 1 Talento de Origem fixo, 2 perícias, 1 ferramenta e equipamento inicial.
 */

import type { BackgroundDefinition, BackgroundId } from './types';

export const SRD_BACKGROUNDS: BackgroundDefinition[] = [
  {
    id: 'acolyte',
    name: 'Acólito',
    englishName: 'Acolyte',
    description:
      'Você dedicou sua juventude ao serviço de um templo, estudando ritos sagrados, textos antigos e a condução espiritual dos fiéis.',
    allowedAbilities: ['int', 'wis', 'cha'],
    originFeatId: 'magic_initiate_cleric',
    skillProficiencies: ['insight', 'religion'],
    toolProficiency: 'Suprimentos de Caligrafia',
    startingEquipmentIds: ['calligraphers_supplies', 'holy_symbol', 'priests_pack'],
    startingGoldGp: 8,
  },
  {
    id: 'criminal',
    name: 'Criminoso',
    englishName: 'Criminal',
    description:
      'Você sobreviveu nas sombras das cidades, dominando arrombamento, furtividade e reflexos rápidos para escapar de perigos inesperados.',
    allowedAbilities: ['dex', 'con', 'int'],
    originFeatId: 'alert',
    skillProficiencies: ['sleight_of_hand', 'stealth'],
    toolProficiency: 'Ferramentas de Ladrão',
    startingEquipmentIds: ['dagger', 'dagger', 'thieves_tools', 'burglars_pack'],
    startingGoldGp: 16,
  },
  {
    id: 'sage',
    name: 'Sábio',
    englishName: 'Sage',
    description:
      'Você passou anos pesquisando grimórios, arquivos históricos e tratados arcanos em bibliotecas, mosteiros ou academias.',
    allowedAbilities: ['con', 'int', 'wis'],
    originFeatId: 'magic_initiate_wizard',
    skillProficiencies: ['arcana', 'history'],
    toolProficiency: 'Suprimentos de Caligrafia',
    startingEquipmentIds: ['quarterstaff', 'calligraphers_supplies', 'scholars_pack'],
    startingGoldGp: 8,
  },
  {
    id: 'soldier',
    name: 'Soldado',
    englishName: 'Soldier',
    description:
      'Treinado na disciplina marcial de guarnições ou exércitos em campanha, você conhece táticas de combate, vigor físico e pressão de batalha.',
    allowedAbilities: ['str', 'dex', 'con'],
    originFeatId: 'savage_attacker',
    skillProficiencies: ['athletics', 'intimidation'],
    toolProficiency: 'Kit de Jogos',
    startingEquipmentIds: ['spear', 'shortbow', 'gaming_set', 'healers_kit'],
    startingGoldGp: 14,
  },
];

export const SRD_BACKGROUNDS_MAP: Record<BackgroundId, BackgroundDefinition> = Object.fromEntries(
  SRD_BACKGROUNDS.map((b) => [b.id, b])
) as Record<BackgroundId, BackgroundDefinition>;

export function getBackgroundById(id: BackgroundId): BackgroundDefinition {
  return SRD_BACKGROUNDS_MAP[id] ?? SRD_BACKGROUNDS_MAP.soldier;
}
