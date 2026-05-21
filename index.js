#!/usr/bin/env node

const {
  loadStats, saveStats, getTodayStr, getWeekInfo,
  calculatePhase, calculateStreak, isBackFromMiss,
  getMissedDays, calculateWeekAchievement, checkMilestones,
  getWeekRange, archiveExists
} = require('./lib/stats');

const { writeDailyLog, appendToProgress } = require('./lib/logger');

const {
  printBanner, printStatus, printMotivation,
  printCoachPrompt, askQuestion, askConfirm, createInterface, color
} = require('./lib/ui');

const {
  generateCoachA, generateCoachB, generateCoachC, generateCoachD
} = require('./lib/prompts');

function printHelp() {
  console.log(color('程序员英语突围计划 —— 专属教练 CLI\n', 'cyan'));
  console.log(color('用法:', 'bright'));
  console.log('  node index.js [命令] [选项]\n');

  console.log(color('命令:', 'bright'));
  console.log(`  ${color('npm start', 'green')}               日常每日记录（默认）`);
  console.log(`  ${color('npm run status', 'green')}          查看当前学习状态`);
  console.log(`  ${color('npm run coach', 'green')}           基于已有记录直接调用 AI 教练`);
  console.log(`  ${color('npm run edit', 'green')}            选择性编辑已有记录`);
  console.log(`  ${color('npm run review', 'green')}          每周战略复盘`);
  console.log(`  ${color('npm run reboot', 'green')}          缺课重启模式`);
  console.log(`  ${color('npm run help', 'green')}            显示本帮助\n`);

  console.log(color('选项:', 'bright'));
  console.log(`  ${color('--status', 'yellow')}              显示打卡天数、阶段、达标率`);
  console.log(`  ${color('--coach [日期]', 'yellow')}        直接调用 AI（默认今天，如 2026-05-21）`);
  console.log(`  ${color('--edit [日期]', 'yellow')}         编辑指定日期记录（默认今天）`);
  console.log(`  ${color('--weekly', 'yellow')}              进入周复盘模式`);
  console.log(`  ${color('--reboot', 'yellow')}              缺课救援模式`);
  console.log(`  ${color('--help, -h', 'yellow')}             显示本帮助\n`);

  console.log(color('示例:', 'bright'));
  console.log('  node index.js                    # 开始今日记录');
  console.log('  node index.js --status           # 查看状态');
  console.log('  node index.js --coach            # 基于今天记录调用 AI');
  console.log('  node index.js --edit 2026-05-21  # 修改 5 月 21 日的记录');
  console.log('  node index.js --weekly           # 周复盘\n');

  console.log(color('提示:', 'dim'));
  console.log('  所有交互问题都支持回车跳过。');
  console.log('  AI 配置保存在 coach/config.json，首次使用时会引导输入。');
  console.log('  每日详细记录存放在 archive/，数据汇总在 data/stats.json。');
}

