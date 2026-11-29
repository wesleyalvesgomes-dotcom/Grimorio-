import React, { useState } from 'react';
import { AuthLanding } from './components/AuthLanding';
import { CampaignDetail } from './components/CampaignDetail';
import { CampaignHub } from './components/CampaignHub';
import { RoomWorkspace, type DemoRoomBindings } from './components/RoomWorkspace';
import {
  createDemoCampaignRecord,
  createInitialDemoState,
  DEMO_DEFAULT_CAMPAIGN_ID,
  DEMO_DEFAULT_SESSION_ID,
  DEMO_GM_USER,
  getDemoUserForRole,
  type DemoState,
} from './state/demoStore';
import { api, setAuthToken } from './services/api';
import { createEmptyMapState } from './shared/mapUtils';
import { resolveCombatAction } from './shared/combatUtils';
import { createDefaultCharacterSheet } from './systems';
import type {
  CampaignDetailData,
  CampaignRole,
  Character,
  CharacterSheetData,
  ChatMessage,
  CombatActionPayload,
  DiceRollRecord,
  MapState,
  RuleSystemId,
  SessionEventCategory,
  SessionEventRecord,
  SessionRoom,
  SessionStatus,
  User,
} from './shared/types';

type AppRoute =
  | { view: 'landing' }
  | { view: 'hub' }
  | { view: 'campaign'; campaignId: string }
  | { view: 'room'; sessionId: string; campaignId: string; campaignSnapshot?: CampaignDetailData };

