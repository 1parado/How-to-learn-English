const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.join(__dirname, '../config.json');

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('读取 config.json 失败:', e.message);
  }
  return null;
}

function saveConfig(config) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

function hasConfig() {
  return fs.existsSync(CONFIG_FILE);
}

function getDefaultConfig() {
  return {
    baseURL: '',
    apiKey: '',
    model: 'gpt-4o-mini',
    autoCoach: false
  };
}

module.exports = {
  loadConfig,
  saveConfig,
  hasConfig,
  getDefaultConfig,
  CONFIG_FILE
};