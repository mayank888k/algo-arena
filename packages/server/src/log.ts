import type { LogLevel } from "./config.js";

export type LogFields = Record<string, string | number | boolean | null | undefined>;

export interface LogSink {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface Logger {
  readonly level: LogLevel;
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

const LEVEL_WEIGHT: Record<Exclude<LogLevel, "silent">, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/** Defense in depth: never emit values under these keys, even by accident. */
const SECRET_KEY = /token|secret|password|authorization|cookie/i;

function serializeFields(fields: LogFields | undefined): string {
  if (!fields) return "";
  const safe: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    safe[key] = SECRET_KEY.test(key) ? "[redacted]" : value;
  }
  return Object.keys(safe).length > 0 ? ` ${JSON.stringify(safe)}` : "";
}

export function createLogger(level: LogLevel, sink: LogSink = console): Logger {
  const minWeight = level === "silent" ? Number.POSITIVE_INFINITY : LEVEL_WEIGHT[level];

  const emit = (method: Exclude<LogLevel, "silent">, message: string, fields?: LogFields) => {
    if (LEVEL_WEIGHT[method] < minWeight) return;
    sink[method](`[algo-arena] ${message}${serializeFields(fields)}`);
  };

  return {
    level,
    debug: (message, fields) => emit("debug", message, fields),
    info: (message, fields) => emit("info", message, fields),
    warn: (message, fields) => emit("warn", message, fields),
    error: (message, fields) => emit("error", message, fields),
  };
}
