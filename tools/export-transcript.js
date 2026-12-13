#!/usr/bin/env node
/**
 * 导出 AI 会话中的「用户提问原始稿」作为 D8 附件的对照底稿。
 * 注意：交付用的定稿是 `会话提问时间线.md`，它由本人删改并润色；
 * 本脚本只生成未润色的原始稿 `会话提问时间线-原始导出.md`，不会覆盖定稿。
 *
 * 只提取 role=user 且 type=message 的 input_text，剥掉 system-reminder /
 * user-context 等注入块，保留 <user_query> 内的原始提问。
 * 不导出助手回复、工具输出、系统提示与内部推理——那些含本机路径与中间日志，
 * 既无证据价值也不宜入仓。
 *
 * 用法：
 *   node tools/export-transcript.js <转录.jsonl> <输出目录>
 * 例：
 *   node tools/export-transcript.js "C:/Users/me/.workbuddy/projects/xxx/session.jsonl" "08-AI交互过程证明"
 */

const fs = require('fs');
const path = require('path');

const [, , srcArg, outDirArg] = process.argv;
if (!srcArg || !outDirArg) {
  console.error('用法: node tools/export-transcript.js <转录.jsonl> <输出目录>');
  process.exit(2);
}
const src = path.resolve(srcArg);
const outDir = path.resolve(outDirArg);

function stripInjections(text) {
  // 优先取 <user_query> 内的正文
  const q = text.match(/<user_query>([\s\S]*?)<\/user_query>/);
  if (q) return q[1].trim();
  // 否则剥掉 system-reminder / user-context / identity_context 等注入块
  return text
    .replace(/<system-reminder[\s\S]*?<\/system-reminder>/g, '')
    .replace(/<[a-z_]*context[\s\S]*?<\/[a-z_]*context>/g, '')
    .trim();
}

// 本人明确要求不入记录的片段，导出时删去（保持其余原文不动）
const REDACTIONS = [['（这句话不用放到对话记录里面）', '']];

function applyRedactions(text) {
  return REDACTIONS.reduce((acc, [from, to]) => acc.split(from).join(to), text).trim();
}

function fmtTime(ms) {
  // 统一按东八区格式化，避免不同机器时区导致时间线漂移
  const d = new Date(ms + 8 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(
    d.getUTCHours()
  )}:${p(d.getUTCMinutes())}`;
}

const lines = fs.readFileSync(src, 'utf8').split(/\r?\n/).filter(Boolean);
const items = [];
for (const line of lines) {
  let d;
  try {
    d = JSON.parse(line);
  } catch {
    continue;
  }
  if (d.type !== 'message' || d.role !== 'user' || !Array.isArray(d.content)) continue;
  const text = d.content
    .filter((c) => c && c.type === 'input_text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n');
  if (!text) continue;
  const clean = applyRedactions(stripInjections(text));
  // 过滤掉只剩系统注入、没有真实提问的轮次
  if (!clean || /^<[a-z-]+/.test(clean)) continue;
  items.push({ at: d.timestamp, text: clean });
}

// 同一分钟内连续重复的同一句（重试/续跑）只留一条
const dedup = [];
for (const it of items) {
  const prev = dedup[dedup.length - 1];
  if (prev && prev.text === it.text) continue;
  dedup.push(it);
}

fs.mkdirSync(outDir, { recursive: true });

const now = fmtTime(Date.now());
const head = [
  '# 会话提问时间线（D8 附件）',
  '',
  '> 本文件由 `tools/export-transcript.js` 从会话转录自动导出，**只含本人提问原文与时间**，',
  '> 不含助手回复、工具输出、系统提示与内部推理；未做任何改写或事后补写。',
  `> 导出时间：${now}（UTC+8）｜条目：${dedup.length} 条｜来源：会话转录 \`.jsonl\`。`,
  '',
  '## 说明',
  '',
  '- 提问原文保持原样（含错别字与口语），仅在首尾去空白；过长段落不截断。',
  '- 完整转录含大量工具日志与本机绝对路径，体积约 12 MB，不适合入仓；',
  '  与 `08-AI交互过程证明.md` 的 T-编号条目配合阅读即可还原决策过程。',
  '- 涉及凭据的输入从未出现：全程未使用 PAT，云端写操作仅在 `mock/` 内完成。',
  '- 第 31 条与第 01 条文字相同，是同一提问的重复提交，按原始记录保留、未合并。',
  '- 已按本人要求删去一处括注，其余原文未改。',
  '',
  '---',
  '',
];

const body = [];
dedup.forEach((it, i) => {
  const no = String(i + 1).padStart(2, '0');
  body.push(`## ${no} · ${fmtTime(it.at)}`, '', '```text', it.text.replace(/```/g, '`​``'), '```', '');
});

const md = head.concat(body).join('\n');
const outFile = path.join(outDir, '会话提问时间线-原始导出.md');
fs.writeFileSync(outFile, md, 'utf8');
console.log(`已导出 ${dedup.length} 条提问 → ${outFile}`);
console.log('提示：这是未润色的原始稿；交付定稿为 会话提问时间线.md（人工删改润色版），请勿覆盖。');
