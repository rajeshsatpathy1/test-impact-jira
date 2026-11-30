// Generates a random ingest token and writes it to .env (never printed).
// Refuses to overwrite an existing token so a working setup is not broken by accident.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const envPath = new URL('../.env', import.meta.url);
const existing = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';

if (/^INGEST_TOKEN=.+/m.test(existing)) {
  console.log('.env already has INGEST_TOKEN; leaving it unchanged.');
} else {
  const token = randomBytes(32).toString('hex'); // 256 bits of randomness
  const prefix = existing && !existing.endsWith('\n') ? '\n' : '';
  writeFileSync(envPath, `${existing}${prefix}INGEST_TOKEN=${token}\n`);
  console.log('Wrote INGEST_TOKEN to .env (value not shown).');
}
