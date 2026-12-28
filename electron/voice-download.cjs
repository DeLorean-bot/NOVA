const { createHash } = require('node:crypto');
const { createReadStream, createWriteStream } = require('node:fs');
const fs = require('node:fs/promises');
const { pipeline } = require('node:stream/promises');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const path = require('node:path');
const models = require('./voice-models.cjs');
const pending = new Map();
const verified = new Set();

function modelFor(language) {
  if (language === 'en-US') return models[0];
  if (language === 'ru-RU') return models[1];
  throw Error('Unsupported language');
}
function rootFor(language) {
  const { app } = require('electron');
  return app.isPackaged ? path.join(app.getPath('userData'), 'voice', modelFor(language).sha)
    : path.resolve(__dirname, '../build/voice');
}
async function hash(file) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  return digest.digest('hex');
}
async function valid(root, model) {
  for (const [i, file] of model.files.entries()) {
    if (await hash(path.join(root, model.dir, file)).catch(() => '') !== model.checksums[i]) return false;
  }
  return true;
}
async function install(root, model, progress, fetcher) {
  if (await valid(root, model)) return;
  progress(0);
  const url = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + model.name + '.tar.bz2';
  const response = await fetcher(url, { signal: AbortSignal.timeout(300000) });
  if (!response.ok || !response.body) throw Error('Speech model unavailable');
  const total = Number(response.headers.get('content-length'));
  const folder = path.join(root, model.dir);
  await fs.mkdir(folder, {recursive:true});
  const stage = await fs.mkdtemp(path.join(folder, '.download-'));
  try {
    const archive = path.join(stage, 'model.tar.bz2');
    let count = 0, percent = 0;
    const digest = createHash('sha256');
    await pipeline(response.body, async function* (stream) {
      for await (const chunk of stream) {
        count += chunk.length;
        if (count > 150000000) throw Error('Oversized model archive');
        digest.update(chunk);
        const next = total > 0 ? Math.min(99, Math.floor(count * 100 / total)) : 0;
        if (next > percent) progress(percent = next);
        yield chunk;
      }
    }, createWriteStream(archive, {flags:'wx'}));
    if (digest.digest('hex') !== model.sha) throw Error('Unexpected model checksum');
    await exec(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), [
      '-xf', archive, '-C', stage, '--strip-components', '1', ...model.files.map(f => model.name + '/' + f),
    ], { windowsHide:true, timeout:120000 });
    if (!await valid(stage, {...model,dir:''})) throw Error('Invalid speech model');
    for (const file of model.files) await fs.rename(path.join(stage,file),path.join(folder,file));
    progress(100);
  } finally {
    if (path.dirname(stage) === path.resolve(folder) && path.basename(stage).startsWith('.download-'))
      await fs.rm(stage, {recursive:true,force:true}).catch(() => {});
  }
}
async function prepare(language, progress) {
  const model = modelFor(language);
  if (verified.has(model.sha)) return;
  if (!pending.has(model.sha)) {
    pending.set(model.sha, install(rootFor(language), model, progress, require('electron').net.fetch)
      .then(() => verified.add(model.sha)).finally(() => pending.delete(model.sha)));
  }
  await pending.get(model.sha);
}
module.exports = { prepare, rootFor, install, modelFor };
