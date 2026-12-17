// No model turns. --installed uses the current profile, never installs or creates runs.
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync,readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openAppServer,isolatedEnv } from './probe.mjs';
import { version, displayModes, page } from '../plugins/super-swarm/server/view.mjs';

const installed = process.argv.includes('--installed');
const root = fileURLToPath(new URL('../',import.meta.url));
const parent = realpathSync(tmpdir());
const home = mkdtempSync(join(parent,'superswarm-install-'));
const marketplacePath = join(root,'.agents','plugins','marketplace.json');
let rpc;
try {
  rpc = await openAppServer({cwd:home,env:installed ? {} : isolatedEnv(home),inheritEnv:installed,
    experimentalApi:true,timeoutMs:30000});
  const {request}=rpc;
  if (!installed) {
    await request('marketplace/add',{source:root});
    await request('plugin/install',{marketplacePath,pluginName:'super-swarm'});
  }
  const {thread}=await request('thread/start',{cwd:home,ephemeral:true,approvalPolicy:'never',sandbox:'read-only'});
  const inventory=await request('mcpServerStatus/list',{threadId:thread.id,serverName:'superswarm'});
  const server=inventory.data.find(s=>s.name==='superswarm');
  assert.ok(server,'A fresh local thread cannot see the superswarm MCP server. Check the plugin is enabled.');
  assert.deepEqual(Object.keys(server.tools).sort(),['swarm_board','swarm_post','swarm_read','swarm_start']);
  const board=server.tools.swarm_board;
  assert.equal(board._meta['openai/ui'].entrypoints[0].type,'thread');
  if (/^0\.(177|178)\./.test(rpc.codexVersion)) {
    assert.equal(board._meta['openai/ui'].preferredModelDisplayMode,'fullscreen');
  }
  assert.ok(board._meta.ui.resourceUri.endsWith('/board-'+version+'.html'),'Wrong installed resource version.');
  for (const t of Object.values(server.tools)) assert.ok(t._meta.ui.visibility.includes('model'), t.name);
  assert.ok(server.tools.swarm_read._meta.ui.visibility.includes('app'));
  const {data}=await request('skills/list',{cwds:[home]});
  const skill=data.flatMap(s=>s.skills).find(s=>s.enabled && s.name==='super-swarm:super-swarm');
  assert.ok(skill);
  assert.ok(readFileSync(skill.path).equals(readFileSync(join(root,'plugins/super-swarm/skills/super-swarm/SKILL.md'))));
  const tool=(name,args)=>request('mcpServer/tool/call',{threadId:thread.id,server:'superswarm',tool:name,arguments:args});
  const demo=await tool('swarm_board',{});
  assert.ok(!demo.isError && demo.structuredContent.demo);
  if (!installed) {
    const start=await tool('swarm_start',{title:'Smoke test',taskA:'A',taskB:'B'});
    assert.ok(!start.isError);
    const {runId}=start.structuredContent;
    assert.ok(/^[a-f0-9]{32}$/.test(runId));
    const result=await tool('swarm_post',{runId,task:'A',action:'submit',text:'ok',evidence:'local'});
    assert.equal(result.structuredContent.tasks.A.revision,1);
    const panel=await tool('swarm_board',{runId});
    assert.ok(!panel.isError&&panel.structuredContent.runId===runId);
    assert.deepEqual((await tool('swarm_read',{runId})).structuredContent,panel.structuredContent);
  }
  const resource=await request('mcpServer/resource/read',{threadId:thread.id,server:'superswarm',uri:board._meta.ui.resourceUri});
  assert.equal(resource.contents[0].mimeType,'text/html;profile=mcp-app');
  const content=resource.contents[0];
  assert.equal(content.uri,board._meta.ui.resourceUri);
  assert.equal(content._meta['openai/ui'].preferredDisplayMode,'fullscreen');
  assert.deepEqual(content._meta['openai/ui'].availableDisplayModes,displayModes);
  assert.ok(content.text === page(), 'Installed HTML differs from the checkout.');
  console.log('PASS',installed?'installed':'isolated',version,rpc.codexVersion,skill.name,
    '+ 4 model-visible tools + thread entrypoint + sample + fullscreen resource');
  console.log('Scope: fresh local App Server thread. Existing desktop chats and rendering are not tested.');
} finally {
  await rpc?.close();
  assert.equal(dirname(home),parent);
  assert.equal(realpathSync(home),home);
  rmSync(home,{recursive:true,force:true,maxRetries:5});
}
