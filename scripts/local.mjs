import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';

const PROJECT = 'demo-geo-remote-clock';
const javaRoot = process.env.GEO_JAVA_DIR || 'C:/geo/tools/jre25';
const env = { ...process.env };

if (existsSync(javaRoot)) {
  const home = readdirSync(javaRoot).find((name) => existsSync(join(javaRoot, name, 'bin')));
  if (home) {
    const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
    env[key] = join(javaRoot, home, 'bin') + delimiter + env[key];
  }
}

const inner = {
  rules: ['firestore', 'npx vitest run --project rules'],
  import: ['firestore', 'node scripts/import-check.mjs'],
  app: ['auth,firestore', 'node scripts/seed.mjs && npx vite --mode emulator']
}[process.argv[2]];

if (!inner) {
  console.error('Use: node scripts/local.mjs rules | app | import');
  process.exit(1);
}

const child = spawn(
  `npx firebase emulators:exec --project ${PROJECT} --only ${inner[0]} "${inner[1]}"`,
  { shell: true, stdio: 'inherit', env }
);
child.on('exit', (code) => process.exit(code ?? 1));
