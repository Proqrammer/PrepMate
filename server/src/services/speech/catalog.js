/**
 * Commercial-safe natural voices for read-aloud: free models that run locally (nothing is sent anywhere).
 * - Kokoro 82M (Apache-2.0): English, on CPU.
 * - Supertonic 3 (Supertone Inc.; weights OpenRAIL-M, code MIT): Turkish, Lithuanian, Russian on CPU with
 *   four studio voice styles (F1, F2, M1, M2), plus CPU reserve for Azerbaijani (respelled letters, see text.js).
 * - VoxCPM2 (OpenBMB, Apache-2.0) + Anadil Azerbaijani LoRA (Anadilorg, MIT): optional 48 kHz studio GPU voices
 *   for Azerbaijani and Turkish (`npm run voices:native`), with instant fallback to Supertonic 3 on CPU.
 * `npm run voices` downloads the ONNX CPU files below (fixed revisions, checked by SHA-256) into VOICES_DIR.
 */
const KOKORO = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231';
const SUPERTONIC = 'https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323';

const files = (base, engine, list) => list.map(([file, size, sha256]) => ({ url: `${base}/${file}`, path: `${engine}/${file}`, size, sha256 }));

export const MODEL_FILES = Object.freeze({
  kokoro: files(KOKORO, 'kokoro', [
    ['config.json', 44, 'df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f'],
    ['tokenizer.json', 3497, '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34'],
    ['tokenizer_config.json', 113, 'be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20'],
    ['onnx/model.onnx', 325532232, '8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb'],
  ]),
  supertonic: files(SUPERTONIC, 'supertonic', [
    ['LICENSE', 15007, '0d944a9110fed9a9602d60e0423a272903e7bd21ab060490774efc77c2275e9f'],
    ['onnx/duration_predictor.onnx', 3700147, 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db'],
    ['onnx/text_encoder.onnx', 36416150, 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff'],
    ['onnx/tts.json', 8253, '42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09'],
    ['onnx/unicode_indexer.json', 277676, '9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f'],
    ['onnx/vector_estimator.onnx', 256534781, '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c'],
    ['onnx/vocoder.onnx', 101424195, '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba'],
    ['voice_styles/F1.json', 292046, 'bbdec6ee00231c2c742ad05483df5334cab3b52fda3ba38e6a07059c4563dbc2'],
    ['voice_styles/F2.json', 292423, '7c722c6a72707b1a77f035d67f0d1351ba187738e06f7683e8c72b1df3477fc6'],
    ['voice_styles/M1.json', 291748, 'e35604687f5d23694b8e91593a93eec0e4eca6c0b02bb8ed69139ab2ea6b0a5b'],
    ['voice_styles/M2.json', 292055, 'b76cbf62bac707c710cf0ae5aba5e31eea1a6339a9734bfae33ab98499534a50'],
  ]),
});

const voice = (id, name, lang, gender, engine, model, more) => ({ id, name, lang, gender, engine, model, ...more });
/** `fallback` reads on CPU when VoxCPM2 cannot (no graphics card memory, loading, or CPU-only server). */
const studio = (id, name, lang, gender, fallback) => voice(id, name, lang, gender, 'voxcpm', gender, { fallback });

/**
 * The client uses the first voice of a language unless the user chooses another. The studio voices come after the
 * CPU ones: measured on an 8 GB card, they need about three times as long to make a sentence as to say it.
 */
export const VOICES = Object.freeze([
  voice('en-heart', 'Heart', 'en-US', 'female', 'kokoro', 'af_heart'),
  voice('en-bella', 'Bella', 'en-US', 'female', 'kokoro', 'af_bella'),
  voice('en-michael', 'Michael', 'en-US', 'male', 'kokoro', 'am_michael'),
  voice('en-emma', 'Emma', 'en-GB', 'female', 'kokoro', 'bf_emma'),
  voice('en-george', 'George', 'en-GB', 'male', 'kokoro', 'bm_george'),
  voice('lt-ruta', 'Rūta', 'lt-LT', 'female', 'supertonic', 'F2', { fallback: 'lt-sofia' }),
  voice('lt-jonas', 'Jonas', 'lt-LT', 'male', 'supertonic', 'M2', { fallback: 'lt-daniel' }),
  voice('tr-sofia', 'Sofia', 'tr-TR', 'female', 'supertonic', 'F1'),
  voice('tr-daniel', 'Daniel', 'tr-TR', 'male', 'supertonic', 'M1'),
  voice('tr-lara', 'Lara', 'tr-TR', 'female', 'supertonic', 'F2'),
  voice('tr-kerem', 'Kerem', 'tr-TR', 'male', 'supertonic', 'M2'),
  studio('tr-elif', 'Elif', 'tr-TR', 'female', 'tr-sofia'),
  studio('tr-emre', 'Emre', 'tr-TR', 'male', 'tr-daniel'),
  voice('lt-sofia', 'Sofia', 'lt-LT', 'female', 'supertonic', 'F1'),
  voice('lt-daniel', 'Daniel', 'lt-LT', 'male', 'supertonic', 'M1'),
  voice('ru-sofia', 'Sofia', 'ru-RU', 'female', 'supertonic', 'F1'),
  voice('ru-daniel', 'Daniel', 'ru-RU', 'male', 'supertonic', 'M1'),
  voice('ru-elena', 'Elena', 'ru-RU', 'female', 'supertonic', 'F2'),
  voice('ru-maxim', 'Maxim', 'ru-RU', 'male', 'supertonic', 'M2'),
  voice('az-sofia', 'Sofia', 'az-AZ', 'female', 'supertonic', 'F1', { respelled: true }),
  voice('az-daniel', 'Daniel', 'az-AZ', 'male', 'supertonic', 'M1', { respelled: true }),
  studio('az-aysel', 'Aysel', 'az-AZ', 'female', 'az-sofia'),
  studio('az-elvin', 'Elvin', 'az-AZ', 'male', 'az-daniel'),
]);

export const voiceById = (id) => VOICES.find((entry) => entry.id === id) ?? null;
