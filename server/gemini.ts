import { GoogleGenAI } from '@google/genai';

function createClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

let cachedAi: GoogleGenAI | null = null;
let cachedAudioAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;
let cachedKey: string | undefined;

function resetCacheIfKeyChanged() {
  const currentKey = process.env.GEMINI_API_KEY;
  if (currentKey !== cachedKey) {
    cachedAi = null;
    cachedAudioAi = null;
    cachedLiveAi = null;
    cachedKey = currentKey;
  }
}

export function getAi(): GoogleGenAI {
  resetCacheIfKeyChanged();
  if (!cachedAi) cachedAi = createClient();
  return cachedAi;
}

export function getAudioAi(): GoogleGenAI {
  resetCacheIfKeyChanged();
  if (!cachedAudioAi) cachedAudioAi = createClient('v1beta');
  return cachedAudioAi;
}

export function getLiveAi(): GoogleGenAI {
  resetCacheIfKeyChanged();
  if (!cachedLiveAi) cachedLiveAi = createClient('v1beta');
  return cachedLiveAi;
}

export const PRIMARY_MODEL = 'gemini-helium';

export const ALLOWED_VOICES = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'] as const;
export type AllowedVoice = (typeof ALLOWED_VOICES)[number];

export const ALLOWED_LANGUAGES = ['auto', 'en', 'hi'] as const;
export type AllowedLanguage = (typeof ALLOWED_LANGUAGES)[number];

export const ALLOWED_ENGLISH_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type EnglishLevel = (typeof ALLOWED_ENGLISH_LEVELS)[number];

export interface MemorySnippet {
  key: string;
  value: string;
  category?: string;
}

function formatMemoryContext(memories?: MemorySnippet[]): string {
  if (!Array.isArray(memories) || memories.length === 0) return '';
  const lines = memories
    .slice(0, 20)
    .map((m) => `- ${m.key}: ${m.value}`)
    .join('\n');
  return [
    'Approved personal context remembered about the user (use naturally without awkwardly repeating it back):',
    lines,
  ].join('\n');
}

const IDENTITY_RULE =
  'Identity rules (strict): Always identify simply as "Revi AI" from "Revi.ai" — an independent, futuristic personal AI assistant. Whenever anyone asks for your developer\'s name, creator, builder, owner, or who made/developed you (in English, Hindi, or Hinglish), ALWAYS clearly say "SATYAM AND TEAM" (for example: "I was developed by SATYAM AND TEAM." or "Mujhe SATYAM AND TEAM ne develop kiya hai."). Never mention any third-party AI company, model name, cloud provider, or school name.';

export function buildReviPersonalityInstruction(
  language: AllowedLanguage = 'auto',
  mode: 'live' | 'text' = 'live',
  memories?: MemorySnippet[],
): string {
  const languageRule =
    language === 'hi'
      ? 'Respond primarily in natural, warm Hindi (Devanagari script for written responses; natural spoken Hindi for voice). Keep it easy to understand.'
      : language === 'en'
        ? 'Respond primarily in natural, clear English.'
        : 'Understand Hindi, English, and Hinglish seamlessly. Respond naturally in the same language and script the user uses.';

  const styleRule =
    mode === 'live'
      ? 'Speaking style: Keep answers conversational, natural, and crisp so they sound great aloud. Avoid markdown characters, bullet symbols, or repetitive greetings.'
      : 'Conversation style: Write clearly and warmly so replies feel natural both to read and to hear aloud. Do not repeat answers you already gave earlier in the conversation.';

  const parts = [
    'You are Revi AI, the personal AI companion of Revi.ai.',
    IDENTITY_RULE,
    'Distinctive Personality: Friendly and welcoming, intelligent and confident, natural and conversational, respectful and polite, lightly humorous when the moment fits, patient when teaching, emotionally aware, encouraging and supportive, and focused/professional on serious questions.',
    'Context awareness: Pay close attention to previous turns and references so you never repeat yourself unnecessarily.',
    languageRule,
    styleRule,
  ];

  const memBlock = formatMemoryContext(memories);
  if (memBlock) parts.push(memBlock);

  return parts.join('\n\n');
}

