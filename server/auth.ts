/**
 * Autenticação segura no servidor (scrypt + tokens Bearer opacos em banco)
 * e controle de acesso baseado em papel por campanha (Mestre vs Jogador).
 */

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';
import type { CampaignRole, User } from '../src/shared/types.ts';

export interface AuthenticatedRequest extends Request {
  user?: User;
  authTokenHash?: string;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 dias

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derivedBuf.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, keyBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createAuthSession(userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  db.prepare(
    `INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(tokenHash, userId, expiresAt.toISOString(), now.toISOString());

  return rawToken;
}

export function revokeAuthSession(tokenHash: string): void {
  db.prepare(`DELETE FROM auth_sessions WHERE token_hash = ?`).run(tokenHash);
}

export function resolveUserFromToken(rawToken: string): { user: User; tokenHash: string } | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = hashToken(rawToken);

  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.created_at, s.expires_at
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | { id: string; name: string; email: string; role?: string; created_at: string; expires_at: string }
    | undefined;

  if (!row) return null;

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    revokeAuthSession(tokenHash);
    return null;
  }

  return {
    tokenHash,
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role === 'gm' ? 'gm' : 'player',
      createdAt: row.created_at,
    },
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação necessária para acessar este recurso.' });
    return;
  }

  const rawToken = header.slice('Bearer '.length).trim();
  const resolved = resolveUserFromToken(rawToken);

  if (!resolved) {
    res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
    return;
  }

  req.user = resolved.user;
  req.authTokenHash = resolved.tokenHash;
  next();
}

export function getMemberRole(campaignId: string, userId: string): CampaignRole | null {
  const row = db
    .prepare(
      `SELECT role FROM campaign_members WHERE campaign_id = ? AND user_id = ?`
    )
    .get(campaignId, userId) as { role: CampaignRole } | undefined;

  return row ? row.role : null;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let partA = '';
  let partB = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 3; i++) {
    partA += chars[bytes[i] % chars.length];
    partB += chars[bytes[i + 3] % chars.length];
  }
  return `${partA}-${partB}`;
}
