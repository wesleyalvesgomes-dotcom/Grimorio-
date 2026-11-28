import React, { useState } from 'react';
import { ImagePlus, Shield, Users, X } from 'lucide-react';
import { isSafeImageUrl } from '../shared/mapUtils';
import type {
  CampaignMember,
  Character,
  MapToken,
  MapTokenKind,
  MiniatureArchetype,
} from '../shared/types';

interface TokenModalProps {
  characters: Character[];
  members: CampaignMember[];
  initialX: number;
  initialY: number;
  onClose: () => void;
  onCreateToken: (token: Omit<MapToken, 'id'>) => void;
}

const KIND_DEFAULTS: Record<
  MapTokenKind,
  { label: string; color: string; archetype: MiniatureArchetype }
> = {
  pc: { label: 'Personagem de Jogador', color: '#22D3EE', archetype: 'warrior' },
  npc: { label: 'NPC Aliado / Neutro', color: '#EAB848', archetype: 'captain' },
  monster: { label: 'Monstro / Inimigo', color: '#EF4444', archetype: 'goblin' },
  marker: { label: 'Marcador de Posição', color: '#38BDF8', archetype: 'marker' },
};

const ARCHETYPE_CHOICES: Array<{ value: MiniatureArchetype; label: string }> = [
  { value: 'warrior', label: 'Guerreiro (Espada & Escudo)' },
  { value: 'mage', label: 'Mago (Cajado Arcano)' },
  { value: 'rogue', label: 'Ladino (Adagas Duplas)' },
  { value: 'archer', label: 'Arqueiro (Arco Longo & Aljava)' },
  { value: 'paladin', label: 'Paladino (Maça Radiante)' },
  { value: 'boss', label: 'Chefe Minotauro (Machado)' },
  { value: 'goblin', label: 'Goblin Saqueador' },
  { value: 'necromancer', label: 'Necromante (Cajado Caveira)' },
  { value: 'captain', label: 'Capitão / Cavaleiro Aliado' },
  { value: 'marker', label: 'Cristal / Marcador Tático' },
];

const COLOR_SWATCHES = [
  '#22D3EE',
  '#D8B45E',
  '#9E82FF',
  '#EF4444',
  '#10B981',
  '#38BDF8',
  '#F97316',
];

