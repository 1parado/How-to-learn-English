const fs = require('fs');
const path = require('path');
const { getArchiveFilePath, ARCHIVE_DIR } = require('./stats');

const DAILY_DATA_DIR = path.join(__dirname, '../data/daily');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getDailyDataPath(dateStr) {
  ensureDir(DAILY_DATA_DIR);
  return path.join(DAILY_DATA_DIR, `${dateStr}.json`);
}

function writeDailyData(dateStr, data) {
  const filePath = getDailyDataPath(dateStr);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function loadDailyData(dateStr) {
  const filePath = getDailyDataPath(dateStr);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    return null;
  }
}

function generateDailyLog(data) {
  const phase = data.phase === 1 ? '第一阶段' : '第二阶段';

  let content = `# ${data.date} 学习记录\n\n`;
  content += `**第 ${data.week} 周** | **${phase}** | **今日时长：${data.totalMinutes} 分钟**\n\n`;
  content += `---\n\n`;

  // 打卡区
  content += `## 今日打卡\n\n`;
  if (data.phase === 1) {
    content += `- [x] 精听回音：${data.listenMinutes} 分钟\n`;
    content += `- [${data.translateDone ? 'x' : ' '}] 双向翻译\n`;
  } else {
    content += `- [x] 独白录音：${data.monologueMinutes} 分钟\n`;
    content += `- [x] AI 对练：${data.aiChatMinutes} 分钟\n`;
    content += `- [x] 写作练习：${data.writingMinutes} 分钟\n`;
  }
  content += `- [x] Anki 新增：${data.ankiCount} 张\n\n`;

  // 内容区
  if (data.phase === 1) {
    content += `## 精听/回音记录\n\n`;
    content += `**素材**：${data.material || '未记录'}\n\n`;
    if (data.pronunciationIssues && data.pronunciationIssues.length > 0) {
      content += `**发音难点**：\n`;
      data.pronunciationIssues.forEach(p => {
        content += `- ${p.word}：我读 ${p.myPronunciation}，正确 ${p.correctPronunciation}\n`;
      });
      content += `\n`;
    }
    content += `**盲听理解度**：${data.comprehension || '未评'}/10\n\n`;

    if (data.translations && data.translations.length > 0) {
      content += `## 双向翻译收获\n\n`;
      content += `| 我的表达 | 原文表达 |\n|---------|---------|\n`;
      data.translations.forEach(t => {
        content += `| ${t.my} | ${t.original} |\n`;
      });
      content += `\n`;
    }
  } else {
    content += `## 独白/口语记录\n\n`;
    content += `**话题**：${data.topic || '未记录'}\n\n`;
    content += `**卡壳次数**：${data.stutterCount || 0}\n\n`;
    content += `**使用的 Filler**：${data.fillers || '无'}\n\n`;
    content += `**纠正的语法错误**：${data.grammarFix || '无'}\n\n`;

    if (data.aiFeedback && data.aiFeedback.length > 0) {
      content += `## AI 对练 Feedback\n\n`;
      data.aiFeedback.forEach((f, i) => {
        content += `${i + 1}. ${f}\n`;
      });
      content += `\n`;
    }

    content += `## 写作记录\n\n`;
    content += `**CEFR 评级**：${data.cefr || '未评'}\n\n`;
    if (data.collocations && data.collocations.length > 0) {
      content += `**今日搭配**：\n`;
      data.collocations.forEach((c, i) => {
        content += `${i + 1}. ${c}\n`;
      });
      content += `\n`;
    }
  }

  // 感悟区
  content += `## 今日感悟\n\n`;
  content += `${data.reflection || '无'}\n\n`;

  // Coach Prompt 引用
  content += `## Coach Prompt\n\n`;
  content += `今日使用：Coach ${data.coachType}\n\n`;

  content += `---\n\n`;
  content += `*自动生成于 ${new Date().toLocaleString()}*`;

  return content;
}

function writeDailyLog(data) {
  ensureDir(ARCHIVE_DIR);
  const filePath = getArchiveFilePath(data.date);
  const content = generateDailyLog(data);
  fs.writeFileSync(filePath, content, 'utf8');
  // 同时保存 JSON 数据层，供 --coach 和 --edit 使用
  writeDailyData(data.date, data);
  return filePath;
}

function appendToProgress(data) {
  const progressPath = path.join(__dirname, '../../progress.md');
  if (!fs.existsSync(progressPath)) return;

  let content = fs.readFileSync(progressPath, 'utf8');
  const historyLine = `| ${data.date} | archive/${data.date}.md | ${data.phase === 1 ? 'P1' : 'P2'} | ${data.totalMinutes >= (data.phase === 1 ? 70 : 90) ? '是' : '否'} | |\n`;

  // 检查是否已存在该日期的记录（覆盖时替换，避免重复）
  const datePattern = new RegExp(`\\| ${data.date} \\|`);
  if (datePattern.test(content)) {
    const linePattern = new RegExp(`\\| ${data.date} \\|.*\\n`);
    content = content.replace(linePattern, historyLine);
  } else if (content.includes('| 日期 | 文件 | 阶段 | 达标？ | 备注 |')) {
    // 在历史记录表格末尾追加
    content = content.replace(
      /(\| 日期 \| 文件 \| 阶段 \| 达标？ \| 备注 \|.*\n)(\|[-\s|]+\n)/,
      `$1$2${historyLine}`
    );
  }

  fs.writeFileSync(progressPath, content, 'utf8');
}

function appendAIFeedback(dateStr, feedback, mode = 'append') {
  const filePath = getArchiveFilePath(dateStr);
  if (!fs.existsSync(filePath)) return;

  let content = fs.readFileSync(filePath, 'utf8');
  const aiSection = `\n\n---\n\n## AI 教练反馈\n\n${feedback}\n`;

  // 检测是否已有 AI 反馈区块
  const aiMarker = '## AI 教练反馈';
  const existingAiIndex = content.indexOf(aiMarker);

  if (existingAiIndex !== -1 && mode === 'replace') {
    // 覆盖模式：找到旧的 AI 反馈区块并替换
    const beforeAi = content.slice(0, existingAiIndex);
    // 找到旧区块的结束位置（下一个 --- 或文件末尾）
    let afterAi = '';
    const nextHrIndex = content.indexOf('\n---\n', existingAiIndex + aiMarker.length);
    const autoGenIndex = content.lastIndexOf('*自动生成于');
    if (nextHrIndex !== -1) {
      afterAi = content.slice(nextHrIndex);
    } else if (autoGenIndex !== -1) {
      afterAi = '\n' + content.slice(autoGenIndex);
    }
    content = beforeAi + aiSection + afterAi;
  } else {
    // 追加模式：在自动生成标记前插入
    const autoGenIndex = content.lastIndexOf('*自动生成于');
    if (autoGenIndex !== -1) {
      const before = content.slice(0, autoGenIndex);
      const after = content.slice(autoGenIndex);
      content = before + aiSection + '\n' + after;
    } else {
      content += aiSection;
    }
  }

  fs.writeFileSync(filePath, content, 'utf8');
}

module.exports = {
  writeDailyLog,
  appendToProgress,
  appendAIFeedback,
  ensureDir,
  writeDailyData,
  loadDailyData
};