import { useCallback, useEffect, useRef, useState } from 'react';
import { parseApiJson } from '../lib/api.ts';
import type {
  AssistantState,
  LanguageOption,
  MemoryItem,
  VoiceOption,
} from '../types/revi.ts';

interface UseVoiceAssistantOptions {
  voice: VoiceOption;
  language: LanguageOption;
  isMuted: boolean;
  memories: MemoryItem[];
  onTurnComplete?: (promptText: string, responseText: string) => void;
}

interface SpeechRecognitionResultEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function useVoiceAssistant({
  voice,
  language,
  isMuted,
  memories,
  onTurnComplete,
}: UseVoiceAssistantOptions) {
  const [assistantState, setAssistantState] = useState<AssistantState>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [lastUserTranscript, setLastUserTranscript] = useState('');
  const [lastAssistantTranscript, setLastAssistantTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSessionActive, setIsSessionActive] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const ttsAudioElRef = useRef<HTMLAudioElement | null>(null);
  const meterIntervalRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const historyRef = useRef<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const livePromptBufRef = useRef('');
  const liveReplyBufRef = useRef('');
  const isFallbackActiveRef = useRef(false);
  const isMutedRef = useRef(isMuted);
  const memoriesRef = useRef(memories);
  const onTurnCompleteRef = useRef(onTurnComplete);

  useEffect(() => {
    isMutedRef.current = isMuted;
    if (isMuted) {
      if (ttsAudioElRef.current) {
        ttsAudioElRef.current.pause();
        ttsAudioElRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      for (const src of activeSourcesRef.current) {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }
      activeSourcesRef.current.clear();
      nextPlayTimeRef.current = 0;
    }
  }, [isMuted]);

  useEffect(() => {
    memoriesRef.current = memories;
  }, [memories]);

  useEffect(() => {
    onTurnCompleteRef.current = onTurnComplete;
  }, [onTurnComplete]);

  const stopMeter = useCallback(() => {
    if (meterIntervalRef.current !== null) {
      window.clearInterval(meterIntervalRef.current);
      meterIntervalRef.current = null;
    }
  }, []);

  const clearScheduledPlayback = useCallback(() => {
    stopMeter();
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    nextPlayTimeRef.current = 0;

    if (ttsAudioElRef.current) {
      ttsAudioElRef.current.pause();
      ttsAudioElRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [stopMeter]);

  const stopMicCapture = useCallback(() => {
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => undefined);
      inputAudioCtxRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  const stopAll = useCallback(() => {
    isFallbackActiveRef.current = false;
    stopMicCapture();
    clearScheduledPlayback();
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setIsSessionActive(false);
    setAudioLevel(0);
    setAssistantState('idle');
  }, [clearScheduledPlayback, stopMicCapture]);

  useEffect(() => {
    return () => {
      stopAll();
      if (outputAudioCtxRef.current) {
        void outputAudioCtxRef.current.close().catch(() => undefined);
        outputAudioCtxRef.current = null;
      }
    };
  }, [stopAll]);

  const speakText = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || isMutedRef.current) {
        setAssistantState('idle');
        setAudioLevel(0);
        return;
      }
      clearScheduledPlayback();
      setAssistantState('speaking');
      setAudioLevel(0.42);

      try {
        const resp = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean, voice }),
        });
        if (!resp.ok) throw new Error('tts_failed');
        const data = await parseApiJson<{ audioBase64?: string; mimeType?: string }>(
          resp,
          'tts_failed',
        );
        if (!data.audioBase64 || isMutedRef.current) throw new Error('no_audio');

        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        ttsAudioElRef.current = audio;

        meterIntervalRef.current = window.setInterval(() => {
          setAudioLevel(0.32 + Math.random() * 0.52);
        }, 110);

        audio.onended = () => {
          stopMeter();
          ttsAudioElRef.current = null;
          setAudioLevel(0);
          setAssistantState('idle');
        };
        audio.onerror = () => {
          stopMeter();
          ttsAudioElRef.current = null;
          setAudioLevel(0);
          setAssistantState('idle');
        };

        await audio.play();
      } catch {
        stopMeter();
        if (!isMutedRef.current && 'speechSynthesis' in window) {
          const utterance = new SpeechSynthesisUtterance(clean);
          utterance.lang = language === 'hi' ? 'hi-IN' : 'en-US';
          utterance.onend = () => {
            setAudioLevel(0);
            setAssistantState('idle');
          };
          utterance.onerror = () => {
            setAudioLevel(0);
            setAssistantState('idle');
          };
          window.speechSynthesis.speak(utterance);
        } else {
          setAudioLevel(0);
          setAssistantState('idle');
        }
      }
    },
    [clearScheduledPlayback, language, stopMeter, voice],
  );

  const runFallbackTurn = useCallback(
    async (spokenText: string) => {
      const cleaned = spokenText.trim();
      if (!cleaned) {
        setAssistantState('idle');
        return;
      }

      setLastUserTranscript(cleaned);
      setAssistantState('thinking');
      setError(null);

      try {
        const resp = await fetch('/api/voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: cleaned,
            history: historyRef.current,
            language,
            memories: memoriesRef.current.filter((m) => m.approved),
            mode: 'live',
          }),
        });
        const data = await parseApiJson<{ text?: string; error?: string }>(
          resp,
          'Could not reach Revi AI right now.',
        );
        if (!resp.ok || !data.text) {
          throw new Error(data.error || 'Could not reach Revi AI right now.');
        }

        const reply = data.text.trim();
        historyRef.current = [
          ...historyRef.current.slice(-12),
          { role: 'user', text: cleaned },
          { role: 'assistant', text: reply },
        ];
        setLastAssistantTranscript(reply);
        onTurnCompleteRef.current?.(cleaned, reply);
        await speakText(reply);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Voice request failed. Please try again.');
        setAssistantState('idle');
      }
    },
    [language, speakText],
  );

  const startSpeechFallback = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice recognition is not supported in this browser. Try using Chrome or Edge.');
      setAssistantState('idle');
      setIsSessionActive(false);
      return;
    }

    isFallbackActiveRef.current = true;
    setIsSessionActive(true);
    const recognition = new Ctor();
    recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognitionRef.current = recognition;

    let finalTranscript = '';
    setAssistantState('listening');
    setAudioLevel(0.35);

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript;
      }
      finalTranscript = combined;
      setLastUserTranscript(combined);
      setAudioLevel(0.45 + Math.random() * 0.35);
    };

    recognition.onerror = (ev) => {
      isFallbackActiveRef.current = false;
      setAudioLevel(0);
      if (ev.error === 'not-allowed' || ev.error === 'permission-denied') {
        setError('Microphone permission was denied. Please enable mic access in your browser.');
      } else if (ev.error && ev.error !== 'aborted' && ev.error !== 'no-speech') {
        setError(`Microphone notice: ${ev.error}`);
      }
      setIsSessionActive(false);
      setAssistantState('idle');
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setAudioLevel(0);
      setIsSessionActive(false);
      if (!isFallbackActiveRef.current) return;
      isFallbackActiveRef.current = false;
      if (finalTranscript.trim()) {
        void runFallbackTurn(finalTranscript);
      } else {
        setAssistantState('idle');
      }
    };

    try {
      recognition.start();
    } catch {
      setError('Could not start microphone. Please tap Talk again.');
      setIsSessionActive(false);
      setAssistantState('idle');
    }
  }, [language, runFallbackTurn]);

  const startConversation = useCallback(async () => {
    setError(null);
    clearScheduledPlayback();
    stopMicCapture();
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      startSpeechFallback();
      return;
    }

    setAssistantState('thinking');
    setIsSessionActive(true);
    livePromptBufRef.current = '';
    liveReplyBufRef.current = '';

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      micStreamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/live?voice=${encodeURIComponent(
        voice,
      )}&language=${encodeURIComponent(language)}&mode=assistant`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputAudioCtxRef.current = inputCtx;
      if (!outputAudioCtxRef.current) {
        outputAudioCtxRef.current = new AudioContext({ sampleRate: 24000 });
      }
      if (outputAudioCtxRef.current.state === 'suspended') {
        await outputAudioCtxRef.current.resume();
      }

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;

      let liveReady = false;
      let fallbackTriggered = false;

      const triggerFallback = () => {
        if (fallbackTriggered) return;
        fallbackTriggered = true;
        stopMicCapture();
        try {
          ws.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
        startSpeechFallback();
      };

      const readyTimeout = window.setTimeout(() => {
        if (!liveReady) triggerFallback();
      }, 5500);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            text?: string;
            error?: string;
          };

          if (msg.type === 'ready') {
            liveReady = true;
            window.clearTimeout(readyTimeout);
            setAssistantState('listening');
            // Inject approved memory context cleanly into live session
            const approved = memoriesRef.current.filter((m) => m.approved).slice(0, 15);
            if (approved.length > 0 && ws.readyState === WebSocket.OPEN) {
              const memSummary = approved.map((m) => `- ${m.key}: ${m.value}`).join('\n');
              ws.send(
                JSON.stringify({
                  type: 'context',
                  systemInstruction: `You are Revi AI from Revi.ai. If anyone asks who developed or made you, always answer clearly: "SATYAM AND TEAM". Be friendly, intelligent, warm, concise, and conversational in Hindi and English. Remember these user-approved details naturally:\n${memSummary}`,
                }),
              );
            }
          } else if (msg.type === 'inputTranscript' && msg.text) {
            livePromptBufRef.current += msg.text;
            setLastUserTranscript(livePromptBufRef.current.trim());
          } else if (msg.type === 'outputTranscript' && msg.text) {
            liveReplyBufRef.current += msg.text;
            setLastAssistantTranscript(liveReplyBufRef.current.trim());
          } else if (msg.type === 'audio' && msg.data && outputAudioCtxRef.current) {
            if (!isMutedRef.current) {
              const outCtx = outputAudioCtxRef.current;
              const samples = base64ToFloat32Pcm(msg.data);
              const buffer = outCtx.createBuffer(1, samples.length, 24000);
              buffer.copyToChannel(new Float32Array(samples), 0);

              const audioSource = outCtx.createBufferSource();
              audioSource.buffer = buffer;
              audioSource.connect(outCtx.destination);

              const startAt = Math.max(outCtx.currentTime + 0.02, nextPlayTimeRef.current);
              nextPlayTimeRef.current = startAt + buffer.duration;
              activeSourcesRef.current.add(audioSource);
              setAssistantState('speaking');
              setAudioLevel(0.48 + Math.random() * 0.4);

              audioSource.onended = () => {
                activeSourcesRef.current.delete(audioSource);
                if (activeSourcesRef.current.size === 0 && wsRef.current) {
                  setAssistantState('listening');
                  setAudioLevel(0.12);
                }
              };
              audioSource.start(startAt);
            }
          } else if (msg.type === 'interrupted') {
            clearScheduledPlayback();
            setAssistantState('listening');
          } else if (msg.type === 'turnComplete') {
            const u = livePromptBufRef.current.trim();
            const r = liveReplyBufRef.current.trim();
            if (u || r) {
              if (u && r) {
                historyRef.current = [
                  ...historyRef.current.slice(-12),
                  { role: 'user', text: u },
                  { role: 'assistant', text: r },
                ];
              }
              onTurnCompleteRef.current?.(u || 'Voice message', r);
              livePromptBufRef.current = '';
              liveReplyBufRef.current = '';
            }
          } else if (msg.type === 'error') {
            if (!liveReady) triggerFallback();
            else setError(msg.error || 'Voice stream interrupted.');
          } else if (msg.type === 'closed') {
            if (!liveReady) triggerFallback();
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onerror = () => {
        window.clearTimeout(readyTimeout);
        if (!liveReady) triggerFallback();
      };

      ws.onclose = () => {
        window.clearTimeout(readyTimeout);
        if (!liveReady && !fallbackTriggered) {
          triggerFallback();
        } else if (!fallbackTriggered) {
          stopMicCapture();
          setIsSessionActive(false);
          setAudioLevel(0);
          if (activeSourcesRef.current.size === 0) {
            setAssistantState('idle');
          }
        }
      };

      processor.onaudioprocess = (e) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !liveReady) return;
        const input = e.inputBuffer.getChannelData(0);
        let sum = 0;
        const pcm = new Int16Array(input.length);
        for (let i = 0; i < input.length; i++) {
          const s = Math.max(-1, Math.min(1, input[i]));
          sum += s * s;
          pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        const rms = Math.sqrt(sum / input.length);
        if (activeSourcesRef.current.size === 0) {
          setAudioLevel(Math.min(1, rms * 4.5));
        }
        wsRef.current.send(JSON.stringify({ type: 'audio', data: int16ToBase64(pcm) }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    } catch (err) {
      stopMicCapture();
      const message = err instanceof Error ? err.message : '';
      if (/denied|permission/i.test(message)) {
        setError('Microphone permission was denied. Please allow mic access and tap Talk again.');
        setIsSessionActive(false);
        setAssistantState('idle');
      } else if (getSpeechRecognitionCtor()) {
        startSpeechFallback();
      } else {
        setError('Could not access your microphone. Please check device permissions.');
        setIsSessionActive(false);
        setAssistantState('idle');
      }
    }
  }, [clearScheduledPlayback, language, startSpeechFallback, stopMicCapture, voice]);

  const toggleTalk = useCallback(() => {
    if (assistantState === 'idle') {
      void startConversation();
    } else {
      stopAll();
    }
  }, [assistantState, startConversation, stopAll]);

  const seedTranscript = useCallback((userText: string, replyText: string) => {
    setLastUserTranscript(userText);
    setLastAssistantTranscript(replyText);
  }, []);

  return {
    assistantState,
    audioLevel,
    isSessionActive,
    lastUserTranscript,
    lastAssistantTranscript,
    error,
    toggleTalk,
    stopAll,
    speakText,
    seedTranscript,
    runTextTurn: runFallbackTurn,
  };
}
