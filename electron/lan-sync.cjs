const net = require('node:net');
const os = require('node:os');
const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');
const QRCode = require('qrcode');

const PORT = 45841;
const MAX = 8 * 1024 * 1024;
const AAD = 'NOVA LAN v1 ';
const virtual = name => /tunnel|vpn|wireguard|hyper-v|tailscale|virtual|^tun\d/i.test(name);
const addresses = () => [...new Set(Object.entries(os.networkInterfaces())
  .sort(([a], [b]) => Number(virtual(a)) - Number(virtual(b)))
  .flatMap(([, items]) => (items || []).filter(item =>
    item.family === 'IPv4' && !item.internal && privateIPv4(item.address)).map(item => item.address)))];

function privateIPv4(ip) {
  if (!net.isIPv4(ip)) return false;
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31;
}

function encrypt(key, aad, data) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(aad));
  const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]);
}

function decrypt(key, aad, packet) {
  if (packet.length < 29) throw new Error('Invalid sync packet');
  const decipher = createDecipheriv('aes-256-gcm', key, packet.subarray(0, 12))
    .setAAD(Buffer.from(aad)).setAuthTag(packet.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(packet.subarray(12, -16)), decipher.final()]).toString('utf8'));
}

function createLanSync({ readConfig, writeConfig, exchange, onChange = () => {}, testHost }) {
  let server, config, lastSync = 0, queue = Promise.resolve();
  const clients = new Set(), seen = new Map();
  const allow = host => privateIPv4(host) || host === testHost;
  const status = () => ({ enabled: Boolean(server?.listening), lastSync, addresses: addresses(), host: config?.host || '' });
  const stop = () => {
    for (const socket of clients) socket.destroy();
    server?.close();
    server = undefined;
    seen.clear();
  };
  const start = async () => {
    const current = config;
    if (!current || !allow(current.host) || !/^[\w-]{43}$/.test(current.secret)) return;
    const key = Buffer.from(current.secret, 'base64url');
    const listener = net.createServer({ pauseOnConnect: true }, socket => {
      if (clients.size >= 8 || !allow(socket.remoteAddress)) { socket.destroy(); return; }
      clients.add(socket);
      socket.setTimeout(8000, () => socket.destroy());
      socket.on('error', () => socket.destroy());
      socket.once('close', () => clients.delete(socket));
      const chunks = [];
      let total = 0, size;
      socket.on('data', chunk => {
        total += chunk.length;
        if (total > MAX + 4) { socket.destroy(); return; }
        chunks.push(chunk);
        if (total >= 4 && size === undefined) size = Buffer.concat(chunks).readUInt32BE();
        if (size === undefined) return;
        if (size < 29 || size > MAX || total > size + 4) { socket.destroy(); return; }
        if (total < size + 4) return;
        socket.pause();
        const packet = Buffer.concat(chunks).subarray(4);
        const challenge = packet.subarray(0, 12).toString('hex');
        let payload;
        try {
          payload = decrypt(key, AAD + 'request', packet);
          const now = Date.now();
          for (const [nonce, at] of seen) if (now - at > 240000) seen.delete(nonce);
          if (!Number.isSafeInteger(payload.at) || Math.abs(payload.at - now) > 120000 ||
              seen.has(challenge) || seen.size >= 2048) throw new Error('Stale sync packet');
          seen.set(challenge, now);
        } catch { socket.destroy(); return; }
        queue = queue.catch(() => {}).then(async () => {
          if (config !== current || socket.destroyed) return;
          let data;
          try { data = { records: await exchange(payload.records) }; }
          catch { data = { error: true }; }
          const reply = encrypt(key, AAD + 'reply ' + challenge, data);
          if (reply.length > MAX) { socket.destroy(); return; }
          const header = Buffer.alloc(4);
          header.writeUInt32BE(reply.length);
          socket.end(Buffer.concat([header, reply]));
          if (!data.error) { lastSync = Date.now(); onChange(); }
        }).catch(() => socket.destroy());
      });
      socket.resume();
    });
    server = listener;
    listener.maxConnections = 8;
    await new Promise((resolve, reject) => {
      listener.once('error', reject);
      listener.listen({ host: current.host, port: testHost ? 0 : PORT, exclusive: true }, resolve);
    }).catch(error => { stop(); throw error; });
  };
  const invite = async host => {
    if (!allow(host) || (!testHost && !addresses().includes(host))) throw new Error('Local network address unavailable');
    if (config?.host !== host || !server?.listening) {
      stop();
      config = { host, secret: randomBytes(32).toString('base64url') };
      try { await start(); await writeConfig(config); }
      catch (error) { stop(); config = null; throw error; }
      onChange();
    }
    const code = ['nova1', host, server.address().port, config.secret].join(':');
    return { code, qr: await QRCode.toDataURL(code, { width: 240, margin: 3, errorCorrectionLevel: 'M' }) };
  };
  return { status, invite, stop,
    restore: async () => { config = await readConfig(); await start(); },
    disconnect: async () => { stop(); config = null; lastSync = 0; await writeConfig(null); onChange(); },
  };
}

module.exports = { createLanSync, encrypt, decrypt, privateIPv4 };
