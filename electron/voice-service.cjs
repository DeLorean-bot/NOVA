const path = require('node:path');
const { app, utilityProcess } = require('electron');
let pending = false;

module.exports = async function recognize(samples, language) {
  if (pending || !(samples instanceof Float32Array) || samples.length > 16000 * 12 ||
      !samples.length || !samples.every(Number.isFinite)) throw Error('Invalid recording');
  const root = app.isPackaged ? path.join(process.resourcesPath, 'voice') : path.join(__dirname, '../build/voice');
  pending = true;
  try {
    return await new Promise((resolve, reject) => {
      const child = utilityProcess.fork(path.join(__dirname, 'speech.cjs'), [], { serviceName: 'NOVA Voice' });
      const timer = setTimeout(() => child.kill(), 20000);
      child.once('exit', () => {
        clearTimeout(timer);
        reject(Error('Voice process stopped'));
      });
      child.once('message', result => {
        clearTimeout(timer);
        child.kill();
        if (result.error) reject(Error('Speech recognition failed'));
        else resolve(result.text);
      });
      child.once('spawn', () => child.postMessage({ root, samples, language }));
    });
  } finally { pending = false; }
};