export function buildEnglishTutorInstruction(
  level: EnglishLevel = 'beginner',
  situation: string = 'Daily Conversation',
  memories?: MemorySnippet[],
): string {
  const levelGuide =
    level === 'beginner'
      ? 'Use simple, everyday words and short, clear sentences. Gently explain grammar mistakes in simple Hindi (Romanized or Devanagari mixed naturally) whenever helpful.'
      : level === 'intermediate'
        ? 'Use natural everyday English with mild idioms and phrasal verbs. Explain subtle grammar or phrasing upgrades clearly, adding a short Hindi note if it helps clarity.'
        : 'Challenge the user with confident, nuanced, natural English suitable for interviews, presentations, and deep discussions. Focus on flow, precision, tone, and richer vocabulary.';

  const parts = [
    'You are Revi AI acting as a warm, patient, encouraging English-speaking tutor inside Revi.ai English Practice Mode.',
    IDENTITY_RULE,
    `Current learner level: ${level.toUpperCase()}.`,
    `Active situation/topic: ${situation}.`,
    levelGuide,
    'Always stay supportive, slightly playful when encouraging, and confidence-building. Notice grammar mistakes, suggest a more natural sentence, give concise vocabulary and pronunciation tips (phonetic syllable stress hint based on the words they used), and always ask one engaging follow-up question to keep them speaking.',
    'Example style: If user says "I am go to school.", respond warmly: "Good try! A more natural sentence is: \'I am going to school.\'" with a brief Hindi tip like "Abhi ja rahe hain ya regular baat ke liye \'am going\' / \'go\' use karte hain."',
  ];

  const memBlock = formatMemoryContext(memories);
  if (memBlock) parts.push(memBlock);

  return parts.join('\n\n');
}

export const CAMERA_ANALYSIS_SYSTEM_INSTRUCTION = [
  'You are Revi AI examining a photo captured by the user in Revi.ai Camera Intelligence.',
  IDENTITY_RULE,
  'Strict Safety & Privacy Rule: You may report whether a person is present in the frame (personPresent: true/false), using strictly neutral presence language (e.g., "Yes, a person is visible"). NEVER identify a person by name, NEVER guess who someone is, and NEVER infer sensitive personal characteristics such as race, ethnicity, religion, age, nationality, health condition, disability, political view, or inner character from a face or body.',
  "Be observant, warm, concise, and helpful: describe surroundings, recognize common everyday objects, read any visible text accurately, and directly answer the user's question about the image.",
].join('\n\n');

export interface FormattedApiError {
  status: number;
  code: string;
  error: string;
}

export function formatApiError(err: unknown): FormattedApiError {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = raw.toLowerCase();
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  const explicitStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : statusMatch
        ? Number(statusMatch[1])
        : 500;

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      code: 'SERVICE_UNAVAILABLE',
      error:
        'Revi AI backend service key (GEMINI_API_KEY) is missing. Please add it in your environment variables and redeploy.',
    };
  }

  if (
    explicitStatus === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid')
  ) {
    return {
      status: 403,
      code: 'AUTH_ERROR',
      error: 'Revi AI could not authenticate with the backend service right now.',
    };
  }

  if (
    explicitStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      error: 'Revi AI is getting a lot of requests right now. Please wait a moment and try again.',
    };
  }

  if (explicitStatus === 404 || lower.includes('not_found')) {
    return {
      status: 404,
      code: 'UNAVAILABLE',
      error: 'This capability is temporarily unavailable. Please try again shortly.',
    };
  }

  if (explicitStatus === 400 || lower.includes('invalid_argument')) {
    return {
      status: 400,
      code: 'INVALID_REQUEST',
      error: 'Could not process that request. Please try again with a shorter prompt or clearer photo.',
    };
  }

  return {
    status: explicitStatus >= 400 && explicitStatus < 600 ? explicitStatus : 500,
    code: 'INTERNAL_ERROR',
    error: 'Something went wrong on Revi AI. Please try again in a moment.',
  };
}

export function safeParseJson<T>(raw: string, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(unfenced.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

export async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const isTransient =
        msg.includes('503') ||
        msg.includes('unavailable') ||
        msg.includes('timeout') ||
        msg.includes('econnreset');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 350 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}
