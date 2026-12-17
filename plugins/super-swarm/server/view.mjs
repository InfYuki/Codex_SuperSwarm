import { readFileSync } from 'node:fs';
import { sample } from './fixture.mjs';

function asset(file) {
  return readFileSync(new URL('../ui/' + file, import.meta.url), 'utf8');
}

export function page(payload = {mode:'mcp', run:sample()}) {
  // No part of a submitted message is interpreted as HTML, even in exported reports.
  const parts = {
    STYLE: asset('style.css'),
    SCRIPT: asset('board.js'),
    DATA: JSON.stringify(payload).replaceAll('<', '\\u003c')
  };
  return asset('board.html').replace(/\/\*(STYLE|DATA|SCRIPT)\*\//g, (_,key)=>parts[key]);
}
