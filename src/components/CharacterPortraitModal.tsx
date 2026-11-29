import React, { useRef, useState } from 'react';
import { Camera, Check, RotateCcw, Upload, X } from 'lucide-react';
import type { ClassId, SpeciesId } from '../rules/dnd5e2024';
import type { CharacterSheetData } from '../shared/types';
import {
  processPortraitImageFile,
  resolveCharacterPortrait,
  resolveSpeciesClassPortrait,
} from './characterPortraits';

interface CharacterPortraitModalProps {
  characterName: string;
  sheet?: CharacterSheetData;
  speciesId?: SpeciesId;
  classId?: ClassId;
  onClose: () => void;
  onSave: (payload: { avatarUrl?: string; avatarIsCustom: boolean }) => Promise<void>;
}

export function CharacterPortraitModal({
  characterName,
  sheet,
  speciesId,
  classId,
  onClose,
  onSave,
}: CharacterPortraitModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialHasCustom = Boolean(sheet?.avatarUrl && sheet?.avatarIsCustom !== false);
  const initialAvatarUrl = initialHasCustom ? sheet?.avatarUrl : undefined;

  const [draftAvatarUrl, setDraftAvatarUrl] = useState<string | undefined>(initialAvatarUrl);
  const [draftIsCustom, setDraftIsCustom] = useState<boolean>(initialHasCustom);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolvedSpeciesId = speciesId ?? sheet?.dnd5e?.speciesId;
  const resolvedClassId = classId ?? sheet?.dnd5e?.classId;
  const automaticSrc = resolveSpeciesClassPortrait(resolvedSpeciesId, resolvedClassId);

  const preview = resolveCharacterPortrait({
    name: characterName,
    sheet: {
      ...(sheet ?? {
        concept: '',
        levelOrRank: '',
        biography: '',
        systemMetadata: {},
        resources: [],
        attributes: [],
        skills: [],
        inventory: [],
      }),
      avatarUrl: draftIsCustom ? draftAvatarUrl : undefined,
      avatarIsCustom: draftIsCustom,
    },
    speciesId: resolvedSpeciesId,
    classId: resolvedClassId,
  });

  const hasChanges =
    draftIsCustom !== initialHasCustom ||
    (draftIsCustom && draftAvatarUrl !== initialAvatarUrl);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setProcessing(true);
    try {
      const dataUrl = await processPortraitImageFile(file);
      setDraftAvatarUrl(dataUrl);
      setDraftIsCustom(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível carregar a imagem selecionada.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleResetToAutomatic = () => {
    setError(null);
    setDraftAvatarUrl(undefined);
    setDraftIsCustom(false);
  };

  const handleConfirmSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await onSave({
        avatarUrl: draftIsCustom ? draftAvatarUrl : undefined,
        avatarIsCustom: draftIsCustom,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar a foto do personagem.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="vtt-gold-panel w-full max-w-md overflow-hidden rounded-xl border border-[#C9A24B]/60 bg-[#130F21] text-[#ECE4D4] shadow-2xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-[#C9A24B]/30 bg-gradient-to-r from-[#1E1635] to-[#161028] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#C9A24B]/50 bg-[#2C1E54] text-[#F4D58D]">
              <Camera className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-base font-bold text-[#F4D58D] truncate">
                Foto do Personagem
              </h3>
              <p className="text-[11px] text-[#BEB3D4] truncate">{characterName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de foto"
            className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-zinc-300 transition hover:border-[#C9A24B]/60 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Corpo com Prévia */}
        <div className="space-y-4 p-5">
          <div className="flex flex-col items-center gap-3">
            <div className="relative">
              <div className="h-44 w-44 overflow-hidden rounded-xl border-2 border-[#D4A84A]/80 bg-[#0D0A18] shadow-[0_8px_28px_rgba(0,0,0,0.75)]">
                <img
                  src={draftIsCustom && draftAvatarUrl ? draftAvatarUrl : preview.src || automaticSrc}
                  alt={`Prévia de ${characterName}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-top"
                />
              </div>
              {hasChanges && (
                <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#E6C56F] bg-[#311E63] px-2.5 py-0.5 text-[10px] font-bold text-[#F4D58D] shadow">
                  Prévia · Salve para confirmar
                </span>
              )}
            </div>

            <div className="pt-1 text-center">
              <div className="text-xs font-semibold text-[#F4D58D]">
                {draftIsCustom
                  ? 'Imagem personalizada selecionada'
                  : `Retrato automático (${preview.caption})`}
              </div>
              <p className="mt-0.5 text-[11px] text-[#ABA0C4]">
                Envie uma imagem PNG, JPG ou WebP do seu dispositivo (até 10 MB). A foto fica salva
                na sua ficha e não é substituída automaticamente.
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/45 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          {/* Controles de Seleção */}
          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={processing || saving}
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#C9A24B]/55 bg-[#1D1535] px-4 py-2.5 text-xs font-semibold text-[#F4D58D] transition hover:border-[#E6C56F] hover:bg-[#281D48] disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>
                {processing
                  ? 'Otimizando imagem...'
                  : draftIsCustom
                    ? 'Escolher outra imagem do dispositivo'
                    : 'Selecionar imagem do dispositivo'}
              </span>
            </button>

            {draftIsCustom && (
              <button
                type="button"
                disabled={processing || saving}
                onClick={handleResetToAutomatic}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-[#C7BFD6] transition hover:border-[#C9A24B]/45 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restaurar retrato automático (Raça + Classe)</span>
              </button>
            )}
          </div>
        </div>

        {/* Rodapé de Ações */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#C9A24B]/25 bg-[#171228] px-5 py-3">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-black/30 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:text-white cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={processing || saving || !hasChanges}
            onClick={() => void handleConfirmSave()}
            className="vtt-purple-btn flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white disabled:opacity-45 cursor-pointer"
          >
            <Check className="h-4 w-4" />
            <span>{saving ? 'Salvando...' : 'Salvar Foto'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
