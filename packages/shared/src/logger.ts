type LogLevel = 'debug' | 'info' | 'warn' | 'error';

function writeLog(level: LogLevel, msg: string, meta?: unknown): void {
  const ts = new Date().toISOString();
  const suffix = meta !== undefined ? ` ${JSON.stringify(meta)}` : '';
  process.stderr.write(`[${ts}] [${level.toUpperCase()}] ${msg}${suffix}\n`);
}

export const logger = {
  debug: (msg: string, meta?: unknown) => writeLog('debug', msg, meta),
  info: (msg: string, meta?: unknown) => writeLog('info', msg, meta),
  warn: (msg: string, meta?: unknown) => writeLog('warn', msg, meta),
  error: (msg: string, meta?: unknown) => writeLog('error', msg, meta),
};
