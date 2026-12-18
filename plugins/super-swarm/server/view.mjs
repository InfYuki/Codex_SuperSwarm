import { readFileSync } from 'node:fs';
import { sample } from './fixture.mjs';

export const { version } = JSON.parse(readFileSync(new URL('../plugin.json', import.meta.url), 'utf8'));
export const displayModes = ['inline', 'fullscreen'];

function asset(file) {
  return readFileSync(new URL('../ui/' + file, import.meta.url), 'utf8');
}

export function page(payload = {mode:'mcp', run:sample()}) {
  // No part of a submitted message is interpreted as HTML, even in exported reports.
  const parts = {
    STYLE: asset('style.css'),
    SCRIPT: ['common.js','atlas.js','board.js',...(payload.mode === 'mcp' ? ['bridge.js'] : [])]
      .map(asset).join('\n'),
    DATA: JSON.stringify({...payload, version, displayModes}).replaceAll('<', '\\u003c')
  };
  return asset('board.html').replace(/\/\*(STYLE|DATA|SCRIPT)\*\//g, (_,key)=>parts[key]);
}