export default function App() {
  // Modo autenticado real (servidor SQLite + WebSockets)
  const [authUser, setAuthUser] = useState<User | null>(null);

  // Modo demonstração local (camada temporária para testes da Etapa 1 e Etapa 2)
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoRole, setDemoRole] = useState<CampaignRole>('gm');
  const [demoState, setDemoState] = useState<DemoState>(() => createInitialDemoState());

  const [route, setRoute] = useState<AppRoute>({ view: 'landing' });

  const activeUser: User | null = isDemoMode ? getDemoUserForRole(demoRole) : authUser;

  const handleLogoutOrExit = async () => {
    if (!isDemoMode && authUser) {
      try {
        await api.auth.logout();
      } catch {
        // Continua limpeza local mesmo se sessão já tiver expirado
      }
      setAuthToken(null);
      setAuthUser(null);
    }
    setIsDemoMode(false);
    setRoute({ view: 'landing' });
  };

  const handleEnterDemoHub = () => {
    setAuthUser(null);
    setIsDemoMode(true);
    setDemoRole('gm');
    setRoute({ view: 'hub' });
  };

  const handleEnterDemoRole = (role: CampaignRole) => {
    setAuthUser(null);
    setIsDemoMode(true);
    setDemoRole(role);
    setRoute({
      view: 'room',
      campaignId: DEMO_DEFAULT_CAMPAIGN_ID,
      sessionId: DEMO_DEFAULT_SESSION_ID,
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Ações locais do Modo Demonstração                                      */
  /* ---------------------------------------------------------------------- */

  const handleCreateDemoCampaign = (payload: {
    title: string;
    description: string;
    systemId: RuleSystemId;
  }) => {
    const created = createDemoCampaignRecord(payload, DEMO_GM_USER);
    setDemoState((prev) => ({
      ...prev,
      campaigns: [created, ...prev.campaigns],
      charactersByCampaign: {
        ...prev.charactersByCampaign,
        [created.id]: [],
      },
    }));
    return created;
  };

  const handleJoinDemoCampaign = (inviteCode: string): string => {
    const normalized = inviteCode.trim().toUpperCase();
    const found = demoState.campaigns.find((c) => c.inviteCode === normalized);
    if (!found) {
      throw new Error(
        'Código não encontrado na demonstração. Tente CIT-84K, VTM-39P ou GRP-51X.'
      );
    }
    setDemoRole('player');
    return found.id;
  };

  const handleCreateDemoSession = (
    campaignId: string,
    payload: { title: string; sceneTitle?: string; sceneDescription?: string }
  ): SessionRoom => {
    const now = new Date().toISOString();
    const newSession: SessionRoom = {
      id: `demo-sess-${Date.now()}`,
      campaignId,
      title: payload.title.trim(),
      sceneTitle: payload.sceneTitle?.trim() || 'Cena Inicial',
      sceneDescription: payload.sceneDescription?.trim() || '',
      gmNotes: '',
      status: 'active',
      allowPlayerMovement: true,
      gridVisible: true,
      gridSizePx: 48,
      createdBy: DEMO_GM_USER.id,
      createdAt: now,
      updatedAt: now,
    };

    setDemoState((prev) => ({
      ...prev,
      campaigns: prev.campaigns.map((camp) =>
        camp.id === campaignId
          ? {
              ...camp,
              sessions: [newSession, ...camp.sessions],
              activeSessionCount: camp.activeSessionCount + 1,
              updatedAt: now,
            }
          : camp
      ),
      mapsBySession: {
        ...prev.mapsBySession,
        [newSession.id]: createEmptyMapState(48, true),
      },
      eventsBySession: {
        ...prev.eventsBySession,
        [newSession.id]: [
          {
            id: `ev-init-${Date.now()}`,
            sessionId: newSession.id,
            actorName: DEMO_GM_USER.name,
            actorRole: 'gm',
            category: 'scene',
            summary: `Abriu a sala de sessão "${newSession.title}".`,
            gmOnly: false,
            createdAt: now,
          },
        ],
      },
      messagesBySession: {
        ...prev.messagesBySession,
        [newSession.id]: [],
      },
      rollsBySession: {
        ...prev.rollsBySession,
        [newSession.id]: [],
      },
      participantsBySession: {
        ...prev.participantsBySession,
        [newSession.id]: [
          {
            userId: DEMO_GM_USER.id,
            name: DEMO_GM_USER.name,
            role: 'gm',
            connectedAt: now,
          },
        ],
      },
    }));

    return newSession;
  };

  /* ---------------------------------------------------------------------- */
  /* Roteamento entre Telas                                                 */
  /* ---------------------------------------------------------------------- */

  if (route.view === 'landing' || !activeUser) {
    return (
      <AuthLanding
        onAuthenticated={(loggedUser) => {
          setIsDemoMode(false);
          setAuthUser(loggedUser);
          setRoute({ view: 'hub' });
        }}
        onEnterDemoHub={handleEnterDemoHub}
        onEnterDemoRole={handleEnterDemoRole}
      />
    );
  }

  if (route.view === 'room') {
    if (isDemoMode) {
      const demoCampaign =
        demoState.campaigns.find((c) => c.id === route.campaignId) ?? demoState.campaigns[0];
      const demoSession =
        demoCampaign.sessions.find((s) => s.id === route.sessionId) ?? demoCampaign.sessions[0];

      if (!demoSession) {
        return (
          <CampaignDetail
            campaignId={demoCampaign.id}
            user={activeUser}
            isDemoMode
            demoCampaign={{ ...demoCampaign, role: demoRole }}
            demoCharacters={demoState.charactersByCampaign[demoCampaign.id] ?? []}
            onCreateDemoSession={handleCreateDemoSession}
            onBack={() => setRoute({ view: 'hub' })}
            onEnterSession={(sessionId, camp, overrideRole) => {
              if (overrideRole) setDemoRole(overrideRole);
              setRoute({ view: 'room', sessionId, campaignId: camp.id });
            }}
            onLogout={() => void handleLogoutOrExit()}
          />
        );
      }

      const currentMap =
        demoState.mapsBySession[demoSession.id] ??
        createEmptyMapState(demoSession.gridSizePx, demoSession.gridVisible);

      const appendDemoEvent = (
        sessionId: string,
        category: SessionEventCategory,
        summary: string,
        gmOnly = false
      ) => {
        const event: SessionEventRecord = {
          id: `demo-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sessionId,
          actorName: activeUser.name,
          actorRole: demoRole,
          category,
          summary,
          gmOnly,
          createdAt: new Date().toISOString(),
        };
        setDemoState((prev) => ({
          ...prev,
          eventsBySession: {
            ...prev.eventsBySession,
            [sessionId]: [event, ...(prev.eventsBySession[sessionId] ?? [])].slice(0, 120),
          },
        }));
      };

      const demoBindings: DemoRoomBindings = {
        role: demoRole,
        session: demoSession,
        mapState: currentMap,
        events: demoState.eventsBySession[demoSession.id] ?? [],
        participants: demoState.participantsBySession[demoSession.id] ?? [
          {
            userId: activeUser.id,
            name: activeUser.name,
            role: demoRole,
            connectedAt: new Date().toISOString(),
          },
        ],
        characters: demoState.charactersByCampaign[demoCampaign.id] ?? [],
        messages: demoState.messagesBySession[demoSession.id] ?? [],
        diceRolls: demoState.rollsBySession[demoSession.id] ?? [],
        campaignRules: demoCampaign.rules,
        onSwitchRole: (nextRole) => setDemoRole(nextRole),
        onUpdateCampaignRules: async (nextRules) => {
          setDemoState((prev) => ({
            ...prev,
            campaigns: prev.campaigns.map((camp) =>
              camp.id === demoCampaign.id ? { ...camp, rules: nextRules } : camp
            ),
          }));
        },
        onUpdateSession: async (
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
          const now = new Date().toISOString();
          setDemoState((prev) => ({
            ...prev,
            campaigns: prev.campaigns.map((camp) =>
              camp.id === demoCampaign.id
                ? {
                    ...camp,
                    sessions: camp.sessions.map((s) =>
                      s.id === demoSession.id ? { ...s, ...patch, updatedAt: now } : s
                    ),
                  }
                : camp
            ),
          }));

          if (typeof patch.allowPlayerMovement === 'boolean') {
            appendDemoEvent(
              demoSession.id,
              'scene',
              patch.allowPlayerMovement
                ? 'Liberou a movimentação de tokens dos jogadores.'
                : 'Travou a movimentação de tokens dos jogadores.',
              false
            );
          } else if (patch.sceneTitle || patch.sceneDescription) {
            appendDemoEvent(
              demoSession.id,
              'scene',
              `Atualizou a cena para "${patch.sceneTitle || demoSession.sceneTitle}".`,
              false
            );
          }
        },
        onCommitMap: async (nextMap: MapState, meta) => {
          setDemoState((prev) => ({
            ...prev,
            mapsBySession: {
              ...prev.mapsBySession,
              [demoSession.id]: nextMap,
            },
          }));
          if (meta?.eventSummary) {
            appendDemoEvent(
              demoSession.id,
              meta.eventCategory ?? 'map',
              meta.eventSummary,
              Boolean(meta.gmOnly)
            );
          }
        },
        onMoveToken: async (
          tokenId: string,
          x: number,
          y: number,
          facingAngle?: number
        ) => {
          const target = currentMap.tokens.find((t) => t.id === tokenId);
          if (!target) return;
          if (
            demoRole === 'player' &&
            (!demoSession.allowPlayerMovement ||
              target.kind !== 'pc' ||
              target.ownerUserId !== activeUser.id)
          ) {
            return;
          }
          const now = new Date().toISOString();
          setDemoState((prev) => {
            const baseMap = prev.mapsBySession[demoSession.id] ?? currentMap;
            return {
              ...prev,
              mapsBySession: {
                ...prev.mapsBySession,
                [demoSession.id]: {
                  ...baseMap,
                  tokens: baseMap.tokens.map((t) =>
                    t.id === tokenId
                      ? { ...t, x, y, facingAngle: facingAngle ?? t.facingAngle }
                      : t
                  ),
                  updatedAt: now,
                },
              },
            };
          });
          appendDemoEvent(
            demoSession.id,
            'token',
            `Moveu a miniatura ${target.name} no tabuleiro.`,
            !target.visibleToPlayers
          );
        },
        onCreateCharacter: async (
          name: string,
          isNpc: boolean,
          sheet?: CharacterSheetData
        ): Promise<Character> => {
          const now = new Date().toISOString();
          const created: Character = {
            id: `demo-char-${Date.now()}`,
            campaignId: demoCampaign.id,
            ownerUserId: activeUser.id,
            ownerName: activeUser.name,
            name,
            isNpc,
            sheet: sheet ?? createDefaultCharacterSheet(demoCampaign.systemId),
            createdAt: now,
            updatedAt: now,
          };
          setDemoState((prev) => ({
            ...prev,
            charactersByCampaign: {
              ...prev.charactersByCampaign,
              [demoCampaign.id]: [
                created,
                ...(prev.charactersByCampaign[demoCampaign.id] ?? []),
              ],
            },
          }));
          return created;
        },
        onSaveCharacter: async (
          characterId: string,
          name: string,
          sheet: CharacterSheetData
        ) => {
          const now = new Date().toISOString();
          setDemoState((prev) => ({
            ...prev,
            charactersByCampaign: {
              ...prev.charactersByCampaign,
              [demoCampaign.id]: (prev.charactersByCampaign[demoCampaign.id] ?? []).map((c) =>
                c.id === characterId ? { ...c, name, sheet, updatedAt: now } : c
              ),
            },
          }));
        },
        onDeleteCharacter: async (characterId: string) => {
          setDemoState((prev) => ({
            ...prev,
            charactersByCampaign: {
              ...prev.charactersByCampaign,
              [demoCampaign.id]: (prev.charactersByCampaign[demoCampaign.id] ?? []).filter(
                (c) => c.id !== characterId
              ),
            },
          }));
        },
        onSendMessage: async (content: string) => {
          const msg: ChatMessage = {
            id: `demo-msg-${Date.now()}`,
            sessionId: demoSession.id,
            senderId: activeUser.id,
            senderName: demoRole === 'gm' ? 'Mestre' : activeUser.name,
            senderRole: demoRole,
            content,
            createdAt: new Date().toISOString(),
          };
          setDemoState((prev) => ({
            ...prev,
            messagesBySession: {
              ...prev.messagesBySession,
              [demoSession.id]: [...(prev.messagesBySession[demoSession.id] ?? []), msg],
            },
          }));
        },
        onRollDice: async ({ die, count, modifier, label, isSecretGmRoll }) => {
          const sidesMap = { d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20 } as const;
          const sides = sidesMap[die] ?? 20;
          const safeCount = Math.max(1, Math.min(10, Math.round(count || 1)));
          const safeMod = Math.max(-50, Math.min(50, Math.round(modifier || 0)));
          const buf = new Uint32Array(safeCount);
          window.crypto.getRandomValues(buf);
          const individualResults = Array.from(buf, (n) => (n % sides) + 1);
          const total = individualResults.reduce((acc, v) => acc + v, 0) + safeMod;
          const secret = demoRole === 'gm' && Boolean(isSecretGmRoll);
          const rollRecord: DiceRollRecord = {
            id: `demo-roll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sessionId: demoSession.id,
            rollerId: activeUser.id,
            rollerName: demoRole === 'gm' ? 'Mestre' : activeUser.name,
            rollerRole: demoRole,
            die,
            count: safeCount,
            modifier: safeMod,
            individualResults,
            total,
            label: label?.trim() || undefined,
            isSecretGmRoll: secret,
            rolledAt: new Date().toISOString(),
          };
          setDemoState((prev) => ({
            ...prev,
            rollsBySession: {
              ...prev.rollsBySession,
              [demoSession.id]: [rollRecord, ...(prev.rollsBySession[demoSession.id] ?? [])].slice(
                0,
                100
              ),
            },
          }));
          return rollRecord;
        },
        onCombatAction: async (payload: CombatActionPayload) => {
          const now = new Date().toISOString();
          const actionId = `demo-cmb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const demoChars = demoState.charactersByCampaign[demoCampaign.id] ?? [];
          const resolved = resolveCombatAction({
            sessionId: demoSession.id,
            actionId,
            nowIso: now,
            payload,
            tokens: currentMap.tokens,
            characters: demoChars,
            rollDie: (sides) => {
              const buf = new Uint32Array(1);
              window.crypto.getRandomValues(buf);
              return (buf[0] % Math.max(2, sides)) + 1;
            },
          });

          if (!resolved.ok) {
            throw new Error(resolved.error);
          }

          const {
            combatAction,
            updatedTokens,
            updatedTargetCharacter,
            diceRoll,
            chatContent,
            eventSummary,
            gmOnly,
          } = resolved.result;

          setDemoState((prev) => {
            const baseMap = prev.mapsBySession[demoSession.id] ?? currentMap;
            const nextMap: MapState = {
              ...baseMap,
              tokens: updatedTokens,
              lastCombatAction: combatAction,
              updatedAt: now,
            };

            const nextChars = updatedTargetCharacter
              ? (prev.charactersByCampaign[demoCampaign.id] ?? []).map((c) => {
                  if (c.id !== updatedTargetCharacter.characterId) return c;
                  return {
                    ...c,
                    sheet: {
                      ...c.sheet,
                      resources: c.sheet.resources.map((r) =>
                        r.key === 'hp' ? { ...r, current: updatedTargetCharacter.newHp } : r
                      ),
                    },
                    updatedAt: now,
                  };
                })
              : (prev.charactersByCampaign[demoCampaign.id] ?? []);

            const nextRolls = diceRoll
              ? [
                  {
                    id: `demo-roll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    sessionId: demoSession.id,
                    rollerId: activeUser.id,
                    rollerName: combatAction.attackerName,
                    rollerRole: demoRole,
                    die: diceRoll.die,
                    count: diceRoll.count,
                    modifier: diceRoll.modifier,
                    individualResults: diceRoll.individualResults,
                    total: diceRoll.total,
                    label: diceRoll.label,
                    isSecretGmRoll: gmOnly,
                    rolledAt: now,
                  },
                  ...(prev.rollsBySession[demoSession.id] ?? []),
                ].slice(0, 100)
              : (prev.rollsBySession[demoSession.id] ?? []);

            const nextMsgs =
              !gmOnly && chatContent
                ? [
                    ...(prev.messagesBySession[demoSession.id] ?? []),
                    {
                      id: `demo-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      sessionId: demoSession.id,
                      senderId: activeUser.id,
                      senderName: combatAction.attackerName,
                      senderRole: demoRole,
                      content: chatContent,
                      createdAt: now,
                    },
                  ]
                : (prev.messagesBySession[demoSession.id] ?? []);

            const nextEvent: SessionEventRecord = {
              id: `demo-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              sessionId: demoSession.id,
              actorName: activeUser.name,
              actorRole: demoRole,
              category: 'combat',
              summary: eventSummary,
              gmOnly,
              createdAt: now,
            };

            return {
              ...prev,
              mapsBySession: {
                ...prev.mapsBySession,
                [demoSession.id]: nextMap,
              },
              charactersByCampaign: {
                ...prev.charactersByCampaign,
                [demoCampaign.id]: nextChars,
              },
              rollsBySession: {
                ...prev.rollsBySession,
                [demoSession.id]: nextRolls,
              },
              messagesBySession: {
                ...prev.messagesBySession,
                [demoSession.id]: nextMsgs,
              },
              eventsBySession: {
                ...prev.eventsBySession,
                [demoSession.id]: [nextEvent, ...(prev.eventsBySession[demoSession.id] ?? [])].slice(
                  0,
                  120
                ),
              },
            };
          });

          return combatAction;
        },
      };

      return (
        <RoomWorkspace
          sessionId={demoSession.id}
          campaign={{ ...demoCampaign, role: demoRole }}
          user={activeUser}
          demoBindings={demoBindings}
          onLeaveRoom={() => setRoute({ view: 'campaign', campaignId: demoCampaign.id })}
          onLogout={() => void handleLogoutOrExit()}
        />
      );
    }

    if (route.campaignSnapshot) {
      return (
        <RoomWorkspace
          sessionId={route.sessionId}
          campaign={route.campaignSnapshot}
          user={activeUser}
          onLeaveRoom={() => setRoute({ view: 'campaign', campaignId: route.campaignId })}
          onLogout={() => void handleLogoutOrExit()}
        />
      );
    }
  }

  if (route.view === 'campaign') {
    const demoCamp = isDemoMode
      ? demoState.campaigns.find((c) => c.id === route.campaignId)
      : undefined;

    return (
      <CampaignDetail
        campaignId={route.campaignId}
        user={activeUser}
        isDemoMode={isDemoMode}
        demoCampaign={demoCamp ? { ...demoCamp, role: 'gm' } : undefined}
        demoCharacters={
          isDemoMode ? demoState.charactersByCampaign[route.campaignId] ?? [] : undefined
        }
        onCreateDemoSession={isDemoMode ? handleCreateDemoSession : undefined}
        onBack={() => setRoute({ view: 'hub' })}
        onEnterSession={(sessionId, campaign, overrideRole) => {
          if (isDemoMode && overrideRole) {
            setDemoRole(overrideRole);
          }
          setRoute({
            view: 'room',
            sessionId,
            campaignId: campaign.id,
            campaignSnapshot: campaign,
          });
        }}
        onLogout={() => void handleLogoutOrExit()}
      />
    );
  }

  return (
    <CampaignHub
      user={activeUser}
      isDemoMode={isDemoMode}
      demoCampaigns={isDemoMode ? demoState.campaigns : undefined}
      onCreateDemoCampaign={isDemoMode ? handleCreateDemoCampaign : undefined}
      onJoinDemoCampaign={isDemoMode ? handleJoinDemoCampaign : undefined}
      onQuickOpenDemoRole={isDemoMode ? handleEnterDemoRole : undefined}
      onSelectCampaign={(campaignId) => setRoute({ view: 'campaign', campaignId })}
      onLogout={() => void handleLogoutOrExit()}
    />
  );
}
