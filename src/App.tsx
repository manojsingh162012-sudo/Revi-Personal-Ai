import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary.tsx';
import { HomeView } from './components/HomeView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { EnglishPracticeView } from './components/EnglishPracticeView.tsx';
import { CameraIntelligenceModal } from './components/CameraIntelligenceModal.tsx';
import { BottomMobileNav, TopDesktopNav } from './components/NavigationChrome.tsx';
import { useVoiceAssistant } from './hooks/useVoiceAssistant.ts';
import { parseApiJson } from './lib/api.ts';
import { auth, googleProvider } from './lib/firebase.ts';
import {
  createConversationThreadDoc,
  createMemoryItemDoc,
  DEFAULT_PREFERENCES,
  deleteConversationThreadDoc,
  deleteMemoryItemDoc,
  fetchUserData,
  loadGuestState,
  loadUserPreferences,
  saveGuestState,
  saveUserPreferences,
  syncUserProfile,
  updateConversationThreadDoc,
  updateMemoryItemDoc,
} from './lib/reviStore.ts';
import type {
  AppDestination,
  CameraAnalysisResult,
  ConversationThread,
  ConversationTurn,
  EnglishLevel,
  MemoryCategory,
  MemoryItem,
  MemorySuggestion,
  UserPreferences,
} from './types/revi.ts';

