// UI strings share stable keys. Values from the ledger never become keys or markup.
const strings={
  language:['界面语言','Interface language'],
  connectRun:['连接任务','Connect run'], runId:['运行 ID','Run ID'],
  runHint:['运行 ID · 32 位','32-character run ID'],connect:['连接','Connect'],
  invalidId:['请输入 32 位运行 ID，仅含 0–9 和小写 a–f。','Enter a 32-character run ID using 0–9 and lowercase a–f.'],
  views:['协作视图','Workspace views'], overview:['概览','Overview'],board:['消息板','Board'],
  members:['成员','Members'],map:['星图','Star map'],
  goal:['协作目标','Goal'],progress:['任务进度','Task progress'],team:['团队','Team'],
  allMembers:['全部成员','All members'],searchBoard:['搜索消息、成员或依据','Search messages, members or evidence'],
  messages:['全部消息','Messages'],proof:['验收证据','Evidence'],runtime:['运行事件','Activity'],
  feed:['协作消息','Team messages'],searchMembers:['搜索成员、角色或任务','Search members, roles or tasks'],
  taskHint:['成员状态随任务进度变化，不表示进程是否在线。','Member status reflects task progress. Process activity is tracked separately.'],
  connections:['显示连线','Show connections'],allLinks:['全部连线','All links'],oneLink:['当前消息','Current message'],
  showStatus:['显示状态','Show status'],hideStatus:['隐藏状态','Hide status'],
  focus:['专注模式','Focus mode'],exitFocus:['退出专注模式 (Esc)','Exit focus mode (Esc)'],
  openSummary:['在消息板查看详情','View details on the board'],playback:['回放控制','Playback controls'],
  prev:['上一条','Previous message'],next:['下一条','Next message'],slider:['消息进度','Message position'],
  speed:['播放速度','Playback speed'],pause:['暂停','Pause'],play:['播放','Play'],again:['重新播放','Replay'],
  follow:['跟随','Follow'],end:['到结尾','End'],position:['第 {0} 条，共 {1} 条','Message {0} of {1}'],
  roleC:['协调者','Coordinator'],roleA:['执行者 A','Worker A'],roleB:['执行者 B','Worker B'],
  roleV:['验收者','Verifier'],roleall:['全体','Everyone'],
  starC:['北极星','Polaris'],starA:['天狼星','Sirius'],starB:['织女星','Vega'],starV:['大角星','Arcturus'],
  assign:['派工','Assigned'],note:['备注','Note'],submit:['提交','Submitted'],
  accept:['通过','Approved'],reject:['退回','Returned'],done:['已交付','Delivered'],
  voted:['同意','Vote'],plan:['组队','Plan'],add_worker:['增派','Joined'],add_verifier:['增派验收','Reviewer joined'],
  set_reviewers:['调整验收','Review panel'],handoff:['交接','Handoff'],release:['退场','Released'],
  released:['已退场','Released'],retiredGroup:['已退场成员','Past members'],
  unconfirmed:['线程状态未确认','Thread status unknown'],closed:['线程已关闭','Thread closed'],
  idleThread:['本轮完成，线程由宿主管理','Turn complete, host-managed thread'],
  handedOff:['已交接','Handed off'],
  held:['已投票','Voted'],needsReviewers:['待派验收','Needs reviewer'],needsOwner:['待交接','Needs handoff'],
  waitingReview:['待命','Available'],assembling:['组队中','Forming team'],initial:['正在安排分工与验收。','Assigning work and review.'],
  inProgress:['执行中','In progress'],activeTeam:['在队 {0} 人 · 已退场 {1} 人','{0} on team · {1} released'],
  taskCount:['{0} / {1} 已通过','{0} / {1} approved'],
  assignedBy:['负责人','Owner'],panelBy:['验收','Review'],noPanel:['尚未指定','Unassigned'],
  panelVote:['第 {0} 轮 · 同意 {1}/{2}','Round {0} · {1}/{2} votes'],
  teamDone:['全部 {0} 项任务已验收，协作记录已保留。','All {0} tasks passed. The team history is available.'],
  teamReady:['所有任务已通过，等待协调者确认交付。','All tasks passed. Awaiting final delivery.'],
  teamRework:['{0} 项待修订，其余成果保留。','{0} awaiting revision. Other results are unchanged.'],
  teamUnstaffed:['{0} 项提交还没有验收者。','{0} submissions still need reviewers.'],
  teamReview:['{0} 项正在独立验收。','{0} under independent review.'],
  teamTransfer:['原负责人已退场，需指派新成员接手修订。','The author has left. Assign a new owner for the revision.'],
  peopleHint:['在队人数含协调者。退场后保留星体与协作记录，线程状态以宿主回报为准。','Team size includes the coordinator. Released members keep their stars and history. Thread status is reported separately.'],
  teamStart:['从头播放组队过程','Replay team formation'],reviewRole:['验收者','Verifier'],workerRole:['执行者','Worker'],
  previousOwner:['原负责人','Former owner'],checkScope:['独立核验受派任务','Independently verify assigned work'],
  starFallback:['星','Star '],roundLabel:['第 {0} 轮验收','Review round {0}'],
  unassigned:['待分派','Queued'],working:['执行中','Working'],pending:['待验收','In review'],
  revision:['待修订','Rework'],approved:['已通过','Passed'],verified:['复核通过','Verified'],
  summary:['汇总中','Wrapping up'],rework:['跟进返工','Following up'],coordinating:['协调中','Coordinating'],
  verifying:['验收中','Reviewing'],waitingEdit:['等待修订','Awaiting edits'],waitingSubmit:['等待提交','Awaiting work'],
  targeted:['定向返工','Revision requested'],checking:['独立验收','Independent review'],
  reviewed:['验收完成','Review complete'],parallel:['并行执行','In progress'],
  watchDone:['两项任务均已通过验收，交付记录已生成。','Both tasks passed review. The delivery record is ready.'],
  watchOne:['等待执行者 {0} 修订。','Waiting for Worker {0} to revise the submission.'],
  watchBoth:['等待执行者 A、B 修订。','Waiting for both workers to revise their submissions.'],
  keepApproved:['已通过的任务保留原版本。',' The approved task stays unchanged.'],
  watchReview:['有新提交，等待验收者核对依据。','A new submission is ready for the verifier to check.'],
  watchSummary:['两项验收通过，等待协调者汇总。','Both tasks passed. The coordinator can now prepare the summary.'],
  watchWork:['等待执行者提交结果和依据。','Waiting for results and supporting evidence.'],
  counter:['{0} / 2 已通过','{0} / 2 approved'],related:['查看相关消息','View related messages'],
  noAssignment:['尚未派工','Not yet assigned'],coordination:['协调','Coordination'],
  execution:['执行','Execution'],verification:['验收','Verification'],
  verifyTask:['独立复核提交和验收依据','Independently check submissions and evidence'],
  coordinateTask:['分派任务并汇总交付','Assign tasks and compile results'],
  memberTip:['查看{0}的相关消息','View messages for {0}'],noMembers:['没有匹配的成员','No matching members'],
  activityHint:['App Server 全程记录，按子代理首次出现顺序编号。','Full App Server history. Agents are numbered in order of first appearance.'],
  started:['已启动','Started'],interacted:['收到跟进','Follow-up received'],completed:['本轮完成','Turn completed'],
  notLoaded:['线程已卸载','Thread unloaded'],
  active:['活跃','Active'],idle:['空闲','Idle'],running:['运行中','Running'],interrupted:['已中断','Interrupted'],errored:['异常','Error'],
  noActivity:['没有匹配的事件','No matching events'],waitingActivity:['等待子代理事件…','Waiting for agent activity…'],
  searchActivity:['搜索运行事件','Search activity'],clearFilter:['清除筛选','Clear filter'],
  viewProof:['查看依据','View evidence'],noMessages:['没有匹配的消息','No matching messages'],
  noProof:['当前进度下还没有相关验收证据。','No matching evidence at this point in the replay.'],
  noRelated:['当前成员还没有消息。','No messages for this member yet.'],
  demo:['模拟回放','Demo'],offline:['已断开','Offline'],live:['实时','Live'],history:['回看','History'],
  runLog:['任务记录','Run log'],replay:['协作回放','Replay'],builtIn:['内置示例','Built-in demo'],
  liveLog:['实时记录','Live run'],recorded:['实测记录','Recorded run'],
  localOffline:['本地运行已断开，显示最后一次记录。完整回放请打开导出的 HTML。','Local run disconnected. Showing the last update. Open the exported HTML for a full replay.'],
  mcpReady:['MCP 已连接','MCP connected'],legacyReady:['兼容模式已连接','Compatibility mode connected'],
  hostMissing:['宿主未连接','Host offline'],connecting:['正在连接宿主','Connecting to host'],
  noHost:['尚未收到宿主响应。请在新建的本地会话中打开 Stellaris。','No reply from the host. Open Stellaris in a new local conversation.'],
  readError:['无法读取该运行，请检查 ID 或工具授权。保留上一次显示的内容。','Cannot read this run. Check the ID and tool permissions. The previous view is still available.'],
  timeout:['读取超时，请检查连接。面板将自动重试。','Read timed out. Check your connection. The panel will retry automatically.']
};

