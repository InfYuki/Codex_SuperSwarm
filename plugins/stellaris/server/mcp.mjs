import { createInterface } from 'node:readline';
import { openLedger } from './ledger.mjs';
import { page, version, displayModes } from './view.mjs';

// Clients can cache HTML by URI. Keep the original URI readable for older turns.
const uri = 'ui://stellaris/board-' + version + '.html';
const previousUris = ['ui://superswarm/board-v1.html','ui://superswarm/board-0.1.1.html','ui://superswarm/board-0.1.2.html'];
const resource = {uri,name:'Stellaris',mimeType:'text/html;profile=mcp-app'};
const display = {availableDisplayModes:displayModes,preferredDisplayMode:'fullscreen'};
const modelOnly = {ui:{visibility:['model']}};
const shared = {visibility:['model','app']};
const string = (maxLength = 400) => ({type:'string',minLength:1,maxLength});
const id = {type:'string',pattern:'^[a-f0-9]{32}$'};
const schema = (properties,required = Object.keys(properties)) =>
  ({type:'object',properties,required,additionalProperties:false});
const annotations = readOnlyHint => ({readOnlyHint,destructiveHint:false,openWorldHint:false});
const tools = [
  { name:'stellaris_start', title:'创建协作任务', annotations:annotations(false), _meta:modelOnly,
    description:'Create a local two-task ledger. Returns a random runId. Does not spawn agents.',
    inputSchema:schema({title:string(100),taskA:string(120),taskB:string(120)}) },
  { name:'stellaris_post', title:'记录协作消息', annotations:annotations(false), _meta:modelOnly,
    description:'Record a coordinator note, worker submission or independent review. Supply evidence for submit, accept and reject. Reviews need the pending revision. Check stellaris_read before retrying.',
    inputSchema:schema({runId:id,task:{type:'string',enum:['A','B']},
      action:{type:'string',enum:['submit','accept','reject','note']},
      text:string(),evidence:string(800),revision:{type:'integer',minimum:1}},
      ['runId','task','action','text']) },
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
    const summary = name === 'stellaris_read' ? run : {runId:run.runId,tasks:run.tasks,done:!!run.done,seq:run.events.length};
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
      return {contents:[{uri:params.uri,mimeType:resource.mimeType,text:page(),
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
