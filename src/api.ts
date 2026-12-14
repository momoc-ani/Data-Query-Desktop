import { invoke, isTauri } from "@tauri-apps/api/core";
export type Kind = "sqlite" | "mysql" | "postgres";
export interface DatabaseListEntry {
  name: string;
  enabled: boolean;
  autoOpen: boolean;
}
export interface MysqlDatabaseList {
  enabled: boolean;
  entries: DatabaseListEntry[];
}
export interface MysqlAdvanced {
  characterSet: string; encoding: string;
  keepaliveEnabled: boolean; keepaliveSeconds: number;
  connectionTimeoutEnabled: boolean; connectionTimeoutSeconds: number;
  readTimeoutEnabled: boolean; readTimeoutSeconds: number;
  writeTimeoutEnabled: boolean; writeTimeoutSeconds: number;
  compression: boolean; autoConnect: boolean; socketEnabled: boolean; socketPath: string;
  sessionLimitEnabled: boolean; sessionLimit: number; initialQueries: string;
}
export interface MysqlSsl {
  useSsl: boolean;
  transportConfigured?: boolean;
  useAuthentication: boolean;
  clientKey: string;
  clientCertificate: string;
  caCertificate: string;
  verifyServerCertificate: boolean;
  specifiedCipher: string;
}
export const defaultMysqlSsl: MysqlSsl = {
  useSsl: false, useAuthentication: false, clientKey: "", clientCertificate: "",
  caCertificate: "", verifyServerCertificate: false, specifiedCipher: "",
};
export const defaultMysqlAdvanced: MysqlAdvanced = {
  characterSet: "Auto", encoding: "65001 - [utf-8] Unicode (UTF-8)",
  keepaliveEnabled: false, keepaliveSeconds: 240,
  connectionTimeoutEnabled: true, connectionTimeoutSeconds: 30,
  readTimeoutEnabled: false, readTimeoutSeconds: 30,
  writeTimeoutEnabled: true, writeTimeoutSeconds: 30,
  compression: false, autoConnect: false, socketEnabled: false,
  socketPath: "/tmp/mysql.sock", sessionLimitEnabled: false, sessionLimit: 0,
  initialQueries: "",
};
export interface Profile {
  id: string;
  name: string;
  kind: Kind;
  host: string;
  port: number;
  username: string;
  savePassword?: boolean;
  database: string;
  path: string;
  remarks?: string;
  mysqlDatabases?: MysqlDatabaseList;
  mysqlAdvanced?: MysqlAdvanced;
  mysqlSsl?: MysqlSsl;
}
export interface DbObject {
  name: string;
  schema: string;
  kind: "table" | "view";
}
export type Cell = unknown;
export interface Result {
  columns: { name: string; dataType: string }[];
  rows: Cell[][];
  affectedRows: number;
  elapsedMs: number;
  truncated: boolean;
}
export interface Field {
  name: string;
  dataType: string;
  nullable: boolean;
  primaryKey: boolean;
  defaultValue: string | null;
}
export interface CellEdit {
  keys: [string, Cell][];
  column: string;
  original: Cell;
  value: Cell;
}
export interface Saved {
  id: string;
  name: string;
  sql: string;
}
export const drivers = {
  sqlite: "SQLite",
  mysql: "MySQL",
  postgres: "PostgreSQL",
};

/** Call a desktop command with its typed result. */
export const call = <T>(name: string, args?: Record<string, unknown>): Promise<T> => {
  if (!isTauri()) return Promise.reject(new Error("请在 QueryDesk 桌面程序中执行数据库操作。Open the desktop app for database operations."));
  return invoke<T>(name, args);
};

/** Render a database value without truncating its precision. */
export function cellText(value: unknown) {
  if (value === null || value === undefined) return "NULL";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
