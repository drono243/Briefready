import type {
  CreateProjectInput,
  ProjectExportBundle,
  ProjectRecord,
  ProjectReviewRecord,
  ProjectReviewSummary,
  ProjectStatus,
  UpdateProjectInput,
} from '../types/project.ts';
import {
  PROJECT_EXPORT_MAX_BYTES,
  PROJECT_EXPORT_SCHEMA_VERSION,
} from '../types/project.ts';
import { emptyReviewScope } from './scopeBuilder.ts';
import { getReplySources } from './followup.ts';
import { migrateReviewForSources } from './workspaceDraft.ts';
import type { BriefOverrides } from './briefBuilder.ts';
import type { AskQuestionState } from './askBuilder.ts';
import type { PersistedRailTab } from './workspaceDraft.ts';
import type {
  LastScopeCheckState,
  PendingFollowupState,
  ReviewResult,
} from '../types/review.ts';
import { MAX_DRAFT_BYTES, sanitizePlainText } from './limits.ts';
import {
  generateStableId,
  sanitizeClientName,
  sanitizeProjectDescription,
  sanitizeProjectName,
} from './projectUtils.ts';

const DB_NAME = 'briefready_projects_db';
const DB_VERSION = 1;
const PROJECTS_STORE = 'projects';
const REVIEWS_STORE = 'reviews';
const META_STORE = 'meta';

const META_ACTIVE_PROJECT_KEY = 'active_project_id';
const META_LEGACY_MIGRATED_KEY = 'legacy_draft_migrated_v1';
const LEGACY_WORKSPACE_DRAFT_KEY = 'briefready_workspace_draft_v1';
const LEGACY_MIGRATION_LOCAL_FLAG = 'briefready_legacy_migrated_flag_v1';

export class ProjectStorageError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'ProjectStorageError';
    this.code = code;
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function getUtf8ByteLength(value: string): number {
  try {
    return new TextEncoder().encode(value).byteLength;
  } catch {
    return value.length * 2;
  }
}

function openProjectDb(): Promise<IDBDatabase> {
  if (!isIndexedDbSupported()) {
    return Promise.reject(
      new ProjectStorageError(
        'Browser storage (IndexedDB) is unavailable in this browsing context.',
        'IDB_UNAVAILABLE'
      )
    );
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch {
      dbPromise = null;
      reject(
        new ProjectStorageError(
          'Could not open local project storage in this browser.',
          'IDB_OPEN_FAILED'
        )
      );
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        const projects = db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
        projects.createIndex('updatedAt', 'updatedAt', { unique: false });
        projects.createIndex('createdAt', 'createdAt', { unique: false });
        projects.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains(REVIEWS_STORE)) {
        const reviews = db.createObjectStore(REVIEWS_STORE, { keyPath: 'id' });
        reviews.createIndex('projectId', 'projectId', { unique: false });
        reviews.createIndex('projectVersion', ['projectId', 'reviewVersion'], {
          unique: true,
        });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(
        new ProjectStorageError(
          'Local project storage could not be initialized. Check browser storage permissions.',
          'IDB_INIT_ERROR'
        )
      );
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(
        new ProjectStorageError(
          'Local project storage is temporarily busy in another tab. Close other tabs and retry.',
          'IDB_BLOCKED'
        )
      );
    };
  });

  return dbPromise;
}

function toStorageError(err: DOMException | null, fallbackMessage: string, fallbackCode: string): ProjectStorageError {
  if (err?.name === 'QuotaExceededError') {
    return new ProjectStorageError(
      'Browser storage is full. Export older projects as JSON backups and delete ones you no longer need.',
      'IDB_QUOTA_EXCEEDED'
    );
  }
  return new ProjectStorageError(err?.message || fallbackMessage, fallbackCode);
}

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(toStorageError(req.error, 'Local storage operation failed.', 'IDB_REQ_ERROR'));
  });
}

function waitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(toStorageError(tx.error, 'Local storage transaction failed.', 'IDB_TX_ERROR'));
    tx.onabort = () =>
      reject(toStorageError(tx.error, 'Local storage transaction was aborted.', 'IDB_TX_ABORTED'));
  });
}

function toReviewSummary(record: ProjectReviewRecord): ProjectReviewSummary {
  const firstLine = record.originalRequest
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  const preview = (firstLine ?? record.originalRequest).trim().slice(0, 120);
  return {
    id: record.id,
    projectId: record.projectId,
    reviewVersion: record.reviewVersion,
    label: record.label,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    requestPreview: preview,
    replyCount: getReplySources(record.review).length,
    scopeVersionCount: record.review.scope?.versions?.length ?? 0,
    isPartial: Boolean(record.review.partial),
  };
}

async function getMeta<T = unknown>(key: string): Promise<T | null> {
  const db = await openProjectDb();
  const tx = db.transaction(META_STORE, 'readonly');
  const row = (await idbRequest(tx.objectStore(META_STORE).get(key))) as
    | { key: string; value: T }
    | undefined;
  return row ? row.value : null;
}

async function setMeta<T = unknown>(key: string, value: T): Promise<void> {
  const db = await openProjectDb();
  const tx = db.transaction(META_STORE, 'readwrite');
  tx.objectStore(META_STORE).put({ key, value });
  await waitTransaction(tx);
}

export async function getActiveProjectId(): Promise<string | null> {
  try {
    const val = await getMeta<string>(META_ACTIVE_PROJECT_KEY);
    return typeof val === 'string' && val.length > 0 ? val : null;
  } catch {
    return null;
  }
}

export async function setActiveProjectId(projectId: string | null): Promise<void> {
  try {
    await setMeta(META_ACTIVE_PROJECT_KEY, projectId);
  } catch {
    // Non-fatal: active pointer will simply reset on reload.
  }
}

/**
 * Lists lightweight project records for the dashboard without reading full
 * review payloads.
 */
