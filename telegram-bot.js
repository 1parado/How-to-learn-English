#!/usr/bin/env node

const http = require('http');
const { URL } = require('url');

const { loadStats, getTodayStr } = require('./lib/stats');
const { loadDailyData } = require('./lib/logger');
const { loadConfig } = require('./lib/config');
const { LightweightAIClient } = require('./lib/ai');
const { generateCoachA, generateCoachB } = require('./lib/prompts');
const { PROXY, request } = require('./lib/net');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const WEBHOOK_URL = process.env.TELEGRAM_WEBHOOK_URL;
const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || '';
const PORT = parseInt(process.env.TELEGRAM_PORT || process.env.PORT || '3457', 10);
const HOST = process.env.TELEGRAM_HOST || '0.0.0.0';

if (!TOKEN) {
  console.error('请先设置环境变量 TELEGRAM_BOT_TOKEN');
  process.exit(1);
}

if (!WEBHOOK_URL) {
  console.error('请先设置环境变量 TELEGRAM_WEBHOOK_URL');
  console.error('示例: https://your-domain.example.com/telegram/webhook');
  process.exit(1);
}

if (PROXY) {
  console.log(`检测到代理: ${PROXY}`);
}

const TELEGRAM_API = `https://api.telegram.org/bot${TOKEN}`;
const sessions = new Map();
const activeJobs = new Map();
const chatSequences = new Map();

const SYSTEM_PROMPT =
  'You are a professional English learning coach for software engineers. ' +
  'Your student is a Chinese programmer learning tech English.\n' +
  'Rules:\n' +
  '1. Respond in Chinese when explaining grammar/vocabulary, but use English examples.\n' +
  '2. Correct their English mistakes gently and explain why.\n' +
  '3. Keep responses concise (under 300 Chinese characters if possible).\n' +
  '4. If they write in Chinese, respond in Chinese.\n' +
  '5. If they write in English, assess their expression and suggest improvements.\n' +
  '6. Focus on tech/AI/programming vocabulary and expressions.\n' +
  '7. Encourage them to practice speaking and writing in English.';

function telegramRequest(method, payload = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const url = new URL(`${TELEGRAM_API}/${method}`);
    request({
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      },
      timeout: 30000
    }, body).then((res) => {
      try {
        const json = JSON.parse(res.data || '{}');
        if (!json.ok) {
          reject(new Error(json.description || `Telegram API error (${method})`));
          return;
        }
        resolve(json.result);
      } catch (err) {
        reject(new Error(`Telegram 响应解析失败: ${err.message}`));
      }
    }).catch(reject);
  });
}

function escapeTelegramText(text) {
  return String(text || '').replace(/\0/g, '');
}

function sendMessage(chatId, text, extra = {}) {
  return telegramRequest('sendMessage', {
    chat_id: chatId,
    text: escapeTelegramText(text),
    ...extra
  });
}

function editMessage(chatId, messageId, text, extra = {}) {
  return telegramRequest('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: escapeTelegramText(text),
    ...extra
  });
}

function sendChatAction(chatId, action = 'typing') {
  return telegramRequest('sendChatAction', {
    chat_id: chatId,
    action
  });
}

function getSession(chatId) {
  if (!sessions.has(chatId)) {
    sessions.set(chatId, []);
  }
  return sessions.get(chatId);
}

function trimSession(messages) {
  return messages.length > 10 ? messages.slice(-10) : messages;
}

function buildCoachMessages(data) {
  const promptText = data.phase === 1 ? generateCoachA(data) : generateCoachB(data);
  return [
    {
      role: 'system',
      content: 'You are a professional English learning coach for software engineers. Keep responses concise and actionable.'
    },
    { role: 'user', content: promptText }
  ];
}

function createTypingLoop(chatId) {
  let timer = null;
  let stopped = false;

  const tick = async () => {
    if (stopped) return;
    try {
      await sendChatAction(chatId, 'typing');
    } catch (err) {
      console.error(`sendChatAction 失败 [chat:${chatId}]`, err.message);
    }
  };

  tick();
  timer = setInterval(tick, 4000);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
  };
}

