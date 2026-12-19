import React, { useEffect, useState } from 'react';
import {
  Camera,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ReviLogo } from './ReviLogo.tsx';
import {
  HERO_ROBOT_ASSET,
  type AppDestination,
  type AssistantState,
  type MemorySuggestion,
} from '../types/revi.ts';

interface HomeViewProps {
  assistantState: AssistantState;
  audioLevel: number;
  isMuted: boolean;
  lastUserTranscript: string;
  lastAssistantTranscript: string;
  error: string | null;
  memorySuggestion: MemorySuggestion | null;
  onToggleTalk: () => void;
  onToggleMute: () => void;
  onOpenCamera: () => void;
  onSendQuickText: (text: string) => void;
  onApproveMemory: (suggestion: MemorySuggestion) => void;
  onDismissMemory: () => void;
  onNavigate: (dest: AppDestination) => void;
}

const WAVE_BARS = [0.35, 0.72, 1, 0.68, 0.9, 0.55, 0.85, 0.42, 0.76, 0.95, 0.52];

export const HomeView: React.FC<HomeViewProps> = ({
  assistantState,
  audioLevel,
  isMuted,
  lastUserTranscript,
  lastAssistantTranscript,
  error,
  memorySuggestion,
  onToggleTalk,
  onToggleMute,
  onOpenCamera,
  onSendQuickText,
  onApproveMemory,
  onDismissMemory,
  onNavigate,
}) => {
  const [typedInput, setTypedInput] = useState('');
  const [robotImgFailed, setRobotImgFailed] = useState(false);

  // Subtle ambient star coordinates (static deterministic layout)
  const stars = [
    { top: '12%', left: '14%', size: 3, glow: '#38BDF8' },
    { top: '18%', left: '84%', size: 4, glow: '#60A5FA' },
    { top: '31%', left: '9%', size: 2.5, glow: '#A78BFA' },
    { top: '28%', left: '91%', size: 3, glow: '#38BDF8' },
    { top: '46%', left: '7%', size: 2, glow: '#60A5FA' },
    { top: '43%', left: '88%', size: 2.5, glow: '#C084FC' },
  ];

  useEffect(() => {
    if (!lastAssistantTranscript && !lastUserTranscript) return;
  }, [lastAssistantTranscript, lastUserTranscript]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = typedInput.trim();
    if (!cleaned) return;
    setTypedInput('');
    onSendQuickText(cleaned);
  };

  const statusLine =
    assistantState === 'listening'
      ? 'Listening to you...'
      : assistantState === 'thinking'
        ? 'Thinking...'
        : assistantState === 'speaking'
          ? isMuted
            ? 'Speaking (audio muted)'
            : 'Revi AI is speaking'
          : 'Your personal AI assistant';

  return (
    <div className="relative min-h-full w-full flex flex-col justify-between overflow-hidden px-4 sm:px-6 pt-5 pb-4 animate-revi-in">
      {/* Subtle decorative ambient stars */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {stars.map((s, i) => (
          <span
            key={i}
            className="absolute rounded-full opacity-70"
            style={{
              top: s.top,
              left: s.left,
              width: s.size,
              height: s.size,
              backgroundColor: s.glow,
              boxShadow: `0 0 10px 2px ${s.glow}`,
            }}
          />
        ))}
        {/* Electric blue / purple neon horizon arc echoing reference image */}
        <svg
          viewBox="0 0 1200 220"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 w-full h-24 sm:h-32 opacity-75"
        >
          <defs>
            <linearGradient id="reviHorizonGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#168BFF" stopOpacity="0.15" />
              <stop offset="30%" stopColor="#22D3EE" stopOpacity="0.95" />
              <stop offset="68%" stopColor="#8B5CF6" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          <path
            d="M0 155 C 260 65, 520 205, 820 115 C 980 68, 1110 110, 1200 88 L 1200 220 L 0 220 Z"
            fill="rgba(22, 139, 255, 0.08)"
          />
          <path
            d="M0 155 C 260 65, 520 205, 820 115 C 980 68, 1110 110, 1200 88"
            fill="none"
            stroke="url(#reviHorizonGrad)"
            strokeWidth="2.4"
          />
          <path
            d="M0 185 C 320 115, 620 218, 920 148 C 1060 116, 1150 135, 1200 126"
            fill="none"
            stroke="url(#reviHorizonGrad)"
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {/* Top Branding Zone */}
      <header className="relative z-10 flex items-center justify-center pt-1 pb-2 md:hidden">
        <ReviLogo size="md" />
      </header>

      {/* Center Hero Stage */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center max-w-4xl mx-auto w-full gap-4 sm:gap-5 py-1">
        {/* 3D Futuristic Robot Visual */}
        <div className="relative flex items-center justify-center w-full max-w-[300px] sm:max-w-[340px] aspect-[1/0.92]">
          {/* Reactive halo rings when listening or speaking */}
          {(assistantState === 'listening' || assistantState === 'speaking') && (
            <>
              <span
                className="pointer-events-none absolute inset-6 rounded-full border border-[#38BDF8]/55 animate-revi-ring"
                aria-hidden="true"
              />
              <span
                className="pointer-events-none absolute inset-6 rounded-full border border-[#8B5CF6]/45 animate-revi-ring"
                style={{ animationDelay: '0.75s' }}
                aria-hidden="true"
              />
            </>
          )}

          {/* Orbital glowing arc behind robot */}
          <svg
            viewBox="0 0 360 280"
            className={`pointer-events-none absolute inset-0 w-full h-full opacity-80 ${
              assistantState === 'thinking' ? 'animate-revi-orbit' : ''
            }`}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="reviOrbitGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                <stop offset="0%" stopColor="#8B5CF6" />
                <stop offset="50%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#168BFF" />
              </linearGradient>
            </defs>
            <ellipse
              cx="180"
              cy="148"
              rx="156"
              ry="68"
              transform="rotate(-14 180 148)"
              fill="none"
              stroke="url(#reviOrbitGrad)"
              strokeWidth="2.2"
              strokeOpacity="0.65"
            />
          </svg>

          {!robotImgFailed ? (
            <button
              type="button"
              onClick={onToggleTalk}
              aria-label="Tap Revi AI robot to start or stop talking"
              className="relative w-full h-full rounded-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] cursor-pointer animate-revi-float"
            >
              <img
                src={HERO_ROBOT_ASSET}
                alt="Revi AI futuristic 3D assistant robot with glowing blue headphones"
                referrerPolicy="no-referrer"
                onError={() => setRobotImgFailed(true)}
                className="w-full h-full object-cover object-[50%_28%] scale-[1.18] revi-robot-mask select-none pointer-events-none"
              />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleTalk}
              aria-label="Tap to talk with Revi AI"
              className="w-48 h-48 rounded-full revi-talk-glow flex items-center justify-center animate-revi-float cursor-pointer"
            >
              <Mic className="w-16 h-16 text-white" />
            </button>
          )}
        </div>

        {/* Greeting & Speaking Waveform */}
        <div className="text-center space-y-2 max-w-xl w-full px-2">
          <h1 className="font-display font-bold text-4xl sm:text-5xl tracking-tight leading-[1.08] text-white">
            Hello!
            <br />
            I&apos;m <span className="text-[#2094FF]">Revi AI</span>
          </h1>

          <div className="flex items-center justify-center gap-3 pt-0.5">
            <span className="h-px w-10 sm:w-16 bg-gradient-to-r from-transparent to-[#38BDF8]/55" />
            <p className="text-sm sm:text-base text-[#CBD5E1] font-medium whitespace-nowrap">
              {statusLine}
            </p>
            <span className="h-px w-10 sm:w-16 bg-gradient-to-l from-transparent to-[#8B5CF6]/55" />
          </div>

          {/* Live speaking/listening waveform bars */}
          {(assistantState === 'listening' || assistantState === 'speaking') && (
            <div
              className="flex items-center justify-center gap-1.5 h-8 pt-1"
              aria-label="Voice waveform"
            >
              {WAVE_BARS.map((factor, idx) => {
                const heightPx = Math.max(
                  6,
                  Math.round((8 + audioLevel * 22) * factor),
                );
                return (
                  <span
                    key={idx}
                    className={`w-1 rounded-full transition-transform duration-150 ${
                      assistantState === 'speaking'
                        ? 'bg-gradient-to-t from-[#8B5CF6] via-[#168BFF] to-[#38BDF8] animate-revi-wave-bar'
                        : 'bg-[#38BDF8]'
                    }`}
                    style={{
                      height: `${heightPx}px`,
                      animationDelay: `${idx * 65}ms`,
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Error Notice */}
        {error && (
          <div
            role="alert"
            className="max-w-md w-full rounded-2xl bg-rose-500/12 border border-rose-400/35 px-4 py-2.5 text-xs text-rose-200 text-center"
          >
            {error}
          </div>
        )}

        {/* Active Conversation Snippet (Only shown once user speaks or types) */}
        {(lastUserTranscript || lastAssistantTranscript) && (
          <div className="revi-glass max-w-xl w-full rounded-2xl px-4 py-3 space-y-1.5 text-left">
            {lastUserTranscript && (
              <p className="text-xs text-[#94A3B8] line-clamp-2">
                <span className="text-[#38BDF8] font-semibold">You: </span>
                {lastUserTranscript}
              </p>
            )}
            {lastAssistantTranscript && (
              <p className="text-sm text-[#F8FAFC] leading-relaxed line-clamp-4">
                <span className="text-[#2094FF] font-semibold">Revi AI: </span>
                {lastAssistantTranscript}
              </p>
            )}
          </div>
        )}

        {/* Optional User-Approved Memory Prompt */}
        {memorySuggestion && (
          <div className="revi-glass max-w-xl w-full rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#8B5CF6]/40">
            <div className="text-xs text-[#E2E8F0]">
              <span className="text-[#A78BFA] font-semibold">Remember this? </span>
              <span>
                {memorySuggestion.key}: {memorySuggestion.value}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onApproveMemory(memorySuggestion)}
                className="px-3 py-1.5 rounded-xl bg-[#168BFF] text-white text-xs font-semibold hover:brightness-110 transition cursor-pointer whitespace-nowrap"
              >
                Save memory
              </button>
              <button
                type="button"
                onClick={onDismissMemory}
                className="px-3 py-1.5 rounded-xl bg-white/5 text-[#94A3B8] text-xs font-medium hover:text-white transition cursor-pointer whitespace-nowrap"
              >
                Skip
              </button>
            </div>
          </div>
        )}

        {/* Primary 3-Button Voice Dock matching reference image */}
        <div className="flex items-center justify-center gap-6 sm:gap-9 pt-2">
          {/* Mute */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute Revi AI voice' : 'Mute Revi AI voice'}
              aria-pressed={isMuted}
              className={`w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full flex items-center justify-center cursor-pointer transition-all ${
                isMuted
                  ? 'bg-rose-500/20 border border-rose-400/50 text-rose-200 shadow-[0_0_24px_rgba(244,63,94,0.28)]'
                  : 'revi-glass-button text-white'
              }`}
            >
              {isMuted ? <VolumeX className="w-7 h-7" /> : <Volume2 className="w-7 h-7" />}
            </button>
            <span className="text-xs sm:text-sm font-medium text-[#E2E8F0]">
              {isMuted ? 'Muted' : 'Mute'}
            </span>
          </div>

          {/* Talk (Primary glowing microphone button) */}
          <div className="flex flex-col items-center gap-2 -mt-2">
            <div className="relative">
              {assistantState === 'listening' && (
                <span
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#38BDF8] animate-revi-ring"
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                onClick={onToggleTalk}
                aria-label={assistantState === 'idle' ? 'Start talking to Revi AI' : 'Stop talking'}
                className={`revi-talk-glow w-20 h-20 sm:w-[92px] sm:h-[92px] rounded-full flex items-center justify-center text-white cursor-pointer active:scale-95 ${
                  assistantState === 'listening' ? 'scale-105' : ''
                }`}
              >
                {assistantState === 'listening' ? (
                  <MicOff className="w-9 h-9" />
                ) : (
                  <Mic className="w-9 h-9" />
                )}
              </button>
            </div>
            <span className="text-sm font-semibold text-white">
              {assistantState === 'idle' ? 'Talk' : 'Stop'}
            </span>
          </div>

          {/* Camera */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={onOpenCamera}
              aria-label="Open Camera Intelligence"
              className="revi-glass-button w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full flex items-center justify-center text-white cursor-pointer"
            >
              <Camera className="w-7 h-7" />
            </button>
            <span className="text-xs sm:text-sm font-medium text-[#E2E8F0]">Camera</span>
          </div>
        </div>

        {/* Quiet inline quick ask input & direct shortcuts */}
        <form
          onSubmit={handleSubmit}
          className="revi-glass w-full max-w-md rounded-2xl flex items-center gap-2 pl-4 pr-2 py-1.5 mt-1"
        >
          <input
            type="text"
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            placeholder="Or type a message in English or Hindi..."
            aria-label="Type a message to Revi AI"
            className="flex-1 bg-transparent text-sm text-white placeholder-[#94A3B8]/80 focus:outline-none min-w-0"
          />
          <button
            type="submit"
            disabled={!typedInput.trim() || assistantState === 'thinking'}
            aria-label="Send message"
            className="w-9 h-9 rounded-xl bg-[#168BFF]/85 hover:bg-[#168BFF] disabled:opacity-40 flex items-center justify-center text-white shrink-0 transition cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* Subtle shortcuts to English Practice & History */}
        <div className="flex items-center justify-center gap-5 text-xs font-medium text-[#94A3B8] pt-0.5">
          <button
            type="button"
            onClick={() => onNavigate('english')}
            className="hover:text-[#38BDF8] transition-colors whitespace-nowrap cursor-pointer underline-offset-4 hover:underline"
          >
            Practice English
          </button>
          <span aria-hidden="true" className="opacity-40">
            ·
          </span>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="hover:text-[#38BDF8] transition-colors whitespace-nowrap cursor-pointer underline-offset-4 hover:underline"
          >
            View History
          </button>
        </div>
      </main>
    </div>
  );
};