export async function listProjects(): Promise<ProjectRecord[]> {
  const db = await openProjectDb();
  const tx = db.transaction(PROJECTS_STORE, 'readonly');
  const rows = (await idbRequest(tx.objectStore(PROJECTS_STORE).getAll())) as ProjectRecord[];
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(projectId: string): Promise<ProjectRecord | null> {
  const db = await openProjectDb();
  const tx = db.transaction(PROJECTS_STORE, 'readonly');
  const row = (await idbRequest(tx.objectStore(PROJECTS_STORE).get(projectId))) as
    | ProjectRecord
    | undefined;
  return row ?? null;
}

export async function createProject(input: CreateProjectInput): Promise<ProjectRecord> {
  const name = sanitizeProjectName(input.name);
  if (!name) {
    throw new ProjectStorageError('Project name is required.', 'VALIDATION_ERROR');
  }
  const clientName = input.clientName ? sanitizeClientName(input.clientName) : undefined;
  const description = input.description
    ? sanitizeProjectDescription(input.description)
    : undefined;
  const now = Date.now();
  const project: ProjectRecord = {
    id: generateStableId('proj'),
    name,
    ...(clientName ? { clientName } : {}),
    ...(description ? { description } : {}),
    status: 'in_progress',
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    currentReviewId: null,
    reviewCount: 0,
  };

  const db = await openProjectDb();
  const tx = db.transaction(PROJECTS_STORE, 'readwrite');
  tx.objectStore(PROJECTS_STORE).add(project);
  await waitTransaction(tx);
  return project;
}

export async function updateProject(
  projectId: string,
  patch: UpdateProjectInput
): Promise<ProjectRecord | null> {
  const db = await openProjectDb();
  const tx = db.transaction(PROJECTS_STORE, 'readwrite');
  const store = tx.objectStore(PROJECTS_STORE);
  const existing = (await idbRequest(store.get(projectId))) as ProjectRecord | undefined;
  if (!existing) {
    await waitTransaction(tx);
    return null;
  }

  const nextName = patch.name !== undefined ? sanitizeProjectName(patch.name) : existing.name;
  if (!nextName) {
    throw new ProjectStorageError('Project name cannot be empty.', 'VALIDATION_ERROR');
  }

  const next: ProjectRecord = {
    ...existing,
    name: nextName,
    updatedAt: Date.now(),
  };

  if (patch.clientName !== undefined) {
    const cleaned = sanitizeClientName(patch.clientName);
    if (cleaned) next.clientName = cleaned;
    else delete next.clientName;
  }
  if (patch.description !== undefined) {
    const cleaned = sanitizeProjectDescription(patch.description);
    if (cleaned) next.description = cleaned;
    else delete next.description;
  }
  if (patch.status !== undefined) {
    if (patch.status === 'archived' && existing.status !== 'archived') {
      next.statusBeforeArchive = existing.status;
    } else if (patch.status !== 'archived') {
      delete next.statusBeforeArchive;
    }
    next.status = patch.status;
  }
  if (patch.draftInputText !== undefined) {
    const cleaned = sanitizePlainText(patch.draftInputText);
    if (cleaned) next.draftInputText = cleaned;
    else delete next.draftInputText;
  }

  store.put(next);
  await waitTransaction(tx);
  return next;
}

export async function touchProjectOpened(projectId: string): Promise<ProjectRecord | null> {
  const db = await openProjectDb();
  const tx = db.transaction(PROJECTS_STORE, 'readwrite');
  const store = tx.objectStore(PROJECTS_STORE);
  const existing = (await idbRequest(store.get(projectId))) as ProjectRecord | undefined;
  if (!existing) {
    await waitTransaction(tx);
    return null;
  }
  const next: ProjectRecord = {
    ...existing,
    lastOpenedAt: Date.now(),
  };
  store.put(next);
  await waitTransaction(tx);
  return next;
}

export async function archiveProject(projectId: string): Promise<ProjectRecord | null> {
  return updateProject(projectId, { status: 'archived' });
}

export async function restoreProject(projectId: string): Promise<ProjectRecord | null> {
  const existing = await getProject(projectId);
  if (!existing) return null;
  const restoredStatus: Exclude<ProjectStatus, 'archived'> =
    existing.statusBeforeArchive ?? (existing.reviewCount > 0 ? 'reviewed' : 'in_progress');
  return updateProject(projectId, { status: restoredStatus });
}

/**
 * Deletes a single project and every review belonging to it in one atomic
 * transaction. Never touches other projects or reviews.
 */
export async function deleteProject(projectId: string): Promise<void> {
  const db = await openProjectDb();
  const tx = db.transaction([PROJECTS_STORE, REVIEWS_STORE, META_STORE], 'readwrite');
  const reviewStore = tx.objectStore(REVIEWS_STORE);
  const reviewIndex = reviewStore.index('projectId');
  const keys = await idbRequest(reviewIndex.getAllKeys(projectId));
  for (const key of keys) {
    reviewStore.delete(key);
  }
  tx.objectStore(PROJECTS_STORE).delete(projectId);

  const metaStore = tx.objectStore(META_STORE);
  const activeRow = (await idbRequest(metaStore.get(META_ACTIVE_PROJECT_KEY))) as
    | { key: string; value: string | null }
    | undefined;
  if (activeRow?.value === projectId) {
    metaStore.put({ key: META_ACTIVE_PROJECT_KEY, value: null });
  }
  await waitTransaction(tx);
}

/**
 * Returns lightweight review summaries for one project, newest version first.
 */
export async function listReviewSummaries(projectId: string): Promise<ProjectReviewSummary[]> {
  const db = await openProjectDb();
  const tx = db.transaction(REVIEWS_STORE, 'readonly');
  const index = tx.objectStore(REVIEWS_STORE).index('projectId');
  const rows = (await idbRequest(index.getAll(projectId))) as ProjectReviewRecord[];
  return rows
    .sort((a, b) => b.reviewVersion - a.reviewVersion)
    .map(toReviewSummary);
}

export async function getReview(reviewId: string): Promise<ProjectReviewRecord | null> {
  const db = await openProjectDb();
  const tx = db.transaction(REVIEWS_STORE, 'readonly');
  const row = (await idbRequest(tx.objectStore(REVIEWS_STORE).get(reviewId))) as
    | ProjectReviewRecord
    | undefined;
  return row ?? null;
}

export interface CreateReviewPayload {
  label?: string;
  review: ReviewResult;
  briefTitle: string;
  briefOverrides: BriefOverrides;
  checklist: ProjectReviewRecord['checklist'];
  askQuestions: AskQuestionState[];
  railTab: PersistedRailTab;
  pendingFollowup: PendingFollowupState | null;
  lastScopeCheck: LastScopeCheckState | null;
}

/**
 * Appends a brand-new versioned review inside a project without overwriting
 * any existing review. Updates `currentReviewId`, `reviewCount`, and clears
 * any unsubmitted `draftInputText` on that project atomically.
 */
export async function createReviewForProject(
  projectId: string,
  payload: CreateReviewPayload
): Promise<{ project: ProjectRecord; review: ProjectReviewRecord }> {
  const db = await openProjectDb();
  const tx = db.transaction([PROJECTS_STORE, REVIEWS_STORE], 'readwrite');
  const projectStore = tx.objectStore(PROJECTS_STORE);
  const reviewStore = tx.objectStore(REVIEWS_STORE);

  const project = (await idbRequest(projectStore.get(projectId))) as ProjectRecord | undefined;
  if (!project) {
    throw new ProjectStorageError('Project could not be found.', 'PROJECT_NOT_FOUND');
  }

  const existingReviews = (await idbRequest(
    reviewStore.index('projectId').getAll(projectId)
  )) as ProjectReviewRecord[];
  const maxVersion = existingReviews.reduce(
    (max, item) => (item.reviewVersion > max ? item.reviewVersion : max),
    0
  );
  const now = Date.now();
  const normalizedReview = migrateReviewForSources(payload.review, now);

  const reviewRecord: ProjectReviewRecord = {
    id: generateStableId('rev'),
    projectId,
    reviewVersion: maxVersion + 1,
    ...(payload.label ? { label: sanitizePlainText(payload.label).trim().slice(0, 120) } : {}),
    originalRequest: normalizedReview.requestText,
    createdAt: now,
    updatedAt: now,
    review: normalizedReview,
    briefTitle: payload.briefTitle,
    briefOverrides: payload.briefOverrides,
    checklist: payload.checklist,
    askQuestions: payload.askQuestions,
    railTab: payload.railTab,
    pendingFollowup: payload.pendingFollowup,
    lastScopeCheck: payload.lastScopeCheck,
  };

  const nextStatus: ProjectStatus =
    project.status === 'archived'
      ? 'archived'
      : project.status === 'completed'
        ? 'completed'
        : 'reviewed';

  const updatedProject: ProjectRecord = {
    ...project,
    status: nextStatus,
    currentReviewId: reviewRecord.id,
    reviewCount: existingReviews.length + 1,
    updatedAt: now,
    lastOpenedAt: now,
  };
  delete updatedProject.draftInputText;

  reviewStore.add(reviewRecord);
  projectStore.put(updatedProject);
  await waitTransaction(tx);

  return { project: updatedProject, review: reviewRecord };
}

export interface UpdateReviewPatch {
  review: ReviewResult;
  briefTitle: string;
  briefOverrides: BriefOverrides;
  checklist: ProjectReviewRecord['checklist'];
  askQuestions: AskQuestionState[];
  railTab: PersistedRailTab;
  pendingFollowup: PendingFollowupState | null;
  lastScopeCheck: LastScopeCheckState | null;
}

/**
 * Updates an existing review strictly scoped to its owning `projectId`.
 * Refuses to write if the stored review does not belong to `expectedProjectId`.
 */
export async function updateReview(
  expectedProjectId: string,
  reviewId: string,
  patch: UpdateReviewPatch
): Promise<ProjectReviewRecord | null> {
  const db = await openProjectDb();
  const tx = db.transaction([PROJECTS_STORE, REVIEWS_STORE], 'readwrite');
  const projectStore = tx.objectStore(PROJECTS_STORE);
  const reviewStore = tx.objectStore(REVIEWS_STORE);

  const existing = (await idbRequest(reviewStore.get(reviewId))) as
    | ProjectReviewRecord
    | undefined;
  if (!existing || existing.projectId !== expectedProjectId) {
    await waitTransaction(tx);
    return null;
  }

  const now = Date.now();
  const normalizedReview = migrateReviewForSources(patch.review, existing.createdAt);
  const updatedReview: ProjectReviewRecord = {
    ...existing,
    updatedAt: now,
    review: normalizedReview,
    briefTitle: patch.briefTitle,
    briefOverrides: patch.briefOverrides,
    checklist: patch.checklist,
    askQuestions: patch.askQuestions,
    railTab: patch.railTab,
    pendingFollowup: patch.pendingFollowup,
    lastScopeCheck: patch.lastScopeCheck,
  };
  reviewStore.put(updatedReview);

  const project = (await idbRequest(projectStore.get(expectedProjectId))) as
    | ProjectRecord
    | undefined;
  if (project) {
    projectStore.put({ ...project, updatedAt: now });
  }

  await waitTransaction(tx);
  return updatedReview;
}

export async function exportProjectBundle(
  projectId: string
): Promise<ProjectExportBundle | null> {
  const db = await openProjectDb();
  const tx = db.transaction([PROJECTS_STORE, REVIEWS_STORE], 'readonly');
  const project = (await idbRequest(tx.objectStore(PROJECTS_STORE).get(projectId))) as
    | ProjectRecord
    | undefined;
  if (!project) return null;
  const reviews = (await idbRequest(
    tx.objectStore(REVIEWS_STORE).index('projectId').getAll(projectId)
  )) as ProjectReviewRecord[];
  reviews.sort((a, b) => a.reviewVersion - b.reviewVersion);

  return {
    schemaVersion: PROJECT_EXPORT_SCHEMA_VERSION,
    app: 'BriefReady',
    exportedAt: Date.now(),
    project,
    reviews,
  };
}

/**
 * Validates and imports a JSON export bundle with brand-new project and review
 * IDs so importing can NEVER overwrite an existing project.
 */
export async function importProjectBundleFromText(
  rawText: string
): Promise<{ project: ProjectRecord; reviewCount: number }> {
  if (getUtf8ByteLength(rawText) > PROJECT_EXPORT_MAX_BYTES) {
    throw new ProjectStorageError(
      'Backup file is too large (maximum 10 MB).',
      'IMPORT_TOO_LARGE'
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new ProjectStorageError(
      'This file is not valid JSON. Choose a backup file exported from BriefReady.',
      'IMPORT_INVALID_JSON'
    );
  }

  const { ProjectExportBundleSchema } = await import('./projectSchemas.ts');
  const validation = ProjectExportBundleSchema.safeParse(parsedJson);
  if (!validation.success) {
    throw new ProjectStorageError(
      'This file does not match the BriefReady project backup format (schema v1).',
      'IMPORT_INVALID_SCHEMA'
    );
  }

  const bundle = validation.data;
  const now = Date.now();
  const newProjectId = generateStableId('proj');
  const reviewIdMap = new Map<string, string>();

  const sortedReviews = [...bundle.reviews].sort(
    (a, b) => a.reviewVersion - b.reviewVersion
  );

  const newReviews: ProjectReviewRecord[] = sortedReviews.map((rev, idx) => {
    const newId = generateStableId('rev');
    reviewIdMap.set(rev.id, newId);
    const migrated = migrateReviewForSources(
      {
        requestText: rev.review.requestText,
        items: rev.review.items,
        questions: rev.review.questions,
        partial: rev.review.partial,
        partialReason: rev.review.partialReason,
        sources: rev.review.sources,
        conflicts: rev.review.conflicts ?? [],
        scope: rev.review.scope ?? emptyReviewScope(),
      },
      rev.createdAt
    );
    return {
      id: newId,
      projectId: newProjectId,
      reviewVersion: idx + 1,
      ...(rev.label ? { label: sanitizePlainText(rev.label).trim().slice(0, 120) } : {}),
      originalRequest: migrated.requestText,
      createdAt: rev.createdAt,
      updatedAt: rev.updatedAt,
      review: migrated,
      briefTitle: rev.briefTitle,
      briefOverrides: rev.briefOverrides as BriefOverrides,
      checklist: rev.checklist,
      askQuestions: rev.askQuestions,
      railTab: rev.railTab,
      pendingFollowup: rev.pendingFollowup,
      lastScopeCheck: rev.lastScopeCheck,
    };
  });

  const mappedCurrentId = bundle.project.currentReviewId
    ? reviewIdMap.get(bundle.project.currentReviewId) ?? null
    : null;
  const currentReviewId =
    mappedCurrentId ?? (newReviews.length > 0 ? newReviews[newReviews.length - 1].id : null);

  const importedName = sanitizeProjectName(bundle.project.name) || 'Imported Project';
  const importedProject: ProjectRecord = {
    id: newProjectId,
    name: importedName,
    ...(bundle.project.clientName
      ? { clientName: sanitizeClientName(bundle.project.clientName) }
      : {}),
    ...(bundle.project.description
      ? { description: sanitizeProjectDescription(bundle.project.description) }
      : {}),
    status:
      bundle.project.status === 'archived'
        ? 'archived'
        : newReviews.length > 0
          ? bundle.project.status === 'completed'
            ? 'completed'
            : 'reviewed'
          : 'in_progress',
    ...(bundle.project.status === 'archived' && bundle.project.statusBeforeArchive
      ? { statusBeforeArchive: bundle.project.statusBeforeArchive }
      : {}),
    createdAt: bundle.project.createdAt,
    updatedAt: now,
    lastOpenedAt: now,
    currentReviewId,
    reviewCount: newReviews.length,
    ...(bundle.project.draftInputText
      ? { draftInputText: sanitizePlainText(bundle.project.draftInputText) }
      : {}),
  };

  const db = await openProjectDb();
  const tx = db.transaction([PROJECTS_STORE, REVIEWS_STORE], 'readwrite');
  tx.objectStore(PROJECTS_STORE).add(importedProject);
  const reviewStore = tx.objectStore(REVIEWS_STORE);
  for (const rev of newReviews) {
    reviewStore.add(rev);
  }
  await waitTransaction(tx);

  return { project: importedProject, reviewCount: newReviews.length };
}

/**
 * One-time, non-destructive migration of the legacy single-workspace
 * localStorage draft (`briefready_workspace_draft_v1`) into an IndexedDB
 * project called "Imported Project".
 *
 * Guarantees:
 * - Never creates empty imported projects.
 * - Never overwrites existing projects.
 * - Never deletes the original localStorage draft (keeps it as a recovery backup).
 * - Only marks migration complete after verifying the persisted IndexedDB readback.
 */
export async function migrateLegacyWorkspaceDraftOnce(): Promise<{
  migrated: boolean;
  project: ProjectRecord | null;
  skippedReason?: string;
}> {
  if (typeof window === 'undefined') {
    return { migrated: false, project: null, skippedReason: 'no-window' };
  }

  try {
    const alreadyMigratedMeta = await getMeta<{ at: number; projectId: string | null }>(
      META_LEGACY_MIGRATED_KEY
    );
    if (alreadyMigratedMeta) {
      return { migrated: false, project: null, skippedReason: 'already-migrated' };
    }
    try {
      if (localStorage.getItem(LEGACY_MIGRATION_LOCAL_FLAG)) {
        return { migrated: false, project: null, skippedReason: 'already-migrated-flag' };
      }
    } catch {
      // Ignore localStorage read errors.
    }

    let raw: string | null = null;
    try {
      raw = localStorage.getItem(LEGACY_WORKSPACE_DRAFT_KEY);
    } catch {
      return { migrated: false, project: null, skippedReason: 'storage-unreadable' };
    }

    if (!raw) {
      return { migrated: false, project: null, skippedReason: 'no-legacy-draft' };
    }

    if (getUtf8ByteLength(raw) > MAX_DRAFT_BYTES) {
      return { migrated: false, project: null, skippedReason: 'legacy-draft-oversize' };
    }

    const parsedJson: unknown = JSON.parse(raw);
    const { WorkspaceDraftSchema } = await import('./schemas.ts');
    const result = WorkspaceDraftSchema.safeParse(parsedJson);
    if (!result.success) {
      return { migrated: false, project: null, skippedReason: 'legacy-draft-invalid' };
    }

    const data = result.data;
    const hasMeaningfulContent =
      data.review.requestText.trim().length > 0 || data.review.items.length > 0;
    if (!hasMeaningfulContent) {
      return { migrated: false, project: null, skippedReason: 'legacy-draft-empty' };
    }

    const migratedReview = migrateReviewForSources(
      {
        requestText: data.review.requestText,
        items: data.review.items,
        questions: data.review.questions,
        partial: data.review.partial,
        partialReason: data.review.partialReason,
        sources: data.review.sources,
        conflicts: data.review.conflicts ?? [],
        scope: data.review.scope ?? emptyReviewScope(),
      },
      data.savedAt
    );

    const now = Date.now();
    const projectId = generateStableId('proj');
    const reviewId = generateStableId('rev');

    const projectRecord: ProjectRecord = {
      id: projectId,
      name: 'Imported Project',
      description: 'Migrated automatically from your previous browser draft.',
      status: 'reviewed',
      createdAt: data.savedAt,
      updatedAt: data.savedAt,
      lastOpenedAt: now,
      currentReviewId: reviewId,
      reviewCount: 1,
    };

    const reviewRecord: ProjectReviewRecord = {
      id: reviewId,
      projectId,
      reviewVersion: 1,
      label: 'Imported review',
      originalRequest: migratedReview.requestText,
      createdAt: data.savedAt,
      updatedAt: data.savedAt,
      review: migratedReview,
      briefTitle: data.briefTitle,
      briefOverrides: data.briefOverrides as BriefOverrides,
      checklist: data.checklist,
      askQuestions: data.askQuestions ?? [],
      railTab: data.railTab,
      pendingFollowup: data.pendingFollowup ?? null,
      lastScopeCheck: data.lastScopeCheck ?? null,
    };

    const db = await openProjectDb();
    const tx = db.transaction([PROJECTS_STORE, REVIEWS_STORE], 'readwrite');
    tx.objectStore(PROJECTS_STORE).add(projectRecord);
    tx.objectStore(REVIEWS_STORE).add(reviewRecord);
    await waitTransaction(tx);

    // Verify persistence before marking migration complete.
    const verifiedProject = await getProject(projectId);
    const verifiedReview = await getReview(reviewId);
    if (!verifiedProject || !verifiedReview) {
      throw new ProjectStorageError(
        'Could not verify migrated project persistence.',
        'MIGRATION_VERIFY_FAILED'
      );
    }

    await setMeta(META_LEGACY_MIGRATED_KEY, { at: now, projectId });
    await setActiveProjectId(projectId);
    try {
      localStorage.setItem(LEGACY_MIGRATION_LOCAL_FLAG, String(now));
    } catch {
      // Non-fatal: IndexedDB meta marker already prevents re-migration.
    }

    return { migrated: true, project: verifiedProject };
  } catch {
    // Graceful failure: never delete legacy localStorage draft on error.
    return { migrated: false, project: null, skippedReason: 'migration-failed' };
  }
}

export const PROJECT_STORAGE_INFO = {
  dbName: DB_NAME,
  dbVersion: DB_VERSION,
  projectsStore: PROJECTS_STORE,
  reviewsStore: REVIEWS_STORE,
  metaStore: META_STORE,
  legacyDraftKey: LEGACY_WORKSPACE_DRAFT_KEY,
} as const;
