import pino, { type Logger as PinoLogger } from "pino";
import { REDACTED_PATHS, REDACTION_CENSOR } from "./redaction";

export interface CreateLoggerOptions {
  serviceName: string;
  level?: string;
  pretty?: boolean;
  /// Test-only escape hatch: pino's default destination writes to fd 1
  /// directly (via sonic-boom), bypassing process.stdout.write, so tests
  /// that need to inspect output must supply their own stream instead of
  /// trying to spy on stdout.
  destination?: NodeJS.WritableStream;
}

export type Logger = PinoLogger;

/// Structured logger shared by the API and (conceptually, via a mirrored config)
/// the Python worker's own logging setup. Tracks request/document/job/event IDs
/// via child loggers (see withContext) per spec §53, and redacts sensitive fields
/// at the transport level so no call site can accidentally leak them (spec §52).
export function createLogger(options: CreateLoggerOptions): Logger {
  const {
    serviceName,
    level = process.env.LOG_LEVEL ?? "info",
    pretty = process.env.NODE_ENV === "development",
    destination,
  } = options;

  const pinoOptions = {
    name: serviceName,
    level,
    redact: {
      paths: REDACTED_PATHS,
      censor: REDACTION_CENSOR,
    },
    transport: !destination && pretty
      ? {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "SYS:standard" },
        }
      : undefined,
  };

  return destination ? pino(pinoOptions, destination) : pino(pinoOptions);
}

export interface LogContext {
  requestId?: string;
  documentId?: string;
  jobId?: string;
  eventId?: string;
  accountId?: string;
  [key: string]: unknown;
}

/// Returns a child logger scoped to a given request/job so every subsequent
/// line automatically carries the correlation IDs spec §53 requires.
export function withContext(logger: Logger, context: LogContext): Logger {
  return logger.child(context);
}
