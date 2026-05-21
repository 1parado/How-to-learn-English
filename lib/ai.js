const https = require('https');
const http = require('http');
const { URL } = require('url');

/**
 * 轻量级 OpenAI 兼容客户端
 * 零依赖，使用原生 http/https 模块
 */
class LightweightAIClient {
  constructor(config) {
    this.baseURL = config.baseURL.replace(/\/$/, '');
    this.apiKey = config.apiKey;
    this.model = config.model || 'gpt-4o-mini';
  }

  buildPayload(messages, options = {}, stream = false) {
    const payload = {
      model: this.model,
      messages,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 1500,
      stream
    };

    if (stream && options.includeUsage) {
      payload.stream_options = { include_usage: true };
    }

    return payload;
  }

  createRequestOptions(url, payload) {
    const isHttps = url.protocol === 'https:';
    return {
      isHttps,
      client: isHttps ? https : http,
      request: {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname + url.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Length': Buffer.byteLength(payload)
        },
        timeout: 60000
      }
    };
  }

  extractDeltaContent(chunk) {
    const delta = chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta;
    const content = delta && delta.content;

    if (!content) return '';
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';

    return content.map(part => {
      if (typeof part === 'string') return part;
      if (part && typeof part.text === 'string') return part.text;
      if (part && part.text && typeof part.text.value === 'string') return part.text.value;
      return '';
    }).join('');
  }

  async chat(messages, options = {}) {
    const url = new URL(this.baseURL + '/chat/completions');
    const payload = JSON.stringify(this.buildPayload(messages, options, false));
    const { client, request } = this.createRequestOptions(url, payload);

    return new Promise((resolve, reject) => {
      const req = client.request(request, (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            try {
              const json = JSON.parse(data);
              if (json.error) {
                reject(new Error(`API Error: ${json.error.message || JSON.stringify(json.error)}`));
              } else if (json.choices && json.choices[0] && json.choices[0].message) {
                resolve(json.choices[0].message.content);
              } else {
                reject(new Error('Unexpected API response format'));
              }
            } catch (e) {
              reject(new Error(`Parse error: ${e.message}. Raw: ${data.slice(0, 200)}`));
            }
          });
        });

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });

      req.write(payload);
      req.end();
    });
  }

  async streamChat(messages, options = {}) {
    const url = new URL(this.baseURL + '/chat/completions');
    const payload = JSON.stringify(this.buildPayload(messages, options, true));
    const { client, request } = this.createRequestOptions(url, payload);

    return new Promise((resolve, reject) => {
      const req = client.request(request, (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          let errorBody = '';
          res.on('data', chunk => errorBody += chunk);
          res.on('end', () => reject(new Error(`HTTP ${res.statusCode}: ${errorBody.slice(0, 300)}`)));
          return;
        }

        let buffer = '';
        let fullText = '';
        let done = false;

        const finalize = async () => {
          if (done) return;
          done = true;
          try {
            if (typeof options.onComplete === 'function') {
              await options.onComplete(fullText);
            }
            resolve(fullText);
          } catch (err) {
            reject(err);
          }
        };

        const processEvent = async (rawEvent) => {
          const lines = rawEvent.split(/\r?\n/);
          const dataLines = [];

          for (const line of lines) {
            if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimStart());
            }
          }

          if (dataLines.length === 0) return;

          const data = dataLines.join('\n');
          if (!data) return;
          if (data === '[DONE]') {
            await finalize();
            return;
          }

          let chunk;
          try {
            chunk = JSON.parse(data);
          } catch {
            return;
          }

          if (chunk.error) {
            throw new Error(`API Error: ${chunk.error.message || JSON.stringify(chunk.error)}`);
          }

          const deltaText = this.extractDeltaContent(chunk);
          if (!deltaText) return;

          fullText += deltaText;
          if (typeof options.onDelta === 'function') {
            await options.onDelta(deltaText, fullText, chunk);
          }
        };

        res.on('data', chunk => {
          buffer += chunk.toString('utf8');

          const consume = async () => {
            let boundary = buffer.indexOf('\n\n');
            while (boundary !== -1) {
              const rawEvent = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 2);
              await processEvent(rawEvent);
              boundary = buffer.indexOf('\n\n');
            }
          };

          consume().catch(reject);
        });

        res.on('end', () => {
          if (!done) {
            if (buffer.trim()) {
              processEvent(buffer).then(() => finalize()).catch(reject);
            } else {
              finalize().catch(reject);
            }
          }
        });
      });

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Request timeout'));
      });

      req.write(payload);
      req.end();
    });
  }
}

module.exports = { LightweightAIClient };
