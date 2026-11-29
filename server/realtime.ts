/**
 * Hub WebSocket para sincronização em tempo real por sala de sessão.
 *
 * - Autentica clientes via mensagem inicial com Bearer token (nunca na URL).
 * - Mantém presença ativa por sala (Mestre e Jogadores).
 * - Filtra dados sensíveis por papel (notas do Mestre nunca vazam para jogadores).
 */

import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from './db.ts';
import { getMemberRole, resolveUserFromToken } from './auth.ts';
import { sanitizeMapStateForPlayer } from '../src/shared/mapUtils.ts';
import type {
  CampaignRole,
  Character,
  ChatMessage,
  CombatActionEvent,
  DiceRollRecord,
  MapState,
  RoomParticipant,
  SessionEventRecord,
  SessionRoom,
} from '../src/shared/types.ts';

interface RoomClient {
  ws: WebSocket;
  userId: string;
  userName: string;
  role: CampaignRole;
  sessionId: string;
  campaignId: string;
  connectedAt: string;
}

export class RealtimeHub {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<RoomClient>>();

  constructor(httpServer: HttpServer) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    this.wss.on('connection', (ws) => this.handleConnection(ws));
  }

  private handleConnection(ws: WebSocket): void {
    let client: RoomClient | null = null;

    // Fecha conexões não autenticadas após 10 segundos
    const authTimeout = setTimeout(() => {
      if (!client && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Tempo limite de autenticação excedido.');
      }
    }, 10000);

    ws.on('message', (raw) => {
      try {
        const payload = JSON.parse(String(raw)) as {
          type?: string;
          token?: string;
          sessionId?: string;
        };

        if (payload.type === 'ping') {
          this.send(ws, { type: 'pong' });
          return;
        }

        if (payload.type === 'join' && payload.token && payload.sessionId) {
          const resolved = resolveUserFromToken(payload.token);
          if (!resolved) {
            this.send(ws, { type: 'error', message: 'Token de sessão inválido.' });
            ws.close(4003, 'Não autorizado.');
            return;
          }

          const sessionRow = db
            .prepare(`SELECT id, campaign_id FROM sessions WHERE id = ?`)
            .get(payload.sessionId) as { id: string; campaign_id: string } | undefined;

          if (!sessionRow) {
            this.send(ws, { type: 'error', message: 'Sala de sessão não encontrada.' });
            ws.close(4004, 'Sala inexistente.');
            return;
          }

          const role = getMemberRole(sessionRow.campaign_id, resolved.user.id);
          if (!role) {
            this.send(ws, { type: 'error', message: 'Você não pertence a esta campanha.' });
            ws.close(4003, 'Acesso negado.');
            return;
          }

          clearTimeout(authTimeout);

          // Remove vínculo anterior se o mesmo socket mudar de sala
          if (client) {
            this.detachClient(client);
          }

          client = {
            ws,
            userId: resolved.user.id,
            userName: resolved.user.name,
            role,
            sessionId: sessionRow.id,
            campaignId: sessionRow.campaign_id,
            connectedAt: new Date().toISOString(),
          };

          if (!this.rooms.has(client.sessionId)) {
            this.rooms.set(client.sessionId, new Set());
          }
          this.rooms.get(client.sessionId)!.add(client);

          this.send(ws, {
            type: 'joined',
            sessionId: client.sessionId,
            role: client.role,
          });
          this.broadcastPresence(client.sessionId);
        }
      } catch {
        this.send(ws, { type: 'error', message: 'Mensagem WebSocket inválida.' });
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (client) {
        this.detachClient(client);
        client = null;
      }
    });

    ws.on('error', () => {
      clearTimeout(authTimeout);
      if (client) {
        this.detachClient(client);
        client = null;
      }
    });
  }

  private detachClient(client: RoomClient): void {
    const room = this.rooms.get(client.sessionId);
    if (!room) return;
    room.delete(client);
    if (room.size === 0) {
      this.rooms.delete(client.sessionId);
    } else {
      this.broadcastPresence(client.sessionId);
    }
  }

  private send(ws: WebSocket, data: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }

  public getRoomParticipants(sessionId: string): RoomParticipant[] {
    const room = this.rooms.get(sessionId);
    if (!room) return [];

    const uniqueByUser = new Map<string, RoomParticipant>();
    for (const c of room) {
      if (!uniqueByUser.has(c.userId)) {
        uniqueByUser.set(c.userId, {
          userId: c.userId,
          name: c.userName,
          role: c.role,
          connectedAt: c.connectedAt,
        });
      }
    }

    return Array.from(uniqueByUser.values()).sort((a, b) => {
      if (a.role === b.role) return a.name.localeCompare(b.name);
      return a.role === 'gm' ? -1 : 1;
    });
  }

  public broadcastPresence(sessionId: string): void {
    const room = this.rooms.get(sessionId);
    if (!room) return;
    const participants = this.getRoomParticipants(sessionId);
    for (const client of room) {
      this.send(client.ws, {
        type: 'room:presence',
        sessionId,
        participants,
      });
    }
  }

  public broadcastSessionUpdated(session: SessionRoom): void {
    const room = this.rooms.get(session.id);
    if (!room) return;
    const playerSafeSession: SessionRoom = {
      ...session,
      gmNotes: undefined,
    };

    for (const client of room) {
      this.send(client.ws, {
        type: 'session:updated',
        session: client.role === 'gm' ? session : playerSafeSession,
      });
    }
  }

  public broadcastChatMessage(message: ChatMessage): void {
    const room = this.rooms.get(message.sessionId);
    if (!room) return;
    for (const client of room) {
      this.send(client.ws, {
        type: 'chat:message',
        message,
      });
    }
  }

  public broadcastMapUpdated(sessionId: string, fullMapState: MapState): void {
    const room = this.rooms.get(sessionId);
    if (!room) return;
    for (const client of room) {
      const payloadMap =
        client.role === 'gm'
          ? fullMapState
          : sanitizeMapStateForPlayer(fullMapState, client.userId);
      this.send(client.ws, {
        type: 'map:updated',
        mapState: payloadMap,
      });
    }
  }

  public broadcastSessionEvent(event: SessionEventRecord): void {
    const room = this.rooms.get(event.sessionId);
    if (!room) return;
    for (const client of room) {
      if (event.gmOnly && client.role !== 'gm') continue;
      this.send(client.ws, {
        type: 'session:event',
        event,
      });
    }
  }

  public broadcastDiceRoll(roll: DiceRollRecord): void {
    const room = this.rooms.get(roll.sessionId);
    if (!room) return;
    for (const client of room) {
      if (roll.isSecretGmRoll && client.role !== 'gm') continue;
      this.send(client.ws, {
        type: 'dice:rolled',
        roll,
      });
    }
  }

  public broadcastCombatAction(
    sessionId: string,
    combatAction: CombatActionEvent,
    fullMapState: MapState
  ): void {
    const room = this.rooms.get(sessionId);
    if (!room) return;
    for (const client of room) {
      if (client.role === 'gm') {
        this.send(client.ws, {
          type: 'combat:action',
          combatAction,
        });
        continue;
      }
      if (combatAction.gmOnly) continue;
      const safeMap = sanitizeMapStateForPlayer(fullMapState, client.userId);
      const visibleIds = new Set(safeMap.tokens.map((t) => t.id));
      const attackerVisible = visibleIds.has(combatAction.attackerTokenId);
      const targetVisible =
        !combatAction.targetTokenId || visibleIds.has(combatAction.targetTokenId);
      if (attackerVisible && targetVisible) {
        this.send(client.ws, {
          type: 'combat:action',
          combatAction,
        });
      }
    }
  }

  public broadcastCharacterEvent(
    campaignId: string,
    eventType: 'character:upserted' | 'character:deleted',
    payload: { character?: Character; characterId?: string }
  ): void {
    for (const room of this.rooms.values()) {
      for (const client of room) {
        if (client.campaignId !== campaignId) continue;
        // NPCs ficam visíveis apenas ao Mestre nesta etapa
        if (
          eventType === 'character:upserted' &&
          payload.character?.isNpc &&
          client.role !== 'gm'
        ) {
          continue;
        }
        this.send(client.ws, {
          type: eventType,
          ...payload,
        });
      }
    }
  }
}
