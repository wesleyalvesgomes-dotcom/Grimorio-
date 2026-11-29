/**
 * Cliente REST da plataforma Grimório VTT.
 * Mantém o token Bearer exclusivamente em memória JS (sem localStorage/sessionStorage).
 */

import type {
  Campaign,
  CampaignDetailData,
  CampaignRole,
  Character,
  CharacterSheetData,
  ChatMessage,
  CombatActionEvent,
  CombatActionPayload,
  DiceRollRecord,
  DieType,
  GrimoireAiModelId,
  GrimoireAssetCategory,
  GrimoireBatchItemResult,
  GrimoireLibraryAsset,
  MapState,
  RoomParticipant,
  RuleSystemId,
  SessionEventCategory,
  SessionEventRecord,
  SessionRoom,
  SessionStatus,
  User,
} from '../shared/types';
import type { CampaignDnd5eRules } from '../rules/dnd5e2024/types';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;

  if (!response.ok) {
    throw new Error(data.error || `Erro na requisição (${response.status}).`);
  }

  return data;
}

export const api = {
  auth: {
    register(payload: { name: string; email: string; password: string; role?: CampaignRole }) {
      return request<{ token: string; user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    login(payload: { email: string; password: string }) {
      return request<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    logout() {
      return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    },
    me() {
      return request<{ user: User }>('/api/auth/me');
    },
  },

  campaigns: {
    list() {
      return request<{ campaigns: Campaign[] }>('/api/campaigns');
    },
    create(payload: { title: string; description: string; systemId: RuleSystemId }) {
      return request<{ campaign: Campaign }>('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    join(inviteCode: string) {
      return request<{ campaignId: string; role: CampaignRole }>('/api/campaigns/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode }),
      });
    },
    get(campaignId: string) {
      return request<{ campaign: CampaignDetailData }>(`/api/campaigns/${campaignId}`);
    },
    createSession(
      campaignId: string,
      payload: { title: string; sceneTitle?: string; sceneDescription?: string }
    ) {
      return request<{ session: SessionRoom }>(`/api/campaigns/${campaignId}/sessions`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    listCharacters(campaignId: string) {
      return request<{ characters: Character[] }>(`/api/campaigns/${campaignId}/characters`);
    },
    createCharacter(
      campaignId: string,
      payload: { name: string; isNpc?: boolean; sheet?: CharacterSheetData }
    ) {
      return request<{ character: Character }>(`/api/campaigns/${campaignId}/characters`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    updateRules(campaignId: string, rules: Partial<CampaignDnd5eRules>) {
      return request<{ rules: CampaignDnd5eRules }>(`/api/campaigns/${campaignId}/rules`, {
        method: 'PATCH',
        body: JSON.stringify({ rules }),
      });
    },
  },

  sessions: {
    get(sessionId: string) {
      return request<{
        session: SessionRoom;
        role: CampaignRole;
        participants: RoomParticipant[];
        messages: ChatMessage[];
        mapState: MapState;
        events: SessionEventRecord[];
        diceRolls: DiceRollRecord[];
      }>(`/api/sessions/${sessionId}`);
    },
    update(
      sessionId: string,
      payload: Partial<{
        title: string;
        sceneTitle: string;
        sceneDescription: string;
        gmNotes: string;
        status: SessionStatus;
        allowPlayerMovement: boolean;
        gridVisible: boolean;
        gridSizePx: number;
      }>
    ) {
      return request<{ session: SessionRoom }>(`/api/sessions/${sessionId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    saveMap(
      sessionId: string,
      payload: {
        mapState: MapState;
        eventSummary?: string;
        eventCategory?: SessionEventCategory;
        gmOnly?: boolean;
      }
    ) {
      return request<{ mapState: MapState; event?: SessionEventRecord }>(
        `/api/sessions/${sessionId}/map`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      );
    },
    moveToken(
      sessionId: string,
      payload: { tokenId: string; x: number; y: number; facingAngle?: number }
    ) {
      return request<{ mapState: MapState; event?: SessionEventRecord }>(
        `/api/sessions/${sessionId}/map/move-token`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    rollDice(
      sessionId: string,
      payload: {
        die: DieType;
        count?: number;
        modifier?: number;
        label?: string;
        rollerName?: string;
        isSecretGmRoll?: boolean;
      }
    ) {
      return request<{ roll: DiceRollRecord }>(`/api/sessions/${sessionId}/rolls`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    sendMessage(sessionId: string, content: string) {
      return request<{ message: ChatMessage }>(`/api/sessions/${sessionId}/chat`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
    },
    combatAction(sessionId: string, payload: CombatActionPayload) {
      return request<{
        combatAction: CombatActionEvent;
        mapState: MapState;
        roll?: DiceRollRecord;
        message?: ChatMessage;
        event?: SessionEventRecord;
        updatedCharacter?: Character;
      }>(`/api/sessions/${sessionId}/combat-action`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
  },

  characters: {
    update(characterId: string, payload: { name: string; sheet: CharacterSheetData }) {
      return request<{ character: Character }>(`/api/characters/${characterId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    },
    delete(characterId: string) {
      return request<{ ok: boolean }>(`/api/characters/${characterId}`, {
        method: 'DELETE',
      });
    },
  },

  library: {
    list() {
      return request<{
        assets: GrimoireLibraryAsset[];
        aiConfigured: boolean;
        artDirection: string;
        availableModels: Array<{ id: GrimoireAiModelId; label: string; description: string }>;
      }>('/api/library/assets');
    },
    create(payload: {
      name: string;
      category: GrimoireAssetCategory;
      description: string;
      promptDetail?: string;
      recommendedSizeCells?: number;
    }) {
      return request<{ asset: GrimoireLibraryAsset }>('/api/library/assets', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    generateOne(assetId: string, model?: GrimoireAiModelId) {
      return request<{ asset: GrimoireLibraryAsset }>(`/api/library/assets/${assetId}/generate`, {
        method: 'POST',
        body: JSON.stringify({ model }),
      });
    },
    generateBatch(payload: { assetIds: string[]; model?: GrimoireAiModelId }) {
      return request<{
        results: GrimoireBatchItemResult[];
        assets: GrimoireLibraryAsset[];
      }>('/api/library/generate-batch', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    delete(assetId: string) {
      return request<{ ok: boolean }>(`/api/library/assets/${assetId}`, {
        method: 'DELETE',
      });
    },
  },

  assets: {
    upload(payload: {
      category: GrimoireAssetCategory | 'portrait';
      name?: string;
      dataUrl: string;
    }) {
      return request<{ fileUrl: string }>('/api/assets/upload', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
  },

  ai: {
    assist(payload: { campaignId: string; prompt: string }) {
      return request<{ text: string }>('/api/ai/assist', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
  },

  health() {
    return request<{
      status: string;
      runtime: string;
      bindings: {
        db: boolean;
        staticAssets: boolean;
        geminiConfigured: boolean;
      };
    }>('/api/health');
  },
};
