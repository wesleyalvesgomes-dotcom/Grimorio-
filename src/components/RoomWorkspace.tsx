import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { RoomSocketClient } from '../services/socket';
import {
  createEmptyMapState,
  sanitizeEventsForPlayer,
  sanitizeMapStateForPlayer,
} from '../shared/mapUtils';
import { GmWorkspace } from './GmWorkspace';
import { PlayerWorkspace } from './PlayerWorkspace';
import type {
  CampaignDetailData,
  CampaignRole,
  Character,
  CharacterSheetData,
  ChatMessage,
  CombatActionEvent,
  CombatActionPayload,
  DiceRollRecord,
  DieType,
  MapState,
  RoomParticipant,
  SessionEventCategory,
  SessionEventRecord,
  SessionRoom,
  SessionStatus,
  User,
} from '../shared/types';

import { DEFAULT_CAMPAIGN_DND5E_RULES, type CampaignDnd5eRules } from '../rules/dnd5e2024';

export interface DemoRoomBindings {
  role: CampaignRole;
  session: SessionRoom;
  mapState: MapState;
  events: SessionEventRecord[];
  participants: RoomParticipant[];
  characters: Character[];
  messages: ChatMessage[];
  diceRolls: DiceRollRecord[];
  campaignRules?: CampaignDnd5eRules;
  onSwitchRole: (nextRole: CampaignRole) => void;
  onUpdateCampaignRules?: (rules: CampaignDnd5eRules) => Promise<void>;
  onUpdateSession: (
    patch: Partial<{
      sceneTitle: string;
      sceneDescription: string;
      gmNotes: string;
      status: SessionStatus;
      allowPlayerMovement: boolean;
      gridVisible: boolean;
      gridSizePx: number;
    }>
  ) => Promise<void>;
  onCommitMap: (
    nextMap: MapState,
    meta?: { eventSummary?: string; eventCategory?: SessionEventCategory; gmOnly?: boolean }
  ) => Promise<void>;
  onMoveToken: (tokenId: string, x: number, y: number, facingAngle?: number) => Promise<void>;
  onCreateCharacter: (
    name: string,
    isNpc: boolean,
    sheet?: CharacterSheetData
  ) => Promise<Character>;
  onSaveCharacter: (characterId: string, name: string, sheet: CharacterSheetData) => Promise<void>;
  onDeleteCharacter: (characterId: string) => Promise<void>;
  onSendMessage: (content: string) => Promise<void>;
  onRollDice: (payload: {
    die: DieType;
    count: number;
    modifier: number;
    label?: string;
    isSecretGmRoll?: boolean;
  }) => Promise<DiceRollRecord>;
  onCombatAction?: (payload: CombatActionPayload) => Promise<CombatActionEvent | null>;
}

interface RoomWorkspaceProps {
  sessionId: string;
  campaign: CampaignDetailData;
  user: User;
  demoBindings?: DemoRoomBindings;
  onLeaveRoom: () => void;
  onLogout: () => void;
}

