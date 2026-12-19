/**
 * Verification specification for REVI AI Firestore security rules ("Dirty Dozen").
 * Run against Firebase Rules Emulator when @firebase/rules-unit-testing is available.
 */

export interface DirtyDozenScenario {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Cross-User Profile Read',
    collection: 'users/userA',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Spoof',
    collection: 'writing_history/doc1',
    operation: 'create',
    payload: {
      userId: 'userA',
      mode: 'email',
      title: 'Test',
      prompt: 'Write email',
      content: 'Hello',
      storagePath: '',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Create',
    collection: 'conversations/c1',
    operation: 'create',
    payload: {
      userId: 'userB',
      title: 'Spoof',
      promptTranscript: 'Hi',
      responseTranscript: 'Hello',
      language: 'auto',
      voice: 'Zephyr',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Ghost Field Injection',
    collection: 'writing_history/doc1',
    operation: 'create',
    payload: {
      userId: 'userA',
      mode: 'essay',
      title: 'Essay',
      prompt: 'Prompt',
      content: 'Body',
      storagePath: '',
      isAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'ID Poisoning Attack (Oversized ID)',
    collection: `conversations/${'a'.repeat(300)}`,
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Denial-of-Wallet Oversized String',
    collection: 'writing_history/doc2',
    operation: 'create',
    payload: {
      userId: 'userA',
      mode: 'story',
      title: 'Too long',
      prompt: 'Story',
      content: 'x'.repeat(40001),
      storagePath: '',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client Backdated Timestamp Spoof',
    collection: 'search_history/s1',
    operation: 'create',
    payload: {
      userId: 'userA',
      originLabel: 'Home',
      destinationLabel: 'School',
      travelMode: 'DRIVING',
      distanceText: '3 km',
      durationText: '8 mins',
      summary: 'Go straight',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Ownership Hijack Update',
    collection: 'writing_history/doc1',
    operation: 'update',
    payload: { userId: 'userB' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable createdAt Mutation',
    collection: 'conversations/c1',
    operation: 'update',
    payload: { createdAt: '2024-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Invalid Enum Injection',
    collection: 'user_preferences/userA',
    operation: 'create',
    payload: {
      userId: 'userA',
      voice: 'HackerVoice',
      language: 'auto',
      personality: 'balanced',
      storeAudioConsent: false,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unscoped Collection List Scraping',
    collection: 'writing_history',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Type Poisoning on Update',
    collection: 'user_preferences/userA',
    operation: 'update',
    payload: { storeAudioConsent: 'yes' },
    expectedResult: 'PERMISSION_DENIED',
  },
];
