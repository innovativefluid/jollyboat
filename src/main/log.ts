// A small log for diagnostics: the last few hundred lines from the main process and the
// `[jollyboat]` warnings the page side reports, in memory (the diagnostics block) and in a file
// next to the settings (jollyboat.log, the run before it in jollyboat.log.old), so a start that
// never got as far as a window leaves something to look at. No addresses or names go in here.
// JOLLYBOAT_DEBUG=1 also prints the lines.

import { appendFile, appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

const MAX = 300;
const lines: string[] = [];

// the file: lines wait up to two seconds and go out together; while starting (and for anything
// that may be the last thing said) they are written at once
const MAX_FILE = 256 * 1024;
let file: string | null = null;
let written = 0;
let waiting: string[] = [];
let timer: NodeJS.Timeout | null = null;
let eager = true;

const put = (text: string, now: boolean) => {
  if (!file) return;
  written += text.length;
  // (a long run: start over rather than grow without end)
  if (written > MAX_FILE) {
    try {
      renameSync(file, `${file}.old`);
    } catch {
      /* it keeps growing a little */
    }
    written = text.length;
  }
  try {
    if (now) appendFileSync(file, text);
    else appendFile(file, text, () => undefined);
  } catch {
    file = null; // no log file then (a read-only folder, a full disk)
  }
};

/** what is waiting goes to the file now (before quitting, after an error) */
export const flushLog = () => {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!waiting.length) return;
  const text = waiting.join('');
  waiting = [];
  put(text, true);
};

/** from here on the log also goes to this file; the one from the run before is kept beside it */
export const openLogFile = (path: string, header: string) => {
  try {
    mkdirSync(dirname(path), { recursive: true });
    try {
      if (statSync(path).size > 0) renameSync(path, `${path}.old`);
    } catch {
      /* the first run */
    }
    file = path;
    written = 0;
    put(`${new Date().toISOString()} ${header}\n${lines.map((l) => `${l}\n`).join('')}`, true);
  } catch {
    file = null;
  }
};

/** the start is over: lines may wait a moment from now on */
export const logSettled = () => {
  eager = false;
};

export const logFile = () => file;

export const log = (tag: string, ...parts: unknown[]) => {
  const text = parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  const line = `${new Date().toISOString().slice(11, 23)} [${tag}] ${text}`;

  lines.push(line);
  if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  if (process.env.JOLLYBOAT_DEBUG) console.log(line);
  if (!file) return;
  if (eager || tag === 'error') {
    flushLog();
    put(`${line}\n`, true);
    return;
  }
  waiting.push(`${line}\n`);
  timer ??= setTimeout(flushLog, 2000);
  timer.unref?.();
};

export const recentLog = (n = 120) => lines.slice(-n);
