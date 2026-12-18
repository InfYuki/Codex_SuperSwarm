// Presentation-only copy for the two shipped examples. Exact source matches
// avoid changing numbers or ascribing a canned message to a different event.
export const exampleEnglish = {
  '压测报告复核':'Benchmark review',
  '压测报告复核（演示）':'Benchmark review (demo)',
  '核对吞吐统计与样本来源':'Check throughput and sample sources',
  '核对启动参数与测试清单':'Compare launch options with the test manifest',
  '两项均已验收，交付记录已生成。':'Both tasks passed review. The delivery record is ready.',

  '启动脚本的并发数与测试清单一致。':'The script and manifest specify the same concurrency.',
  '初稿记录了 12% 的吞吐提升，数据来源待核。':'The draft reports a 12% throughput gain. The source still needs checking.',
  '清单与脚本均为并发 8，参数核对通过。':'Both files specify a concurrency of 8. The settings match.',
  '112 是运行中的估算值。请用完整实测记录重算。':'112 is an interim estimate. Recalculate using the completed run.',
  'progress.json  ·  complete = false   /   仅限进度跟踪':'progress.json  ·  complete = false   /   progress tracking only',
  '已改用完整记录。吞吐由 100 增至 105，提升 5%。':'The completed run shows throughput rising from 100 to 105, a 5% gain.',
  '两轮测试口径一致，复算结果为 +5%，统计通过。':'Both runs used the same settings. The verified gain is 5%.',

  '初稿 100 → 112 tokens/s，约 +12%，仅为未核实的估算，不可作为正式结果。待用最终值复算。':'The draft shows 100 → 112 tokens/s, about +12%. This estimate needs verification against the final measurement.',
  '基线 100（complete=true），progress.json 112（complete=false）。(112−100)÷100=12%。':'Baseline 100 (complete=true), progress.json 112 (complete=false). (112−100)÷100=12%.',
  '启动参数与清单一致，并发数均为 8。无未解决事项。':'Both the launch options and the manifest specify a concurrency of 8. No open issues.',
  'launch.sh 的 --concurrency 8 与 manifest.json 的 concurrency=8 逐值比较，8=8。':'Compared launch.sh --concurrency 8 with manifest.json concurrency=8. Both equal 8.',
  'V 独立核对并发数一致，可纳入正式报告。':'The verifier confirmed that concurrency matches and approved it for the report.',
  'launch.sh --concurrency 8 与 manifest.json concurrency=8 均为 8。':'launch.sh --concurrency 8 and manifest.json concurrency=8 both specify 8.',
  'V 退回初稿。运行中估算不能用于正式报告，请采用完整实测值。':'The verifier returned the draft. Use the completed measurement instead of the interim estimate.',
  'progress.json 112（complete=false）。两轮输入相同、并发均为 8，基线 100 与 final.json 105 均已完成，(105−100)÷100=5%。':'progress.json 112 (complete=false). Both runs used the same input at concurrency 8. Baseline 100 and final.json 105 are complete. (105−100)÷100=5%.',
  '同输入、并发 8，吞吐从 100 增至 105 tokens/s，提升 5%。已撤回初稿的 12%。':'With identical input and concurrency 8, throughput rose from 100 to 105 tokens/s (+5%). The original 12% estimate is withdrawn.',
  '基线 100 和 final.json 105 均 complete=true，(105−100)÷100=5%。启动参数与清单均为 8。排除 progress.json 112（complete=false）。':'Baseline 100 and final.json 105 are complete=true. (105−100)÷100=5%. Both files specify 8. Excluded progress.json 112 (complete=false).',
  'V 复验通过，正式采用吞吐提升 5% 的结论。':'The verifier approved the revised throughput gain of 5%.',
  '输入相同、并发均为 8。基线 100 和 final.json 105 tokens/s 均 complete=true，独立复算 (105−100)÷100=5%。已排除未完成的 112，撤回 12%。':'Identical input, concurrency 8. Baseline 100 and final.json 105 tokens/s both have complete=true. Independent check (105−100)÷100=5%. Excluded the unfinished 112 and withdrew 12%.'
};
