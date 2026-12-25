export interface Env {
  DB: D1Database;
  KV: KVNamespace;
  ASSETS: Fetcher;
  EITAA_TOKEN?: string;
  MAX_AUTH_AGE: string;
  REMINDER_PER_DAY: string;
  APP_URL: string;
}

export interface AuthUser {
  id: number;
  first_name: string;
  last_name: string;
  username: string;
  photo_url: string;
  allows_write: boolean;
}

export interface SessionData {
  user_id: number;
  start_param?: string;
  created_at: number;
}

export type AppVariables = {
  user: AuthUser;
  sessionToken: string;
  startParam?: string;
  requestId: string;
};
