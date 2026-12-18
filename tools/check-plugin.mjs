// No model turns. --installed uses the current profile, never installs or creates runs.
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync,readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openAppServer,isolatedEnv } from './probe.mjs';
import { version, displayModes, page } from '../plugins/stellaris/server/view.mjs';

const installed = process.argv.includes('--installed');
const root = fileURLToPath(new URL('../',import.meta.url));
const parent = realpathSync(tmpdir());
const home = mkdtempSync(join(parent,'stellaris-install-'));
const marketplacePath = join(root,'.agents','plugins','marketplace.json');
let rpc;
try {
  rpc = await openAppServer({cwd:home,env:installed ? {} : isolatedEnv(home),inheritEnv:installed,
    experimentalApi:true,timeoutMs:30000});
  const {request}=rpc;
  if (!installed) {
    await request('marketplace/add',{source:root});
    await request('plugin/install',{marketplacePath,pluginName:'stellaris'});
  }
  const {thread}=await request('thread/start',{cwd:home,ephemeral:true,approvalPolicy:'never',sandbox:'read-only'});
  const inventory=await request('mcpServerStatus/list',{threadId:thread.id,serverName:'stellaris'});
  const server=inventory.data.find(s=>s.name==='stellaris');
  assert.ok(server,'A fresh local thread cannot see the stellaris MCP server. Check the plugin is enabled.');
  assert.deepEqual(Object.keys(server.tools).sort(),['stellaris_board','stellaris_post','stellaris_read','stellaris_start']);
  const board=server.tools.stellaris_board;
  assert.ok(server.tools.stellaris_start.inputSchema.properties.workers);
  assert.ok(server.tools.stellaris_post.inputSchema.properties.action.enum.includes('set_reviewers'));
  assert.equal(board._meta['openai/ui'].entrypoints[0].type,'thread');
  if (/^0\.(177|178)\./.test(rpc.codexVersion)) {
    assert.equal(board._meta['openai/ui'].preferredModelDisplayMode,'fullscreen');
  }
  assert.ok(board._meta.ui.resourceUri.endsWith('/board-'+version+'.html'),'Wrong installed resource version.');
  for (const t of Object.values(server.tools)) assert.ok(t._meta.ui.visibility.includes('model'), t.name);
  assert.ok(server.tools.stellaris_read._meta.ui.visibility.includes('app'));
  const {data}=await request('skills/list',{cwds:[home]});
  const skill=data.flatMap(s=>s.skills).find(s=>s.enabled && s.name==='stellaris:stellaris');
  assert.ok(skill);
  assert.ok(readFileSync(skill.path).equals(readFileSync(join(root,'plugins/stellaris/skills/stellaris/SKILL.md'))));
  const tool=(name,args)=>request('mcpServer/tool/call',{threadId:thread.id,server:'stellaris',tool:name,arguments:args});
  const demo=await tool('stellaris_board',{});
  assert.ok(!demo.isError && demo.structuredContent.demo);
  if (!installed) {
    const start=await tool('stellaris_start',{title:'Smoke test',taskA:'A',taskB:'B'});
    assert.ok(!start.isError);
    const {runId}=start.structuredContent;
    assert.ok(/^[a-f0-9]{32}$/.test(runId));
    const result=await tool('stellaris_post',{runId,task:'A',action:'submit',text:'ok',evidence:'local'});
    assert.equal(result.structuredContent.tasks.A.revision,1);
    const panel=await tool('stellaris_board',{runId});
    assert.ok(!panel.isError&&panel.structuredContent.runId===runId);
    assert.deepEqual((await tool('stellaris_read',{runId})).structuredContent,panel.structuredContent);

    // Exercise the public tools as loaded by Codex, not a direct import of the ledger.
    const first=await tool('stellaris_start',{title:'Migration',workers:[
      {id:'DB',role:'Database engineer',task:'Check schema'}]});
    const id=first.structuredContent.runId;
    assert.equal(first.structuredContent.seq,1);
    const record=async (action,fields={},valid=true)=>{
      const response=await tool('stellaris_post',{runId:id,action,text:action,...fields});
      assert.equal(!response.isError,valid,'Unexpected result for '+action);
      return response.structuredContent;
    };
    await record('add_verifier',{member:'QA',role:'Quality'});
    await record('add_worker',{member:'UI',role:'Client engineer',text:'Check client'});
    await record('set_reviewers',{task:'DB',reviewers:['QA']});
    const submit=await record('submit',{member:'DB',task:'DB',evidence:'DDL'});
    const oldVote={member:'QA',task:'DB',revision:1,round:submit.tasks.DB.round,evidence:'Checked'};
    await record('add_verifier',{member:'AUDIT',role:'Data integrity'});
    const expanded=await record('set_reviewers',{task:'DB',reviewers:['QA','AUDIT']});
    await record('accept',oldVote,false);
    const vote={...oldVote,round:expanded.tasks.DB.round};
    const partial=await record('accept',vote);
    assert.equal(partial.tasks.DB.state,'review');
    await record('accept',{...vote,member:'AUDIT'});
    await record('release',{member:'DB',resource:'idle'});
    await record('submit',{member:'UI',task:'UI',evidence:'Trace'});
    await record('accept',{member:'QA',task:'UI',revision:1,round:1,evidence:'Reproduced'});
    assert.equal((await record('finish')).done,true);
    const final=(await tool('stellaris_board',{runId:id})).structuredContent;
    assert.equal(final.members.DB.resource,'idle');
    assert.deepEqual(final.tasks.DB.approvals,['QA','AUDIT']);
    assert.deepEqual((await tool('stellaris_read',{runId:id})).structuredContent,final);
    console.log('PASS dynamic Codex tools: 1→2 workers, 1→2 reviewers, stale vote rejected, released and retained');
  }
  const resource=await request('mcpServer/resource/read',{threadId:thread.id,server:'stellaris',uri:board._meta.ui.resourceUri});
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
