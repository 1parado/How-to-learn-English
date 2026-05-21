const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '../data/stats.json');
const ARCHIVE_DIR = path.join(__dirname, '../../archive');
const PLAN_FILE = path.join(__dirname, '../../plan.md');

function getStartDate() {
  // 如果 stats.json 存在，读取 startDate
  // 否则默认今天为开始日期
  const data = loadStats();
  if (data.startDate) return new Date(data.startDate);
  const today = new Date();
  data.startDate = today.toISOString().split('T')[0];
  saveStats(data);
  return today;
}

function loadStats() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('读取 stats.json 失败，使用默认数据');
  }
  return getDefaultStats();
}

function saveStats(stats) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(stats, null, 2), 'utf8');
}

function getDefaultStats() {
  const today = new Date().toISOString().split('T')[0];
  return {
    startDate: today,
    totalDays: 0,
    streak: 0,
    longestStreak: 0,
    currentWeek: 1,
    phase: 1,
    totalMinutes: 0,
    weekAchievementRate: 0,
    lastStudyDate: null,
    milestones: {
      week1Deck: false,
      week2FirstCycle: false,
      week4Test: false,
      week5FirstMonologue: false,
      week6AiChat: false,
      week8Final: false
    },
    history: []
  };
}

function getTodayStr() {
  return new Date().toISOString().split('T')[0];
}

function getWeekInfo(dateStr) {
  const start = new Date(getStartDate());
  const today = dateStr ? new Date(dateStr) : new Date();
  const diffMs = today - start;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const week = Math.floor(diffDays / 7) + 1;
  const dayOfWeek = diffDays % 7; // 0-6
  return { week: Math.min(Math.max(week, 1), 8), dayOfWeek, diffDays };
}

function calculatePhase(week) {
  return week <= 4 ? 1 : 2;
}

function calculateStreak(stats) {
  if (!stats.lastStudyDate) return 0;

  const today = new Date(getTodayStr());
  const last = new Date(stats.lastStudyDate);
  const diffMs = today - last;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return stats.streak; // 今天已打卡
  if (diffDays === 1) return stats.streak; // 昨天打卡，今天还没打
  return 0; // 断档了
}

function isBackFromMiss(stats) {
  if (!stats.lastStudyDate) return false;
  const today = new Date(getTodayStr());
  const last = new Date(stats.lastStudyDate);
  const diffDays = Math.floor((today - last) / (1000 * 60 * 60 * 24));
  return diffDays >= 2;
}

function getMissedDays(stats) {
  if (!stats.lastStudyDate) return 0;
  const today = new Date(getTodayStr());
  const last = new Date(stats.lastStudyDate);
  return Math.floor((today - last) / (1000 * 60 * 60 * 24));
}

function calculateWeekAchievement(stats) {
  // 计算本周已学习天数 / 目标天数
  // 简化版：从 archive/ 目录统计本周文件数
  try {
    if (!fs.existsSync(ARCHIVE_DIR)) return 0;
    const files = fs.readdirSync(ARCHIVE_DIR).filter(f => f.endsWith('.md'));
    const { week } = getWeekInfo();
    let weekDays = 0;

    for (const file of files) {
      const dateStr = file.replace('.md', '');
      const info = getWeekInfo(dateStr);
      if (info.week === week) weekDays++;
    }

    return Math.round((weekDays / 6) * 100);
  } catch (e) {
    return 0;
  }
}

function checkMilestones(stats) {
  const { week } = getWeekInfo();
  const m = { ...stats.milestones };

  if (week >= 1 && stats.totalDays >= 3) m.week1Deck = true;
  if (week >= 2 && stats.totalDays >= 8) m.week2FirstCycle = true;
  if (week >= 4) m.week4Test = true;
  if (week >= 5 && stats.totalDays >= 20) m.week5FirstMonologue = true;
  if (week >= 6 && stats.totalDays >= 28) m.week6AiChat = true;
  if (week >= 8) m.week8Final = true;

  return m;
}

function getWeekRange(week) {
  const start = new Date(getStartDate());
  const weekStart = new Date(start.getTime() + (week - 1) * 7 * 24 * 60 * 60 * 1000);
  const weekEnd = new Date(weekStart.getTime() + 6 * 24 * 60 * 60 * 1000);
  return `${weekStart.toISOString().split('T')[0]} ~ ${weekEnd.toISOString().split('T')[0]}`;
}

function getArchiveFilePath(dateStr) {
  return path.join(ARCHIVE_DIR, `${dateStr}.md`);
}

function archiveExists(dateStr) {
  return fs.existsSync(getArchiveFilePath(dateStr));
}

module.exports = {
  loadStats,
  saveStats,
  getTodayStr,
  getWeekInfo,
  calculatePhase,
  calculateStreak,
  isBackFromMiss,
  getMissedDays,
  calculateWeekAchievement,
  checkMilestones,
  getWeekRange,
  archiveExists,
  getArchiveFilePath,
  DATA_FILE,
  ARCHIVE_DIR
};