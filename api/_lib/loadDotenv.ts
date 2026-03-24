import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from 'dotenv';

let loaded = false;

/** 로컬·vercel dev: 프로젝트 루트의 .env / .env.local 을 process.env 에 반영 */
export function loadProjectDotenv(): void {
  if (loaded) return;
  loaded = true;
  const root = process.cwd();
  const envFile = join(root, '.env');
  const localFile = join(root, '.env.local');
  if (existsSync(envFile)) config({ path: envFile });
  if (existsSync(localFile)) config({ path: localFile, override: true });
}
