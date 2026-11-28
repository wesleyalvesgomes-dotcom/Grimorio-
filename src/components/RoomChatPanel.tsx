import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import type { ChatMessage } from '../shared/types';

interface RoomChatPanelProps {
  messages: ChatMessage[];
  currentUserId: string;
  onSendMessage: (content: string) => Promise<void>;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function RoomChatPanel({
  messages,
  currentUserId,
  onSendMessage,
}: RoomChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;

    setSending(true);
    setError(null);
    try {
      await onSendMessage(content);
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar mensagem.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-[340px]">
      <div className="px-4 py-3 border-b border-[#241F33] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#D8B45E]" />
          <h3 className="font-display text-sm font-semibold text-[#F6F1E6]">Chat da Mesa</h3>
        </div>
        <span className="text-xs font-mono text-[#8F85A6] tabular-nums">
          {messages.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center py-8">
            <p className="text-xs text-[#7E7494] max-w-[220px] leading-relaxed">
              Nenhuma mensagem enviada nesta sala ainda. Use o campo abaixo para conversar com a
              mesa.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.senderId === currentUserId;
            const isGm = msg.senderRole === 'gm';

            return (
              <div
                key={msg.id}
                className={`rounded-lg px-3.5 py-2.5 border ${
                  isOwn
                    ? 'bg-[#1D182C] border-[#372E54]'
                    : 'bg-[#110F19] border-[#231E33]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-semibold text-[#EAE6DF] truncate">
                      {msg.senderName}
                    </span>
                    <span aria-hidden="true" className="text-[#4E4663]">
                      ·
                    </span>
                    <span className={isGm ? 'text-[#D8B45E]' : 'text-[#9E82FF]'}>
                      {isGm ? 'Mestre' : 'Jogador'}
                    </span>
                  </div>
                  <span className="font-mono text-[#746B8A] tabular-nums shrink-0">
                    {formatTime(msg.createdAt)}
                  </span>
                </div>
                <p className="text-sm text-[#D8D1E2] whitespace-pre-wrap break-words leading-relaxed">
                  {msg.content}
                </p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="p-3 border-t border-[#241F33] space-y-2">
        {error && <p className="text-xs text-[#F7B8C4]">{error}</p>}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            placeholder="Escreva uma mensagem..."
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0D0B14] border border-[#2C2640] text-sm text-[#F6F1E6] placeholder-[#6E6680] focus:border-[#D8B45E] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="Enviar mensagem"
            className="p-2.5 rounded-lg bg-[#C2983E] text-[#110E16] hover:bg-[#D8B45E] disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
