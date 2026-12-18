import { createInterface } from 'node:readline';
import { openLedger } from './ledger.mjs';
import { memberPattern } from './team.mjs';
import { page, version, displayModes } from './view.mjs';

// Clients can cache HTML by URI. Keep the original URI readable for older turns.
const uri = 'ui://stellaris/board-' + version + '.html';
const previousUris = ['ui://stellaris/board-0.1.3.html','ui://superswarm/board-v1.html','ui://superswarm/board-0.1.1.html','ui://superswarm/board-0.1.2.html'];
const resource = {uri,name:'Stellaris',mimeType:'text/html;profile=mcp-app'};
// Codex may clear the previous cache directory on upgrade while old stdio
// processes are still alive. Keep this process's matching UI in memory.
const panelHtml = page();
const display = {availableDisplayModes:displayModes,preferredDisplayMode:'fullscreen'};
const modelOnly = {ui:{visibility:['model']}};
const shared = {visibility:['model','app']};
const string = (maxLength = 400) => ({type:'string',minLength:1,maxLength});
const id = {type:'string',pattern:'^[a-f0-9]{32}$'};
const schema = (properties,required = Object.keys(properties)) =>
  ({type:'object',properties,required,additionalProperties:false});
const annotations = readOnlyHint => ({readOnlyHint,destructiveHint:false,openWorldHint:false});
const member = {type:'string',pattern:memberPattern,description:'Unique run-local ID, e.g. W1 or R2. C is reserved.'};
const reviewers = {type:'array',items:member,uniqueItems:true};
const role = string(64);
const counter = {type:'integer',minimum:1};
const workers = {type:'array',minItems:1,items:schema({id:member,role,task:string(160),reviewers},['id','role','task'])};
const verifiers = {type:'array',items:schema({id:member,role})};
const tools = [
  { name:'stellaris_start', title:'创建协作任务', annotations:annotations(false), _meta:modelOnly,
    description:'Start a team from the actual work. Pass title, workers:[{id,role,task,reviewers?}], optional verifiers:[{id,role}] and rationale. Worker IDs are initial task keys. Omitted reviewers default to current verifiers. A task with none waits for set_reviewers. Coordinate native agents separately. Legacy taskA+taskB only for compatibility.',
    inputSchema:schema({title:string(100),workers,verifiers,rationale:string(),taskA:string(120),taskB:string(120)},['title']) },
  { name:'stellaris_post', title:'记录协作消息', annotations:annotations(false), _meta:modelOnly,
    description:'Always pass runId, action, text. add_worker: new member, role, text=task, optional reviewers. add_verifier: new member, role. set_reviewers: task, reviewers (resets votes). submit: task, member, evidence. accept/reject: task, member, revision, round, evidence. handoff: task, new member, role. note: optional member, to, task. release: member, optional resource reported by host. finish: after all approvals. Native agent operations are separate. Check stellaris_read before retrying.',
    inputSchema:schema({runId:id,task:member,member,role,reviewers,to:string(16),
      action:{type:'string',enum:['add_worker','add_verifier','set_reviewers','submit','accept','reject','note','handoff','release','finish']},
      text:string(),evidence:string(800),revision:counter,round:counter,expectedSeq:counter,
      resource:{type:'string',enum:['idle','closed','unconfirmed']}},
      ['runId','action','text']) },
  { name:'stellaris_read', title:'查看验收状态', annotations:annotations(true),
    _meta:{ui:shared,'openai/widgetAccessible':true},
    description:'Read one local run, including task revisions and its ordered event log.',
    inputSchema:schema({runId:id}) },
  { name:'stellaris_board', title:'Stellaris', annotations:annotations(true),
    description:'Open the Stellaris MCP App in the current conversation. Pass runId for one run or {} for the built-in example. No files or browser needed.',
    inputSchema:schema({runId:id},[]),
    _meta:{ui:{...shared,resourceUri:uri},'openai/outputTemplate':uri,
      'openai/ui':{entrypoints:[{type:'thread'}]}} }
];