function shouldFlushEdit(state, fullText) {
  const now = Date.now();
  if (!fullText.trim()) return false;
  if (fullText.length - state.lastSentLength >= 80) return true;
  if (now - state.lastEditAt >= 900) return true;
  return false;
}

async function streamReplyToTelegram(chatId, messages, options = {}) {
  const config = loadConfig();
  if (!config || !config.baseURL || !config.apiKey) {
    await sendMessage(chatId, '⚠️ AI 教练未配置。\n请在终端运行 npm start 完成首次 AI 配置。');
    return '';
  }

  const client = new LightweightAIClient(config);
  const stopTyping = createTypingLoop(chatId);
  const placeholder = await sendMessage(chatId, options.placeholder || '🤖 正在思考...');
  const state = {
    lastEditAt: 0,
    lastSentLength: 0
  };

  const flush = async (text, force = false) => {
    if (!force && !shouldFlushEdit(state, text)) return;
    try {
      await editMessage(chatId, placeholder.message_id, text || '...');
      state.lastEditAt = Date.now();
      state.lastSentLength = text.length;
    } catch (err) {
      if (!String(err.message).includes('message is not modified')) {
        console.error(`editMessageText 失败 [chat:${chatId}]`, err.message);
      }
    }
  };

  try {
    const reply = await client.streamChat(messages, {
      maxTokens: options.maxTokens ?? 2000,
      onDelta: async (_delta, fullText) => {
        await flush(fullText, false);
      }
    });

    await flush(reply, true);
    stopTyping();
    return reply;
  } catch (err) {
    stopTyping();
    await editMessage(chatId, placeholder.message_id, `❌ AI 调用失败：${err.message}`).catch(async () => {
      await sendMessage(chatId, `❌ AI 调用失败：${err.message}`);
    });
    throw err;
  }
}

async function handleStatus(chatId) {
  const stats = loadStats();
  const text =
    `📊 当前状态\n` +
    `连续打卡：${stats.streak} 天\n` +
    `总学习天数：${stats.totalDays} 天\n` +
    `当前周次：第 ${stats.currentWeek} 周\n` +
    `阶段：${stats.phase === 1 ? '第一阶段（声音解构）' : '第二阶段（高频输出）'}\n` +
    `本周达标率：${stats.weekAchievementRate || 0}%`;
  await sendMessage(chatId, text);
}

async function handleCoach(chatId, args) {
  const targetDate = args || getTodayStr();
  const data = loadDailyData(targetDate);

  if (!data) {
    await sendMessage(chatId, `⚠️ 没有找到 ${targetDate} 的学习记录。\n请先运行 npm start 完成今日记录。`);
    return;
  }

  const messages = buildCoachMessages(data);
  await streamReplyToTelegram(chatId, messages, {
    placeholder: `🤖 正在分析 ${targetDate} 的学习记录...`,
    maxTokens: 2000
  });
}

async function handleHelp(chatId) {
  const text =
    `🚀 英语教练 Bot\n\n` +
    `已启用 Webhook、流式回复、并发处理\n\n` +
    `可用命令：\n` +
    `/status — 查看当前学习状态\n` +
    `/coach — 基于今天记录调用 AI 教练\n` +
    `/coach YYYY-MM-DD — 指定日期调用 AI 教练\n` +
    `/reset — 清空当前对话历史\n` +
    `/help — 显示本帮助`;
  await sendMessage(chatId, text);
}

