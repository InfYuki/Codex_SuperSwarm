import { createInterface } from 'node:readline';
import { openLedger } from './ledger.mjs';
import { page } from './view.mjs';

const uri = 'ui://superswarm/board-v1.html';
const resource = {uri,name:'SuperSwarm',mimeType:'text/html;profile=mcp-app'};
const version = '0.1.0';
const string = (maxLength = 400) => ({type:'string',minLength:1,maxLength});
const id = {type:'string',pattern:'^[a-f0-9]{32}$'};
const schema = (properties,required = Object.keys(properties)) =>
  ({type:'object',properties,required,additionalProperties:false});
const annotations = readOnlyHint => ({readOnlyHint,destructiveHint:false,openWorldHint:false});
const tools = [
  { name:'swarm_start', title:'创建协作任务', annotations:annotations(false),
    description:'Create a local two-task ledger. Returns a random runId. Does not spawn agents.',
    inputSchema:schema({title:string(100),taskA:string(120),taskB:string(120)}) },
  { name:'swarm_post', title:'记录协作消息', annotations:annotations(false),
    description:'Record a coordinator note, worker submission or independent review. Supply evidence for submit, accept and reject. Reviews need the pending revision. Check swarm_read before retrying.',
    inputSchema:schema({runId:id,task:{type:'string',enum:['A','B']},
      action:{type:'string',enum:['submit','accept','reject','note']},
      text:string(),evidence:string(800),revision:{type:'integer',minimum:1}},
      ['runId','task','action','text']) },
  { name:'swarm_read', title:'查看验收状态', annotations:annotations(true),
    description:'Read one local run, including task revisions and its ordered event log.',
    inputSchema:schema({runId:id}) },
  { name:'swarm_board', title:'SuperSwarm', annotations:annotations(true),
    description:'Open the SuperSwarm board for a specific runId. With no id, show a standalone training sample.',
    inputSchema:schema({runId:id},[]),
    _meta:{ui:{resourceUri:uri},'openai/ui':{entrypoints:[{type:'thread'}]}} }
];

let ledger;
function call({name,arguments:args = {}}) {
  const tool = tools.find(t => t.name === name);
  if (!tool) return null;
  try {
    if (!args || typeof args !== 'object' || Array.isArray(args) ||
        Object.keys(args).some(k => !Object.hasOwn(tool.inputSchema.properties,k)))
      throw new Error('Invalid tool arguments.');
    if (name === 'swarm_board' && !Object.hasOwn(args,'runId'))
      return {content:[{type:'text',text:'SuperSwarm · 示例回放。输入运行 ID 可查看自己的记录。'}],structuredContent:{demo:true}};
    ledger ??= openLedger();
    const run = name === 'swarm_start' ? ledger.start(args) :
      name === 'swarm_post' ? ledger.post(args) : ledger.read(args);
    const summary = name === 'swarm_read' ? run : {runId:run.runId,tasks:run.tasks,done:!!run.done,seq:run.events.length};
    return {content:[{type:'text',text:JSON.stringify(summary)}],
      structuredContent:name === 'swarm_board' ? run : summary};
  } catch (err) {
    const text = err.code ? 'Unable to access the local run ledger.' : err.message;
    return {isError:true,content:[{type:'text',text}]};
  }
}

function handle({method,params = {}}) {
  switch (method) {
    case 'initialize':
      return {protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(params.protocolVersion)
        ? params.protocolVersion : '2025-11-25',
        capabilities:{tools:{},resources:{}},serverInfo:{name:'superswarm',version}};
    case 'ping': return {};
    case 'tools/list': return {tools};
    case 'tools/call': return call(params);
    case 'resources/list': return {resources:[resource]};
    case 'resources/templates/list': return {resourceTemplates:[]};
    case 'resources/read':
      return params.uri === uri ? {contents:[{uri,mimeType:resource.mimeType,text:page(),
        _meta:{ui:{csp:{connectDomains:[],resourceDomains:[]}}}}]} : null;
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
