const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const { URL } = require('url');

const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '';

function normalizeUrl(input) {
  return input instanceof URL ? input : new URL(input);
}

function request(options, body) {
  const targetUrl = normalizeUrl(options.url || `${options.protocol || 'https:'}//${options.hostname}${options.path || '/'}`);
  const method = options.method || 'GET';
  const headers = options.headers || {};
  const timeout = options.timeout || 30000;
  const payload = body || '';

  if (!PROXY) {
    const client = targetUrl.protocol === 'https:' ? https : http;
    return new Promise((resolve, reject) => {
      const req = client.request({
        hostname: targetUrl.hostname,
        port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
        path: targetUrl.pathname + targetUrl.search,
        method,
        headers,
        timeout
      }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, data }));
      });

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Request timeout: ${method} ${targetUrl.origin}${targetUrl.pathname}`));
      });

      if (payload) req.write(payload);
      req.end();
    });
  }

  return new Promise((resolve, reject) => {
    const proxyUrl = new URL(PROXY);
    const proxyPort = parseInt(proxyUrl.port || (proxyUrl.protocol === 'https:' ? '443' : '80'), 10);
    const socketFactory = proxyUrl.protocol === 'https:' ? tls.connect : net.connect;
    const proxySocket = socketFactory({
      host: proxyUrl.hostname,
      port: proxyPort,
      servername: proxyUrl.protocol === 'https:' ? proxyUrl.hostname : undefined
    });

    let finished = false;
    let tlsSocket = null;
    let connectBuffer = Buffer.alloc(0);

    const fail = (err) => {
      if (finished) return;
      finished = true;
      try { proxySocket.destroy(); } catch {}
      try { if (tlsSocket) tlsSocket.destroy(); } catch {}
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    proxySocket.setTimeout(timeout, () => fail(new Error(`Proxy timeout: ${method} ${targetUrl.origin}${targetUrl.pathname}`)));
    proxySocket.on('error', fail);

    proxySocket.on('connect', () => {
      const auth = proxyUrl.username || proxyUrl.password
        ? `Proxy-Authorization: Basic ${Buffer.from(`${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`).toString('base64')}\r\n`
        : '';
      proxySocket.write(
        `CONNECT ${targetUrl.hostname}:${targetUrl.port || 443} HTTP/1.1\r\n` +
        `Host: ${targetUrl.hostname}:${targetUrl.port || 443}\r\n` +
        auth +
        `Connection: close\r\n\r\n`
      );
    });

    proxySocket.on('data', (chunk) => {
      if (tlsSocket) return;
      connectBuffer = Buffer.concat([connectBuffer, chunk]);
      const idx = connectBuffer.indexOf('\r\n\r\n');
      if (idx === -1) return;

      const responseHead = connectBuffer.slice(0, idx).toString('utf8');
      if (!/^HTTP\/1\.[01] 200\b/m.test(responseHead)) {
        fail(new Error(`Proxy CONNECT failed: ${responseHead.split('\r\n')[0]}`));
        return;
      }

      const remainder = connectBuffer.slice(idx + 4);
      tlsSocket = tls.connect({
        socket: proxySocket,
        servername: targetUrl.hostname
      }, () => {
        const reqHeaders = [
          `${method} ${targetUrl.pathname + targetUrl.search} HTTP/1.1`,
          `Host: ${targetUrl.host}`,
          'Connection: close',
          ...Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
          '',
          payload
        ].join('\r\n');

        tlsSocket.write(reqHeaders);
        if (remainder.length > 0) {
          tlsSocket.emit('data', remainder);
        }
      });

      tlsSocket.setTimeout(timeout, () => fail(new Error(`TLS timeout: ${method} ${targetUrl.origin}${targetUrl.pathname}`)));
      tlsSocket.on('error', fail);

      let responseBuffer = Buffer.alloc(0);
      let parsed = false;
      let statusCode = 0;
      let rawHeaders = {};
      let bodyText = '';

      tlsSocket.on('data', (dataChunk) => {
        if (!parsed) {
          responseBuffer = Buffer.concat([responseBuffer, dataChunk]);
          const headerEnd = responseBuffer.indexOf('\r\n\r\n');
          if (headerEnd === -1) return;

          const headerStr = responseBuffer.slice(0, headerEnd).toString('utf8');
          const lines = headerStr.split('\r\n');
          const statusLine = lines.shift() || '';
          const match = statusLine.match(/^HTTP\/1\.[01] (\d+)/);
          statusCode = match ? parseInt(match[1], 10) : 0;

          for (const line of lines) {
            const colon = line.indexOf(':');
            if (colon === -1) continue;
            const key = line.slice(0, colon).trim().toLowerCase();
            const value = line.slice(colon + 1).trim();
            rawHeaders[key] = value;
          }

          parsed = true;
          bodyText += responseBuffer.slice(headerEnd + 4).toString('utf8');
        } else {
          bodyText += dataChunk.toString('utf8');
        }
      });

      tlsSocket.on('end', () => {
        if (finished) return;
        finished = true;
        resolve({ statusCode, headers: rawHeaders, data: bodyText });
      });
    });
  });
}

module.exports = {
  PROXY,
  request
};
