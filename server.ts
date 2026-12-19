import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { LiveServerMessage, Modality } from '@google/genai';
import {
  ai,
  audioAi,
  liveAi,
  PRIMARY_MODEL,
  ALLOWED_VOICES,
  ALLOWED_LANGUAGES,
  ALLOWED_ENGLISH_LEVELS,
  CAMERA_ANALYSIS_SYSTEM_INSTRUCTION,
  buildReviPersonalityInstruction,
  buildEnglishTutorInstruction,
  formatApiError,
  withRetry,
  type AllowedVoice,
  type AllowedLanguage,
  type EnglishLevel,
  type MemorySnippet,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function validateVoice(v?: string | null): AllowedVoice {
  return v && (ALLOWED_VOICES as readonly string[]).includes(v) ? (v as AllowedVoice) : 'Zephyr';
}

function validateLanguage(l?: string | null): AllowedLanguage {
  return l && (ALLOWED_LANGUAGES as readonly string[]).includes(l) ? (l as AllowedLanguage) : 'auto';
}

function validateEnglishLevel(lvl?: string | null): EnglishLevel {
  return lvl && (ALLOWED_ENGLISH_LEVELS as readonly string[]).includes(lvl)
    ? (lvl as EnglishLevel)
    : 'beginner';
}

function sanitizeMemories(raw: unknown): MemorySnippet[] {
  if (!Array.isArray(raw)) return [];
  const result: MemorySnippet[] = [];
  for (const item of raw.slice(0, 20)) {
    const rec = item as { key?: unknown; value?: unknown; category?: unknown };
    const key = typeof rec?.key === 'string' ? rec.key.trim().slice(0, 64) : '';
    const value = typeof rec?.value === 'string' ? rec.value.trim().slice(0, 320) : '';
    const category = typeof rec?.category === 'string' ? rec.category.trim().slice(0, 24) : 'context';
    if (key && value) {
      result.push({ key, value, category });
    }
  }
  return result;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'Revi.ai',
      ready: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Conversational voice & reopened-thread follow-up endpoint
  app.post('/api/voice', async (req, res) => {
    const body = req.body as {
      prompt?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      language?: string;
      memories?: unknown;
      mode?: 'live' | 'text';
    };

    const prompt = (body.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Please say or type something for Revi AI.' });
      return;
    }

    const language = validateLanguage(body.language);
    const memories = sanitizeMemories(body.memories);
    const systemInstruction = buildReviPersonalityInstruction(
      language,
      body.mode === 'text' ? 'text' : 'live',
      memories,
    );

    const historyItems = Array.isArray(body.history) ? body.history.slice(-16) : [];
    const input =
      historyItems.length === 0
        ? prompt
        : [
            ...historyItems.map((item) => ({
              type: item.role === 'user' ? ('user_input' as const) : ('model_output' as const),
              content: [{ type: 'text' as const, text: String(item.text || '').slice(0, 4000) }],
            })),
            {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: prompt }],
            },
          ];

    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: PRIMARY_MODEL,
          input: input as never,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'low' },
          store: false,
        }),
      );

      const text =
        interaction.output_text?.trim() || "I'm right here! Could you say that one more time?";
      res.json({ text });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
    }
  });

  // Personal AI Memory suggestion detector (user must explicitly approve before saving)
  app.post('/api/memory/suggest', async (req, res) => {
    const body = req.body as {
      prompt?: string;
      reply?: string;
      existingMemories?: unknown;
    };

    const prompt = (body.prompt || '').trim().slice(0, 1200);
    if (!prompt || prompt.length < 8) {
      res.json({ suggestions: [] });
      return;
    }

    const existing = sanitizeMemories(body.existingMemories)
      .map((m) => `${m.key}: ${m.value}`)
      .join('; ');

    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: PRIMARY_MODEL,
          input: [
            `User said: "${prompt}"`,
            body.reply ? `Assistant replied: "${String(body.reply).slice(0, 600)}"` : '',
            existing ? `Already saved memories: ${existing}` : '',
            '',
            'Extract at most 1 useful, non-sensitive long-term preference, learning goal, or harmless context fact explicitly stated by the user that is worth remembering across future chats. Never extract passwords, phone numbers, financial info, addresses, health conditions, religion, politics, or guesses. If nothing is clearly worth saving or it is already saved, return an empty array.',
          ]
            .filter(Boolean)
            .join('\n'),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                suggestions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      key: { type: 'string' },
                      value: { type: 'string' },
                      category: {
                        type: 'string',
                        enum: ['preference', 'goal', 'context', 'learning'],
                      },
                    },
                    required: ['key', 'value', 'category'],
                  },
                },
              },
              required: ['suggestions'],
            },
          },
          generation_config: { thinking_level: 'minimal' },
          store: false,
        }),
      );

      const raw = interaction.output_text?.trim() || '{"suggestions":[]}';
      const parsed = JSON.parse(raw) as { suggestions?: MemorySnippet[] };
      res.json({ suggestions: sanitizeMemories(parsed.suggestions).slice(0, 1) });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  // Camera Intelligence multimodal image analysis
  app.post('/api/camera/analyze', async (req, res) => {
    const body = req.body as {
      imageBase64?: string;
      mimeType?: string;
      question?: string;
      language?: string;
      memories?: unknown;
    };

    if (!body.imageBase64 || typeof body.imageBase64 !== 'string') {
      res.status(400).json({ error: 'A captured photo is required for analysis.' });
      return;
    }

    const mimeType =
      body.mimeType === 'image/png' || body.mimeType === 'image/webp'
        ? body.mimeType
        : 'image/jpeg';
    const language = validateLanguage(body.language);
    const question =
      (body.question || '').trim() ||
      'Describe what you see around me, list common objects, read any visible text, and note whether a person is present.';

    const langHint =
      language === 'hi'
        ? 'Write your summary and answer in natural Hindi (keep detected visible text verbatim).'
        : language === 'en'
          ? 'Write your summary and answer in clear, friendly English.'
          : 'Match the language of the user question (English or Hindi); default to clear friendly English.';

    const cleanBase64 = body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: PRIMARY_MODEL,
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: cleanBase64,
            },
            {
              type: 'text',
              text: `${question}\n\n${langHint}`,
            },
          ],
          system_instruction: CAMERA_ANALYSIS_SYSTEM_INSTRUCTION,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                personPresent: { type: 'boolean' },
                objects: { type: 'array', items: { type: 'string' } },
                visibleText: { type: 'string' },
                answer: { type: 'string' },
              },
              required: ['summary', 'personPresent', 'objects', 'visibleText', 'answer'],
            },
          },
          generation_config: { thinking_level: 'low' },
          store: false,
        }),
      );

      const raw = interaction.output_text?.trim() || '';
      const parsed = JSON.parse(raw) as {
        summary?: string;
        personPresent?: boolean;
        objects?: string[];
        visibleText?: string;
        answer?: string;
      };

      res.json({
        summary: parsed.summary || 'I analyzed the photo for you.',
        personPresent: Boolean(parsed.personPresent),
        objects: Array.isArray(parsed.objects) ? parsed.objects.slice(0, 12) : [],
        visibleText: typeof parsed.visibleText === 'string' ? parsed.visibleText.trim() : '',
        answer: parsed.answer || parsed.summary || 'Here is what I found in the photo.',
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
    }
  });

  // English Practice Mode structured tutor endpoint
  app.post('/api/english-practice', async (req, res) => {
    const body = req.body as {
      userText?: string;
      level?: string;
      situation?: string;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      memories?: unknown;
      action?: 'start' | 'respond';
    };

    const level = validateEnglishLevel(body.level);
    const situation = (body.situation || 'Daily Conversation').trim().slice(0, 80);
    const memories = sanitizeMemories(body.memories);
    const systemInstruction = buildEnglishTutorInstruction(level, situation, memories);

    const historyItems = Array.isArray(body.history) ? body.history.slice(-14) : [];
    const userText = (body.userText || '').trim().slice(0, 2000);

    const promptText =
      body.action === 'start' || !userText
        ? `Start a friendly, confidence-building ${level}-level English speaking practice conversation for the situation: "${situation}". Greet warmly and ask one easy opening question. Leave correction/naturalSentence/hindiExplanation empty on this opening turn, and still include 2 helpful starter vocabulary words with Hindi meanings and one short pronunciationTip.`
        : [
            `Learner said: "${userText}"`,
            '',
            'Evaluate gently like a friendly English tutor. Provide:',
            '- reply: Your warm conversational reply continuing the dialogue + asking the next question.',
            '- hasMistake: boolean (true only if there is a real grammar, phrasing, or word choice issue).',
            '- correction: Brief note naming the fix (empty string if sentence was already natural).',
            '- naturalSentence: A more natural, confident way to say their exact sentence (empty string if already great).',
            '- hindiExplanation: A short, simple Hindi/Hinglish tip explaining why the improvement works (empty string if not needed).',
            '- vocabulary: 2 useful words/phrases related to this turn with simple Hindi meanings and short example.',
            '- pronunciationTip: One practical pronunciation / stress / rhythm hint for a key word in their reply or natural sentence.',
            '- encouragement: One short upbeat line motivating them to keep practicing.',
            '- suggestedReplies: 2 short example replies the learner can try speaking next.',
          ].join('\n');

    const input =
      historyItems.length === 0
        ? promptText
        : [
            ...historyItems.map((h) => ({
              type: h.role === 'user' ? ('user_input' as const) : ('model_output' as const),
              content: [{ type: 'text' as const, text: String(h.text || '').slice(0, 2000) }],
            })),
            {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: promptText }],
            },
          ];

    try {
      const interaction = await withRetry(() =>
        ai.interactions.create({
          model: PRIMARY_MODEL,
          input: input as never,
          system_instruction: systemInstruction,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                reply: { type: 'string' },
                hasMistake: { type: 'boolean' },
                correction: { type: 'string' },
                naturalSentence: { type: 'string' },
                hindiExplanation: { type: 'string' },
                vocabulary: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      word: { type: 'string' },
                      hindiMeaning: { type: 'string' },
                      example: { type: 'string' },
                    },
                    required: ['word', 'hindiMeaning', 'example'],
                  },
                },
                pronunciationTip: { type: 'string' },
                encouragement: { type: 'string' },
                suggestedReplies: { type: 'array', items: { type: 'string' } },
              },
              required: [
                'reply',
                'hasMistake',
                'correction',
                'naturalSentence',
                'hindiExplanation',
                'vocabulary',
                'pronunciationTip',
                'encouragement',
                'suggestedReplies',
              ],
            },
          },
          generation_config: { thinking_level: 'low' },
          store: false,
        }),
      );

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw);
      res.json({
        reply: parsed.reply || "Great job showing up today! Tell me a little about your day.",
        hasMistake: Boolean(parsed.hasMistake),
        correction: parsed.correction || '',
        naturalSentence: parsed.naturalSentence || '',
        hindiExplanation: parsed.hindiExplanation || '',
        vocabulary: Array.isArray(parsed.vocabulary) ? parsed.vocabulary.slice(0, 3) : [],
        pronunciationTip: parsed.pronunciationTip || '',
        encouragement: parsed.encouragement || 'Keep speaking — you are doing great!',
        suggestedReplies: Array.isArray(parsed.suggestedReplies)
          ? parsed.suggestedReplies.slice(0, 3)
          : [],
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
    }
  });

  // Text-to-Speech (default Zephyr)
  app.post('/api/tts', async (req, res) => {
    const { text, voice, style } = req.body as {
      text?: string;
      voice?: string;
      style?: string;
    };

    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text is required for voice output.' });
      return;
    }

    const cleanText = text
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[.*?\]\(.*?\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#*_~>-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 3200);

    if (!cleanText) {
      res.status(400).json({ error: 'No speakable text found.' });
      return;
    }

    const selectedVoice = validateVoice(voice);

    try {
      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text: cleanText,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: style || 'Friendly, warm, clear, natural personal AI companion',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice: selectedVoice }],
          },
          store: false,
        }),
      );

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Voice synthesis returned no audio.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
    }
  });

  // Audio Transcription fallback
  app.post('/api/transcribe', async (req, res) => {
    const { audioBase64, mimeType } = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    if (!audioBase64) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    try {
      const interaction = await withRetry(() =>
        audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: audioBase64,
              mime_type: mimeType || 'audio/webm',
            },
            {
              type: 'text',
              text: 'Transcribe this spoken audio accurately in English, Hindi, or Hinglish. Return only the transcript.',
            },
          ],
          store: false,
        }),
      );

      res.json({ text: interaction.output_text?.trim() || '' });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
    }
  });

  const server = http.createServer(app);

  // Real-time bidirectional voice WebSocket bridge (/api/live)
  const wss = new WebSocketServer({ server, path: '/api/live' });

  wss.on('connection', async (clientWs, req) => {
    const url = new URL(req.url || '/api/live', `http://${req.headers.host || 'localhost'}`);
    const voiceName = validateVoice(url.searchParams.get('voice'));
    const language = validateLanguage(url.searchParams.get('language'));
    const mode = url.searchParams.get('mode') === 'english' ? 'english' : 'assistant';
    const level = validateEnglishLevel(url.searchParams.get('level'));
    const situation = (url.searchParams.get('situation') || 'Daily Conversation').slice(0, 80);

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    let readySent = false;
    const emitReady = () => {
      if (!readySent) {
        readySent = true;
        safeSend({ type: 'ready' });
      }
    };

    const systemInstruction =
      mode === 'english'
        ? buildEnglishTutorInstruction(level, situation)
        : buildReviPersonalityInstruction(language, 'live');

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction,
        },
        callbacks: {
          onopen: () => emitReady(),
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ type: 'audio', data: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }
            if (content?.turnComplete) {
              safeSend({ type: 'turnComplete' });
            }
          },
          onerror: (err: unknown) => {
            const formatted = formatApiError(err);
            safeSend({ type: 'error', error: formatted.error });
          },
          onclose: () => {
            safeSend({ type: 'closed' });
          },
        },
      });
      emitReady();
    } catch (err) {
      const formatted = formatApiError(err);
      safeSend({ type: 'error', error: formatted.error });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session || isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          text?: string;
          systemInstruction?: string;
        };
        if (msg.type === 'audio' && msg.data) {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === 'context' && msg.systemInstruction) {
          session.sendContextUpdate({ systemInstruction: msg.systemInstruction.slice(0, 4000) });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Revi.ai server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Revi.ai server:', err);
  process.exit(1);
});
