/**
 * Catálogo estático canônico da Biblioteca do Grimório (direção Mark of the Deep).
 *
 * Compartilhado entre o servidor local (Express/SQLite) e o backend Cloudflare Worker (D1),
 * mantendo todas as imagens reais já geradas por IA como arquivos estáticos organizados em:
 *   /public/library-assets/{maps,characters,monsters,dragons,bosses,npcs,props}/
 */

import type { GrimoireAssetCategory, GrimoireAssetStatus } from './types';

export const STATIC_ASSET_FOLDERS = [
  'maps',
  'characters',
  'monsters',
  'dragons',
  'bosses',
  'npcs',
  'props',
] as const;

export type StaticAssetFolder = (typeof STATIC_ASSET_FOLDERS)[number];

export function categoryToStaticFolder(category: GrimoireAssetCategory): StaticAssetFolder {
  switch (category) {
    case 'map':
      return 'maps';
    case 'character':
      return 'characters';
    case 'monster':
      return 'monsters';
    case 'dragon':
      return 'dragons';
    case 'boss':
      return 'bosses';
    case 'npc':
      return 'npcs';
    case 'prop':
      return 'props';
  }
}

export const PROTECTED_CORE_ASSET_IDS = new Set<string>([
  'map-fortaleza-perdida',
  'map-cripta-abissal',
  'map-floresta-ancestral',
  'map-covil-dragao',
  'char-valkiria-runica',
  'mon-golem-obsidiana',
  'mon-orc-berserker',
  'mon-aranha-abissal',
  'dragon-ignis-abissal',
  'dragon-carmesim-cinzas',
  'dragon-aetherion-arcano',
  'boss-lord-malakor',
  'prop-altar-arcano',
]);

export interface StaticLibrarySeedItem {
  id: string;
  name: string;
  category: GrimoireAssetCategory;
  description: string;
  promptDetail: string;
  status: GrimoireAssetStatus;
  generatedByAi: number;
  aiModel: string | null;
  fileUrl: string | null;
  aspectRatio: string;
  width: number | null;
  height: number | null;
  recommendedSizeCells: number;
  nativeFacing: 1 | -1;
  transparentBackground: number;
}

