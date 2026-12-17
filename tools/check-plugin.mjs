// Installation test against a disposable Codex profile; no model calls.
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync,readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openAppServer,isolatedEnv } from './probe.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const parent = realpathSync(tmpdir());
const home = mkdtempSync(join(parent,'superswarm-install-'));
const marketplacePath = join(root,'.agents','plugins','marketplace.json');
let rpc;
try {
  rpc = await openAppServer({cwd:home,env:isolatedEnv(home),inheritEnv:false,
    experimentalApi:true,timeoutMs:30000});
  const {request}=rpc;
  await request('marketplace/add',{source:root});
  await request('plugin/install',{marketplacePath,pluginName:'super-swarm'});
  const {thread}=await request('thread/start',{cwd:home,ephemeral:true,approvalPolicy:'never',sandbox:'read-only'});
  const inventory=await request('mcpServerStatus/list',{threadId:thread.id,serverName:'superswarm'});
  const server=inventory.data.find(s=>s.name==='superswarm');
  assert.deepEqual(Object.keys(server.tools).sort(),['swarm_board','swarm_post','swarm_read','swarm_start']);
  const board=server.tools.swarm_board;
  assert.equal(board._meta['openai/ui'].entrypoints[0].type,'thread');
  const {data}=await request('skills/list',{cwds:[home]});
  const skill=data.flatMap(s=>s.skills).find(s=>s.enabled && s.name==='super-swarm:super-swarm');
  assert.ok(skill);
  assert.ok(readFileSync(skill.path).equals(readFileSync(join(root,'plugins/super-swarm/skills/super-swarm/SKILL.md'))));
  const tool=(name,args)=>request('mcpServer/tool/call',{threadId:thread.id,server:'superswarm',tool:name,arguments:args});
  const start=await tool('swarm_start',{title:'Smoke test',taskA:'A',taskB:'B'});
  assert.ok(!start.isError);
  const {runId}=start.structuredContent;
  assert.ok(/^[a-f0-9]{32}$/.test(runId));
  const panel=await tool('swarm_board',{runId});
  assert.ok(!panel.isError&&panel.structuredContent.runId===runId);
  const resource=await request('mcpServer/resource/read',{threadId:thread.id,server:'superswarm',uri:board._meta.ui.resourceUri});
  assert.equal(resource.contents[0].mimeType,'text/html;profile=mcp-app');
  assert.ok(resource.contents[0].text.includes('ui/initialize'));
  console.log('PASS',rpc.codexVersion,skill.name,'+ 4 tools + thread entrypoint + HTML resource');
} finally {
  await rpc?.close();
  if(dirname(realpathSync(home))===parent)rmSync(home,{recursive:true,force:true,maxRetries:5});
}
