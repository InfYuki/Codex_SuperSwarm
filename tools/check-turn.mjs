// Exercise the real code-mode tool path without credentials or a model request.
// A loopback-only Responses fixture emits one fixed, read-only tool call.
// Neither the prompt nor the tool output is printed or saved.
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realpathSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import { isolatedEnv, openAppServer } from './probe.mjs';
import { version } from '../plugins/stellaris/server/view.mjs';

const expected = ['stellaris_board','stellaris_post','stellaris_read','stellaris_start'].map(name=>'mcp__stellaris__'+name);
const action = [
  "const names = ALL_TOOLS.map(t=>t.name).filter(n=>n.startsWith('mcp__stellaris__')).sort();",
  'if(names.join(",") !== "' + expected.join(',') + '") throw Error("Missing tools");',
  'text(await tools.mcp__stellaris__stellaris_board({}));'
].join('\n');
let calls = 0;
const local = createServer((req,res)=>{
  req.resume();
  if (req.method !== 'POST' || req.url !== '/v1/responses' || ++calls > 2) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
  const event = data => res.write('event: '+data.type+'\ndata: '+JSON.stringify(data)+'\n\n');
  const response = {id:'resp_'+calls,object:'response'};
  event({type:'response.created',response:{...response,status:'in_progress'}});
  const item = calls === 1
    ? {id:'fc_1',call_id:'call_1',type:'custom_tool_call',name:'exec',input:action}
    : {id:'msg_1',type:'message',role:'assistant',content:[{type:'output_text',text:'ok'}]};
  if (calls===2) event({type:'response.output_item.added',output_index:0,item:{...item,content:[]}});
  event({type:'response.output_item.done',output_index:0,item});
  event({type:'response.completed',response:{...response,status:'completed',output:[]}});
  res.end();
});

const root = fileURLToPath(new URL('../',import.meta.url));
const parent = realpathSync(tmpdir());
const home = mkdtempSync(join(parent,'stellaris-turn-'));
let rpc, deadline, finish;
const complete = new Promise(done=>{finish=done});
const items = [];
try {
  await new Promise((ready,fail)=>local.once('error',fail).listen(0,'127.0.0.1',ready));
  writeFileSync(join(home,'config.toml'),[
    'model = "gpt-5.4"',
    'model_provider = "local_fixture"',
    'cli_auth_credentials_store = "file"',
    'check_for_update_on_startup = false',
    '[analytics]','enabled = false',
    '[model_providers.local_fixture]','name = "Local fixture"',
    'base_url = "http://127.0.0.1:'+local.address().port+'/v1"',
    'wire_api = "responses"','requires_openai_auth = false',
    'request_max_retries = 0','stream_max_retries = 0',
    '[features]','code_mode = true','code_mode_only = true'
  ].join('\n')+'\n');
  const env = {...isolatedEnv(home),NO_PROXY:'127.0.0.1'};
  rpc = await openAppServer({
    cwd:home,env,inheritEnv:false,experimentalApi:true,timeoutMs:30000,
    onNotification({method,params}){
      if (method==='turn/completed') finish(params.turn.status);
      if (['item/started','item/completed'].includes(method) && params.item?.type==='mcpToolCall') {
        items.push(params.item);
      }
    }
  });
  const {request} = rpc;
  await request('marketplace/add',{source:root});
  await request('plugin/install',{marketplacePath:join(root,'.agents','plugins','marketplace.json'),pluginName:'stellaris'});
  const {data} = await request('skills/list',{cwds:[home],forceReload:true});
  const skill = data.flatMap(s=>s.skills).find(s=>s.enabled && s.name==='stellaris:stellaris');
  assert.ok(skill);
  const {thread} = await request('thread/start',{cwd:home,ephemeral:true,approvalPolicy:'never',sandbox:'read-only'});
  assert.equal(thread.modelProvider,'local_fixture');
  // Do not warm up discovery with an inventory query. This is the first turn.
  await request('turn/start',{threadId:thread.id,input:[
    {type:'text',text:'$stellaris:stellaris Open the built-in example.'},
    {type:'skill',name:skill.name,path:skill.path}
  ]});
  deadline = setTimeout(()=>finish('timeout'),30000);
  assert.equal(await Promise.race([complete,rpc.closed.then(()=>'disconnected')]),'completed');
  assert.equal(calls,2);
  assert.deepEqual(items.map(i=>i.status),['inProgress','completed'],'Expected one real MCP tool call');
  for (const item of items) {
    assert.equal(item.server,'stellaris');
    assert.equal(item.tool,'stellaris_board');
    assert.equal(item.mcpAppResourceUri,'ui://stellaris/board-'+version+'.html');
    if (/^0\.(177|178)\./.test(rpc.codexVersion)) {
      assert.equal(item.mcpAppUi?.resourceUri,item.mcpAppResourceUri);
      assert.equal(item.mcpAppUi?.preferredModelDisplayMode,'fullscreen');
    }
  }
  assert.equal(items[1].result.structuredContent.demo,true);
  console.log('PASS',rpc.codexVersion,'first turn via local fixture, all four tools, stellaris_board({}),',
    items[1].mcpAppResourceUri,items[1].mcpAppUi?.preferredModelDisplayMode ?? 'resource default');
} finally {
  clearTimeout(deadline);
  await rpc?.close();
  local.close();
  local.closeAllConnections();
  assert.equal(dirname(home),parent);
  assert.equal(realpathSync(home),home);
  rmSync(home,{recursive:true,force:true,maxRetries:5});
}