async function handleChat(chatId, userText) {
  const session = getSession(chatId);
  const sequence = (chatSequences.get(chatId) || 0) + 1;
  chatSequences.set(chatId, sequence);

  session.push({ role: 'user', content: userText, sequence });

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...trimSession([...session]).map(({ role, content }) => ({ role, content }))
  ];

  try {
    const reply = await streamReplyToTelegram(chatId, messages, {
      placeholder: '🤖 正在思考...',
      maxTokens: 2000
    });
    const currentSession = getSession(chatId);
    currentSession.push({ role: 'assistant', content: reply, sequence });
    sessions.set(chatId, trimSession(currentSession));
  } catch (err) {
    console.error(`聊天处理失败 [chat:${chatId}]`, err.message);
  }
}

async function handleReset(chatId) {
  sessions.delete(chatId);
  await sendMessage(chatId, '✅ 对话历史已清空。');
}

async function handleUpdate(update) {
  if (!update.message || !update.message.text) return;

  const msg = update.message.text.trim();
  const chatId = update.message.chat.id;
  const parts = msg.split(/\s+/);
  const command = parts[0].toLowerCase();
  const args = parts[1];

  if (command === '/start') {
    await sendMessage(chatId, '你好！我是你的英语教练。现在通过 Webhook 接收消息，并支持流式回复。输入 /help 查看所有命令。');
    return;
  }

  if (command === '/status') {
    await handleStatus(chatId);
    return;
  }

  if (command === '/coach') {
    await handleCoach(chatId, args);
    return;
  }

  if (command === '/reset') {
    await handleReset(chatId);
    return;
  }

  if (command === '/help') {
    await handleHelp(chatId);
    return;
  }

  await handleChat(chatId, msg);
}

function verifyWebhook(req) {
  if (!WEBHOOK_SECRET) return true;
  return req.headers['x-telegram-bot-api-secret-token'] === WEBHOOK_SECRET;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(new Error(`Webhook JSON 解析失败: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

function json(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8'
  });
  res.end(JSON.stringify(payload));
}

function enqueueUpdate(update) {
  const updateId = update && update.update_id;
  if (updateId !== undefined && activeJobs.has(updateId)) {
    return;
  }

  const job = Promise.resolve()
    .then(() => handleUpdate(update))
    .catch(err => console.error(`处理消息失败 [update:${updateId}]`, err.message))
    .finally(() => {
      if (updateId !== undefined) {
        activeJobs.delete(updateId);
      }
    });

  if (updateId !== undefined) {
    activeJobs.set(updateId, job);
  }
}

async function registerWebhook() {
  const payload = {
    url: WEBHOOK_URL,
    allowed_updates: ['message']
  };

  if (WEBHOOK_SECRET) {
    payload.secret_token = WEBHOOK_SECRET;
  }

  const result = await telegramRequest('setWebhook', payload);
  console.log('Webhook 注册结果:', result === true ? 'ok' : JSON.stringify(result));
}

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname;

  if (pathname === '/health' && req.method === 'GET') {
    json(res, 200, {
      ok: true,
      mode: 'telegram-webhook',
      time: new Date().toISOString()
    });
    return;
  }

  if (pathname === '/telegram/webhook' && req.method === 'POST') {
    if (!verifyWebhook(req)) {
      json(res, 401, { ok: false, error: 'Invalid webhook secret' });
      return;
    }

    try {
      const update = await readJson(req);
      json(res, 200, { ok: true });
      enqueueUpdate(update);
    } catch (err) {
      console.error('Webhook 处理失败:', err.message);
      json(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  json(res, 404, {
    ok: false,
    endpoints: ['/health', '/telegram/webhook']
  });
});

server.listen(PORT, HOST, async () => {
  console.log('🚀 Telegram Bot Webhook 服务已启动');
  console.log(`监听地址: http://${HOST}:${PORT}`);
  console.log(`Webhook 路径: /telegram/webhook`);
  console.log(`Webhook URL : ${WEBHOOK_URL}`);
  console.log(`Secret 配置: ${WEBHOOK_SECRET ? '已启用' : '未启用'}`);

  try {
    await registerWebhook();
  } catch (err) {
    console.error('Webhook 注册失败:', err.message);
    process.exitCode = 1;
  }
});