// Codex 0.177/0.178 also reads a tool-level hint into mcpToolCall.mcpAppUi.
// Other clients get the portable descriptor and the resource-level preference.
let codexDisplayHint = false;
function listTools() {
  if (!codexDisplayHint) return tools;
  return tools.map(tool => {
    if (tool.name !== 'stellaris_board') return tool;
    const meta = tool._meta;
    return {...tool,_meta:{...meta,'openai/ui':{...meta['openai/ui'],preferredModelDisplayMode:display.preferredDisplayMode}}};
  });
}

let ledger;
function call({name,arguments:args = {}}) {
  const tool = tools.find(t => t.name === name);
  if (!tool) return null;
  try {
    if (!args || typeof args !== 'object' || Array.isArray(args) ||
        Object.keys(args).some(k => !Object.hasOwn(tool.inputSchema.properties,k)))
      throw new Error('Invalid tool arguments.');
    if (name === 'stellaris_board' && !Object.hasOwn(args,'runId'))
      return {content:[{type:'text',text:'Stellaris · 示例回放。输入运行 ID 可查看自己的记录。'}],structuredContent:{demo:true}};
    ledger ??= openLedger();
    const run = name === 'stellaris_start' ? ledger.start(args) :
      name === 'stellaris_post' ? ledger.post(args) : ledger.read(args);
    const summary = name === 'stellaris_read' ? run : {runId:run.runId,tasks:run.tasks,done:!!run.done,seq:run.events.length,
      ...(run.format===2?{format:2,members:run.members}:{})};
    return {content:[{type:'text',text:JSON.stringify(summary)}],
      structuredContent:name === 'stellaris_board' ? run : summary};
  } catch (err) {
    const text = err.code ? 'Unable to access the local run ledger.' : err.message;
    return {isError:true,content:[{type:'text',text}]};
  }
}

function handle({method,params = {}}) {
  switch (method) {
    case 'initialize':
      codexDisplayHint = params.clientInfo?.name === 'codex-mcp-client' &&
        /^0\.(177|178)\./.test(params.clientInfo.version);
      return {protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(params.protocolVersion)
        ? params.protocolVersion : '2025-11-25',
        capabilities:{tools:{},resources:{}},serverInfo:{name:'stellaris',version}};
    case 'ping': return {};
    case 'tools/list': return {tools:listTools()};
    case 'tools/call': return call(params);
    case 'resources/list': return {resources:[resource]};
    case 'resources/templates/list': return {resourceTemplates:[]};
    case 'resources/read':
      if (params.uri !== uri && !previousUris.includes(params.uri)) return null;
      // Manual entrypoints and model calls use the same resource. The display
      // preference belongs on the resource, separately from the tool entrypoint.
      return {contents:[{uri:params.uri,mimeType:resource.mimeType,text:panelHtml,
        _meta:{ui:{...display,csp:{connectDomains:[],resourceDomains:[]}},'openai/ui':display}}]};
    default: return undefined;
  }
}

// Local stdio only. Never mix logs or user data into the protocol stream.
const lines = createInterface({input:process.stdin,crlfDelay:Infinity});
function send(id,response) {
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...response})+'\n');
}
for await (const line of lines) {
  let request;
  try { request = JSON.parse(line); }
  catch { send(null,{error:{code:-32700,message:'Parse error'}}); continue; }
  if (!request || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    send(null,{error:{code:-32600,message:'Invalid request'}});
    continue;
  }
  if (request.id == null) continue;
  try {
    const result = handle(request);
    if (result === undefined) send(request.id,{error:{code:-32601,message:'Method not found'}});
    else if (result === null) send(request.id,{error:{code:-32602,message:'Unknown tool or resource'}});
    else send(request.id,{result});
  } catch {
    send(request.id,{error:{code:-32603,message:'Unable to handle request'}});
  }
}
ledger?.close();
