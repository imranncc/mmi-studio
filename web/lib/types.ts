// Shared domain types for the studio web app.
// Shapes mirror the D1 rows, pack-data.json and the flow engine. Fields that
// carry dynamic payloads are deliberately narrow here and widened at the
// boundary that produces them.

export type JobStatus = "queued" | "running" | "done" | "failed";

export interface CoachJob {
  id: string;
  status: JobStatus;
  action: string;
  user_id?: string;
  request?: string;
  result?: string;
  payload?: string;
  lease?: string;
  state_revision?: number;
  created_at: number;
  createdAt?: number;
  updatedAt?: number;
  updated_at?: number;
  message?: string;
  error?: string | null;
  [key: string]: unknown;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: number;
  createdAt?: number;
  updatedAt?: number;
  jobId?: string;
  status?: JobStatus;
  [key: string]: unknown;
}

export type HumanRating = { source?: string; task?: string; communication?: string; evidence?: string; concern?: boolean; dispute?: boolean; whatWorked?: string; contentPriority?: string; explanation?: string; practiceNext?: string; uncertainty?: string; } | null;

export interface AttemptRecord {
  id: string;
  mode?: string;
  duration?: number;
  attempt_no?: number;
  exercise_id?: string;
  mime?: string;
  transcript?: string | null;
  feedback?: string | HumanRating | null;
  human_rating?: string | HumanRating | null;
  notes?: string | null;
  audio_key?: string | null;
  user_id?: string;
  created_at?: number;
  [key: string]: unknown;
}

export interface PublicAttempt extends AttemptRecord {
  feedback?: HumanRating;
  prompt?: string;
  reviewOpen: boolean;
  playbackOpen: boolean;
  human_rating?: HumanRating;
}

export interface Lesson {
  id: string;
  title?: string;
  body?: string;
  [key: string]: unknown;
}

export interface Drill {
  id: string;
  body?: string;
  title?: string;
  check?: unknown;
  [key: string]: unknown;
}

export interface CaseEntry {
  id: string;
  prompt?: string;
  [key: string]: unknown;
}

export interface ProfileEntry {
  id: string;
  kind?: string;
  title?: string;
  tags?: string[];
  [key: string]: unknown;
}

export interface StudioState {
  version: number;
  startedAt: number | null;
  completed: string[];
  reviewed: string[];
  drills: Record<string, { note?: string; at?: number; checked?: boolean; reflection?: string; [key: string]: unknown }>;
  recall: Record<string, unknown>;
  active: ActiveSession | null;
  exitStarted: boolean;
  integrityClosed: boolean;
  losses: Record<string, unknown>;
  reserves: Record<string, unknown>;
  exposed: boolean;
  hiddenProfiles: string[];
  corrections: Record<string, { text?: string; at?: number; source?: string }>;
  pauses: Record<string, { startedAt?: number; endedAt?: number; actualMinutes?: number; [key: string]: unknown }>;
  variations: Variation[];
  focus: string;
  aiConsent: boolean;
  coachEpoch?: number;
  rehearsal: ActiveSession | null;
  rehearsalHistory: unknown[];
  [key: string]: unknown;
}

export interface ActiveSession {
  id?: string;
  index?: number;
  count?: number;
  timingMode?: string;
  answerStartedAt?: number;
  transitionStartedAt?: number;
  transitionSeconds?: number;
  restSeconds?: number;
  breakStartedAt?: number;
  bankId?: string;
  captureVideo?: boolean;
  station?: number;
  stationCount?: number;
  attempt?: number;
  openedAt?: number;
  preparationSeconds?: number;
  recordingId?: string;
  simulationId?: string;
  responseSeconds?: number;
  recorderOwner?: string | null;
  ownedByThisWindow?: boolean;
  [key: string]: unknown;
}

export interface Variation {
  kind: string;
  [key: string]: unknown;
}

export interface HostStatus {
  online: boolean;
  ready: boolean;
  status: string;
  seenAt: number | null;
  provider: string;
  billing: string;
}

export interface BootstrapResponse {
  serverTime: number;
  state: StudioState;
  revision: number;
  next: NextTask;
  attempts: PublicAttempt[];
  profiles: ProfileEntry[];
  lessons: Lesson[];
  memory: unknown;
  schedule: unknown;
  counts: unknown;
  aiReady: boolean;
  host: HostStatus;
  learningOpen: boolean;
  baselineDone: boolean;
  exitResult: unknown;
  version: unknown;
  [key: string]: unknown;
}

export interface NextTask {
  kind: string;
  id: string;
  attempt?: number;
  mandatory?: boolean;
  minutes?: number;
  title?: string;
  lesson?: Lesson;
  drill?: Drill;
  prompt?: string;
  [key: string]: unknown;
}

export interface PackData {
  version?: unknown;
  cases: Record<string, CaseEntry>;
  lessons: Lesson[];
  drills: Drill[];
  profiles: ProfileEntry[];
  documents: Record<string, { body: string; title?: string; [key: string]: unknown }>;
  schedule?: unknown;
  counts?: unknown;
  memory?: unknown;
  [key: string]: unknown;
}

export interface JobRequest {
  action?: string;
  attempt?: string;
  originalTranscript?: string | null;
  transcriptVersions?: Record<string, string>;
  sources?: unknown;
  message?: string;
  [key: string]: unknown;
}

export interface HostStatusRow {
  seen_at?: number;
  status?: string;
}

export interface StudioBody extends Record<string, unknown> {
  action?: string; id?: string; notes?: string; ids?: string[]; settings?: unknown;
  hidden?: boolean; correction?: string; heard?: unknown; task?: unknown;
  communication?: string; source?: string; evidence?: unknown;
  losses?: Record<string, unknown>; confirmAbandoned?: boolean; acknowledgeEarly?: boolean;
  checked?: boolean; endInterruptedPractice?: boolean; attempt?: string;
  originalTranscript?: string; profileId?: string; lessonId?: string; message?: string;
  requestId?: string;
}

export interface Conversation {
  messages: ChatMessage[];
  attempts: PublicAttempt[];
  jobs: CoachJob[];
}

export type ActFn = (body: Record<string, unknown>) => Promise<unknown>;
export type AnyFn = (...args: unknown[]) => void;
export type StudioData = BootstrapResponse;

/** Safe message extraction for catch blocks. */
export function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}