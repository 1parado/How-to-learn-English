// 终端交互与视觉反馈系统

const readline = require('readline');

const COLORS = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m'
};

function color(text, colorName) {
  return `${COLORS[colorName] || COLORS.reset}${text}${COLORS.reset}`;
}

function printBanner() {
  console.log('');
  console.log(color('  ╔══════════════════════════════════════════╗', 'cyan'));
  console.log(color('  ║     🚀 程序员英语突围计划 v1.0        ║', 'cyan'));
  console.log(color('  ║     专属教练 CLI —— 每日战斗指挥部        ║', 'cyan'));
  console.log(color('  ╚══════════════════════════════════════════╝', 'cyan'));
  console.log('');
}

function printStatus(stats) {
  console.log(color('📊 当前状态', 'bright'));
  console.log(`  连续打卡：${color(stats.streak + ' 天', stats.streak >= 7 ? 'green' : 'yellow')}`);
  console.log(`  总学习天数：${stats.totalDays} 天`);
  console.log(`  当前周次：第 ${stats.currentWeek} 周`);
  console.log(`  阶段：${stats.phase === 1 ? color('第一阶段：声音解构', 'blue') : color('第二阶段：高频输出', 'magenta')}`);
  console.log(`  本周达标率：${stats.weekAchievementRate || 0}%`);
  if (stats.lastStudyDate) {
    const daysSince = Math.floor((Date.now() - new Date(stats.lastStudyDate).getTime()) / (1000 * 60 * 60 * 24));
    if (daysSince > 1) {
      console.log(color(`  ⚠️  已缺课 ${daysSince - 1} 天`, 'red'));
    }
  }
  console.log('');
}

function printMotivation(streak, isComplete) {
  const messages = {
    start: [
      '万事开头难，但写代码的第一天也难，现在你不是照样能写？',
      '今天的 70 分钟，是为 8 周后的自己写的一个 feature。',
      '不要想"能不能坚持"，只想"今天这一步怎么走"。'
    ],
    streakLow: [
      '连续 3 天了！就像 CI 绿灯一样，pipeline 正在建立。',
      '肌肉记忆正在形成，你的嘴巴正在适应新的语法骨架。',
      '保持节奏。不是冲刺，是稳定的 commit。'
    ],
    streakHigh: [
      '连续 7 天！你已经过了最容易放弃的第一周。',
      '系统已稳定运行。你的 Anki deck 正在变成真正的资产。',
      '这是一个 production-ready 的学习习惯。继续保持。'
    ],
    milestone: [
      '🎉 里程碑达成！你的学习系统已经跑完一个完整的 sprint。',
      '回顾一下第一周的你，再看看现在。这就是 compound interest。',
      '准备迎接下一个阶段，输出比输入更难，但你已经准备好了。'
    ],
    complete: [
      '✅ 今日战斗结束。你已经比昨天的自己多走了 70 分钟。',
      '这份记录会存档。30 天后回头看，你会感谢今天的自己。',
      '休息吧。明天同一时间，继续迭代。'
    ],
    miss: [
      '缺课一次不等于系统崩溃。就像 production 偶发 500，重启就好。',
      '不要让"昨天没做"成为"今天也不做"的理由。',
      '二语习得不怕慢，怕的是 stop committing。'
    ]
  };

  let pool = messages.start;
  if (isComplete) pool = messages.complete;
  else if (streak >= 7) pool = messages.milestone;
  else if (streak >= 3) pool = messages.streakHigh;
  else if (streak >= 1) pool = messages.streakLow;
  else if (streak === 0) pool = messages.miss;

  const msg = pool[Math.floor(Math.random() * pool.length)];
  console.log(color(`💬 ${msg}`, 'green'));
  console.log('');
}

function printCoachPrompt(type, promptText) {
  console.log(color('═══════════════════════════════════════════', 'magenta'));
  console.log(color(`  📋 已生成 Coach ${type} Prompt（已复制今日数据）`, 'magenta'));
  console.log(color('═══════════════════════════════════════════', 'magenta'));
  console.log('');
  console.log(color('请复制以下内容，发送给你的 AI 教练（我）：', 'yellow'));
  console.log('');
  console.log(color('--- 复制起点 ---', 'dim'));
  console.log(promptText);
  console.log(color('--- 复制终点 ---', 'dim'));
  console.log('');
  console.log(color('💡 提示：你也可以直接把上面的内容粘贴给 ChatGPT/Claude 获取即时反馈', 'dim'));
  console.log('');
}

function askQuestion(rl, question) {
  return new Promise(resolve => {
    rl.question(color(question, 'cyan'), answer => {
      resolve(answer.trim());
    });
  });
}

function askConfirm(rl, question) {
  return new Promise(resolve => {
    rl.question(color(question + ' (y/n) ', 'cyan'), answer => {
      resolve(answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes');
    });
  });
}

function createInterface() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
}

module.exports = {
  printBanner,
  printStatus,
  printMotivation,
  printCoachPrompt,
  askQuestion,
  askConfirm,
  createInterface,
  color
};