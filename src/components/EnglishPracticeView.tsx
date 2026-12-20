import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { parseApiJson } from '../lib/api.ts';
import {
  ENGLISH_SITUATIONS,
  type EnglishLevel,
  type EnglishPracticeTurn,
  type EnglishTutorFeedback,
  type MemoryItem,
} from '../types/revi.ts';

interface SpeechRecognitionResultEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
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

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

interface EnglishPracticeViewProps {
  level: EnglishLevel;
  isMuted: boolean;
  memories: MemoryItem[];
  onChangeLevel: (level: EnglishLevel) => void;
  onToggleMute: () => void;
  onSpeakText: (text: string) => void;
  onSavePracticeSession: (
    situation: string,
    level: EnglishLevel,
    turns: Array<{ role: 'user' | 'assistant'; text: string; timestampMs: number }>,
  ) => void;
}

export const EnglishPracticeView: React.FC<EnglishPracticeViewProps> = ({
  level,
  isMuted,
  memories,
  onChangeLevel,
  onToggleMute,
  onSpeakText,
  onSavePracticeSession,
}) => {
  const [situation, setSituation] = useState(ENGLISH_SITUATIONS[0].id);
  const [turns, setTurns] = useState<EnglishPracticeTurn[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const hasAutoStartedRef = useRef(false);

  const latestFeedback: EnglishTutorFeedback | undefined = [...turns]
    .reverse()
    .find((t) => t.role === 'assistant' && t.feedback)?.feedback;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, isLoading]);

  const stopMic = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  useEffect(() => stopMic, [stopMic]);

  const startSession = useCallback(
    async (targetLevel: EnglishLevel, targetSituation: string) => {
      stopMic();
      setIsLoading(true);
      setError(null);
      setTurns([]);

      try {
        const resp = await fetch('/api/english-practice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'start',
            level: targetLevel,
            situation: targetSituation,
            memories: memories.filter((m) => m.approved),
          }),
        });
        const data = await parseApiJson<EnglishTutorFeedback & { error?: string }>(
          resp,
          'Could not start English Practice right now.',
        );
        if (!resp.ok || !data.reply) {
          throw new Error(data.error || 'Could not start English Practice right now.');
        }

        const openingTurn: EnglishPracticeTurn = {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: data.reply,
          timestampMs: Date.now(),
          feedback: data,
        };
        setTurns([openingTurn]);
        if (!isMuted) {
          onSpeakText(data.reply);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start practice session.');
      } finally {
        setIsLoading(false);
      }
    },
    [isMuted, memories, onSpeakText, stopMic],
  );

  useEffect(() => {
    if (!hasAutoStartedRef.current) {
      hasAutoStartedRef.current = true;
      void startSession(level, situation);
    }
  }, [level, situation, startSession]);

  const sendReply = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned || isLoading) return;

      const userTurn: EnglishPracticeTurn = {
        id: crypto.randomUUID(),
        role: 'user',
        text: cleaned,
        timestampMs: Date.now(),
      };

      const nextTurns = [...turns, userTurn];
      setTurns(nextTurns);
      setInputText('');
      setIsLoading(true);
      setError(null);

      try {
        const resp = await fetch('/api/english-practice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'respond',
            userText: cleaned,
            level,
            situation,
            history: turns.map((t) => ({ role: t.role, text: t.text })),
            memories: memories.filter((m) => m.approved),
          }),
        });
        const data = await parseApiJson<EnglishTutorFeedback & { error?: string }>(
          resp,
          'Could not evaluate your sentence right now.',
        );
        if (!resp.ok || !data.reply) {
          throw new Error(data.error || 'Could not evaluate your sentence right now.');
        }

        const tutorTurn: EnglishPracticeTurn = {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: data.reply,
          timestampMs: Date.now(),
          feedback: data,
        };
        const updatedTurns = [...nextTurns, tutorTurn];
        setTurns(updatedTurns);

        onSavePracticeSession(
          situation,
          level,
          updatedTurns.map((t) => ({
            role: t.role,
            text: t.text,
            timestampMs: t.timestampMs,
          })),
        );

        const spokenParts = [
          data.hasMistake && data.naturalSentence
            ? `Good try! A more natural sentence is: ${data.naturalSentence}.`
            : '',
          data.reply,
        ]
          .filter(Boolean)
          .join(' ');
        if (!isMuted) {
          onSpeakText(spokenParts);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, isMuted, level, memories, onSavePracticeSession, onSpeakText, situation, turns],
  );

  const handleToggleMic = () => {
    if (isListening) {
      stopMic();
      return;
    }

    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setError('Speech recognition is unavailable in this browser. You can still type your English reply below.');
      return;
    }

    setError(null);
    const recognition = new Ctor();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognitionRef.current = recognition;

    let finalSpoken = '';
    setIsListening(true);

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript;
      }
      finalSpoken = combined;
      setInputText(combined);
    };

    recognition.onerror = (ev) => {
      setIsListening(false);
      recognitionRef.current = null;
      if (ev.error === 'not-allowed' || ev.error === 'permission-denied') {
        setError('Microphone permission denied. Please enable mic access to speak.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      if (finalSpoken.trim()) {
        void sendReply(finalSpoken);
      }
    };

    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setError('Could not start the microphone. Please tap again.');
    }
  };

  const handleLevelChange = (nextLevel: EnglishLevel) => {
    onChangeLevel(nextLevel);
    void startSession(nextLevel, situation);
  };

  const handleSituationChange = (nextSit: string) => {
    setSituation(nextSit);
    void startSession(level, nextSit);
  };

  const levels: Array<{ id: EnglishLevel; label: string }> = [
    { id: 'beginner', label: 'Beginner' },
    { id: 'intermediate', label: 'Intermediate' },
    { id: 'advanced', label: 'Advanced' },
  ];

  return (
    <div className="min-h-full w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 pb-8 space-y-5 animate-revi-in">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            English Practice
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Speak naturally with Revi AI — instant grammar polish, Hindi tips &amp; pronunciation coaching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Level Selector */}
          <div className="flex items-center p-1 rounded-2xl bg-[#0A1634]/80 border border-white/10">
            {levels.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => handleLevelChange(l.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  level === l.id
                    ? 'bg-gradient-to-r from-[#168BFF] to-[#8B5CF6] text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute tutor voice' : 'Mute tutor voice'}
            className="revi-glass-button w-9 h-9 rounded-xl flex items-center justify-center text-white cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4 text-[#38BDF8]" />}
          </button>

          <button
            type="button"
            onClick={() => void startSession(level, situation)}
            aria-label="Restart conversation"
            className="revi-glass-button px-3 h-9 rounded-xl flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>
      </header>

      {/* Everyday Situations Horizontal Scroller */}
      <section aria-label="Practice situations" className="flex items-center gap-2 overflow-x-auto pb-1 revi-scroll">
        {ENGLISH_SITUATIONS.map((sit) => {
          const active = sit.id === situation;
          return (
            <button
              key={sit.id}
              type="button"
              onClick={() => handleSituationChange(sit.id)}
              className={`shrink-0 rounded-2xl px-4 py-2 text-left border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#168BFF]/22 border-[#38BDF8]/60 text-white'
                  : 'bg-[#0A1634]/55 border-white/10 text-[#94A3B8] hover:text-white hover:border-[#38BDF8]/30'
              }`}
            >
              <div className="text-xs font-semibold whitespace-nowrap">{sit.title}</div>
              <div className="text-[11px] opacity-75 whitespace-nowrap">{sit.subtitle}</div>
            </button>
          );
        })}
      </section>

      {/* Main 2-Column Workspace (Conversation + Live Coach Insights) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Conversation Column */}
        <section className="lg:col-span-7 revi-glass rounded-3xl p-4 sm:p-5 flex flex-col min-h-[420px] max-h-[620px]">
          <div className="flex-1 overflow-y-auto revi-scroll space-y-4 pr-1 pb-4">
            {turns.map((turn) => {
              const isUser = turn.role === 'user';
              return (
                <div
                  key={turn.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className="text-[11px] text-[#94A3B8] mb-1 px-1">
                    {isUser ? 'You' : 'Revi AI Tutor'}
                  </div>
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      isUser
                        ? 'bg-[#168BFF]/28 border border-[#38BDF8]/40 text-white'
                        : 'bg-[#060E24]/90 border border-white/10 text-[#F8FAFC]'
                    }`}
                  >
                    <p>{turn.text}</p>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => onSpeakText(turn.text)}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        Listen
                      </button>
                    )}
                  </div>

                  {/* Inline Grammar & Natural Sentence Upgrade right beneath learner turn */}
                  {!isUser && turn.feedback?.hasMistake && turn.feedback.naturalSentence && (
                    <div className="mt-2 max-w-[92%] rounded-2xl bg-[#8B5CF6]/12 border border-[#A78BFA]/35 px-4 py-3 space-y-1.5 text-xs">
                      <div className="font-semibold text-[#C4B5FD]">
                        Better way to say it
                      </div>
                      <p className="text-sm text-white font-medium">
                        &ldquo;{turn.feedback.naturalSentence}&rdquo;
                      </p>
                      {turn.feedback.correction && (
                        <p className="text-[#CBD5E1]">{turn.feedback.correction}</p>
                      )}
                      {turn.feedback.hindiExplanation && (
                        <p className="text-[#38BDF8]">
                          Hindi tip: {turn.feedback.hindiExplanation}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {isLoading && (
              <div className="flex items-center gap-2 text-xs text-[#38BDF8] px-1">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Revi AI is listening and preparing feedback...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div className="mb-3 rounded-xl bg-rose-500/12 border border-rose-400/30 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Suggested Starter Replies */}
          {latestFeedback?.suggestedReplies && latestFeedback.suggestedReplies.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pb-3">
              {latestFeedback.suggestedReplies.map((sr, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => void sendReply(sr)}
                  className="text-xs px-3 py-1.5 rounded-xl bg-white/5 hover:bg-[#168BFF]/20 border border-white/10 hover:border-[#38BDF8]/40 text-[#CBD5E1] hover:text-white transition cursor-pointer"
                >
                  {sr}
                </button>
              ))}
            </div>
          )}

          {/* Speaking + Typing Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendReply(inputText);
            }}
            className="flex items-center gap-2 pt-3 border-t border-white/10"
          >
            <button
              type="button"
              onClick={handleToggleMic}
              aria-label={isListening ? 'Stop speaking' : 'Speak in English'}
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition cursor-pointer ${
                isListening
                  ? 'revi-talk-glow text-white scale-105'
                  : 'revi-glass-button text-[#38BDF8]'
              }`}
            >
              {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={isListening ? 'Listening...' : 'Speak or type your English sentence...'}
              className="flex-1 rounded-2xl bg-[#030716]/85 border border-[#38BDF8]/25 px-4 py-2.5 text-sm text-white placeholder-[#94A3B8]/70 focus:outline-none focus:border-[#38BDF8] min-w-0"
            />

            <button
              type="submit"
              disabled={!inputText.trim() || isLoading}
              aria-label="Send reply"
              className="w-11 h-11 rounded-2xl bg-[#168BFF] hover:brightness-110 disabled:opacity-40 flex items-center justify-center text-white shrink-0 transition cursor-pointer"
            >
              <Send className="w-4.5 h-4.5" />
            </button>
          </form>
        </section>

        {/* Coaching Insights Panel */}
        <aside className="lg:col-span-5 space-y-4">
          {/* Encouragement & Confidence */}
          <div className="revi-glass rounded-3xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#38BDF8]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Tutor Coaching</span>
            </div>
            <p className="text-sm text-white leading-relaxed">
              {latestFeedback?.encouragement ||
                'Tap the microphone or pick a suggested reply to start building fluent, confident English.'}
            </p>
            {latestFeedback?.pronunciationTip && (
              <div className="pt-2 border-t border-white/10 space-y-1">
                <div className="text-xs font-semibold text-[#A78BFA]">Pronunciation Tip</div>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  {latestFeedback.pronunciationTip}
                </p>
              </div>
            )}
          </div>

          {/* Vocabulary Builder */}
          <div className="revi-glass rounded-3xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A78BFA]">
              <BookOpen className="w-4 h-4" />
              <span>Vocabulary &amp; Hindi Meaning</span>
            </div>

            {latestFeedback?.vocabulary && latestFeedback.vocabulary.length > 0 ? (
              <div className="space-y-3 divide-y divide-white/10">
                {latestFeedback.vocabulary.map((item, idx) => (
                  <div key={idx} className={idx > 0 ? 'pt-3 space-y-0.5' : 'space-y-0.5'}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display font-semibold text-sm text-white">
                        {item.word}
                      </span>
                      <span className="text-xs text-[#38BDF8]">{item.hindiMeaning}</span>
                    </div>
                    <p className="text-xs text-[#94A3B8]">{item.example}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#94A3B8]">
                New words and simple Hindi meanings appear here automatically as you practice.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
