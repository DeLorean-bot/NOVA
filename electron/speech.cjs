const path = require('node:path');
const fs = require('node:fs');

async function transcribe(root, samples, language) {
  const en = language === 'en-US';
  const tokens = path.join(root, en ? 'tiny-tokens.txt' : 'ru/tokens.txt');
  const model = en ? { whisper: {
    encoder: path.join(root, 'tiny-encoder.int8.onnx'),
    decoder: path.join(root, 'tiny-decoder.int8.onnx'),
    language: 'en', task: 'transcribe',
  }} : { transducer: {
    encoder: path.join(root, 'ru/encoder.int8.onnx'),
    decoder: path.join(root, 'ru/decoder.onnx'),
    joiner: path.join(root, 'ru/joiner.int8.onnx'),
  }};
  fs.accessSync(tokens);
  const { OfflineRecognizer } = require('sherpa-onnx-node');
  const recognizer = new OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: { ...model, tokens, numThreads: 3, provider: 'cpu' },
  });
  const stream = recognizer.createStream();
  stream.acceptWaveform({ samples, sampleRate: 16000 });
  recognizer.decode(stream);
  const text = recognizer.getResult(stream).text.trim().replace(/[.!?。]+$/, '').slice(0, 500);
  if (!text || text.length > 80) return text;
  const titles = [];
  for (const group of ['films', 'series']) {
    const file = path.join(__dirname, '../dist/vibix-catalog', group + '.json');
    try {
      for (const item of JSON.parse(fs.readFileSync(file, 'utf8')))
        titles.push(language === 'en-US' ? item.name_original : item.name_rus);
    } catch { /* The bundled catalog is optional. */ }
  }
  return require('./voice-title.cjs').voiceTitle(text, titles);
}

if (process.parentPort) {
  process.parentPort.once('message', async ({ data }) => {
    try {
      const text = await transcribe(data.root, data.samples, data.language);
      process.parentPort.postMessage({ text });
    } catch { process.parentPort.postMessage({ error: true }); }
  });
}
module.exports = { transcribe };