export function TokenModal({
  characters,
  members,
  initialX,
  initialY,
  onClose,
  onCreateToken,
}: TokenModalProps) {
  const [kind, setKind] = useState<MapTokenKind>('pc');
  const [archetype, setArchetype] = useState<MiniatureArchetype>('warrior');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('');
  const [name, setName] = useState('');
  const [ownerUserId, setOwnerUserId] = useState<string>('');
  const [color, setColor] = useState(KIND_DEFAULTS.pc.color);
  const [sizeCells, setSizeCells] = useState(1);
  const [visibleToPlayers, setVisibleToPlayers] = useState(true);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [gmNote, setGmNote] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleSelectCharacter = (charId: string) => {
    setSelectedCharacterId(charId);
    const found = characters.find((c) => c.id === charId);
    if (!found) return;
    setName(found.name);
    const lower = found.name.toLowerCase();
    if (found.isNpc) {
      if (lower.includes('roderic') || lower.includes('capit')) {
        setKind('npc');
        setColor(KIND_DEFAULTS.npc.color);
        setArchetype('captain');
      } else if (lower.includes('drakar') || lower.includes('necromant')) {
        setKind('monster');
        setColor(KIND_DEFAULTS.monster.color);
        setArchetype('necromancer');
      } else if (lower.includes('goblin')) {
        setKind('monster');
        setColor(KIND_DEFAULTS.monster.color);
        setArchetype('goblin');
      } else {
        setKind('monster');
        setColor(KIND_DEFAULTS.monster.color);
        setArchetype('boss');
      }
      setOwnerUserId('');
    } else {
      setKind('pc');
      setColor(KIND_DEFAULTS.pc.color);
      setOwnerUserId(found.ownerUserId);
      if (lower.includes('mag')) setArchetype('mage');
      else if (lower.includes('ladin')) setArchetype('rogue');
      else if (lower.includes('paladin')) setArchetype('paladin');
      else setArchetype('warrior');
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('Use uma imagem PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 1_500_000) {
      setUploadError('O avatar deve ter no máximo 1,5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (isSafeImageUrl(result)) {
        setAvatarUrl(result);
      } else {
        setUploadError('Formato de imagem não suportado.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim();
    if (!finalName) return;
    const ownerMember = members.find((m) => m.userId === ownerUserId);

    onCreateToken({
      name: finalName,
      kind,
      archetype,
      characterId: selectedCharacterId || undefined,
      ownerUserId: ownerUserId || undefined,
      ownerName: ownerMember?.name,
      color,
      avatarUrl,
      x: initialX,
      y: initialY,
      sizeCells,
      visibleToPlayers,
      gmNote: gmNote.trim() || undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl bg-[#151220] border border-[#302846] p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#251F38]">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#D8B45E]" />
            <h2 className="font-display text-lg font-semibold text-[#F6F1E6]">
              Adicionar Token no Tabuleiro
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded-lg text-[#9C92B2] hover:text-white hover:bg-[#231D34] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {characters.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-[#D8D1E2] mb-1.5">
                Vincular a uma Ficha Existente (opcional)
              </label>
              <select
                value={selectedCharacterId}
                onChange={(e) => handleSelectCharacter(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] focus:border-[#D8B45E] focus:outline-none"
              >
                <option value="">Criar token personalizado...</option>
                {characters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name} ({ch.isNpc ? 'NPC / Criatura' : `Jogador: ${ch.ownerName}`})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(KIND_DEFAULTS) as MapTokenKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setColor(KIND_DEFAULTS[k].color);
                  setArchetype(KIND_DEFAULTS[k].archetype);
                }}
                className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer ${
                  kind === k
                    ? 'bg-[#252038] border-[#D8B45E] text-[#F0D999]'
                    : 'bg-[#0E0C15] border-[#262038] text-[#B8B0C4] hover:border-[#493F66]'
                }`}
              >
                {KIND_DEFAULTS[k].label}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D8D1E2] mb-1.5">
              Modelo da Miniatura 3D
            </label>
            <select
              value={archetype}
              onChange={(e) => setArchetype(e.target.value as MiniatureArchetype)}
              className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] focus:border-[#D8B45E] focus:outline-none"
            >
              {ARCHETYPE_CHOICES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#D8D1E2] mb-1.5">
                Nome do Token
              </label>
              <input
                type="text"
                required
                maxLength={48}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Goblin Arqueiro"
                className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D8D1E2] mb-1.5">
                Tamanho no Tabuleiro
              </label>
              <select
                value={sizeCells}
                onChange={(e) => setSizeCells(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] focus:border-[#D8B45E] focus:outline-none"
              >
                <option value={1}>Médio (1×1 célula)</option>
                <option value={2}>Grande (2×2 células)</option>
                <option value={3}>Enorme (3×3 células)</option>
              </select>
            </div>
          </div>

          {kind === 'pc' && (
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#D8D1E2] mb-1.5">
                <Users className="w-3.5 h-3.5 text-[#9E82FF]" />
                <span>Jogador Responsável (pode movimentar este token)</span>
              </label>
              <select
                value={ownerUserId}
                onChange={(e) => setOwnerUserId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] focus:border-[#D8B45E] focus:outline-none"
              >
                <option value="">Controlado apenas pelo Mestre</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name} ({m.role === 'gm' ? 'Mestre' : 'Jogador'})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="block text-xs font-medium text-[#D8D1E2] mb-1.5">
                Cor de Identificação
              </span>
              <div className="flex items-center gap-2">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    aria-label={`Selecionar cor ${swatch}`}
                    className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                      color === swatch ? 'border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#D8D1E2] mb-1.5">
                Imagem / Avatar (opcional)
              </span>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#342D4B] bg-[#0E0C15] text-xs text-[#D8D1E2] hover:border-[#D8B45E] cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5 text-[#D8B45E]" />
                <span>{avatarUrl ? 'Trocar imagem' : 'Carregar avatar'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {uploadError && <p className="text-xs text-[#F7B8C4]">{uploadError}</p>}

          <label className="flex items-center gap-2.5 text-xs text-[#D8D1E2] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={visibleToPlayers}
              onChange={(e) => setVisibleToPlayers(e.target.checked)}
              className="accent-[#D8B45E] w-4 h-4"
            />
            <span>Visível aos jogadores (quando estiver em área revelada)</span>
          </label>

          <div>
            <label className="block text-xs font-medium text-[#A99EC0] mb-1">
              Nota Privada do Mestre (opcional, nunca exibida aos jogadores)
            </label>
            <input
              type="text"
              maxLength={300}
              value={gmNote}
              onChange={(e) => setGmNote(e.target.value)}
              placeholder="Ex.: PV 24, emboscada quando abrirem a porta"
              className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-xs text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#9E82FF] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#241F33]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs text-[#B8B0C4] hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] text-xs font-semibold transition-colors cursor-pointer"
            >
              Posicionar no Mapa
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
