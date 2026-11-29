/**
 * Cliente WebSocket com reconexão automática e autenticação via mensagem inicial.
 */

import type {
  Character,
  ChatMessage,
  CombatActionEvent,
  DiceRollRecord,
  MapState,
  RoomParticipant,
  SessionEventRecord,
  SessionRoom,
} from '../shared/types';
import { getAuthToken } from './api';

export type RoomSocketEvent =
  | { type: 'connected' }
  | { type: 'disconnected' }
  | { type: 'room:presence'; sessionId: string; participants: RoomParticipant[] }
  | { type: 'session:updated'; session: SessionRoom }
  | { type: 'map:updated'; mapState: MapState }
  | { type: 'combat:action'; combatAction: CombatActionEvent }
  | { type: 'session:event'; event: SessionEventRecord }
  | { type: 'dice:rolled'; roll: DiceRollRecord }
  | { type: 'chat:message'; message: ChatMessage }
  | { type: 'character:upserted'; character: Character }
  | { type: 'character:deleted'; characterId: string };

export class RoomSocketClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private closedManually = false;
  private sessionId: string;
  private onEvent: (event: RoomSocketEvent) => void;

  constructor(sessionId: string, onEvent: (event: RoomSocketEvent) => void) {
    this.sessionId = sessionId;
    this.onEvent = onEvent;
  }

  public connect(): void {
    this.closedManually = false;
    this.openSocket();
  }

  private openSocket(): void {
    const token = getAuthToken();
    if (!token) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          token,
          sessionId: this.sessionId,
        })
      );
      this.onEvent({ type: 'connected' });

      this.heartbeatTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25000);
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data)) as RoomSocketEvent;
        if (
          data.type === 'room:presence' ||
          data.type === 'session:updated' ||
          data.type === 'map:updated' ||
          data.type === 'combat:action' ||
          data.type === 'session:event' ||
          data.type === 'dice:rolled' ||
          data.type === 'chat:message' ||
          data.type === 'character:upserted' ||
          data.type === 'character:deleted'
        ) {
          this.onEvent(data);
        }
      } catch {
        // Ignora frames malformados
      }
    };

    ws.onclose = () => {
      this.clearTimers();
      this.onEvent({ type: 'disconnected' });
      if (!this.closedManually) {
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2500);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private clearTimers(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public disconnect(): void {
    this.closedManually = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