export const GRIMOIRE_STATIC_LIBRARY_SEEDS: StaticLibrarySeedItem[] = [
  /* ================= ATIVOS ESTÁTICOS CONCLUÍDOS (13 ARQUIVOS REAIS) ================= */
  // --- MAPAS CONCLUÍDOS (4 / 10) ---
  {
    id: 'map-fortaleza-perdida',
    name: 'Masmorra: A Fortaleza Perdida',
    category: 'map',
    description:
      'Salão isométrico de masmorra subterrânea com canal turquesa, tochas flamejantes e círculo rúnico violeta.',
    promptDetail:
      'Isometric dark fantasy stone fortress dungeon chamber with glowing turquoise underground canal, arched stone bridge, crimson tattered banners, flickering amber wall torches, wooden supply crates, and glowing purple arcane ritual circle.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/maps/map-fortaleza-perdida.jpg',
    aspectRatio: '16:9',
    width: 1376,
    height: 768,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },
  {
    id: 'map-cripta-abissal',
    name: 'Ruínas: Cripta Abissal de Valdren',
    category: 'map',
    description:
      'Ruínas abissais inundadas com pontes de pedra esculpida, estandartes carmesim, braseiros acesos e sigilo arcano.',
    promptDetail:
      'Isometric sunken abyssal stone crypt ruins battlemap with glowing turquoise water canals, ancient stone bridges, carved gothic arches, crimson banners, blazing torch braziers, scattered chests, and glowing violet runic floor sigil.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/maps/map-cripta-abissal.jpg',
    aspectRatio: '16:9',
    width: 1376,
    height: 768,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },
  {
    id: 'map-floresta-ancestral',
    name: 'Floresta: Clareira Ancestral',
    category: 'map',
    description:
      'Clareira encantada isométrica com riacho turquesa bioluminescente, ponte de madeira, arcos rúnicos e lanternas quentes.',
    promptDetail:
      'Isometric enchanted forest clearing battlemap with deep teal woodland canopy, mossy stone runic archway, glowing turquoise forest stream, weathered wooden bridge, warm amber lanterns, and glowing purple mushrooms.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/maps/map-floresta-ancestral.jpg',
    aspectRatio: '16:9',
    width: 1376,
    height: 768,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },
  {
    id: 'map-covil-dragao',
    name: 'Covil de Dragão: Forja Vulcânica',
    category: 'map',
    description:
      'Câmara colossal de obsidiana cercada por fissuras de lava dourada, cristais turquesa, pilares dracônicos e tesouros.',
    promptDetail:
      'Isometric colossal volcanic dragon lair cavern battlemap with flat obsidian battle floor, glowing amber lava fissures, turquoise crystal veins, carved dragon pillars, gold treasure hoards in alcoves, and stone bridge entrance.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/maps/map-covil-dragao.jpg',
    aspectRatio: '16:9',
    width: 1376,
    height: 768,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },

  // --- MONSTROS CONCLUÍDOS (3 / 15) ---
  {
    id: 'mon-golem-obsidiana',
    name: 'Golem de Obsidiana Rúnica',
    category: 'monster',
    description:
      'Criatura mágica colosso de pedra vulcânica esculpida com núcleo de cristal violeta e fendas energéticas ciano.',
    promptDetail:
      'Massive Runic Obsidian Golem monster carved from dark volcanic stone with glowing purple arcane core in its chest, turquoise runic cracks along heavy stone fists and broad shoulders.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/monsters/mon-golem-obsidiana.png',
    aspectRatio: '1:1',
    width: 512,
    height: 471,
    recommendedSizeCells: 2,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-orc-berserker',
    name: 'Orc Berserker de Guerra',
    category: 'monster',
    description:
      'Guerreiro orc feroz com pinturas de guerra carmesim, ombreiras com espinhos de ferro e ouro e machado de duas mãos.',
    promptDetail:
      'Fierce Orc Berserker warrior with dark teal skin, glowing crimson warpaint, ragged crimson fur pauldrons, spiked dark iron and burnished gold armor plates, gripping a massive notched two-handed battleaxe.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/monsters/mon-orc-berserker.png',
    aspectRatio: '1:1',
    width: 353,
    height: 540,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-aranha-abissal',
    name: 'Aranha Gigante Abissal',
    category: 'monster',
    description:
      'Aracnídeo monstruoso de carapaça teal e dourada, espinhos de cristal roxo, olhos brilhantes e veneno turquesa.',
    promptDetail:
      'Giant Abyssal Spider monster with sculpted dark obsidian and deep teal armored chitin carapace, burnished gold trim, glowing royal purple crystal spines and eyes, dripping glowing turquoise venom from mandibles.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/monsters/mon-aranha-abissal.png',
    aspectRatio: '1:1',
    width: 540,
    height: 399,
    recommendedSizeCells: 2,
    nativeFacing: 1,
    transparentBackground: 1,
  },

  // --- DRAGÕES DISTINTOS CONCLUÍDOS (3 / 5) ---
  {
    id: 'dragon-ignis-abissal',
    name: 'Ignis, Dragão das Profundezas',
    category: 'dragon',
    description:
      'Dragão abissal colossal de escamas azul-petróleo e chifres dourados, asas abertas e baforada arcana turquesa.',
    promptDetail:
      'Colossal Abyssal Dragon with deep teal and obsidian armored scales, burnished gold horns and spines, crimson membrane highlights on massive spread wings, glowing turquoise arcane flame radiating from chest and jaws.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/dragons/dragon-ignis-abissal.png',
    aspectRatio: '4:3',
    width: 640,
    height: 488,
    recommendedSizeCells: 3,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'dragon-carmesim-cinzas',
    name: 'Vyrakh, Dragão Escarlate das Cinzas',
    category: 'dragon',
    description:
      'Dragão vulcânico colossal carmesim e obsidiana com asas flamejantes em âmbar e peito rachado de magma dourado.',
    promptDetail:
      'Colossal Crimson Ash Dragon with armored crimson and charred obsidian scales, jagged burnished gold crown horns, unfurled wings blazing with fiery amber glow, molten golden magma fissures across chest and jaws.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/dragons/dragon-carmesim-cinzas.png',
    aspectRatio: '4:3',
    width: 680,
    height: 562,
    recommendedSizeCells: 3,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'dragon-aetherion-arcano',
    name: 'Aetherion, Dragão de Cristal Rúnico',
    category: 'dragon',
    description:
      'Dragão ancestral de escamas violeta real, asas cristalinas translúcidas ciano/ametista e fragmentos rúnicos flutuantes.',
    promptDetail:
      'Colossal Arcane Crystal Dragon with royal purple armored plates, translucent glowing turquoise and amethyst crystalline wings, golden filigree horns, and floating runic crystal shards hovering around its back.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/dragons/dragon-aetherion-arcano.png',
    aspectRatio: '4:3',
    width: 680,
    height: 565,
    recommendedSizeCells: 3,
    nativeFacing: 1,
    transparentBackground: 1,
  },

  // --- HERÓI, CHEFE E OBJETO CONCLUÍDOS ---
  {
    id: 'char-valkiria-runica',
    name: 'Valquíria Rúnica',
    category: 'character',
    description:
      'Guerreira de elite com armadura teal e dourada, capa carmesim esvoaçante e alabarda energizada por runas turquesa.',
    promptDetail:
      'Heroic Runic Valkyrie warrior woman with silver braided hair, stylized dark teal and burnished gold plate armor, flowing crimson cloak, wielding a glowing turquoise runic halberd in battle stance.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/characters/char-valkiria-runica.png',
    aspectRatio: '1:1',
    width: 463,
    height: 512,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'boss-lord-malakor',
    name: 'Lorde Malakor, o Carcereiro Sombrio',
    category: 'boss',
    description:
      'Chefe exclusivo de masmorra com elmo coroado, montante rúnica roxa e correntes com lanternas de almas ciano.',
    promptDetail:
      'Unique dark fantasy dungeon boss Lord Malakor wearing ornate black-gold horned crown armor with glowing violet eyes, tattered royal purple cape, massive purple runic greatsword, and glowing turquoise soul-lantern chains.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/bosses/boss-lord-malakor.png',
    aspectRatio: '1:1',
    width: 560,
    height: 541,
    recommendedSizeCells: 2,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'prop-altar-arcano',
    name: 'Altar de Cristais Arcanos',
    category: 'prop',
    description:
      'Objeto de cenário isométrico em pedra esculpida com runas douradas, cristais roxos/ciano e braseiros flamejantes.',
    promptDetail:
      'Isometric fantasy dungeon ritual stone altar dais with engraved golden runes, towering glowing purple and turquoise crystal cluster at center, and twin burning golden fire braziers.',
    status: 'completed',
    generatedByAi: 1,
    aiModel: 'gemini-3.1-flash-lite-image',
    fileUrl: '/library-assets/props/prop-altar-arcano.png',
    aspectRatio: '4:3',
    width: 512,
    height: 370,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },

  /* ================= FILA PENDENTE — PRIMEIRO LOTE (AGUARDANDO GERAÇÃO POR IA) ================= */
  // --- 6 MAPAS PENDENTES (completam os 10 mapas) ---
  {
    id: 'map-coliseu-sombrio',
    name: 'Coliseu: Arena dos Campeões',
    category: 'map',
    description:
      'Arena circular de combate com arquibancadas de pedra antiga, grades de ferro, estandartes carmesim e braseiros acesos.',
    promptDetail:
      'Isometric dark fantasy stone gladiator coliseum arena with sandy stone floor, iron portcullis gates, tiered stone arches, crimson banners, blazing golden braziers, and carved runic center medallion.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '16:9',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },
  {
    id: 'map-caverna-cristais',
    name: 'Caverna: Gruta dos Cristais Abissais',
    category: 'map',
    description:
      'Caverna subterrânea de estalactites com rios subterrâneos turquesa, pontes de pedra e aglomerados de cristais violeta.',
    promptDetail:
      'Isometric dark fantasy underground crystal cavern with flat stone combat ledges, glowing turquoise subterranean river, towering glowing purple crystal clusters, wooden mining bridges, and warm torch sconces.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '16:9',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },
  {
    id: 'map-castelo-salao',
    name: 'Castelo: Salão do Trono Rúnico',
    category: 'map',
    description:
      'Grande salão gótico de castelo com tapete carmesim, pilares de mármore escuro, vitrais turquesa e trono dourado.',
    promptDetail:
      'Isometric dark fantasy castle throne hall battlemap with checkered dark stone floor, royal crimson carpet leading to elevated golden throne dais, tall gothic columns, glowing stained glass windows, and iron chandeliers.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '16:9',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },
  {
    id: 'map-vila-medieval',
    name: 'Vila Medieval: Praça da Taverna',
    category: 'map',
    description:
      'Praça de vila medieval à noite com calçamento de pedra, chafariz central, fachadas de enxaimel e lampiões dourados.',
    promptDetail:
      'Isometric dark fantasy medieval village cobblestone square at twilight with stone fountain, timber-framed tavern and smithy eaves framing the edges, market barrels, glowing warm lanterns, and subtle teal moonlight.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '16:9',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },
  {
    id: 'map-pantano-nevoa',
    name: 'Pântano: Charco da Névoa Turquesa',
    category: 'map',
    description:
      'Pântano sombrio com passarelas de tábuas, raízes retorcidas, águas luminescentes esmeralda e totens de ossos.',
    promptDetail:
      'Isometric dark fantasy haunted swamp marsh battlemap with muddy islands connected by weathered wooden boardwalks, glowing teal-emerald bog water, gnarled dead cypress trees, glowing purple swamp spores, and hanging lanterns.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '16:9',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },
  {
    id: 'map-campo-batalha',
    name: 'Campo de Batalha: Planície de Ferro',
    category: 'map',
    description:
      'Campo de guerra devastado com barricadas de madeira, estandartes rasgados, espadas cravadas e crateras fumegantes.',
    promptDetail:
      'Isometric dark fantasy scarred battlefield clearing with muddy stone road, wooden spiked barricades, shattered siege wagon, crimson and teal tattered war banners, glowing arcane crater fissure, and flickering camp braziers.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '16:9',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 0,
  },

  // --- 12 MONSTROS PENDENTES (completam os 15 monstros) ---
  {
    id: 'mon-goblin-saqueador',
    name: 'Goblin Saqueador',
    category: 'monster',
    description:
      'Goblin ágil com pele verde-petróleo, adaga serrilhada, elmo improvisado e bolsa de moedas roubadas.',
    promptDetail:
      'Agile dark fantasy Goblin Raider with olive-teal skin, pointed ears, tattered crimson scarf, stitched leather armor, wielding a jagged curved dagger and small buckler.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-goblin-xama',
    name: 'Goblin Xamã Arcano',
    category: 'monster',
    description:
      'Goblin conjurador com máscara de crânio, manto carmesim e cajado totêmico com chama turquesa.',
    promptDetail:
      'Dark fantasy Goblin Shaman wearing a horned bone skull mask, ragged crimson cloak, feathers and talismans, wielding a gnarled totem staff blazing with glowing turquoise arcane fire.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-orc-lanceiro',
    name: 'Orc Lanceiro da Horda',
    category: 'monster',
    description:
      'Orc de linha de frente com escudo de ferro com runas e lança longa de ponta larga.',
    promptDetail:
      'Armored Orc Lancer warrior with dark teal skin, burnished bronze shoulder guard, crimson loincloth, wielding a heavy spiked war spear and jagged iron tower shield.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-esqueleto-guerreiro',
    name: 'Esqueleto Guerreiro Rúnico',
    category: 'monster',
    description:
      'Morto-vivo de armadura antiga oxidada com brilho ciano nas órbitas, espada quebrada e escudo rúnico.',
    promptDetail:
      'Undead Skeleton Warrior in corroded teal-bronze plate armor with glowing turquoise eye sockets, tattered purple cape, wielding a notched ancient broadsword and cracked round shield.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-esqueleto-arqueiro',
    name: 'Esqueleto Arqueiro Sombrio',
    category: 'monster',
    description:
      'Arqueiro esquelético encapuzado disparando flechas imbuídas em energia espectral violeta.',
    promptDetail:
      'Undead Skeleton Archer wearing tattered deep purple hood and leather quiver, glowing violet eyes, drawing an ancient recurve bone bow nocked with a glowing purple spectral arrow.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-troll-cavernas',
    name: 'Troll das Cavernas',
    category: 'monster',
    description:
      'Bruto gigante de pele rochosa azulada, presas salientes, musgo nas costas e clava colossal de pedra.',
    promptDetail:
      'Hulking dark fantasy Cave Troll monster with stony blue-teal hide, mossy rocky shoulders, jagged tusks, tattered iron chains around wrists, wielding a massive rune-carved stone club.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 2,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-lobo-atroz',
    name: 'Lobo Atroz das Sombras',
    category: 'monster',
    description:
      'Predador colossal de pelagem negra e cinza com cicatrizes rubras, olhos âmbar e presas afiadas.',
    promptDetail:
      'Massive Dire Wolf predator in snarling leaping stance, bristling charcoal and deep teal-black fur, battle scars, glowing amber eyes, jagged ivory fangs and crimson leather war collar.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-lobo-espectral',
    name: 'Lobo Espectral Turquesa',
    category: 'monster',
    description:
      'Criatura mágica lupina feita de névoa arcana turquesa com runas douradas flutuando sobre o dorso.',
    promptDetail:
      'Ethereal Spectral Arcane Wolf creature formed from swirling glowing turquoise spirit mist and deep indigo shadows, radiant cyan eyes, golden glowing runes hovering along its mane.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-mimico-arcano',
    name: 'Mímico do Baú Rúnico',
    category: 'monster',
    description:
      'Baú de tesouro monstruoso escancarado revelando fileiras de presas, olhos roxos e língua viscosa turquesa.',
    promptDetail:
      'Monstrous dark fantasy Treasure Chest Mimic springing open with burnished gold bands, razor teeth, glowing royal purple eyes peeking from the lid, and glowing turquoise tentacle tongue.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-elemental-mares',
    name: 'Elemental das Marés Abissais',
    category: 'monster',
    description:
      'Entidade mágica de água viva turquesa, corais dourados e redemoinho arcano.',
    promptDetail:
      'Towering Abyssal Water Elemental magical creature sculpted from surging luminous turquoise sea waves, armored with jagged obsidian coral plates and glowing golden runic core.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 2,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-espectro-cripta',
    name: 'Espectro da Cripta',
    category: 'monster',
    description:
      'Aparição flutuante encapuzada em mortalha violeta empunhando foice espectral ciano.',
    promptDetail:
      'Floating Crypt Wraith ghost creature draped in tattered royal purple burial shrouds, hollow hooded cowl with glowing turquoise eyes, wielding a crescent spectral cyan scythe.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'mon-hidra-profundezas',
    name: 'Hidra das Profundezas',
    category: 'monster',
    description:
      'Monstro abissal de três cabeças serpentinas com barbatanas bioluminescentes e escamas verde-petróleo.',
    promptDetail:
      'Three-headed abyssal sea hydra monster with deep teal armored scales, glowing turquoise bioluminescent fins, fierce golden eyes, and purple venomous mist curling around its jaws.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 2,
    nativeFacing: 1,
    transparentBackground: 1,
  },

  // --- 2 DRAGÕES DISTINTOS PENDENTES (completam os 5 dragões) ---
  {
    id: 'dragon-esmeralda-pantano',
    name: 'Venomyr, Dragão Esmeralda do Pântano',
    category: 'dragon',
    description:
      'Dragão venenoso de escamas jade-petróleo, chifres retorcidos em espiral, barbatanas pantanosas e névoa ácida roxa.',
    promptDetail:
      'Colossal Swamp Venom Dragon with dark jade-teal armored scales, spiraled bone horns, ragged webbed wings dripping luminous acid purple-cyan venom mist, fierce amber eyes.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '4:3',
    width: null,
    height: null,
    recommendedSizeCells: 3,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'dragon-necrotico-ossos',
    name: 'Morthos, Dragão Esquelético Necrótico',
    category: 'dragon',
    description:
      'Dragão morto-vivo colossal de ossos antigos, costelas preenchidas por fogo espectral violeta e asas rasgadas de sombras.',
    promptDetail:
      'Colossal Undead Bone Dracolich dragon made of ancient ivory-obsidian ribs and horned skull, glowing royal purple necrotic soulfire blazing inside ribcage and jaws, tattered spectral purple-teal wing membranes.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '4:3',
    width: null,
    height: null,
    recommendedSizeCells: 3,
    nativeFacing: 1,
    transparentBackground: 1,
  },

  // --- OUTROS ITENS DE APOIO (NPCs, HERÓIS, CHEFE, PROPS) ---
  {
    id: 'char-bardo-espectral',
    name: 'Kaelen, Bardo das Runas',
    category: 'character',
    description:
      'Bardo aventureiro com capa bordô, chapéu de aba larga e alaúde encantado com notas de luz turquesa.',
    promptDetail:
      'Stylized fantasy adventurer bard with crimson asymmetrical cloak, dark teal tunic with golden trim, feathered tricorn hat, playing an ornate lute glowing with turquoise arcane musical runes.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'boss-rainha-mares',
    name: 'Vespera, Rainha das Marés Negras',
    category: 'boss',
    description:
      'Soberana abissal com coroa de corais dourados, tridente arcano gigante e manto flutuante de sombras turquesa.',
    promptDetail:
      'Legendary dark fantasy boss Queen Vespera with golden coral crown, ornate deep purple and teal sea-witch armor, towering glowing turquoise arcane trident, and swirling spectral water cloak.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 2,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'npc-mercador-reliquias',
    name: 'Vorn, Mercador de Relíquias',
    category: 'npc',
    description:
      'Mercador misterioso com mochila abarrotada de pergaminhos, poções brilhantes e lampião dourado.',
    promptDetail:
      'Charismatic fantasy relic merchant NPC wearing layered teal traveler coat, crimson scarf, overflowing leather backpack with glowing cyan potions and rolled scrolls, holding a warm golden lantern.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
  {
    id: 'prop-bau-tesouro-runico',
    name: 'Baú do Tesouro Rúnico',
    category: 'prop',
    description:
      'Baú reforçado em ferro escuro e ouro transbordando moedas, gemas violeta e luz arcana.',
    promptDetail:
      'Isometric dark fantasy treasure chest reinforced with burnished gold bands and teal steel, slightly cracked open revealing glowing cyan and purple gemstones and gold coins.',
    status: 'pending',
    generatedByAi: 0,
    aiModel: null,
    fileUrl: null,
    aspectRatio: '1:1',
    width: null,
    height: null,
    recommendedSizeCells: 1,
    nativeFacing: 1,
    transparentBackground: 1,
  },
];
