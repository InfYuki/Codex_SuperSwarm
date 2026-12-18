// Opt-in: one real, isolated Codex turn with native subagents. Uses ChatGPT allowance.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { openAppServer } from './probe.mjs';
import { serveBoard } from './live.mjs';
import { verifyTeamRun } from './verify-run.mjs';
import { page,version } from '../plugins/stellaris/server/view.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const dist = join(root,'dist');
const plugin = join(root,'plugins','stellaris');
const scratch = realpathSync(tmpdir());
const work = mkdtempSync(join(scratch,'stellaris-run-'));
const started = Date.now();
const observed = new Map(), states = new Map(), activity = [];
let viewer, snapshot, synced = Promise.resolve(), ended = false;
let parent, rpc, turnId, runId, timeout, interruptTimer, finish;
const completed = new Promise(resolve => { finish=resolve; });
function log(...parts) { console.log('+' + Math.floor((Date.now()-started)/1000)+'s',...parts); }
function agent(id) {
  if(!id || id===parent)return;
  if(!observed.has(id))observed.set(id,'agent-'+(observed.size+1));
  return observed.get(id);
}
function status(id,state) {
  const name=agent(id);
  if(!name||!state||states.get(name)===state)return;
  states.set(name,state);
  activity.push({agent:name,kind:state,at:Date.now()});
  log(name,state);
}
async function updateBoard() {
  const result=await rpc.request('mcpServer/tool/call',{threadId:parent,server:'stellaris',tool:'stellaris_read',arguments:{runId}});
  if(result.structuredContent?.runId!==runId)throw new Error('Missing or unexpected run.');
  const safe={...result.structuredContent,runId:'recorded'};
  const report=JSON.stringify(safe);
  if([parent,turnId,runId,...observed.keys()].some(id=>id&&report.includes(id)))
    throw new Error('A task included an internal ID. Export withheld.');
  snapshot=safe;
  if(!viewer) {
    viewer=await serveBoard(()=>({run:snapshot,activity,ended}));
    log('Live board (local only, until this demo ends):',viewer.url);
  }
}
function observe({method,params:p}) {
  if(!parent)return;
  const item=p?.item;
  if(method==='thread/status/changed' && p.threadId!==parent && observed.has(p.threadId))
    status(p.threadId,p.status?.type);
  if(p?.threadId!==parent || (turnId && p.turnId && p.turnId!==turnId))return;
  if(method==='turn/completed'&&(!turnId||p.turn.id===turnId)) {
    finish(p.turn.status);
  }
  if(!item || !['item/started','item/completed'].includes(method))return;
  if(item.type==='subAgentActivity') status(item.agentThreadId,item.kind);
  if(['collabAgentToolCall','collabToolCall'].includes(item.type)){
    const receivers = item.receiverThreadIds ?? [item.receiverThreadId||item.newThreadId];
    const targets = receivers.map(agent).filter(Boolean);
    for (const [id,record] of Object.entries(item.agentsStates||{}))status(id,record.status);
    if(method==='item/completed') {
      log(item.tool,item.status,...targets);
      if(targets.length)activity.push({agent:targets.join(', '),kind:item.tool,at:Date.now()});
    }
  }
  if (item.type==='mcpToolCall' && method==='item/completed' && item.server==='stellaris' &&
      ['stellaris_start','stellaris_board','stellaris_post','stellaris_read'].includes(item.tool)) {
    log(item.tool,item.status);
    if(item.status!=='completed' || item.error)return;
    if(item.tool==='stellaris_start'&&!runId) {
      let id=item.result?.structuredContent?.runId;
      if(!id) {
        try {id=JSON.parse(item.result.content[0].text).runId} catch {return}
      }
      if(/^[a-f0-9]{32}$/.test(id))runId=id;
    }
    if(runId&&['stellaris_start','stellaris_post'].includes(item.tool))
      synced=synced.then(updateBoard).catch(()=>log('Board refresh pending.'));
  }
}
async function interrupt() {
  if (rpc && parent && turnId) {
    if(interruptTimer)return;
    interruptTimer=setTimeout(()=>finish('interrupt unconfirmed'),8000);
    await rpc.request('turn/interrupt',{threadId:parent,turnId},4000).catch(()=>{});
    return;
  }
  finish('interrupted');
}

