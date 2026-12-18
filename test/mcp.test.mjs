import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { version,displayModes } from '../plugins/stellaris/server/view.mjs';
import pkg from '../package.json' with {type:'json'};

test('MCP stdio, isolated runs, panel resource, persisted revision and real server restart',{timeout:12000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'stellaris-mcp-'));
  let child, stream, seq=0;
  function start(){
    child=spawn(process.execPath,[resolve('plugins/stellaris/server/mcp.mjs')],{
      env:{...process.env,STELLARIS_DATA:dir},cwd:dir,windowsHide:true});
    stream=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  }
  async function stop(){
    if(!child||child.exitCode!==null)return;
    const ended=once(child,'exit');
    child.stdin.end();
    await ended;
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true,maxRetries:4})});
  async function request(method,params={}){
    const id=++seq;
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    const response=JSON.parse((await stream.next()).value);
    assert.equal(response.id,id);
    assert.equal(response.error,undefined);
    return response.result;
  }
  const tool=(name,args)=>request('tools/call',{name,arguments:args});
  start();
  const init=await request('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'test',version:'1.0'},capabilities:{}});
  assert.equal(init.protocolVersion,'2025-11-25');
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  assert.equal(init.serverInfo.version,pkg.version);
  const catalog=(await request('tools/list')).tools;
  assert.equal(catalog.length,4);
  for (const entry of catalog) {
    const visibility=entry._meta.ui.visibility;
    assert.ok(visibility.includes('model'));
    assert.equal(visibility.includes('app'),entry.annotations.readOnlyHint);
  }
  const board=catalog.find(t=>t.name==='stellaris_board');
  assert.deepEqual(board._meta['openai/ui'],{entrypoints:[{type:'thread'}]});
  const uri=board._meta.ui.resourceUri;
  assert.equal(uri,'ui://stellaris/board-'+version+'.html');
  assert.equal(board._meta['openai/outputTemplate'],uri);
  assert.equal((await request('resources/list')).resources[0].uri,uri);
  const resource=(await request('resources/read',{uri})).contents[0];
  assert.equal(resource.mimeType,'text/html;profile=mcp-app');
  assert.deepEqual(resource._meta['openai/ui'],{preferredDisplayMode:'fullscreen',availableDisplayModes:displayModes});
  assert.equal(resource._meta.ui.preferredDisplayMode,'fullscreen');
  for(const oldUri of ['ui://stellaris/board-0.1.3.html','ui://superswarm/board-v1.html','ui://superswarm/board-0.1.1.html','ui://superswarm/board-0.1.2.html']){
    const legacy=(await request('resources/read',{uri:oldUri})).contents[0];
    assert.equal(legacy.uri,oldUri);
    assert.equal(legacy.text,resource.text);
  }
  for(const tab of ['overview','board','members','graph'])assert.ok(resource.text.includes('id="tab-'+tab+'"'));
  assert.match(resource.text,/ui\/initialize/);
  const {runId}=(await tool('stellaris_start',{title:'private',taskA:'a',taskB:'b'})).structuredContent;
  assert.match(runId,/^[a-f0-9]{32}$/);
  assert.ok((await tool('stellaris_board',{})).structuredContent.demo);
  assert.ok((await tool('stellaris_read',{})).isError);
  assert.equal((await tool('stellaris_post',{runId,task:'B',action:'submit',text:'valid',evidence:'match'})).structuredContent.tasks.B.revision,1);
  await stop();start();
  await request('initialize',{protocolVersion:'2025-06-18',clientInfo:{name:'codex-mcp-client',version:'0.178.0-alpha.5'},capabilities:{}});
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const codexBoard=(await request('tools/list')).tools.find(t=>t.name==='stellaris_board');
  assert.deepEqual(codexBoard._meta['openai/ui'],{entrypoints:[{type:'thread'}],preferredModelDisplayMode:'fullscreen'});
  const read=(await tool('stellaris_board',{runId})).structuredContent;
  assert.equal(read.events.length,3);
  assert.equal(read.events.at(-1).text,'valid');
  assert.ok((await tool('stellaris_post',{runId,task:'B',action:'reject',text:'no revision',evidence:'mismatch'})).isError);
  assert.equal((await tool('stellaris_read',{runId})).structuredContent.tasks.B.state,'review');
});
