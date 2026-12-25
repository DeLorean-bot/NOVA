const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '../build/voice');
const models = [{
  name: 'sherpa-onnx-whisper-tiny', dir: '',
  sha: 'c46116994e539aa165266d96b325252728429c12535eb9d8b6a2b10f129e66b1',
  files: ['tiny-encoder.int8.onnx', 'tiny-decoder.int8.onnx', 'tiny-tokens.txt'],
  checksums: [
  'd24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434',
  'd2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925',
  'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126',
],
}, {
  name: 'sherpa-onnx-zipformer-ru-int8-2025-04-20', dir: 'ru',
  sha: 'd6a651569aacc9a177259fa54705dd76acae23f6a4d62ea6797bd220d4b57163',
  files: ['encoder.int8.onnx', 'decoder.onnx', 'joiner.int8.onnx', 'tokens.txt'],
  checksums: [
    'eb6c12fbad810d5bc3e427802e604604c69b5943a91feebc43424dd09d9ec407',
    'dcbe1ffa0211e77ca6d3a80164df13fbda3ec00e47d12b9f449f89572df12136',
    '93f2e1d12b78d53e7802f1606488c14bb3d764b15fadf5ef6c022f6ba1fa40f7',
    '93bbbc0bae6b78c0bbb743d4aa9fded3bb5ff3aac5f0200e3a769a5a05e0fdf6',
  ],
}];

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
