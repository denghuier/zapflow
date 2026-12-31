import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { getSetting, uid } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const AUDIO_DIR = path.resolve(__dirname, '..', 'data', 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

export const BUILTIN_VOICES = [
  { id: 'zh-CN-XiaoxiaoNeural', name: '晓晓 HD（女声 · 自然中文）' },
  { id: 'zh-CN-YunxiNeural', name: '云希（男声 · 清朗）' },
  { id: 'zh-CN-XiaoyiNeural', name: '晓伊（女声 · 活泼）' },
  { id: 'zh-CN-YunjianNeural', name: '云健（男声 · 沉稳）' },
  { id: 'zh-CN-YunyangNeural', name: '云扬（男声 · 播报）' },
  { id: 'en-US-AvaMultilingualNeural', name: 'Ava Multilingual HD（女声 · 多语言）' },
];

export function getVoiceConfig() {
  const cfg = getSetting('voice_config', {
    engine: 'builtin', // 'builtin' | 'elevenlabs' | 'openai' | 'voicestudio'
    defaultVoice: 'zh-CN-XiaoxiaoNeural',
    elevenLabsKey: '',
    elevenLabsVoiceId: '',
    voiceStudioUrl: 'http://127.0.0.1:3900',
    autoVoiceReply: false,
  });
  // 旧版巴西音色配置自动迁移到默认中文音色
  if (!cfg.defaultVoice || String(cfg.defaultVoice).startsWith('pt-BR-')) {
    cfg.defaultVoice = 'zh-CN-XiaoxiaoNeural';
  }
  return cfg;
}

export async function getVoiceStudioStatus() {
  const cfg = getVoiceConfig();
  const engine = cfg.engine || 'builtin';
  if (engine === 'builtin') {
    return {
      online: true,
      engine: 'builtin',
      voices: BUILTIN_VOICES,
      detail: '内置中文神经语音已启用（零依赖、免费）',
    };
  }
  if (engine === 'elevenlabs') {
    return {
      online: Boolean(cfg.elevenLabsKey),
      engine: 'elevenlabs',
      voices: BUILTIN_VOICES,
      detail: cfg.elevenLabsKey ? 'ElevenLabs BYOK 已配置（克隆音色）' : '请在 连接 中填写 ElevenLabs 密钥',
    };
  }
  if (engine === 'openai') {
    const aiCfg = getSetting('ai_config', {});
    return {
      online: Boolean(aiCfg.apiKey && aiCfg.provider === 'openai'),
      engine: 'openai',
      voices: [
        { id: 'nova', name: 'Nova (OpenAI)' },
        { id: 'onyx', name: 'Onyx (OpenAI)' },
        { id: 'alloy', name: 'Alloy (OpenAI)' },
        { id: 'shimmer', name: 'Shimmer (OpenAI)' },
      ],
      detail: aiCfg.apiKey ? 'OpenAI TTS 已通过 BYOK 密钥启用' : '请在 连接 中配置 OpenAI 密钥',
    };
  }
  // Optional: local VoiceStudio
  const base = (cfg.voiceStudioUrl || 'http://127.0.0.1:3900').replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/.well-known/voicestudio-speech`, { signal: AbortSignal.timeout(1800) });
    if (res.ok) {
      return { online: true, engine: 'voicestudio', voices: BUILTIN_VOICES, detail: `本地 VoiceStudio 已连接：${base}` };
    }
  } catch {}
  return {
    online: false,
    engine: 'voicestudio',
    voices: BUILTIN_VOICES,
    detail: `未检测到本地 VoiceStudio（${base}；可选，也可以使用内置免费引擎）。`,
  };
}

const ALLOWED_BUILTIN = new Set(BUILTIN_VOICES.map((v) => v.id));

async function synthesizeBuiltin(text, voiceId) {
  const voice = voiceId && ALLOWED_BUILTIN.has(voiceId) ? voiceId : 'zh-CN-XiaoxiaoNeural';
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(text);
  const chunks = [];
  await new Promise((resolve, reject) => {
    audioStream.on('data', (c) => chunks.push(c));
    audioStream.on('end', resolve);
    audioStream.on('error', reject);
  });
  const buf = Buffer.concat(chunks);
  if (buf.length < 100) throw new Error('生成的音频为空。');
  const file = `${uid('aud')}.mp3`;
  const full = path.join(AUDIO_DIR, file);
  fs.writeFileSync(full, buf);
  return { ok: true, provider: 'neural-hd', audioUrl: `/api/audio/${file}`, filePath: full, voice };
}

export async function synthesizeSpeech({ text, voiceId }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return { ok: false, error: '用于生成音频的文本为空。' };

  const vCfg = getVoiceConfig();
  const aiCfg = getSetting('ai_config', {});
  const engine = vCfg.engine || 'builtin';
  const chosenVoice = voiceId || vCfg.defaultVoice || 'zh-CN-XiaoxiaoNeural';

  // 1. ElevenLabs BYOK (Flash v2.5 — ultra baixa latência + voz clonada PT-BR)
  if (engine === 'elevenlabs' && vCfg.elevenLabsKey && (vCfg.elevenLabsVoiceId || voiceId)) {
    const vid = voiceId || vCfg.elevenLabsVoiceId;
    try {
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(vid)}`, {
        method: 'POST',
        headers: {
          'xi-api-key': vCfg.elevenLabsKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: cleanText, model_id: 'eleven_flash_v2_5' }),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const file = `${uid('aud')}.mp3`;
        const full = path.join(AUDIO_DIR, file);
        fs.writeFileSync(full, buf);
        return { ok: true, provider: 'elevenlabs', audioUrl: `/api/audio/${file}`, filePath: full, voice: vid };
      }
    } catch {}
  }

  // 2. VoiceStudio Local (100% opcional)
  if (engine === 'voicestudio') {
    const base = (vCfg.voiceStudioUrl || 'http://127.0.0.1:3900').replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/v1/audio/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'tts-1', input: cleanText, voice: chosenVoice, response_format: 'mp3' }),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const file = `${uid('aud')}.mp3`;
        const full = path.join(AUDIO_DIR, file);
        fs.writeFileSync(full, buf);
        return { ok: true, provider: 'voicestudio', audioUrl: `/api/audio/${file}`, filePath: full, voice: chosenVoice };
      }
    } catch {}
  }

  // 3. OpenAI TTS BYOK
  if (engine === 'openai' && aiCfg.provider === 'openai' && aiCfg.apiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { Authorization: `Bearer ${aiCfg.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gpt-4o-mini-tts',
          input: cleanText,
          voice: ['alloy', 'ash', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer'].includes(chosenVoice) ? chosenVoice : 'coral',
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const file = `${uid('aud')}.mp3`;
        const full = path.join(AUDIO_DIR, file);
        fs.writeFileSync(full, buf);
        return { ok: true, provider: 'openai-tts', audioUrl: `/api/audio/${file}`, filePath: full, voice: chosenVoice };
      }
    } catch {}
  }

  // 4. Padrão de fábrica (e fallback): Voz Neural PT-BR embutida (grátis, zero dependências externas!)
  try {
    return await synthesizeBuiltin(cleanText, chosenVoice);
  } catch (err) {
    return { ok: false, error: `生成音频失败：${err.message}` };
  }
}
