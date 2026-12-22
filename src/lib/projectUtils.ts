import type {
  ProjectDashboardMetrics,
  ProjectExportBundle,
  ProjectRecord,
  ProjectStatus,
} from '../types/project.ts';
import {
  PROJECT_CLIENT_MAX_LENGTH,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
} from '../types/project.ts';
import { sanitizePlainText, sanitizeSingleLine } from './limits.ts';

export function generateStableId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}-${crypto.randomUUID()}`;
    }
  } catch {
    // Fall back to timestamp + random token.
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function sanitizeProjectName(raw: string): string {
  return sanitizeSingleLine(raw, PROJECT_NAME_MAX_LENGTH);
}

export function sanitizeClientName(raw: string): string | undefined {
  const cleaned = sanitizeSingleLine(raw, PROJECT_CLIENT_MAX_LENGTH);
  return cleaned || undefined;
}

export function sanitizeProjectDescription(raw: string): string | undefined {
  const cleaned = sanitizePlainText(raw).trim().slice(0, PROJECT_DESCRIPTION_MAX_LENGTH);
  return cleaned || undefined;
}

export function deriveProjectNameFromRequest(requestText: string): string {
  const firstLine = requestText
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return 'Untitled Project';
  const cleaned = sanitizeSingleLine(firstLine, 60);
  if (!cleaned) return 'Untitled Project';
  if (firstLine.trim().length > 60) {
    const cut = cleaned.lastIndexOf(' ');
    return `${(cut > 20 ? cleaned.slice(0, cut) : cleaned).trim()}...`;
  }
  return cleaned;
}

export function computeDashboardMetrics(projects: ProjectRecord[]): ProjectDashboardMetrics {
  let inProgress = 0;
  let reviewed = 0;
  let archived = 0;
  for (const project of projects) {
    if (project.status === 'archived') {
      archived += 1;
    } else if (project.status === 'reviewed' || project.status === 'completed') {
      reviewed += 1;
    } else {
      inProgress += 1;
    }
  }
  return {
    total: projects.length,
    inProgress,
    reviewed,
    archived,
  };
}

export function formatProjectDate(timestamp: number | null | undefined): string {
  if (!timestamp || !Number.isFinite(timestamp) || timestamp <= 0) return 'Never';
  const now = Date.now();
  const diffMs = now - timestamp;
  if (diffMs >= 0 && diffMs < 60_000) return 'Just now';
  if (diffMs >= 0 && diffMs < 3_600_000) {
    const mins = Math.max(1, Math.floor(diffMs / 60_000));
    return `${mins}m ago`;
  }
  if (diffMs >= 0 && diffMs < 86_400_000) {
    const hours = Math.floor(diffMs / 3_600_000);
    return `${hours}h ago`;
  }
  try {
    const sameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear();
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleDateString();
  }
}

export function getProjectStatusTone(
  status: ProjectStatus
): 'confirmed' | 'unclear' | 'archived' {
  if (status === 'completed') return 'confirmed';
  if (status === 'reviewed') return 'confirmed';
  if (status === 'in_progress') return 'unclear';
  return 'archived';
}

export function buildExportFileName(projectName: string): string {
  const slug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const datePart = new Date().toISOString().slice(0, 10);
  return `briefready-${slug || 'project'}-${datePart}.json`;
}

export function downloadProjectExport(bundle: ProjectExportBundle): void {
  const json = JSON.stringify(bundle, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildExportFileName(bundle.project.name);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
