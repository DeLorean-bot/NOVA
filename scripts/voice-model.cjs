const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '../build/voice');
const models = require('../electron/voice-models.cjs');

function prepare({ name, dir, files, checksums, sha }) {
  const dest = path.join(root, dir);
  const valid = () => files.every((file, i) => {
    const target = path.join(dest, file);
    return fs.existsSync(target) && createHash('sha256').update(fs.readFileSync(target)).digest('hex') === checksums[i];
  });
  const source = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + name + '.tar.bz2';
  if (valid()) return;
  fs.mkdirSync(dest, { recursive: true });
  const archive = path.join(dest, 'model.tar.bz2');
  execFileSync('curl', ['-fsSL', '--retry', '2', source, '-o', archive]);
  if (createHash('sha256').update(fs.readFileSync(archive)).digest('hex') !== sha)
    throw Error('Unexpected speech model checksum');
  execFileSync('tar', ['-xf', archive, '-C', dest, '--strip-components', '1',
    ...files.map(file => name + '/' + file)]);
  fs.unlinkSync(archive);
  if (!valid()) throw Error('Invalid speech model files');
}
module.exports = async function prepareVoice() { models.forEach(prepare); };
if (require.main === module) module.exports();
