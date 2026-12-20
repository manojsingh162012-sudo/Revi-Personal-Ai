import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { LiveServerMessage, Modality } from '@google/genai';
import { createApiApp, validateEnglishLevel, validateLanguage, validateVoice } from './server/app';
import {
  getLiveAi,
  buildReviPersonalityInstruction,
  buildEnglishTutorInstruction,
  formatApiError,
} from './server/gemini';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createApiApp({ attachApiNotFound: true });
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

    let session: Awaited<ReturnType<ReturnType<typeof getLiveAi>['live']['connect']>> | null = null;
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
      session = await getLiveAi().live.connect({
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
