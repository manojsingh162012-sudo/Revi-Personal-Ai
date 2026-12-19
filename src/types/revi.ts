export type AppDestination = 'home' | 'history' | 'english';

export type AssistantState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type VoiceOption = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export type LanguageOption = 'auto' | 'en' | 'hi';

export type EnglishLevel = 'beginner' | 'intermediate' | 'advanced';

export type ConversationCategory = 'voice' | 'camera' | 'english_practice';

export type MemoryCategory = 'preference' | 'goal' | 'context' | 'learning';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
  timestampMs: number;
}

export interface ConversationThread {
  id: string;
  userId: string;
  title: string;
  category: ConversationCategory;
  language: LanguageOption;
  summary: string;
  turns: ConversationTurn[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MemoryItem {
  id: string;
  userId: string;
  key: string;
  value: string;
  category: MemoryCategory;
  approved: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MemorySuggestion {
  key: string;
  value: string;
  category: MemoryCategory;
}

export interface UserPreferences {
  voice: VoiceOption;
  language: LanguageOption;
  memoryEnabled: boolean;
  saveHistoryEnabled: boolean;
  englishLevel: EnglishLevel;
  updatedAtMs: number;
}

export interface CameraAnalysisResult {
  summary: string;
  personPresent: boolean;
  objects: string[];
  visibleText: string;
  answer: string;
}

export interface VocabularyItem {
  word: string;
  hindiMeaning: string;
  example: string;
}

export interface EnglishTutorFeedback {
  reply: string;
  hasMistake: boolean;
  correction: string;
  naturalSentence: string;
  hindiExplanation: string;
  vocabulary: VocabularyItem[];
  pronunciationTip: string;
  encouragement: string;
  suggestedReplies: string[];
}

export interface EnglishPracticeTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestampMs: number;
  feedback?: EnglishTutorFeedback;
}

export const VOICE_OPTIONS: Array<{ id: VoiceOption; label: string }> = [
  { id: 'Zephyr', label: 'Zephyr' },
  { id: 'Kore', label: 'Kore' },
  { id: 'Puck', label: 'Puck' },
  { id: 'Charon', label: 'Charon' },
  { id: 'Fenrir', label: 'Fenrir' },
];

export const LANGUAGE_OPTIONS: Array<{ id: LanguageOption; label: string }> = [
  { id: 'auto', label: 'Hindi + English' },
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिन्दी (Hindi)' },
];

export const ENGLISH_SITUATIONS: Array<{ id: string; title: string; subtitle: string }> = [
  { id: 'Daily Conversation', title: 'Daily Conversation', subtitle: 'Natural everyday small talk' },
  { id: 'School & College', title: 'School & College', subtitle: 'Class, teachers, and presentations' },
  { id: 'Job Interview', title: 'Job Interview', subtitle: 'Confident self-introductions' },
  { id: 'Ordering at a Cafe', title: 'At a Cafe', subtitle: 'Ordering food politely' },
  { id: 'Travel & Directions', title: 'Travel & Directions', subtitle: 'Airports, hotels, and maps' },
  { id: 'Shopping', title: 'Shopping', subtitle: 'Asking prices and sizes' },
  { id: 'Making Friends', title: 'Making Friends', subtitle: 'Hobbies, movies, and plans' },
  { id: 'Phone Calls', title: 'Phone Calls', subtitle: 'Clear polite calls & messages' },
];

export const HERO_ROBOT_ASSET =
  '/assets/aistudio/file_000000008ea88211a3b2899b1c3dc118_091ab5e8.png';