const preference='stellaris.ui.language';
let language='zh-CN';
try {
  if (localStorage.getItem(preference)==='en') language='en';
} catch { /* An opaque MCP iframe may not expose storage. */ }

function t(key,...args) {
  const value=strings[key][language==='en'?1:0];
  return value.replace(/\{(\d+)\}/g,(_,n)=>args[n]);
}
const names={},stars={};
const both=key=>strings[key].join(' ');
const aliases=id=>!id?'':id==='all'?both('roleall'):dynamic()?teamAliases(id):both('role'+id)+' '+both('star'+id);

// Only the two supplied demos carry an English glossary. Binding another run
// immediately detaches it, even when that run contains an identical sentence.
function exampleText(value) {
  if (run===payload.run && payload.exampleEnglish && Object.hasOwn(payload.exampleEnglish,value))
    return payload.exampleEnglish[value];
  return value;
}
const displayText=value=>language==='en'?exampleText(value):value;

function setNotice(key='') {
  $('notice').dataset.key=key;
  $('notice').hidden=!key;
  $('notice').textContent=key?t(key):'';
}
function setBridge(key) {
  $('bridge').dataset.key=key;
  $('bridge').textContent=t(key)+' · v'+payload.version;
}
function localize() {
  document.documentElement.lang=language;
  $('language').value=language;
  for (const id of classicRoles) {
    names[id]=t('role'+id);
    stars[id]=t('star'+id);
  }
  names.all=t('roleall');
  for (const node of document.querySelectorAll('[data-text]')) node.textContent=t(node.dataset.text);
  for (const [attr,name] of [['label','aria-label'],['hint','title'],['placeholder','placeholder']]) {
    for (const node of document.querySelectorAll('[data-'+attr+']')) node.setAttribute(name,t(node.dataset[attr]));
  }
  if ($('notice').dataset.key) setNotice($('notice').dataset.key);
  if ($('bridge').dataset.key) setBridge($('bridge').dataset.key);
}
$('language').onchange=event=>{
  language=event.target.value==='en'?'en':'zh-CN';
  try {localStorage.setItem(preference,language)} catch { /* Keep this panel's in-memory choice. */ }
  localize();
  render();
};
localize();
