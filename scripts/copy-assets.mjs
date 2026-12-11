import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

const iconSrc = resolve(rootDir, 'nodes/LoginWa/loginwa.svg');
const destinations = [
  resolve(rootDir, 'dist/nodes/LoginWa/loginwa.svg'),
  resolve(rootDir, 'dist/nodes/LoginWaTrigger/loginwa.svg'),
];

for (const dest of destinations) {
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(iconSrc, dest);
}
