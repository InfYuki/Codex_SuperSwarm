import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { page } from '../plugins/stellaris/server/view.mjs';
const recorded = JSON.parse(readFileSync(new URL('../examples/native-run.json',import.meta.url),'utf8'));

const folder = new URL('../dist/', import.meta.url);
mkdirSync(folder, {recursive:true});
const out = new URL('Stellaris.html', folder);
writeFileSync(out, page({mode:'native', example:'recording', ...recorded}));
console.log('Open in a browser:', fileURLToPath(out));