function ReviShell() {
  const [destination, setDestination] = useState<AppDestination>('home');
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [memorySuggestion, setMemorySuggestion] = useState<MemorySuggestion | null>(null);

  const [preferences, setPreferences] = useState<UserPreferences>(
    () => loadGuestState().preferences,
  );
  const [conversations, setConversations] = useState<ConversationThread[]>(
    () => loadGuestState().conversations,
  );
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadGuestState().memories);

  // Persist guest state locally when not signed in
  useEffect(() => {
    if (!user) {
      saveGuestState({ preferences, conversations, memories });
    }
  }, [user, preferences, conversations, memories]);

  // Auth listener & Firestore sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          await syncUserProfile(nextUser);
          const [cloudPrefs, cloudData] = await Promise.all([
            loadUserPreferences(nextUser.uid),
            fetchUserData(nextUser.uid),
          ]);
          setPreferences(cloudPrefs);
          setConversations(cloudData.conversations);
          setMemories(cloudData.memories);
        } catch (err) {
          console.error('Could not hydrate cloud account:', err);
        }
      } else {
        const guest = loadGuestState();
        setPreferences(guest.preferences);
        setConversations(guest.conversations);
        setMemories(guest.memories);
      }
    });
    return unsubscribe;
  }, []);

  const persistConversation = useCallback(
    async (
      title: string,
      category: ConversationThread['category'],
      turns: ConversationTurn[],
    ) => {
      if (!preferences.saveHistoryEnabled || turns.length === 0) return;
      const summary = turns[turns.length - 1]?.text.slice(0, 260) || '';
      if (user) {
        const created = await createConversationThreadDoc(user.uid, {
          title: title.slice(0, 120) || 'Conversation',
          category,
          language: preferences.language,
          summary,
          turns,
        });
        setConversations((prev) => [created, ...prev]);
      } else {
        const now = Date.now();
        const localThread: ConversationThread = {
          id: crypto.randomUUID(),
          userId: 'guest',
          title: title.slice(0, 120) || 'Conversation',
          category,
          language: preferences.language,
          summary,
          turns,
          createdAtMs: now,
          updatedAtMs: now,
        };
        setConversations((prev) => [localThread, ...prev.slice(0, 49)]);
      }
    },
    [preferences.language, preferences.saveHistoryEnabled, user],
  );

  const checkMemorySuggestion = useCallback(
    async (promptText: string, replyText: string) => {
      if (!preferences.memoryEnabled) return;
      try {
        const resp = await fetch('/api/memory/suggest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: promptText,
            reply: replyText,
            existingMemories: memories.map((m) => ({
              key: m.key,
              value: m.value,
              category: m.category,
            })),
          }),
        });
        if (!resp.ok) return;
        const data = await parseApiJson<{ suggestions?: MemorySuggestion[] }>(resp);
        if (data.suggestions && data.suggestions.length > 0) {
          setMemorySuggestion(data.suggestions[0]);
        }
      } catch {
        // Non-blocking suggestion lookup
      }
    },
    [memories, preferences.memoryEnabled],
  );

  const handleVoiceTurnComplete = useCallback(
    (promptText: string, responseText: string) => {
      const now = Date.now();
      const turns: ConversationTurn[] = [
        { role: 'user', text: promptText, timestampMs: now },
        { role: 'assistant', text: responseText, timestampMs: now + 1 },
      ];
      void persistConversation(promptText.slice(0, 72) || 'Voice chat', 'voice', turns);
      void checkMemorySuggestion(promptText, responseText);
    },
    [checkMemorySuggestion, persistConversation],
  );

  const voice = useVoiceAssistant({
    voice: preferences.voice,
    language: preferences.language,
    isMuted,
    memories,
    onTurnComplete: handleVoiceTurnComplete,
  });

  const handleUpdatePreferences = async (patch: Partial<UserPreferences>) => {
    const next: UserPreferences = {
      ...preferences,
      ...patch,
      updatedAtMs: Date.now(),
    };
    setPreferences(next);
    if (user) {
      await saveUserPreferences(user.uid, next);
    }
  };

  const handleSignInCloud = async () => {
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOutCloud = async () => {
    setAuthLoading(true);
    try {
      await signOut(auth);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAddMemory = async (entry: {
    key: string;
    value: string;
    category: MemoryCategory;
  }) => {
    if (user) {
      const created = await createMemoryItemDoc(user.uid, { ...entry, approved: true });
      setMemories((prev) => [created, ...prev]);
    } else {
      const now = Date.now();
      const localMem: MemoryItem = {
        id: crypto.randomUUID(),
        userId: 'guest',
        key: entry.key,
        value: entry.value,
        category: entry.category,
        approved: true,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setMemories((prev) => [localMem, ...prev]);
    }
  };

  const handleApproveMemory = (suggestion: MemorySuggestion) => {
    void handleAddMemory(suggestion);
    setMemorySuggestion(null);
  };

  const handleToggleMemory = async (item: MemoryItem) => {
    const updatedApproved = !item.approved;
    setMemories((prev) =>
      prev.map((m) =>
        m.id === item.id ? { ...m, approved: updatedApproved, updatedAtMs: Date.now() } : m,
      ),
    );
    if (user) {
      await updateMemoryItemDoc(item.id, {
        key: item.key,
        value: item.value,
        category: item.category,
        approved: updatedApproved,
      });
    }
  };

  const handleDeleteMemory = async (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    if (user) {
      await deleteMemoryItemDoc(id);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (user) {
      await deleteConversationThreadDoc(id);
    }
  };

  const handleContinueConversation = async (
    thread: ConversationThread,
    message: string,
  ): Promise<ConversationThread> => {
    const resp = await fetch('/api/voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: message,
        history: thread.turns.map((t) => ({ role: t.role, text: t.text })),
        language: thread.language,
        memories: memories.filter((m) => m.approved),
        mode: 'text',
      }),
    });
    const data = await parseApiJson<{ text?: string; error?: string }>(
      resp,
      'Could not reach Revi AI right now. Please try again.',
    );
    if (!resp.ok || !data.text) {
      throw new Error(data.error || 'Could not reach Revi AI right now. Please try again.');
    }
    const replyText = data.text?.trim() || data.error || 'Please try again.';
    const now = Date.now();
    const updatedTurns: ConversationTurn[] = [
      ...thread.turns,
      { role: 'user', text: message, timestampMs: now },
      { role: 'assistant', text: replyText, timestampMs: now + 1 },
    ];
    const updatedThread: ConversationThread = {
      ...thread,
      summary: replyText.slice(0, 260),
      turns: updatedTurns,
      updatedAtMs: now + 1,
    };

    setConversations((prev) => prev.map((c) => (c.id === thread.id ? updatedThread : c)));
    if (user) {
      await updateConversationThreadDoc(thread.id, {
        title: updatedThread.title,
        summary: updatedThread.summary,
        turns: updatedThread.turns,
        language: updatedThread.language,
      });
    }
    return updatedThread;
  };

  const handleSaveCameraConversation = (
    question: string,
    analysis: CameraAnalysisResult,
  ) => {
    const now = Date.now();
    const turns: ConversationTurn[] = [
      { role: 'user', text: question, timestampMs: now },
      { role: 'assistant', text: analysis.answer || analysis.summary, timestampMs: now + 1 },
    ];
    void persistConversation(`Camera: ${question.slice(0, 56)}`, 'camera', turns);
  };

  const handleSavePracticeSession = useCallback(
    (
      situation: string,
      level: EnglishLevel,
      turns: Array<{ role: 'user' | 'assistant'; text: string; timestampMs: number }>,
    ) => {
      if (!preferences.saveHistoryEnabled || turns.length < 2) return;
      const title = `English (${level}): ${situation}`;
      const existingIdx = conversations.findIndex(
        (c) =>
          c.category === 'english_practice' &&
          c.title === title &&
          Date.now() - c.updatedAtMs < 1000 * 60 * 30,
      );

      if (existingIdx !== -1) {
        const current = conversations[existingIdx];
        const updated: ConversationThread = {
          ...current,
          turns,
          summary: turns[turns.length - 1]?.text.slice(0, 260) || '',
          updatedAtMs: Date.now(),
        };
        setConversations((prev) => prev.map((c) => (c.id === current.id ? updated : c)));
        if (user) {
          void updateConversationThreadDoc(current.id, {
            title: updated.title,
            summary: updated.summary,
            turns: updated.turns,
            language: updated.language,
          });
        }
      } else {
        void persistConversation(title, 'english_practice', turns);
      }
    },
    [conversations, persistConversation, preferences.saveHistoryEnabled, user],
  );

  return (
    <div className="min-h-screen flex flex-col revi-canvas-bg text-[#F8FAFC]">
      <TopDesktopNav active={destination} onNavigate={setDestination} />

      <div className="flex-1 flex flex-col pb-16 md:pb-0">
        {destination === 'home' && (
          <HomeView
            assistantState={voice.assistantState}
            audioLevel={voice.audioLevel}
            isMuted={isMuted}
            lastUserTranscript={voice.lastUserTranscript}
            lastAssistantTranscript={voice.lastAssistantTranscript}
            error={voice.error}
            memorySuggestion={memorySuggestion}
            onToggleTalk={voice.toggleTalk}
            onToggleMute={() => setIsMuted((m) => !m)}
            onOpenCamera={() => {
              voice.stopAll();
              setCameraOpen(true);
            }}
            onSendQuickText={(txt) => void voice.runTextTurn(txt)}
            onApproveMemory={handleApproveMemory}
            onDismissMemory={() => setMemorySuggestion(null)}
            onNavigate={setDestination}
          />
        )}

        {destination === 'history' && (
          <HistoryView
            user={user}
            authLoading={authLoading}
            preferences={preferences || DEFAULT_PREFERENCES}
            conversations={conversations}
            memories={memories}
            onSignInCloud={handleSignInCloud}
            onSignOutCloud={handleSignOutCloud}
            onUpdatePreferences={handleUpdatePreferences}
            onDeleteConversation={handleDeleteConversation}
            onContinueConversation={handleContinueConversation}
            onAddMemory={handleAddMemory}
            onToggleMemory={handleToggleMemory}
            onDeleteMemory={handleDeleteMemory}
            onSpeakText={(txt) => void voice.speakText(txt)}
          />
        )}

        {destination === 'english' && (
          <EnglishPracticeView
            level={preferences.englishLevel}
            isMuted={isMuted}
            memories={memories}
            onChangeLevel={(englishLevel) => void handleUpdatePreferences({ englishLevel })}
            onToggleMute={() => setIsMuted((m) => !m)}
            onSpeakText={(txt) => void voice.speakText(txt)}
            onSavePracticeSession={handleSavePracticeSession}
          />
        )}
      </div>

      <BottomMobileNav active={destination} onNavigate={setDestination} />

      <CameraIntelligenceModal
        open={cameraOpen}
        language={preferences.language}
        memories={memories}
        onClose={() => setCameraOpen(false)}
        onSpeakText={(txt) => void voice.speakText(txt)}
        onSaveCameraConversation={handleSaveCameraConversation}
      />
    </div>
  );
}

export default function App() {
  return (
    <FirebaseErrorBoundary>
      <ReviShell />
    </FirebaseErrorBoundary>
  );
}