export function RoomWorkspace({
  sessionId,
  campaign,
  user,
  demoBindings,
  onLeaveRoom,
  onLogout,
}: RoomWorkspaceProps) {
  const isDemoMode = Boolean(demoBindings);

  const [session, setSession] = useState<SessionRoom | null>(demoBindings?.session ?? null);
  const [mapState, setMapState] = useState<MapState>(
    demoBindings?.mapState ?? createEmptyMapState()
  );
  const [events, setEvents] = useState<SessionEventRecord[]>(demoBindings?.events ?? []);
  const [role, setRole] = useState<CampaignRole>(demoBindings?.role ?? campaign.role);
  const [participants, setParticipants] = useState<RoomParticipant[]>(
    demoBindings?.participants ?? []
  );
  const [characters, setCharacters] = useState<Character[]>(demoBindings?.characters ?? []);
  const [messages, setMessages] = useState<ChatMessage[]>(demoBindings?.messages ?? []);
  const [diceRolls, setDiceRolls] = useState<DiceRollRecord[]>(demoBindings?.diceRolls ?? []);
  const [activeRollAnimation, setActiveRollAnimation] = useState<DiceRollRecord | null>(null);
  const [activeCombatAction, setActiveCombatAction] = useState<CombatActionEvent | null>(null);
  const [campaignRules, setCampaignRules] = useState<CampaignDnd5eRules>(
    demoBindings?.campaignRules ?? campaign.rules ?? DEFAULT_CAMPAIGN_DND5E_RULES
  );
  const [socketConnected, setSocketConnected] = useState(isDemoMode);
  const [loading, setLoading] = useState(!isDemoMode);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode) {
      setLoading(false);
      setSocketConnected(true);
      return;
    }

    let active = true;

    async function bootstrapRoom() {
      setLoading(true);
      setError(null);
      try {
        const [roomRes, charRes] = await Promise.all([
          api.sessions.get(sessionId),
          api.campaigns.listCharacters(campaign.id),
        ]);
        if (!active) return;
        setSession(roomRes.session);
        setRole(roomRes.role);
        setParticipants(roomRes.participants);
        setMessages(roomRes.messages);
        setMapState(roomRes.mapState);
        setEvents(roomRes.events);
        setDiceRolls(roomRes.diceRolls ?? []);
        setCharacters(charRes.characters);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Não foi possível entrar na sala.');
      } finally {
        if (active) setLoading(false);
      }
    }

    void bootstrapRoom();

    const socket = new RoomSocketClient(sessionId, (event) => {
      if (!active) return;
      switch (event.type) {
        case 'connected':
          setSocketConnected(true);
          break;
        case 'disconnected':
          setSocketConnected(false);
          break;
        case 'room:presence':
          setParticipants(event.participants);
          break;
        case 'session:updated':
          setSession(event.session);
          break;
        case 'map:updated':
          setMapState(event.mapState);
          if (event.mapState.lastCombatAction) {
            setActiveCombatAction(event.mapState.lastCombatAction);
          }
          break;
        case 'combat:action':
          setActiveCombatAction(event.combatAction);
          break;
        case 'session:event':
          setEvents((prev) => {
            if (prev.some((e) => e.id === event.event.id)) return prev;
            return [event.event, ...prev].slice(0, 120);
          });
          break;
        case 'chat:message':
          setMessages((prev) => {
            if (prev.some((m) => m.id === event.message.id)) return prev;
            return [...prev, event.message];
          });
          break;
        case 'dice:rolled':
          setDiceRolls((prev) => {
            if (prev.some((r) => r.id === event.roll.id)) return prev;
            return [event.roll, ...prev].slice(0, 100);
          });
          setActiveRollAnimation(event.roll);
          break;
        case 'character:upserted':
          setCharacters((prev) => {
            const exists = prev.some((c) => c.id === event.character.id);
            if (exists) {
              return prev.map((c) => (c.id === event.character.id ? event.character : c));
            }
            return [event.character, ...prev];
          });
          break;
        case 'character:deleted':
          setCharacters((prev) => prev.filter((c) => c.id !== event.characterId));
          break;
      }
    });

    socket.connect();

    return () => {
      active = false;
      socket.disconnect();
    };
  }, [sessionId, campaign.id, isDemoMode]);

  // Fallback REST leve quando o WebSocket não está ativo (ex.: deploy em Cloudflare Workers)
  useEffect(() => {
    if (isDemoMode || socketConnected) return;
    let active = true;
    const interval = window.setInterval(() => {
      void Promise.all([
        api.sessions.get(sessionId),
        api.campaigns.listCharacters(campaign.id),
      ])
        .then(([roomRes, charRes]) => {
          if (!active) return;
          setSession(roomRes.session);
          setRole(roomRes.role);
          setParticipants(roomRes.participants);
          setMessages(roomRes.messages);
          setMapState(roomRes.mapState);
          if (roomRes.mapState.lastCombatAction) {
            setActiveCombatAction((prev) =>
              prev?.id === roomRes.mapState.lastCombatAction?.id
                ? prev
                : roomRes.mapState.lastCombatAction ?? null
            );
          }
          setEvents(roomRes.events);
          setDiceRolls(roomRes.diceRolls ?? []);
          setCharacters(charRes.characters);
        })
        .catch(() => {
          // Mantém estado local atual até a próxima sincronização
        });
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [sessionId, campaign.id, isDemoMode, socketConnected]);

  const effectiveRole = demoBindings ? demoBindings.role : role;

  // Filtragem rigorosa para a visão do jogador (no servidor no modo real e na fronteira de visão no modo demo)
  const effectiveSession: SessionRoom | null = demoBindings
    ? effectiveRole === 'gm'
      ? demoBindings.session
      : { ...demoBindings.session, gmNotes: undefined }
    : session;

  const effectiveMapState: MapState = demoBindings
    ? effectiveRole === 'gm'
      ? demoBindings.mapState
      : sanitizeMapStateForPlayer(demoBindings.mapState, user.id)
    : mapState;

  const effectiveEvents: SessionEventRecord[] = demoBindings
    ? effectiveRole === 'gm'
      ? demoBindings.events
      : sanitizeEventsForPlayer(demoBindings.events)
    : events;

  const effectiveRolls: DiceRollRecord[] = demoBindings
    ? effectiveRole === 'gm'
      ? demoBindings.diceRolls
      : demoBindings.diceRolls.filter((r) => !r.isSecretGmRoll)
    : diceRolls;

  const effectiveParticipants = demoBindings ? demoBindings.participants : participants;
  const effectiveCharacters = demoBindings
    ? effectiveRole === 'gm'
      ? demoBindings.characters
      : demoBindings.characters.filter((c) => !c.isNpc)
    : characters;
  const effectiveMessages = demoBindings ? demoBindings.messages : messages;

  const handleUpdateSession = async (
    patch: Partial<{
      sceneTitle: string;
      sceneDescription: string;
      gmNotes: string;
      status: SessionStatus;
      allowPlayerMovement: boolean;
      gridVisible: boolean;
      gridSizePx: number;
    }>
  ) => {
    if (demoBindings) {
      await demoBindings.onUpdateSession(patch);
      return;
    }
    const res = await api.sessions.update(sessionId, patch);
    setSession(res.session);
  };

  const handleCommitMap = async (
    nextMap: MapState,
    meta?: { eventSummary?: string; eventCategory?: SessionEventCategory; gmOnly?: boolean }
  ) => {
    if (demoBindings) {
      await demoBindings.onCommitMap(nextMap, meta);
      return;
    }
    setMapState(nextMap);
    const res = await api.sessions.saveMap(sessionId, {
      mapState: nextMap,
      eventSummary: meta?.eventSummary,
      eventCategory: meta?.eventCategory,
      gmOnly: meta?.gmOnly,
    });
    setMapState(res.mapState);
    if (res.event) {
      setEvents((prev) =>
        prev.some((e) => e.id === res.event!.id) ? prev : [res.event!, ...prev].slice(0, 120)
      );
    }
  };

  const handleMoveToken = async (
    tokenId: string,
    x: number,
    y: number,
    facingAngle?: number
  ) => {
    if (demoBindings) {
      await demoBindings.onMoveToken(tokenId, x, y, facingAngle);
      return;
    }
    setMapState((prev) => ({
      ...prev,
      tokens: prev.tokens.map((t) =>
        t.id === tokenId
          ? { ...t, x, y, facingAngle: facingAngle ?? t.facingAngle }
          : t
      ),
    }));
    const res = await api.sessions.moveToken(sessionId, { tokenId, x, y, facingAngle });
    setMapState(res.mapState);
    if (res.event) {
      setEvents((prev) =>
        prev.some((e) => e.id === res.event!.id) ? prev : [res.event!, ...prev].slice(0, 120)
      );
    }
  };

  const handleCreateCharacter = async (
    name: string,
    isNpc: boolean,
    sheet?: CharacterSheetData
  ): Promise<Character> => {
    if (demoBindings) {
      return demoBindings.onCreateCharacter(name, isNpc, sheet);
    }
    const res = await api.campaigns.createCharacter(campaign.id, { name, isNpc, sheet });
    setCharacters((prev) => {
      if (prev.some((c) => c.id === res.character.id)) return prev;
      return [res.character, ...prev];
    });
    return res.character;
  };

  const handleUpdateCampaignRules = async (nextRules: CampaignDnd5eRules) => {
    setCampaignRules(nextRules);
    if (demoBindings?.onUpdateCampaignRules) {
      await demoBindings.onUpdateCampaignRules(nextRules);
      return;
    }
    const res = await api.campaigns.updateRules(campaign.id, nextRules);
    setCampaignRules(res.rules);
  };

  const handleSaveCharacter = async (
    characterId: string,
    name: string,
    sheet: CharacterSheetData
  ) => {
    if (demoBindings) {
      await demoBindings.onSaveCharacter(characterId, name, sheet);
      return;
    }
    const res = await api.characters.update(characterId, { name, sheet });
    setCharacters((prev) => prev.map((c) => (c.id === res.character.id ? res.character : c)));
  };

  const handleDeleteCharacter = async (characterId: string) => {
    if (demoBindings) {
      await demoBindings.onDeleteCharacter(characterId);
      return;
    }
    await api.characters.delete(characterId);
    setCharacters((prev) => prev.filter((c) => c.id !== characterId));
  };

  const handleSendMessage = async (content: string) => {
    if (demoBindings) {
      await demoBindings.onSendMessage(content);
      return;
    }
    const res = await api.sessions.sendMessage(sessionId, content);
    setMessages((prev) => {
      if (prev.some((m) => m.id === res.message.id)) return prev;
      return [...prev, res.message];
    });
  };

  const handleRollDice = async (payload: {
    die: DieType;
    count: number;
    modifier: number;
    label?: string;
    isSecretGmRoll?: boolean;
  }) => {
    if (demoBindings) {
      const roll = await demoBindings.onRollDice(payload);
      setActiveRollAnimation(roll);
      return;
    }
    const res = await api.sessions.rollDice(sessionId, payload);
    setDiceRolls((prev) => {
      if (prev.some((r) => r.id === res.roll.id)) return prev;
      return [res.roll, ...prev].slice(0, 100);
    });
    setActiveRollAnimation(res.roll);
  };

  const handleCombatAction = async (
    payload: CombatActionPayload
  ): Promise<CombatActionEvent | null> => {
    if (demoBindings?.onCombatAction) {
      const action = await demoBindings.onCombatAction(payload);
      if (action) setActiveCombatAction(action);
      return action;
    }
    const res = await api.sessions.combatAction(sessionId, payload);
    setMapState(res.mapState);
    setActiveCombatAction(res.combatAction);
    if (res.roll) {
      setDiceRolls((prev) =>
        prev.some((r) => r.id === res.roll!.id) ? prev : [res.roll!, ...prev].slice(0, 100)
      );
      setActiveRollAnimation(res.roll);
    }
    if (res.message) {
      setMessages((prev) =>
        prev.some((m) => m.id === res.message!.id) ? prev : [...prev, res.message!]
      );
    }
    if (res.event) {
      setEvents((prev) =>
        prev.some((e) => e.id === res.event!.id) ? prev : [res.event!, ...prev].slice(0, 120)
      );
    }
    if (res.updatedCharacter) {
      setCharacters((prev) =>
        prev.map((c) => (c.id === res.updatedCharacter!.id ? res.updatedCharacter! : c))
      );
    }
    return res.combatAction;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#08070F] text-[#EAE6DF] flex items-center justify-center p-6">
        <p className="text-sm text-[#A99EC0]">Conectando à sala de sessão...</p>
      </div>
    );
  }

  if (error || !effectiveSession) {
    return (
      <div className="min-h-screen bg-[#08070F] text-[#EAE6DF] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#14111D] border border-[#2B253D] p-6 space-y-4">
          <h2 className="font-display text-xl text-[#F6F1E6]">Erro ao entrar na sala</h2>
          <p className="text-sm text-[#F7B8C4]">{error ?? 'Sala indisponível.'}</p>
          <button
            type="button"
            onClick={onLeaveRoom}
            className="px-4 py-2 rounded-lg bg-[#252038] text-sm text-[#F0D999] hover:bg-[#312A4A] cursor-pointer"
          >
            Voltar à Campanha
          </button>
        </div>
      </div>
    );
  }

  const effectiveCampaignRules = demoBindings?.campaignRules ?? campaignRules;

  const effectiveCombatAction =
    activeCombatAction ?? effectiveMapState.lastCombatAction ?? null;

  if (effectiveRole === 'gm') {
    return (
      <GmWorkspace
        user={user}
        campaign={{ ...campaign, rules: effectiveCampaignRules }}
        session={effectiveSession}
        mapState={effectiveMapState}
        events={effectiveEvents}
        participants={effectiveParticipants}
        characters={effectiveCharacters}
        messages={effectiveMessages}
        diceRolls={effectiveRolls}
        activeRollAnimation={activeRollAnimation}
        onDismissRollAnimation={() => setActiveRollAnimation(null)}
        activeCombatAction={effectiveCombatAction}
        onCombatAction={handleCombatAction}
        socketConnected={socketConnected}
        isDemoMode={isDemoMode}
        onSwitchRole={demoBindings?.onSwitchRole}
        onLeaveRoom={onLeaveRoom}
        onLogout={onLogout}
        onUpdateSession={handleUpdateSession}
        onUpdateCampaignRules={handleUpdateCampaignRules}
        onCommitMap={handleCommitMap}
        onMoveToken={handleMoveToken}
        onCreateCharacter={handleCreateCharacter}
        onSaveCharacter={handleSaveCharacter}
        onDeleteCharacter={handleDeleteCharacter}
        onSendMessage={handleSendMessage}
        onRollDice={handleRollDice}
      />
    );
  }

  return (
    <PlayerWorkspace
      user={user}
      campaign={{ ...campaign, rules: effectiveCampaignRules }}
      session={effectiveSession}
      mapState={effectiveMapState}
      events={effectiveEvents}
      participants={effectiveParticipants}
      characters={effectiveCharacters}
      messages={effectiveMessages}
      diceRolls={effectiveRolls}
      activeRollAnimation={
        activeRollAnimation && !activeRollAnimation.isSecretGmRoll ? activeRollAnimation : null
      }
      onDismissRollAnimation={() => setActiveRollAnimation(null)}
      activeCombatAction={effectiveCombatAction}
      onCombatAction={handleCombatAction}
      socketConnected={socketConnected}
      isDemoMode={isDemoMode}
      onSwitchRole={demoBindings?.onSwitchRole}
      onLeaveRoom={onLeaveRoom}
      onLogout={onLogout}
      onMoveToken={handleMoveToken}
      onCreateCharacter={handleCreateCharacter}
      onSaveCharacter={handleSaveCharacter}
      onDeleteCharacter={handleDeleteCharacter}
      onSendMessage={handleSendMessage}
      onRollDice={handleRollDice}
    />
  );
}