try {
  // Load this checkout's own Skill and stdio server without editing user configuration.
  rpc=await openAppServer({cwd:work,experimentalApi:true,onNotification:observe,timeoutMs:30000});
  const config={mcp_servers:{stellaris:{command:process.execPath,
    args:[resolve(plugin,'server/mcp.mjs')],env:{STELLARIS_DATA:work}}},'features.shell_tool':false};
  await rpc.request('skills/extraRoots/set',{extraRoots:[join(plugin,'skills')]});
  const {data}=await rpc.request('skills/list',{cwds:[work],forceReload:true});
  const skill=data[0].skills.find(s=>s.enabled && s.name==='stellaris' &&
    realpathSync(s.path)===realpathSync(join(plugin,'skills','stellaris','SKILL.md')));
  if(!skill)throw new Error('Could not register the Stellaris skill from this checkout.');
  const {thread}=await rpc.request('thread/start',{cwd:work,ephemeral:true,sandbox:'read-only',
    approvalPolicy:'never',config});
  parent=thread.id;
  const available=await rpc.request('mcpServerStatus/list',{threadId:parent,serverName:'stellaris'});
  const service=available.data.find(s=>s.name==='stellaris');
  if (!service?.tools.stellaris_start?.inputSchema?.properties?.workers ||
      service.tools.stellaris_board?._meta.ui.resourceUri!=='ui://stellaris/board-'+version+'.html')
    throw new Error('This thread did not load the checkout’s dynamic Stellaris tools.');
  log('Codex',rpc.codexVersion,'ready. Starting native Stellaris test.');
  process.once('SIGINT',interrupt);
  const input=[{type:'text',text:'$stellaris 请实际运行技能末尾的动态组队练习。原生成员依次以独立上下文派发，不继续委派。先派 A 并建动态记录，再增派 B 与 V，B 验收后即退场。若需要修订，先追问原 A，再按技能增派 R2，并请原 V 与 R2 分别独立审查该版。记下各次真实提交、评审与退场，使用 finish 和 stellaris_read 结案。仅用题内数据、原生子代理和 stellaris MCP 工具，不访问文件或外部服务，不写入代理或线程 ID。回复简短。'},
    {type:'skill',name:skill.name,path:skill.path}];
  const {turn}=await rpc.request('turn/start',{threadId:parent,input});
  turnId=turn.id;
  timeout=setTimeout(interrupt,480_000);
  const result=await Promise.race([completed,rpc.closed.then(()=> 'disconnected')]);
  clearTimeout(timeout);
  log('Turn:',result,'| Observed agents:',observed.size);
  if(result!=='completed'||!runId)throw new Error('No completed MCP run. No replay created.');
  await synced;
  await updateBoard();
  const run=snapshot;
  verifyTeamRun({run,activity});
  mkdirSync(dist,{recursive:true});
  const file=join(dist,'Stellaris-native.html');
  // Export just the demo board. Never store raw JSON-RPC, user history, or thread IDs.
  ended=true;
  writeFileSync(file,page({mode:'native',run,activity}));
  log('Saved:',file);
  await new Promise(resolve=>setTimeout(resolve,1500)); // allow the last browser refresh
} catch (error) {
  console.error('Native demo:',error.message);
  process.exitCode=1;
} finally {
  clearTimeout(timeout);
  clearTimeout(interruptTimer);
  process.removeListener('SIGINT',interrupt);
  await rpc?.close();
  await synced;
  await viewer?.close();
  if (dirname(realpathSync(work))===scratch)rmSync(work,{recursive:true,force:true,maxRetries:5});
}
