#!/usr/bin/env node

/**
 * English Coach HTTP 服务
 * 零依赖，纯 Node.js 内置模块
 *
 * 用途：将 CLI 核心能力暴露为 HTTP API，接入 IM 平台（Telegram/飞书/Discord/Slack 等）
 *
 * 启动：
 *   COACH_TOKEN=your-secret node server.js
 *   # 或
 *   node server.js
 *
 * 环境变量：
 *   COACH_PORT  服务端口（默认 3456）
 *   COACH_TOKEN Webhook 鉴权 Token（默认 change-me-in-production）
 */

const http = require('http');
const url = require('url');

const { loadStats, getTodayStr } = require('./lib/stats');
const { loadDailyData } = require('./lib/logger');
const { loadConfig } = require('./lib/config');
const { LightweightAIClient } = require('./lib/ai');
const { generateCoachA, generateCoachB } = require('./lib/prompts');

const PORT = process.env.COACH_PORT || 3456;
const TOKEN = process.env.COACH_TOKEN || 'change-me-in-production';

// ─── 辅助函数 ─────────────────────────────────────────

function jsonRes(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data, null, 2));
}

function getBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({ raw: body });
      }
    });
    req.on('error', reject);
  });
}

function verifyToken(req, body) {
  const auth = req.headers['authorization'] || '';
  const bearer = auth.replace(/^Bearer\s+/i, '');
  return (bearer || body.token || '') === TOKEN;
}

// ─── 命令处理器 ───────────────────────────────────────

async function handleCommand(command, args = {}) {
  const today = getTodayStr();

  switch (command) {
    case 'status': {
      const stats = loadStats();
      return {
        text:
          `📊 当前状态\n` +
          `连续打卡：${stats.streak} 天\n` +
          `总学习天数：${stats.totalDays} 天\n` +
          `当前周次：第 ${stats.currentWeek} 周\n` +
          `阶段：${stats.phase === 1 ? '第一阶段（声音解构）' : '第二阶段（高频输出）'}\n` +
          `本周达标率：${stats.weekAchievementRate || 0}%`,
        data: stats
      };
    }

    case 'coach': {
      const targetDate = args.date || today;
      const data = loadDailyData(targetDate);
      if (!data) {
        return {
          text: `⚠️ 没有找到 ${targetDate} 的学习记录。\n请先运行 \`npm start\` 完成今日记录，再调用 AI 教练。`,
          error: 'NO_RECORD'
        };
      }

      const config = loadConfig();
      if (!config || !config.baseURL || !config.apiKey) {
        return {
          text: '⚠️ AI 教练未配置。\n请在终端运行 `npm start` 完成首次 AI 配置。',
          error: 'NO_AI_CONFIG'
        };
      }

      const promptText = data.phase === 1 ? generateCoachA(data) : generateCoachB(data);

      try {
        const client = new LightweightAIClient(config);
        const messages = [
          {
            role: 'system',
            content:
              'You are a professional English learning coach for software engineers. ' +
              "Follow the user's instructions precisely. Keep responses concise."
          },
          { role: 'user', content: promptText }
        ];
        const reply = await client.chat(messages, { maxTokens: 2000 });
        return { text: reply, prompt: promptText, date: targetDate };
      } catch (err) {
        return { text: `❌ AI 调用失败：${err.message}`, error: 'AI_ERROR' };
      }
    }

    case 'help':
    default:
      return {
        text:
          `🚀 英语教练 Bot\n\n` +
          `可用命令：\n` +
          `• status / 状态  → 查看当前学习状态\n` +
          `• coach / 教练   → 基于今天记录调用 AI 教练\n` +
          `• help / 帮助    → 显示本帮助\n\n` +
          `用法示例：\n` +
          `{ "message": "status", "token": "your-token" }`
      };
  }
}

// ─── HTTP 路由 ────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);

  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    res.end();
    return;
  }

  // 1. 健康检查
  if (parsed.pathname === '/health') {
    jsonRes(res, 200, {
      ok: true,
      time: new Date().toISOString(),
      version: '1.0.0'
    });
    return;
  }

  // 2. 状态 API（只读，无需认证）
  if (parsed.pathname === '/api/status' && req.method === 'GET') {
    const result = await handleCommand('status');
    jsonRes(res, 200, { success: true, ...result });
    return;
  }

  // 3. Webhook（IM 平台接入点，需认证）
  if (parsed.pathname === '/webhook' && req.method === 'POST') {
    const body = await getBody(req);

    if (!verifyToken(req, body)) {
      jsonRes(res, 401, {
        success: false,
        error: 'Unauthorized. Set correct COACH_TOKEN or Authorization header.'
      });
      return;
    }

    const message = (body.message || body.text || '').trim().toLowerCase();
    let command = 'help';

    if (message.includes('status') || message.includes('状态')) command = 'status';
    else if (message.includes('coach') || message.includes('教练') || message.includes('反馈')) command = 'coach';

    const result = await handleCommand(command, body);
    jsonRes(res, 200, { success: true, command, ...result });
    return;
  }

  // 4. 直接调用 AI 教练 API（需认证）
  if (parsed.pathname === '/api/coach' && req.method === 'POST') {
    const body = await getBody(req);

    if (!verifyToken(req, body)) {
      jsonRes(res, 401, { success: false, error: 'Unauthorized' });
      return;
    }

    const result = await handleCommand('coach', body);
    jsonRes(res, result.error ? 400 : 200, { success: !result.error, ...result });
    return;
  }

  // 404
  jsonRes(res, 404, {
    success: false,
    error: 'Not found',
    endpoints: ['/health', '/api/status', '/webhook', '/api/coach']
  });
});

// ─── 启动 ─────────────────────────────────────────────

server.listen(PORT, () => {
  console.log(`🚀 English Coach Server 已启动`);
  console.log(`─────────────────────────────────────────`);
  console.log(`健康检查 : http://localhost:${PORT}/health`);
  console.log(`状态 API : http://localhost:${PORT}/api/status`);
  console.log(`Webhook  : http://localhost:${PORT}/webhook`);
  console.log(`AI 教练  : http://localhost:${PORT}/api/coach`);
  console.log(`Token    : ${TOKEN === 'change-me-in-production' ? '⚠️ 默认 Token，建议设置 COACH_TOKEN' : '✅ 已配置'}`);
  console.log(`─────────────────────────────────────────`);
  console.log('');
  console.log('Webhook 测试 (curl):');
  console.log('  curl -X POST http://localhost:' + PORT + '/webhook ' + '\\');
  console.log('    -H "Authorization: Bearer ' + TOKEN + '" ' + '\\');
  console.log('    -d \'{"message":"status"}\'');
  console.log('');
  console.log('AI 教练测试 (curl):');
  console.log('  curl -X POST http://localhost:' + PORT + '/api/coach ' + '\\');
  console.log('    -H "Authorization: Bearer ' + TOKEN + '" ' + '\\');
  console.log('    -d \'{"date":"' + getTodayStr() + '"}\'');
});
