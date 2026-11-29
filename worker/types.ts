/**
 * Tipagens do ambiente Cloudflare Workers para o backend do Grimório VTT.
 * Define apenas os bindings gratuitos/necessários:
 * - D1 (DB -> grimorio-db) para dados estruturados
 * - Static Assets (ASSETS -> dist/) para o frontend e imagens estáticas
 * - Secret GEMINI_API_KEY (server-side)
 */

import type { User } from '../src/shared/types';

export interface D1ResultMeta {
  changed_db?: boolean;
  changes?: number;
  duration?: number;
  last_row_id?: number;
  rows_read?: number;
  rows_written?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1ResultMeta;
  error?: string;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<Array<D1Result<T>>>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

export interface AssetsFetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface WorkerEnv {
  /** Banco de dados relacional Cloudflare D1 principal (grimorio-db) */
  DB: D1Database;
  /** Binding D1 legado preservado temporariamente no wrangler.jsonc (não utilizado nas novas operações) */
  My_Grimorio?: D1Database;
  /** Binding de arquivos estáticos do frontend React/Vite e ativos visuais (dist/) */
  ASSETS: AssetsFetcher;
  /** Chave secreta do Gemini cadastrada exclusivamente via Wrangler Secret (nunca exposta ao navegador) */
  GEMINI_API_KEY?: string;
}

export interface AuthContext {
  user: User;
  tokenHash: string;
}
