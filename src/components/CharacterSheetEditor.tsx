import React, { useEffect, useState } from 'react';
import { Camera, Check, Minus, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import type { CampaignDnd5eRules } from '../rules/dnd5e2024';
import { getRuleSystem } from '../systems';
import { CharacterPortrait } from './CharacterPortrait';
import { CharacterPortraitModal } from './CharacterPortraitModal';
import { Dnd5eCharacterCreatorModal } from './Dnd5eCharacterCreatorModal';
import { Dnd5eCharacterSheetView, type SheetRollPayload } from './Dnd5eCharacterSheetView';
import type {
  Character,
  CharacterSheetData,
  InventoryItem,
  RuleSystemId,
} from '../shared/types';

interface CharacterSheetEditorProps {
  character: Character;
  systemId: RuleSystemId;
  readOnly?: boolean;
  isGm?: boolean;
  campaignRules?: CampaignDnd5eRules;
  onSave: (characterId: string, name: string, sheet: CharacterSheetData) => Promise<void>;
  onDelete?: (characterId: string) => Promise<void>;
  onRollDice?: (payload: SheetRollPayload) => Promise<void> | void;
}

export function CharacterSheetEditor({
  character,
  systemId,
  readOnly = false,
  isGm = false,
  campaignRules,
  onSave,
  onDelete,
  onRollDice,
}: CharacterSheetEditorProps) {
  const [showDnd2024Upgrade, setShowDnd2024Upgrade] = useState(false);
  const [showPortraitModal, setShowPortraitModal] = useState(false);

  const system = getRuleSystem(systemId);
  const [name, setName] = useState(character.name);
  const [sheet, setSheet] = useState<CharacterSheetData>(character.sheet);
  const [activeTab, setActiveTab] = useState<'attributes' | 'skills' | 'inventory' | 'bio'>(
    'attributes'
  );
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Inputs para novos itens/habilidades
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillAttr, setNewSkillAttr] = useState(system.attributes[0]?.key ?? '');
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState(1);
  const [newItemWeight, setNewItemWeight] = useState('');

  useEffect(() => {
    setName(character.name);
    setSheet(character.sheet);
    setConfirmDelete(false);
    setError(null);
  }, [character.id, character.updatedAt]);

  const handleSave = async () => {
    if (readOnly) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(character.id, name.trim() || character.name, sheet);
      setSavedFeedback(true);
      window.setTimeout(() => setSavedFeedback(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar ficha.');
    } finally {
      setSaving(false);
    }
  };

  const updateAttribute = (key: string, value: number) => {
    const clamped = Math.max(
      system.attributeScale.min,
      Math.min(system.attributeScale.max, value)
    );
    setSheet((prev) => ({
      ...prev,
      attributes: prev.attributes.map((attr) =>
        attr.key === key ? { ...attr, value: clamped } : attr
      ),
    }));
  };

  const updateResource = (key: string, field: 'current' | 'max', value: number) => {
    setSheet((prev) => ({
      ...prev,
      resources: prev.resources.map((res) => {
        if (res.key !== key) return res;
        if (field === 'max') {
          const nextMax = Math.max(0, Math.min(9999, value));
          return { ...res, max: nextMax };
        }
        return { ...res, current: Math.max(-999, Math.min(9999, value)) };
      }),
    }));
  };

  const handleAddSkill = () => {
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    setSheet((prev) => ({
      ...prev,
      skills: [
        ...prev.skills,
        {
          id: `skill-${Date.now()}`,
          name: trimmed,
          attributeKey: newSkillAttr || system.attributes[0]?.key || '',
          rank: 0,
          proficient: false,
        },
      ],
    }));
    setNewSkillName('');
  };

  const handleAddItem = () => {
    const trimmed = newItemName.trim();
    if (!trimmed) return;
    const item: InventoryItem = {
      id: `item-${Date.now()}`,
      name: trimmed,
      quantity: Math.max(1, newItemQty),
      weight: newItemWeight.trim(),
      notes: '',
    };
    setSheet((prev) => ({
      ...prev,
      inventory: [...prev.inventory, item],
    }));
    setNewItemName('');
    setNewItemQty(1);
    setNewItemWeight('');
  };

  // Renderiza automaticamente a Ficha Completa D&D 2024 (SRD 5.2.1) quando presente (sempre após os hooks)
  if (systemId === 'dnd5e' && character.sheet.dnd5e) {
    return (
      <Dnd5eCharacterSheetView
        key={`${character.id}-${character.updatedAt}`}
        character={character}
        dnd5eState={character.sheet.dnd5e}
        canEdit={!readOnly}
        isGm={isGm}
        campaignRules={campaignRules}
        onSave={onSave}
        onDelete={onDelete}
        onRollDice={onRollDice}
      />
    );
  }

  return (
    <div className="rounded-xl bg-[#14111D] border border-[#28223A] flex flex-col">
      {/* Banner de conversão para Ficha Completa D&D 2024 (SRD 5.2.1) em fichas legadas */}
      {systemId === 'dnd5e' && !readOnly && (
        <div className="mx-5 mt-5 p-3.5 rounded-xl bg-gradient-to-r from-[#1E1436] to-[#151024] border border-[#D4A84A]/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-[#F4D58D] shrink-0" />
            <div className="text-xs text-[#E8DFF8]">
              <strong className="text-[#F4D58D]">D&amp;D 5ª Edição (2024 · SRD 5.2.1):</strong>{' '}
              Converta esta ficha para o motor automático de classe, espécie, antecedente, ataques, magias e progressão 1–20.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDnd2024Upgrade(true)}
            className="px-3.5 py-1.5 rounded-lg vtt-purple-btn text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            Configurar D&amp;D 2024
          </button>
        </div>
      )}

      {showDnd2024Upgrade && (
        <Dnd5eCharacterCreatorModal
          campaignRules={campaignRules}
          initialName={name}
          initialAvatarUrl={sheet.avatarUrl}
          initialAvatarIsCustom={sheet.avatarIsCustom}
          submitLabel="Aplicar Ficha D&D 2024"
          onClose={() => setShowDnd2024Upgrade(false)}
          onComplete={async ({ name: nextName, sheet: nextSheet }) => {
            await onSave(character.id, nextName, nextSheet);
            setShowDnd2024Upgrade(false);
          }}
        />
      )}

      {showPortraitModal && (
        <CharacterPortraitModal
          characterName={name}
          sheet={sheet}
          onClose={() => setShowPortraitModal(false)}
          onSave={async ({ avatarUrl, avatarIsCustom }) => {
            const nextSheet: CharacterSheetData = {
              ...sheet,
              avatarUrl,
              avatarIsCustom,
            };
            setSheet(nextSheet);
            await onSave(character.id, name.trim() || character.name, nextSheet);
            setSavedFeedback(true);
            window.setTimeout(() => setSavedFeedback(false), 2000);
          }}
        />
      )}
      {/* Cabeçalho da Ficha */}
      <div className="p-5 border-b border-[#241F33] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="relative shrink-0">
            <CharacterPortrait name={name} sheet={sheet} size="md" className="!w-16 !h-16" />
            {!readOnly && (
              <button
                type="button"
                onClick={() => setShowPortraitModal(true)}
                title={sheet.avatarIsCustom ? 'Trocar foto do personagem' : 'Alterar foto do personagem'}
                aria-label="Alterar foto do personagem"
                className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-[#E6C56F] bg-[#2D1D58] text-[#F4D58D] shadow hover:bg-[#3F2978] cursor-pointer"
              >
                <Camera className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9C92B2]">
              <span className={character.isNpc ? 'text-[#D8B45E] font-medium' : 'text-[#9E82FF] font-medium'}>
                {character.isNpc ? 'NPC / Criatura' : 'Personagem de Jogador'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Sistema: {system.shortName}</span>
              <span aria-hidden="true">·</span>
              <span>Responsável: {character.ownerName}</span>
            </div>

            {readOnly ? (
              <h2 className="font-display text-2xl font-semibold text-[#F6F1E6] truncate">
                {name}
              </h2>
            ) : (
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                aria-label="Nome do personagem"
                className="w-full max-w-md bg-transparent border-b border-transparent hover:border-[#342D4B] focus:border-[#D8B45E] font-display text-2xl font-semibold text-[#F6F1E6] focus:outline-none py-0.5"
              />
            )}
          </div>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPortraitModal(true)}
              className="px-3 py-2 rounded-lg border border-[#C9A24B]/45 bg-[#1C1630] text-[#F4D58D] hover:border-[#E6C56F] text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{sheet.avatarIsCustom ? 'Trocar Foto' : 'Alterar Foto'}</span>
            </button>
            {onDelete && (
              <>
                {confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => void onDelete(character.id)}
                    className="px-3 py-2 rounded-lg bg-[#6E2A3A] text-white text-xs font-medium hover:bg-[#873447] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Confirmar exclusão
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Excluir ficha"
                    className="p-2 rounded-lg border border-[#2E2842] text-[#A99EC0] hover:text-[#F7B8C4] hover:border-[#6E2A3A] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] disabled:opacity-60 text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {savedFeedback ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Salvando...' : savedFeedback ? 'Ficha Salva' : 'Salvar Ficha'}</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="mx-5 mt-4 p-3 rounded-lg bg-[#2A141B] border border-[#6E2A3A] text-xs text-[#F7B8C4]">
          {error}
        </div>
      )}

      {/* Metadados Dinâmicos do Sistema + Recursos Vitais */}
      <div className="p-5 border-b border-[#241F33] space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs text-[#8F85A6] mb-1">Conceito</label>
            <input
              type="text"
              disabled={readOnly}
              value={sheet.concept}
              onChange={(e) => setSheet((prev) => ({ ...prev, concept: e.target.value }))}
              placeholder={system.conceptPlaceholder}
              className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#28223A] text-sm text-[#F6F1E6] placeholder-[#5F5773] disabled:opacity-75 focus:border-[#D8B45E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-[#8F85A6] mb-1">{system.levelLabel}</label>
            <input
              type="text"
              disabled={readOnly}
              value={sheet.levelOrRank}
              onChange={(e) => setSheet((prev) => ({ ...prev, levelOrRank: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#28223A] text-sm text-[#F6F1E6] disabled:opacity-75 focus:border-[#D8B45E] focus:outline-none"
            />
          </div>

          {system.metadataFields.map((field) => (
            <div key={field.key}>
              <label className="block text-xs text-[#8F85A6] mb-1">{field.label}</label>
              <input
                type="text"
                disabled={readOnly}
                value={sheet.systemMetadata[field.key] ?? ''}
                onChange={(e) =>
                  setSheet((prev) => ({
                    ...prev,
                    systemMetadata: {
                      ...prev.systemMetadata,
                      [field.key]: e.target.value,
                    },
                  }))
                }
                placeholder={field.placeholder}
                className="w-full px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#28223A] text-sm text-[#F6F1E6] placeholder-[#5F5773] disabled:opacity-75 focus:border-[#D8B45E] focus:outline-none"
              />
            </div>
          ))}
        </div>

        {/* Recursos Vitais */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {sheet.resources.map((res) => (
            <div
              key={res.key}
              className="p-3.5 rounded-lg bg-[#0E0C15] border border-[#262038] space-y-2"
            >
              <div className="text-xs text-[#A99EC0]">{res.label}</div>
              <div className="flex items-center justify-between gap-2">
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => updateResource(res.key, 'current', res.current - 1)}
                    aria-label={`Diminuir ${res.label}`}
                    className="p-1.5 rounded bg-[#1A1628] text-[#D8D1E2] hover:bg-[#28213D] cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                )}

                <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                  {readOnly ? (
                    <span className="text-lg font-semibold text-[#F0D999]">{res.current}</span>
                  ) : (
                    <input
                      type="number"
                      value={res.current}
                      onChange={(e) =>
                        updateResource(res.key, 'current', Number(e.target.value) || 0)
                      }
                      aria-label={`Valor atual de ${res.label}`}
                      className="w-14 text-center bg-transparent border-b border-[#342D4B] text-lg font-semibold text-[#F0D999] focus:border-[#D8B45E] focus:outline-none"
                    />
                  )}
                  <span className="text-xs text-[#6E6680]">/</span>
                  {readOnly ? (
                    <span className="text-sm text-[#A99EC0]">{res.max}</span>
                  ) : (
                    <input
                      type="number"
                      value={res.max}
                      onChange={(e) => updateResource(res.key, 'max', Number(e.target.value) || 0)}
                      aria-label={`Valor máximo de ${res.label}`}
                      className="w-12 text-center bg-transparent border-b border-[#262038] text-sm text-[#A99EC0] focus:border-[#9E82FF] focus:outline-none"
                    />
                  )}
                </div>

                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => updateResource(res.key, 'current', res.current + 1)}
                    aria-label={`Aumentar ${res.label}`}
                    className="p-1.5 rounded bg-[#1A1628] text-[#D8D1E2] hover:bg-[#28213D] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Abas da Ficha */}
      <div className="px-5 pt-4 border-b border-[#241F33] flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'attributes', label: 'Atributos' },
            { id: 'skills', label: `Habilidades (${sheet.skills.length})` },
            { id: 'inventory', label: `Inventário (${sheet.inventory.length})` },
            { id: 'bio', label: 'História e Notas' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'border-[#D8B45E] text-[#F0D999]'
                : 'border-transparent text-[#9C92B2] hover:text-[#EAE6DF]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Conteúdo das Abas */}
      <div className="p-5">
        {activeTab === 'attributes' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {sheet.attributes.map((attr) => {
              const derived = system.formatAttributeDerived?.(attr.value);
              return (
                <div
                  key={attr.key}
                  className="p-4 rounded-lg bg-[#0E0C15] border border-[#262038] text-center space-y-2"
                >
                  <div className="text-xs font-medium text-[#A99EC0]">{attr.label}</div>
                  {readOnly ? (
                    <div className="font-mono text-2xl font-semibold text-[#F6F1E6] tabular-nums">
                      {attr.value}
                    </div>
                  ) : (
                    <input
                      type="number"
                      min={system.attributeScale.min}
                      max={system.attributeScale.max}
                      value={attr.value}
                      onChange={(e) => updateAttribute(attr.key, Number(e.target.value) || 0)}
                      aria-label={attr.label}
                      className="w-full text-center font-mono text-2xl font-semibold text-[#F6F1E6] bg-transparent border-b border-[#2C2640] focus:border-[#D8B45E] focus:outline-none tabular-nums"
                    />
                  )}
                  {derived && (
                    <div className="font-mono text-xs text-[#9E82FF] tabular-nums">{derived}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'skills' && (
          <div className="space-y-4">
            <div className="divide-y divide-[#221D32] border border-[#262038] rounded-lg bg-[#0E0C15]">
              {sheet.skills.length === 0 ? (
                <p className="p-4 text-xs text-[#8F85A6]">Nenhuma habilidade registrada.</p>
              ) : (
                sheet.skills.map((skill) => {
                  const attrObj = sheet.attributes.find((a) => a.key === skill.attributeKey);
                  return (
                    <div
                      key={skill.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          disabled={readOnly}
                          checked={skill.proficient}
                          onChange={(e) =>
                            setSheet((prev) => ({
                              ...prev,
                              skills: prev.skills.map((s) =>
                                s.id === skill.id ? { ...s, proficient: e.target.checked } : s
                              ),
                            }))
                          }
                          aria-label={`Proficiência em ${skill.name}`}
                          className="accent-[#D8B45E] w-4 h-4 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm text-[#EAE6DF] truncate">{skill.name}</div>
                          {attrObj && (
                            <div className="text-[11px] font-mono text-[#7E7494]">
                              Base: {attrObj.shortLabel}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-[#8F85A6]">Bônus / Nível</span>
                        <input
                          type="number"
                          disabled={readOnly}
                          value={skill.rank}
                          onChange={(e) =>
                            setSheet((prev) => ({
                              ...prev,
                              skills: prev.skills.map((s) =>
                                s.id === skill.id ? { ...s, rank: Number(e.target.value) || 0 } : s
                              ),
                            }))
                          }
                          className="w-16 px-2 py-1 rounded bg-[#14111D] border border-[#2C2640] text-center font-mono text-sm text-[#F0D999] tabular-nums focus:border-[#D8B45E] focus:outline-none"
                        />
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setSheet((prev) => ({
                                ...prev,
                                skills: prev.skills.filter((s) => s.id !== skill.id),
                              }))
                            }
                            aria-label={`Remover ${skill.name}`}
                            className="p-1.5 text-[#7E7494] hover:text-[#F7B8C4] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {!readOnly && (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={newSkillName}
                  onChange={(e) => setNewSkillName(e.target.value)}
                  placeholder="Nova habilidade ou perícia..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                />
                <select
                  value={newSkillAttr}
                  onChange={(e) => setNewSkillAttr(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#EAE6DF] focus:border-[#D8B45E] focus:outline-none"
                >
                  {system.attributes.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddSkill}
                  className="px-4 py-2 rounded-lg bg-[#252038] text-[#F0D999] hover:bg-[#312A4A] text-sm font-medium whitespace-nowrap cursor-pointer"
                >
                  Adicionar
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'inventory' && (
          <div className="space-y-4">
            <div className="divide-y divide-[#221D32] border border-[#262038] rounded-lg bg-[#0E0C15]">
              {sheet.inventory.length === 0 ? (
                <p className="p-4 text-xs text-[#8F85A6]">
                  Inventário vazio. Adicione armas, equipamentos ou itens de aventura.
                </p>
              ) : (
                sheet.inventory.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm text-[#EAE6DF] truncate">{item.name}</div>
                      {item.weight && (
                        <div className="text-xs text-[#7E7494]">Peso / Carga: {item.weight}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-[#8F85A6]">Qtd.</span>
                      <input
                        type="number"
                        min={0}
                        disabled={readOnly}
                        value={item.quantity}
                        onChange={(e) =>
                          setSheet((prev) => ({
                            ...prev,
                            inventory: prev.inventory.map((it) =>
                              it.id === item.id
                                ? { ...it, quantity: Math.max(0, Number(e.target.value) || 0) }
                                : it
                            ),
                          }))
                        }
                        className="w-16 px-2 py-1 rounded bg-[#14111D] border border-[#2C2640] text-center font-mono text-sm text-[#F0D999] tabular-nums focus:border-[#D8B45E] focus:outline-none"
                      />
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setSheet((prev) => ({
                              ...prev,
                              inventory: prev.inventory.filter((it) => it.id !== item.id),
                            }))
                          }
                          aria-label={`Remover ${item.name}`}
                          className="p-1.5 text-[#7E7494] hover:text-[#F7B8C4] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {!readOnly && (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="Nome do item..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                />
                <input
                  type="number"
                  min={1}
                  value={newItemQty}
                  onChange={(e) => setNewItemQty(Math.max(1, Number(e.target.value) || 1))}
                  placeholder="Qtd"
                  className="w-20 px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm font-mono text-[#F0D999] tabular-nums focus:border-[#D8B45E] focus:outline-none"
                />
                <input
                  type="text"
                  value={newItemWeight}
                  onChange={(e) => setNewItemWeight(e.target.value)}
                  placeholder="Peso (opcional)"
                  className="w-36 px-3 py-2 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="px-4 py-2 rounded-lg bg-[#252038] text-[#F0D999] hover:bg-[#312A4A] text-sm font-medium whitespace-nowrap cursor-pointer"
                >
                  Adicionar
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'bio' && (
          <div>
            <label className="block text-xs text-[#8F85A6] mb-2">
              História, objetivos, contatos e anotações do personagem
            </label>
            <textarea
              rows={7}
              disabled={readOnly}
              maxLength={4000}
              value={sheet.biography}
              onChange={(e) => setSheet((prev) => ({ ...prev, biography: e.target.value }))}
              placeholder="Escreva a origem, motivações ou anotações da sessão..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#0E0C15] border border-[#2C2640] text-sm text-[#EAE6DF] placeholder-[#5F5773] disabled:opacity-75 focus:border-[#D8B45E] focus:outline-none leading-relaxed"
            />
          </div>
        )}
      </div>
    </div>
  );
}
