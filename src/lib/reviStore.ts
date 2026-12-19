import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import type {
  ConversationCategory,
  ConversationThread,
  ConversationTurn,
  LanguageOption,
  MemoryCategory,
  MemoryItem,
  UserPreferences,
} from '../types/revi.ts';

const GUEST_STORAGE_KEY = 'revi_ai_personal_state_v2';

interface GuestState {
  preferences: UserPreferences;
  conversations: ConversationThread[];
  memories: MemoryItem[];
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  voice: 'Zephyr',
  language: 'auto',
  memoryEnabled: true,
  saveHistoryEnabled: true,
  englishLevel: 'beginner',
  updatedAtMs: Date.now(),
};

function clamp(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function validDocId(id?: string): string {
  const candidate = (id || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return candidate || `id-${Date.now()}`;
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function sanitizeTurns(turns: ConversationTurn[]): ConversationTurn[] {
  return turns.slice(-40).map((t) => ({
    role: t.role === 'user' ? 'user' : 'assistant',
    text: String(t.text || '').slice(0, 4000),
    timestampMs: Number.isFinite(t.timestampMs) ? t.timestampMs : Date.now(),
  }));
}

export function loadGuestState(): GuestState {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) {
      return {
        preferences: { ...DEFAULT_PREFERENCES },
        conversations: [],
        memories: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<GuestState>;
    return {
      preferences: { ...DEFAULT_PREFERENCES, ...(parsed.preferences || {}) },
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
    };
  } catch {
    return {
      preferences: { ...DEFAULT_PREFERENCES },
      conversations: [],
      memories: [],
    };
  }
}

export function saveGuestState(next: GuestState): void {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const docRef = doc(db, 'users', user.uid);
  const payload = {
    displayName: clamp(user.displayName || 'Friend', 120),
    email: clamp(user.email || '', 254),
    photoURL: clamp(user.photoURL || '', 1024),
  };

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      await setDoc(docRef, {
        uid: user.uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadUserPreferences(uid: string): Promise<UserPreferences> {
  const path = `user_preferences/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'user_preferences', uid));
    if (!snap.exists()) return { ...DEFAULT_PREFERENCES };
    const data = snap.data();
    return {
      voice: data.voice || 'Zephyr',
      language: data.language || 'auto',
      memoryEnabled: typeof data.memoryEnabled === 'boolean' ? data.memoryEnabled : true,
      saveHistoryEnabled:
        typeof data.saveHistoryEnabled === 'boolean' ? data.saveHistoryEnabled : true,
      englishLevel: data.englishLevel || 'beginner',
      updatedAtMs: timestampToMs(data.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserPreferences(uid: string, prefs: UserPreferences): Promise<void> {
  const path = `user_preferences/${uid}`;
  const docRef = doc(db, 'user_preferences', uid);
  const fields = {
    voice: prefs.voice,
    language: prefs.language,
    memoryEnabled: Boolean(prefs.memoryEnabled),
    saveHistoryEnabled: Boolean(prefs.saveHistoryEnabled),
    englishLevel: prefs.englishLevel,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      await setDoc(docRef, {
        userId: uid,
        ...fields,
      });
    } else {
      await updateDoc(docRef, fields);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserData(uid: string): Promise<{
  conversations: ConversationThread[];
  memories: MemoryItem[];
}> {
  const [convSnap, memSnap] = await Promise.all([
    getDocs(query(collection(db, 'revi_conversations'), where('userId', '==', uid), limit(60))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, 'revi_conversations'),
    ),
    getDocs(query(collection(db, 'revi_memories'), where('userId', '==', uid), limit(50))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, 'revi_memories'),
    ),
  ]);

  const conversations: ConversationThread[] = convSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: data.userId,
        title: data.title || 'Conversation',
        category: (data.category || 'voice') as ConversationCategory,
        language: (data.language || 'auto') as LanguageOption,
        summary: data.summary || '',
        turns: Array.isArray(data.turns) ? (data.turns as ConversationTurn[]) : [],
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      };
    })
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  const memories: MemoryItem[] = memSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: data.userId,
        key: data.key || '',
        value: data.value || '',
        category: (data.category || 'context') as MemoryCategory,
        approved: Boolean(data.approved),
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      };
    })
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  return { conversations, memories };
}

export async function createConversationThreadDoc(
  uid: string,
  entry: {
    title: string;
    category: ConversationCategory;
    language: LanguageOption;
    summary: string;
    turns: ConversationTurn[];
  },
): Promise<ConversationThread> {
  const id = validDocId();
  const path = `revi_conversations/${id}`;
  const title = clamp(entry.title || 'Conversation', 160) || 'Conversation';
  const summary = clamp(entry.summary || '', 400);
  const turns = sanitizeTurns(entry.turns);

  try {
    await setDoc(doc(db, 'revi_conversations', id), {
      userId: uid,
      title,
      category: entry.category,
      language: entry.language,
      summary,
      turns,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id,
      userId: uid,
      title,
      category: entry.category,
      language: entry.language,
      summary,
      turns,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateConversationThreadDoc(
  threadId: string,
  patch: {
    title: string;
    summary: string;
    turns: ConversationTurn[];
    language: LanguageOption;
  },
): Promise<void> {
  const path = `revi_conversations/${threadId}`;
  try {
    await updateDoc(doc(db, 'revi_conversations', threadId), {
      title: clamp(patch.title || 'Conversation', 160) || 'Conversation',
      summary: clamp(patch.summary || '', 400),
      turns: sanitizeTurns(patch.turns),
      language: patch.language,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteConversationThreadDoc(threadId: string): Promise<void> {
  const path = `revi_conversations/${threadId}`;
  try {
    await deleteDoc(doc(db, 'revi_conversations', threadId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createMemoryItemDoc(
  uid: string,
  entry: { key: string; value: string; category: MemoryCategory; approved?: boolean },
): Promise<MemoryItem> {
  const id = validDocId();
  const path = `revi_memories/${id}`;
  const key = clamp(entry.key, 64) || 'Preference';
  const value = clamp(entry.value, 320);
  const approved = entry.approved ?? true;

  try {
    await setDoc(doc(db, 'revi_memories', id), {
      userId: uid,
      key,
      value,
      category: entry.category,
      approved,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = Date.now();
    return {
      id,
      userId: uid,
      key,
      value,
      category: entry.category,
      approved,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMemoryItemDoc(
  memoryId: string,
  patch: { key: string; value: string; category: MemoryCategory; approved: boolean },
): Promise<void> {
  const path = `revi_memories/${memoryId}`;
  try {
    await updateDoc(doc(db, 'revi_memories', memoryId), {
      key: clamp(patch.key, 64) || 'Preference',
      value: clamp(patch.value, 320),
      category: patch.category,
      approved: Boolean(patch.approved),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMemoryItemDoc(memoryId: string): Promise<void> {
  const path = `revi_memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'revi_memories', memoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
