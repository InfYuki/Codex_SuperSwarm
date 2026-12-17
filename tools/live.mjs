import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { page } from '../plugins/super-swarm/server/view.mjs';

// Ephemeral, read-only loopback view. The unguessable path is scoped to this run.
export async function serveBoard(getState) {
  const key = '/' + randomBytes(18).toString('hex') + '/';
  let host;
  const server=createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    if (req.method!=='GET'||req.headers.host!==host||!host||![key,key+'state'].includes(req.url)) {
      res.writeHead(404).end();
      return;
    }
    const html=req.url===key;
    res.setHeader('Content-Type',html?'text/html; charset=utf-8':'application/json; charset=utf-8');
    const state=getState();
    res.end(html?page({mode:'live',...state}):JSON.stringify(state));
  });
  await new Promise((ready,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ready));
  host='127.0.0.1:'+server.address().port;
  return {
    url:'http://'+host+key,
    close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})
  };
}
