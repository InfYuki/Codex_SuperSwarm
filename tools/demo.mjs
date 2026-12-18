import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { page } from '../plugins/stellaris/server/view.mjs';
import { teamExample } from '../plugins/stellaris/server/team-example.mjs';
import recorded from '../examples/native-team.json' with {type:'json'};

const folder = new URL('../dist/', import.meta.url);
mkdirSync(folder, {recursive:true});
const out = new URL('Stellaris.html', folder);
writeFileSync(out, page({mode:'sample',run:teamExample()}));
writeFileSync(new URL('Stellaris-recorded.html', folder), page({mode:'native',...recorded}));
console.log('Open in a browser:', fileURLToPath(out));
