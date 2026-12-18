import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { sample } from './fixture.mjs';
import { teamExample } from './team-example.mjs';
import { applyTeamEvent } from './team.mjs';
import { exampleEnglish } from './example-en.mjs';

export const { version } = JSON.parse(readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));
export const displayModes = ['inline', 'fullscreen'];

function asset(file) {
  return readFileSync(new URL('../ui/' + file, import.meta.url), 'utf8');
}

export function page(payload = {mode:'mcp', run:teamExample()}) {
  // No part of a submitted message is interpreted as HTML, even in exported reports.
  const demo = payload.example==='recording' ||
    (payload.run.runId==='demo' && isDeepStrictEqual(payload.run, payload.run.format===2?teamExample():sample()));
  const parts = {
    STYLE: ['style.css','atlas.css'].map(asset).join('\n'),
    SCRIPT: ["'use strict'",applyTeamEvent.toString(),
      ...['common.js','i18n.js','roster.js','atlas.js','board.js',...(payload.mode === 'mcp' ? ['bridge.js'] : [])]
        .map(asset)].join(';\n'),
    DATA: JSON.stringify({...payload, version, displayModes, exampleEnglish:demo?exampleEnglish:undefined})
      .replaceAll('<', '\\u003c')
  };
  return asset('board.html').replace(/\/\*(STYLE|DATA|SCRIPT)\*\//g, (_,key)=>parts[key]);
}
