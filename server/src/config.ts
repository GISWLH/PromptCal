import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(file: string) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvFile(process.env.PROMPTCAL_ENV || path.resolve(import.meta.dirname, '../.env'));

const env = process.env;

export const config = {
  host: env.HOST || '0.0.0.0',
  port: Number(env.PORT || 8790),
  dataDir: path.resolve(env.DATA_DIR || path.resolve(import.meta.dirname, '../data')),
  apiToken: env.API_TOKEN || '',
  tlsCert: env.TLS_CERT || '',
  tlsKey: env.TLS_KEY || '',
  icsSecret: env.ICS_SECRET || '',
  defaultTz: env.APP_TZ || 'Asia/Shanghai',
  syncIntervalSec: Number(env.SYNC_INTERVAL_SEC || 120),
  // Optional bootstrap values; the settings API stores the runtime values in the DB.
  llmBaseUrl: env.LLM_BASE_URL || '',
  llmApiKey: env.LLM_API_KEY || '',
  llmModel: env.LLM_MODEL || '',
};

if (!config.apiToken || config.apiToken.length < 16) {
  console.error('API_TOKEN must be set (>=16 chars) in the environment or .env file');
  process.exit(1);
}
fs.mkdirSync(config.dataDir, { recursive: true });