async function main() {
  const args = process.argv.slice(2);
  const isHelp = args.includes('--help') || args.includes('-h');
  const isStatus = args.includes('--status');
  const isReboot = args.includes('--reboot');
  const isWeekly = args.includes('--weekly');
  const isCoach = args.includes('--coach');
  const isEdit = args.includes('--edit');
  const isLog = !isStatus && !isReboot && !isWeekly && !isCoach && !isEdit && !isHelp;

  let stats = loadStats();
  const today = getTodayStr();
  const { week, dayOfWeek } = getWeekInfo();
  const phase = calculatePhase(week);
  const streak = calculateStreak(stats);
  const missedDays = getMissedDays(stats);
  const backFromMiss = isBackFromMiss(stats);

  // 更新计算字段
  stats.currentWeek = week;
  stats.phase = phase;
  stats.streak = streak;
  stats.weekAchievementRate = calculateWeekAchievement(stats);
  stats.milestones = checkMilestones(stats);

  printBanner();

  // 显示帮助（优先）
  if (isHelp) {
    printHelp();
    process.exit(0);
  }

  printStatus(stats);

  // 模式 1：仅查看状态
  if (isStatus) {
    console.log(color('💡 --log 记录 | --coach 直接调用AI | --edit 选择性修改 | --weekly 周复盘 | --reboot 重启', 'dim'));
    saveStats(stats);
    process.exit(0);
  }

  const rl = createInterface();

  // 辅助：通用 AI 调用流程
  async function callAICoachFlow(promptText, dateStr) {
    const { loadConfig, saveConfig } = require('./lib/config');
    const { LightweightAIClient } = require('./lib/ai');
    const { appendAIFeedback } = require('./lib/logger');

    let config = loadConfig();
    let useAI = false;

    if (config && config.autoCoach) {
      useAI = true;
    } else {
      useAI = await askConfirm(rl, '是否调用 AI 教练获取即时反馈？');
    }

    if (!useAI) return null;

    if (!config || !config.baseURL || !config.apiKey) {
      console.log(color('首次使用 AI 反馈，需要配置中转站信息：', 'yellow'));
      const baseURL = await askQuestion(rl, '中转站 Base URL（如 https://api.xxx.com/v1）：');
      const apiKey = await askQuestion(rl, 'API Key：');
      const model = await askQuestion(rl, '模型名称（默认 gpt-4o-mini）：');
      const autoCoach = await askConfirm(rl, '以后是否自动调用 AI 反馈？（每日不再询问）');

      config = {
        baseURL: baseURL || '',
        apiKey: apiKey || '',
        model: model || 'gpt-4o-mini',
        autoCoach: autoCoach
      };
      saveConfig(config);
      console.log(color('✅ 配置已保存到 coach/config.json', 'green'));
    }

    if (!config.baseURL || !config.apiKey) {
      console.log(color('⚠️ 配置不完整，跳过 AI 调用。', 'yellow'));
      return null;
    }

    console.log(color('🤖 正在连接 AI 教练...', 'cyan'));
    try {
      const client = new LightweightAIClient(config);
      const messages = [
        { role: 'system', content: 'You are a professional English learning coach for software engineers. Follow the user\'s instructions precisely.' },
        { role: 'user', content: promptText }
      ];
      const reply = await client.chat(messages);
      console.log('');
      console.log(color('═══════════════════════════════════════════', 'green'));
      console.log(color('  🤖 AI 教练反馈', 'green'));
      console.log(color('═══════════════════════════════════════════', 'green'));
      console.log('');
      console.log(reply);
      console.log('');

      const saveToLog = await askConfirm(rl, '是否将 AI 反馈保存到记录？（会覆盖旧的 AI 反馈）');
      if (saveToLog) {
        appendAIFeedback(dateStr, reply, 'replace');
        console.log(color('✅ 已保存到 daily log（覆盖旧反馈）', 'green'));
      }
      return reply;
    } catch (err) {
      console.log(color(`❌ AI 调用失败：${err.message}`, 'red'));
      console.log(color('你可以手动复制上面的 Prompt 发送给 AI。', 'dim'));
      return null;
    }
  }

  // 模式 2：直接调用 AI 教练（基于已有记录）
  if (isCoach) {
    const { loadDailyData } = require('./lib/logger');
    const targetDate = args[args.indexOf('--coach') + 1] || today;
    const data = loadDailyData(targetDate);

    if (!data) {
      console.log(color(`⚠️ 没有找到 ${targetDate} 的学习记录。请先运行：`, 'yellow'));
      console.log(color(`   node index.js --log`, 'dim'));
      rl.close();
      return;
    }

    console.log(color(`🎯 快速教练模式：基于 ${targetDate} 的记录生成反馈`, 'magenta'));
    console.log(color(`   阶段：${data.phase === 1 ? '第一阶段' : '第二阶段'} | 时长：${data.totalMinutes}min | Anki：${data.ankiCount}张`, 'dim'));
    console.log('');

    let promptText;
    if (data.phase === 1) {
      promptText = generateCoachA(data);
    } else {
      promptText = generateCoachB(data);
    }

    printCoachPrompt(data.coachType, promptText);
    await callAICoachFlow(promptText, targetDate);

    rl.close();
    return;
  }

  // 模式 3：选择性编辑已有记录
  if (isEdit) {
    const { loadDailyData, writeDailyLog, appendToProgress } = require('./lib/logger');
    const targetDate = args[args.indexOf('--edit') + 1] || today;
    let data = loadDailyData(targetDate);

    if (!data) {
      console.log(color(`⚠️ 没有找到 ${targetDate} 的学习记录。请先运行：`, 'yellow'));
      console.log(color(`   node index.js --log`, 'dim'));
      rl.close();
      return;
    }

    console.log(color(`✏️ 编辑模式：${targetDate}`, 'magenta'));
    console.log(color('回车保留原值，输入新值覆盖\n', 'dim'));

    if (data.phase === 1) {
      const newListen = await askQuestion(rl, `1. 精听回音时长 [${data.listenMinutes}min]：`);
      if (newListen) data.listenMinutes = parseInt(newListen);

      const newTranslate = await askQuestion(rl, `2. 双向翻译完成 [${data.translateDone ? '是' : '否'}] (y/n)：`);
      if (newTranslate) data.translateDone = newTranslate.toLowerCase() === 'y';

      const newAnki = await askQuestion(rl, `3. Anki 新增 [${data.ankiCount}张]：`);
      if (newAnki) data.ankiCount = parseInt(newAnki);

      const newMaterial = await askQuestion(rl, `4. 素材来源 [${data.material}]：`);
      if (newMaterial) data.material = newMaterial;

      const newComp = await askQuestion(rl, `5. 盲听理解度 [${data.comprehension}]：`);
      if (newComp) data.comprehension = newComp;

      const newReflection = await askQuestion(rl, `6. 感悟/卡点 [${data.reflection}]：`);
      if (newReflection) data.reflection = newReflection;

      data.totalMinutes = data.listenMinutes + (data.translateDone ? 30 : 0);
    } else {
      const newMono = await askQuestion(rl, `1. 独白时长 [${data.monologueMinutes}min]：`);
      if (newMono) data.monologueMinutes = parseInt(newMono);

      const newAiChat = await askQuestion(rl, `2. AI 对练时长 [${data.aiChatMinutes}min]：`);
      if (newAiChat) data.aiChatMinutes = parseInt(newAiChat);

      const newWriting = await askQuestion(rl, `3. 写作时长 [${data.writingMinutes}min]：`);
      if (newWriting) data.writingMinutes = parseInt(newWriting);

      const newAnki = await askQuestion(rl, `4. Anki 新增 [${data.ankiCount}张]：`);
      if (newAnki) data.ankiCount = parseInt(newAnki);

      const newTopic = await askQuestion(rl, `5. 话题 [${data.topic}]：`);
      if (newTopic) data.topic = newTopic;

      const newReflection = await askQuestion(rl, `6. 感悟/卡点 [${data.reflection}]：`);
      if (newReflection) data.reflection = newReflection;

      data.totalMinutes = data.monologueMinutes + data.aiChatMinutes + data.writingMinutes;
    }

    const filePath = writeDailyLog(data);
    appendToProgress(data);
    console.log(color(`✅ 已更新：${filePath}`, 'green'));

    // 询问是否重新获取 AI 反馈
    const reCoach = await askConfirm(rl, '是否基于更新后的记录重新调用 AI 教练？');
    if (reCoach) {
      let promptText;
      if (data.phase === 1) {
        promptText = generateCoachA(data);
      } else {
        promptText = generateCoachB(data);
      }
      printCoachPrompt(data.coachType, promptText);
      await callAICoachFlow(promptText, targetDate);
    }

    rl.close();
    return;
  }

  // 模式 4：缺课重启
  if (isReboot || (backFromMiss && !isWeekly)) {
    console.log(color(`⚠️ 检测到已缺课 ${missedDays} 天`, 'yellow'));
    const reason = await askQuestion(rl, '缺课原因是什么？（加班/出差/生病/纯懒/其他）：');

    const promptData = {
      missedDays,
      reason: reason || '未说明'
    };

    const promptText = generateCoachD(promptData);
    printCoachPrompt('D', promptText);
    printMotivation(0, false);

    // 记录重启
    stats.streak = 0;
    saveStats(stats);
    rl.close();
    return;
  }

  // 模式 3：周复盘
  if (isWeekly) {
    console.log(color('📅 进入每周战略复盘模式', 'blue'));

    const studyDays = await askQuestion(rl, '本周实际学习天数（目标 6 天）：');
    const totalMinutes = await askQuestion(rl, '本周总学习时长（分钟）：');
    const ankiTotal = await askQuestion(rl, '本周 Anki 新增卡片数：');
    const monologueCount = await askQuestion(rl, '本周独白录音数：');
    const achievementRate = Math.round((parseInt(studyDays || 0) / 6) * 100);

    const bestExps = [];
    console.log(color('输入本周最佳收获（3 个），回车跳过：', 'cyan'));
    for (let i = 1; i <= 3; i++) {
      const exp = await askQuestion(rl, `  收获 ${i}：`);
      if (exp) bestExps.push(exp);
    }

    const obstacle = await askQuestion(rl, '本周最大卡点：');
    const message = await askQuestion(rl, '给教练的留言：');

    const promptData = {
      week,
      weekRange: getWeekRange(week),
      studyDays: parseInt(studyDays || 0),
      totalMinutes: parseInt(totalMinutes || 0),
      ankiTotal: parseInt(ankiTotal || 0),
      monologueCount: parseInt(monologueCount || 0),
      achievementRate,
      bestExpressions: bestExps,
      biggestObstacle: obstacle || '无',
      recurringErrors: [],
      messageToCoach: message || '无'
    };

    const promptText = generateCoachC(promptData);
    printCoachPrompt('C', promptText);

    console.log(color('✅ 周复盘数据已记录', 'green'));
    saveStats(stats);
    rl.close();
    return;
  }

  // 模式 4：正常每日记录
  if (isLog) {
    // 检查今天是否已记录
    if (archiveExists(today)) {
      const overwrite = await askConfirm(rl, '今天已经记录过了，要覆盖吗？');
      if (!overwrite) {
        console.log(color('👋 已取消。如需查看状态，使用 --status', 'dim'));
        rl.close();
        return;
      }
    }

    console.log(color(`📅 今天是第 ${week} 周，处于${phase === 1 ? '第一阶段（声音解构）' : '第二阶段（高频输出）'}`, 'blue'));
    console.log('');

    // 收集数据
    const data = {
      date: today,
      week,
      phase,
      totalMinutes: 0
    };

    if (phase === 1) {
      console.log(color('--- 第一阶段：精听回音 + 双向翻译 ---', 'cyan'));
      console.log('');

      const listenMinutes = await askQuestion(rl, '1. 精听回音时长（分钟）：');
      data.listenMinutes = parseInt(listenMinutes || 0);

      const translateDone = await askConfirm(rl, '2. 双向翻译完成了吗？');
      data.translateDone = translateDone;

      const ankiCount = await askQuestion(rl, '3. Anki 今日新增卡片数（上限 10）：');
      data.ankiCount = parseInt(ankiCount || 0);

      data.totalMinutes = data.listenMinutes + (translateDone ? 30 : 0);

      const material = await askQuestion(rl, '4. 今日素材来源（Fireship/Primeagen/Vercel/其他）：');
      data.material = material || '未记录';

      const comprehension = await askQuestion(rl, '5. 盲听理解度（1-10）：');
      data.comprehension = comprehension || '未评';

      // 发音难点
      const hasPronunciation = await askConfirm(rl, '6. 有记录发音难点吗？');
      data.pronunciationIssues = [];
      if (hasPronunciation) {
        const word = await askQuestion(rl, '   单词/短语：');
        const myPron = await askQuestion(rl, '   你之前的读法：');
        const correctPron = await askQuestion(rl, '   正确读法：');
        if (word) {
          data.pronunciationIssues.push({
            word, myPronunciation: myPron || '未知', correctPronunciation: correctPron || '未知'
          });
        }
      }

      // 双向翻译收获
      const hasTranslation = await askConfirm(rl, '7. 有双向翻译收获吗？');
      data.translations = [];
      if (hasTranslation) {
        const myExpr = await askQuestion(rl, '   你的表达：');
        const origExpr = await askQuestion(rl, '   原文表达：');
        if (myExpr) {
          data.translations.push({ my: myExpr, original: origExpr || '未记录' });
        }
      }

      data.reflection = await askQuestion(rl, '8. 今日感悟/卡点（回车跳过）：');
      data.coachType = 'A';

    } else {
      console.log(color('--- 第二阶段：独白 + AI对练 + 写作 ---', 'magenta'));
      console.log('');

      const monologueMinutes = await askQuestion(rl, '1. 独白录音时长（分钟）：');
      data.monologueMinutes = parseInt(monologueMinutes || 0);

      const aiChatMinutes = await askQuestion(rl, '2. AI 对练时长（分钟）：');
      data.aiChatMinutes = parseInt(aiChatMinutes || 0);

      const writingMinutes = await askQuestion(rl, '3. 写作练习时长（分钟）：');
      data.writingMinutes = parseInt(writingMinutes || 0);

      const ankiCount = await askQuestion(rl, '4. Anki 今日新增卡片数：');
      data.ankiCount = parseInt(ankiCount || 0);

      data.totalMinutes = data.monologueMinutes + data.aiChatMinutes + data.writingMinutes;

      data.topic = await askQuestion(rl, '5. 今日话题/主题：');

      const stutterCount = await askQuestion(rl, '6. 独白卡壳次数：');
      data.stutterCount = parseInt(stutterCount || 0);

      data.fillers = await askQuestion(rl, '7. 使用的 Filler（如 you know / I mean）：');
      data.grammarFix = await askQuestion(rl, '8. 今日纠正的语法错误：');

      // AI Feedback
      const hasFeedback = await askConfirm(rl, '9. 有 AI 对练 Feedback 吗？');
      data.aiFeedback = [];
      if (hasFeedback) {
        for (let i = 1; i <= 3; i++) {
          const fb = await askQuestion(rl, `   Feedback ${i}（回车结束）：`);
          if (!fb) break;
          data.aiFeedback.push(fb);
        }
      }

      data.cefr = await askQuestion(rl, '10. 写作 CEFR 评级（A1-C2/未评）：');

      // 搭配
      const hasCollocations = await askConfirm(rl, '11. 记录了需要记忆的表达/搭配吗？');
      data.collocations = [];
      if (hasCollocations) {
        for (let i = 1; i <= 5; i++) {
          const col = await askQuestion(rl, `   搭配 ${i}（回车结束）：`);
          if (!col) break;
          data.collocations.push(col);
        }
      }

      data.reflection = await askQuestion(rl, '12. 今日感悟/卡点（回车跳过）：');
      data.coachType = 'B';
    }

    // 保存文件
    const filePath = writeDailyLog(data);
    appendToProgress(data);

    // 更新 stats（修复覆盖时重复累加的 bug）
    const isTodayRecorded = stats.lastStudyDate === today;

    // 只有非覆盖时才增加总天数
    if (!isTodayRecorded) {
      stats.totalDays += 1;
    }

    // 如果是覆盖，先减去旧时长，避免重复累加
    if (isTodayRecorded) {
      const { loadDailyData } = require('./lib/logger');
      const oldData = loadDailyData(today);
      if (oldData) {
        stats.totalMinutes -= oldData.totalMinutes;
      }
    }
    stats.totalMinutes += data.totalMinutes;

    // streak 计算（必须在更新 lastStudyDate 之前）
    if (!isTodayRecorded) {
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().split('T')[0];
      if (stats.lastStudyDate === yesterdayStr) {
        stats.streak += 1;
      } else {
        stats.streak = 1;
      }
    }
    // 覆盖时 streak 保持不变

    stats.lastStudyDate = today;
    if (stats.streak > stats.longestStreak) {
      stats.longestStreak = stats.streak;
    }
    stats.milestones = checkMilestones(stats);
    stats.weekAchievementRate = calculateWeekAchievement(stats);
    saveStats(stats);

    // 生成 Coach Prompt
    let promptText;
    if (data.coachType === 'A') {
      promptText = generateCoachA(data);
    } else {
      promptText = generateCoachB(data);
    }

    console.log('');
    console.log(color(`✅ 记录已保存至：${filePath}`, 'green'));
    console.log('');

    printCoachPrompt(data.coachType, promptText);

    // AI 反馈集成（使用通用流程）
    await callAICoachFlow(promptText, data.date);

    // 激励
    printMotivation(stats.streak, true);

    // 里程碑检测
    const ms = stats.milestones;
    if (week === 4 && ms.week4Test && !stats.milestoneAlert4) {
      console.log(color('🎯 第 4 周里程碑测试提醒：找个全新 Tech 视频做盲听测试！', 'yellow'));
      stats.milestoneAlert4 = true;
      saveStats(stats);
    }
    if (week === 8 && ms.week8Final && !stats.milestoneAlert8) {
      console.log(color('🎓 第 8 周最终测试提醒：用 AI 进行 10 分钟无准备技术面试！', 'yellow'));
      stats.milestoneAlert8 = true;
      saveStats(stats);
    }

    // 周日提示
    if (dayOfWeek === 6) {
      console.log(color('📅 今天是周日，别忘了运行 `node index.js --weekly` 做周复盘！', 'blue'));
    }

    rl.close();
    return;
  }

  rl.close();
}

main().catch(err => {
  console.error(color('❌ 发生错误：', 'red'), err);
  process.exit(1);
});
