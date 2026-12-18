import { begin, post } from './ledger.mjs';

// Keep this example on the production path, including review round changes.
// The sample measurements and member lifecycles are simulated, not host telemetry.
export function teamExample() {
  const start=Date.UTC(2000,0,1);
  const run=begin({
    title:'压测报告复核',
    rationale:'先核对吞吐数据，发现测试条件有差异时再增派专家。',
    workers:[{id:'A',role:'数据分析师',task:'核对吞吐统计与样本来源'}]
  },'demo',start);
  run.events[1].at+=1000;
  function send(action,text,details={}) {
    post(run,{runId:run.runId,action,text,...details},start+run.events.length*2000);
  }
  function review(task,member,action,text,evidence) {
    const {revision,round}=run.tasks[task];
    send(action,text,{task,member,revision,round,evidence});
  }
  send('note','两份记录的并发参数需要交叉核对。',{member:'A',task:'A'});
  send('add_worker','核对启动参数与测试清单',{member:'B',role:'环境工程师'});
  send('note','请帮我确认两轮测试的并发数。',{member:'A',to:'B',task:'B'});
  send('add_verifier','独立检查测试条件和结论。',{member:'V',role:'质量验收'});
  send('set_reviewers','由质量验收者核验参数。',{task:'B',reviewers:['V']});
  send('set_reviewers','由质量验收者核对原始记录。',{task:'A',reviewers:['V']});
  send('submit','启动脚本的并发数与测试清单一致。',{task:'B',member:'B',
    evidence:'launch.sh  --concurrency 8   ·   manifest.json  concurrency = 8'});
  review('B','V','accept','清单与脚本均为并发 8，参数核对通过。','--concurrency 8  =  manifest.concurrency (8)');
  send('release','环境核对完成，保留已通过的结果。',{member:'B',resource:'idle'});
  send('submit','初稿记录了 12% 的吞吐提升，数据来源待核。',{task:'A',member:'A',
    evidence:'baseline = 100 tokens/s   ·   progress = 112 tokens/s   ·   estimated'});
  send('add_verifier','增派统计专家，复算报告中的提升幅度。',{member:'R2',role:'统计复核'});
  send('set_reviewers','初稿引用了估算值，改为质量与统计双人验收。',{task:'A',reviewers:['V','R2']});
  review('A','V','reject','112 是运行中的估算值。请用完整实测记录重算。','progress.json  ·  complete = false   /   仅限进度跟踪');
  send('submit','已改用完整记录。吞吐由 100 增至 105，提升 5%。',{task:'A',member:'A',
    evidence:'final.json  ·  complete = true   /   (105 − 100) ÷ 100 = 5%'});
  review('A','V','accept','两轮输入及并发数一致，最终样本已完整。','concurrency = 8  ·  complete = true');
  review('A','R2','accept','复算确认实际提升为 5%。','(105 − 100) ÷ 100 = 5%');
  send('release','分析报告已归档。',{member:'A',resource:'idle'});
  send('release','完成样本与参数复核。',{member:'V',resource:'idle'});
  send('release','完成独立复算。',{member:'R2',resource:'idle'});
  send('finish','两项均已验收，交付记录已生成。');
  return run;
}
