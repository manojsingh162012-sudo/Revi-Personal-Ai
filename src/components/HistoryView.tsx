import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Camera,
  Check,
  Cloud,
  GraduationCap,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Send,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  VOICE_OPTIONS,
  type ConversationCategory,
  type ConversationThread,
  type MemoryCategory,
  type MemoryItem,
  type UserPreferences,
} from '../types/revi.ts';

interface HistoryViewProps {
  user: User | null;
  authLoading: boolean;
  preferences: UserPreferences;
  conversations: ConversationThread[];
  memories: MemoryItem[];
  onSignInCloud: () => Promise<void>;
  onSignOutCloud: () => Promise<void>;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  onContinueConversation: (thread: ConversationThread, message: string) => Promise<ConversationThread>;
  onAddMemory: (entry: { key: string; value: string; category: MemoryCategory }) => Promise<void>;
  onToggleMemory: (item: MemoryItem) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onSpeakText: (text: string) => void;
}

function formatTimestamp(ms: number): string {
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function categoryMeta(cat: ConversationCategory) {
  if (cat === 'camera') return { label: 'Camera', icon: <Camera className="w-4 h-4 text-[#38BDF8]" /> };
  if (cat === 'english_practice')
    return { label: 'English Practice', icon: <GraduationCap className="w-4 h-4 text-[#A78BFA]" /> };
  return { label: 'Voice', icon: <MessageSquare className="w-4 h-4 text-[#2094FF]" /> };
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  user,
  authLoading,
  preferences,
  conversations,
  memories,
  onSignInCloud,
  onSignOutCloud,
  onUpdatePreferences,
  onDeleteConversation,
  onContinueConversation,
  onAddMemory,
  onToggleMemory,
  onDeleteMemory,
  onSpeakText,
}) => {
  const [section, setSection] = useState<'conversations' | 'memory'>('conversations');
  const [filterCat, setFilterCat] = useState<'all' | ConversationCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openThread, setOpenThread] = useState<ConversationThread | null>(null);
  const [followUp, setFollowUp] = useState('');
  const [isSendingFollowUp, setIsSendingFollowUp] = useState(false);

  const [newMemKey, setNewMemKey] = useState('');
  const [newMemValue, setNewMemValue] = useState('');
  const [newMemCategory, setNewMemCategory] = useState<MemoryCategory>('preference');

  const q = searchQuery.trim().toLowerCase();

  const filteredConversations = useMemo(
    () =>
      conversations.filter((c) => {
        if (filterCat !== 'all' && c.category !== filterCat) return false;
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q) ||
          c.turns.some((t) => t.text.toLowerCase().includes(q))
        );
      }),
    [conversations, filterCat, q],
  );

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openThread || !followUp.trim() || isSendingFollowUp) return;
    setIsSendingFollowUp(true);
    try {
      const updated = await onContinueConversation(openThread, followUp.trim());
      setOpenThread(updated);
      setFollowUp('');
    } finally {
      setIsSendingFollowUp(false);
    }
  };

  const handleCreateMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemKey.trim() || !newMemValue.trim()) return;
    await onAddMemory({
      key: newMemKey.trim(),
      value: newMemValue.trim(),
      category: newMemCategory,
    });
    setNewMemKey('');
    setNewMemValue('');
  };

  return (
    <div className="min-h-full w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 pb-8 space-y-5 animate-revi-in">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            History &amp; Memory
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Reopen past conversations and control what Revi AI remembers.
          </p>
        </div>

        {/* Section Switch */}
        <div className="inline-flex items-center p-1 rounded-2xl bg-[#0A1634]/80 border border-white/10 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSection('conversations')}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              section === 'conversations'
                ? 'bg-gradient-to-r from-[#168BFF] to-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Conversations ({conversations.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('memory')}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              section === 'memory'
                ? 'bg-gradient-to-r from-[#168BFF] to-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Memory &amp; Sync ({memories.length})
          </button>
        </div>
      </header>

      {section === 'conversations' ? (
        <div className="space-y-4">
          {/* Search & Category Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#38BDF8] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search past questions or replies..."
                className="w-full rounded-2xl bg-[#0A1634]/70 border border-white/10 pl-10 pr-4 py-2.5 text-sm text-white placeholder-[#94A3B8]/70 focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto revi-scroll">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'voice', label: 'Voice' },
                  { id: 'camera', label: 'Camera' },
                  { id: 'english_practice', label: 'English' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFilterCat(cat.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    filterCat === cat.id
                      ? 'bg-[#168BFF]/25 border-[#38BDF8]/50 text-white'
                      : 'bg-[#0A1634]/55 border-white/10 text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation List */}
          {filteredConversations.length === 0 ? (
            <div className="revi-glass rounded-3xl p-10 text-center space-y-2">
              <p className="text-sm text-[#CBD5E1] font-medium">No conversations saved yet</p>
              <p className="text-xs text-[#94A3B8]">
                Start talking on Home, analyze a photo with Camera, or practice English to build your history.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredConversations.map((conv) => {
                const meta = categoryMeta(conv.category);
                return (
                  <article
                    key={conv.id}
                    className="revi-glass rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#CBD5E1]">
                          {meta.icon}
                          {meta.label}
                        </span>
                        <span className="tabular-nums">{formatTimestamp(conv.updatedAtMs)}</span>
                      </div>

                      <h2 className="font-display font-semibold text-base text-white line-clamp-1">
                        {conv.title}
                      </h2>

                      <p className="text-xs text-[#94A3B8] line-clamp-2 leading-relaxed">
                        {conv.summary || conv.turns[conv.turns.length - 1]?.text || ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <span className="text-[11px] text-[#94A3B8] tabular-nums">
                        {conv.turns.length} {conv.turns.length === 1 ? 'message' : 'messages'}
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setOpenThread(conv)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#168BFF]/25 hover:bg-[#168BFF]/40 border border-[#38BDF8]/40 text-xs font-semibold text-white cursor-pointer"
                        >
                          Reopen
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteConversation(conv.id)}
                          aria-label="Delete conversation"
                          className="w-8 h-8 rounded-xl bg-white/5 hover:bg-rose-500/20 flex items-center justify-center text-[#94A3B8] hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Memory, Preferences & Discreet Cloud Sync */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Approved Personal Memories */}
          <section className="lg:col-span-7 space-y-4">
            <form onSubmit={handleCreateMemory} className="revi-glass rounded-3xl p-5 space-y-3">
              <div className="space-y-0.5">
                <h2 className="font-display font-semibold text-base text-white">
                  Add Personal Memory
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Only save helpful, non-sensitive preferences or goals you want Revi AI to remember.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={newMemKey}
                  onChange={(e) => setNewMemKey(e.target.value)}
                  placeholder="Label (e.g., Goal)"
                  className="rounded-xl bg-[#030716]/85 border border-white/15 px-3 py-2 text-xs text-white placeholder-[#94A3B8]/65 focus:outline-none focus:border-[#38BDF8]"
                />
                <select
                  value={newMemCategory}
                  onChange={(e) => setNewMemCategory(e.target.value as MemoryCategory)}
                  className="rounded-xl bg-[#030716]/85 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                >
                  <option value="preference" className="bg-[#0A1634]">Preference</option>
                  <option value="goal" className="bg-[#0A1634]">Goal</option>
                  <option value="learning" className="bg-[#0A1634]">Learning</option>
                  <option value="context" className="bg-[#0A1634]">Context</option>
                </select>
                <button
                  type="submit"
                  disabled={!newMemKey.trim() || !newMemValue.trim()}
                  className="rounded-xl bg-[#168BFF] hover:brightness-110 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 py-2 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save Memory
                </button>
              </div>

              <input
                type="text"
                value={newMemValue}
                onChange={(e) => setNewMemValue(e.target.value)}
                placeholder="What should Revi AI remember? (e.g., I prefer simple Hindi explanations for grammar)"
                className="w-full rounded-xl bg-[#030716]/85 border border-white/15 px-3 py-2 text-xs text-white placeholder-[#94A3B8]/65 focus:outline-none focus:border-[#38BDF8]"
              />
            </form>

            <div className="space-y-2.5">
              {memories.length === 0 ? (
                <div className="revi-glass rounded-3xl p-8 text-center text-xs text-[#94A3B8]">
                  No personal memories saved yet. Add one above or approve suggestions while chatting.
                </div>
              ) : (
                memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="revi-glass rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-white">{mem.key}</span>
                        <span aria-hidden="true" className="text-[#94A3B8]">
                          ·
                        </span>
                        <span className="text-[#A78BFA] capitalize">{mem.category}</span>
                      </div>
                      <p className="text-xs text-[#CBD5E1] mt-0.5 break-words">{mem.value}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onToggleMemory(mem)}
                        aria-label={mem.approved ? 'Pause this memory' : 'Activate this memory'}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                          mem.approved
                            ? 'bg-[#168BFF]/20 border-[#38BDF8]/40 text-[#38BDF8]'
                            : 'bg-white/5 border-white/10 text-[#94A3B8]'
                        }`}
                      >
                        {mem.approved ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteMemory(mem.id)}
                        aria-label="Delete memory"
                        className="w-8 h-8 rounded-lg bg-white/5 hover:bg-rose-500/20 flex items-center justify-center text-[#94A3B8] hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Right: Assistant Preferences & Account Sync */}
          <aside className="lg:col-span-5 space-y-4">
            <div className="revi-glass rounded-3xl p-5 space-y-4">
              <h2 className="font-display font-semibold text-base text-white">
                Voice &amp; Privacy Controls
              </h2>

              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#94A3B8]">Voice Style</span>
                  <select
                    value={preferences.voice}
                    onChange={(e) =>
                      void onUpdatePreferences({
                        voice: e.target.value as UserPreferences['voice'],
                      })
                    }
                    className="w-full rounded-xl bg-[#030716]/85 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id} className="bg-[#0A1634]">
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-[#94A3B8]">Preferred Language</span>
                  <select
                    value={preferences.language}
                    onChange={(e) =>
                      void onUpdatePreferences({
                        language: e.target.value as UserPreferences['language'],
                      })
                    }
                    className="w-full rounded-xl bg-[#030716]/85 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                  >
                    {LANGUAGE_OPTIONS.map((l) => (
                      <option key={l.id} value={l.id} className="bg-[#0A1634]">
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center justify-between gap-3 pt-2 border-t border-white/10 cursor-pointer">
                  <span className="text-xs text-[#E2E8F0]">Save conversation history</span>
                  <input
                    type="checkbox"
                    checked={preferences.saveHistoryEnabled}
                    onChange={(e) =>
                      void onUpdatePreferences({ saveHistoryEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#38BDF8] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs text-[#E2E8F0]">Enable memory suggestions</span>
                  <input
                    type="checkbox"
                    checked={preferences.memoryEnabled}
                    onChange={(e) =>
                      void onUpdatePreferences({ memoryEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#8B5CF6] cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div className="revi-glass rounded-3xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-white font-display font-semibold text-base">
                <Cloud className="w-4.5 h-4.5 text-[#38BDF8]" />
                <span>Account Cloud Sync</span>
              </div>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                {user
                  ? `Synced securely to ${user.email || 'your account'}. Your history and approved memories stay available across devices.`
                  : 'Currently storing locally on this device. Sign in to sync conversations and approved memories across devices.'}
              </p>
              {user ? (
                <button
                  type="button"
                  onClick={() => void onSignOutCloud()}
                  disabled={authLoading}
                  className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-[#E2E8F0] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-rose-300" />
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onSignInCloud()}
                  disabled={authLoading}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#168BFF] to-[#8B5CF6] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Sign In to Sync
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Reopen Conversation Modal / Replay Drawer */}
      {openThread && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Conversation: ${openThread.title}`}
          className="fixed inset-0 z-50 bg-[#020512]/88 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
        >
          <div className="revi-glass w-full max-w-2xl max-h-[88vh] rounded-3xl overflow-hidden flex flex-col border border-[#38BDF8]/30">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <div className="min-w-0">
                <h2 className="font-display font-bold text-base sm:text-lg text-white truncate">
                  {openThread.title}
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  {categoryMeta(openThread.category).label} · {formatTimestamp(openThread.updatedAtMs)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenThread(null)}
                aria-label="Close conversation"
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#CBD5E1] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto revi-scroll p-4 space-y-3">
              {openThread.turns.map((turn, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className="text-[11px] text-[#94A3B8] mb-1 px-1">
                    {turn.role === 'user' ? 'You' : 'Revi AI'}
                  </div>
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      turn.role === 'user'
                        ? 'bg-[#168BFF]/25 border border-[#38BDF8]/35 text-white'
                        : 'bg-[#060E24]/90 border border-white/10 text-[#F8FAFC]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{turn.text}</p>
                    {turn.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => onSpeakText(turn.text)}
                        className="mt-1.5 inline-flex items-center gap-1 text-xs text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        Play
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => void handleSendFollowUp(e)}
              className="p-3.5 border-t border-white/10 flex items-center gap-2"
            >
              <input
                type="text"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="Continue this conversation..."
                className="flex-1 rounded-2xl bg-[#030716]/85 border border-[#38BDF8]/25 px-4 py-2.5 text-sm text-white placeholder-[#94A3B8]/70 focus:outline-none focus:border-[#38BDF8]"
              />
              <button
                type="submit"
                disabled={!followUp.trim() || isSendingFollowUp}
                aria-label="Send follow-up"
                className="w-11 h-11 rounded-2xl bg-[#168BFF] hover:brightness-110 disabled:opacity-40 flex items-center justify-center text-white shrink-0 cursor-pointer"
              >
                {isSendingFollowUp ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
