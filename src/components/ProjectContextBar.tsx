import { memo, useMemo } from 'react';
import {
  Archive,
  ArrowLeft,
  Download,
  History,
  Lock,
  Pencil,
  Plus,
} from 'lucide-react';
import {
  PROJECT_STATUS_LABELS,
  type ProjectRecord,
  type ProjectReviewSummary,
  type ProjectStatus,
} from '../types/project.ts';
import { formatProjectDate, getProjectStatusTone } from '../lib/projectUtils.ts';
import { StatusChip, StatusIcon } from './StatusChip.tsx';
import { SelectDropdown, type SelectOption } from './DropdownMenu.tsx';

type EditableProjectStatus = Exclude<ProjectStatus, 'archived'>;

const PROJECT_STATUS_OPTIONS: readonly SelectOption<EditableProjectStatus>[] = [
  {
    value: 'in_progress',
    label: 'In progress',
    icon: <StatusIcon status="unclear" size={14} />,
  },
  {
    value: 'reviewed',
    label: 'Reviewed',
    icon: <StatusIcon status="confirmed" size={14} />,
  },
  {
    value: 'completed',
    label: 'Completed',
    icon: <StatusIcon status="confirmed" size={14} />,
  },
];

interface ProjectContextBarProps {
  project: ProjectRecord;
  reviewSummaries: ProjectReviewSummary[];
  activeReviewId: string | null;
  viewingReadOnlyReview: boolean;
  creatingNewReview?: boolean;
  onBackToProjects: () => void;
  onRenameProject: () => void;
  onChangeStatus?: (status: ProjectStatus) => void;
  onSelectReview?: (reviewId: string) => void;
  onStartNewReview?: () => void;
  onCancelNewReview?: () => void;
  onExportProject?: () => void;
}

export const ProjectContextBar = memo(function ProjectContextBar({
  project,
  reviewSummaries,
  activeReviewId,
  viewingReadOnlyReview,
  creatingNewReview = false,
  onBackToProjects,
  onRenameProject,
  onChangeStatus,
  onSelectReview,
  onStartNewReview,
  onCancelNewReview,
  onExportProject,
}: ProjectContextBarProps) {
  const statusTone = getProjectStatusTone(project.status);
  const latestSummary = reviewSummaries[0] ?? null;

  const reviewOptions = useMemo<SelectOption<string>[]>(
    () =>
      reviewSummaries.map((summary, idx) => ({
        value: summary.id,
        label: `Review #${summary.reviewVersion}`,
        badge: idx === 0 ? 'Latest' : 'Read-only',
        description: summary.createdAt ? formatProjectDate(summary.createdAt) : undefined,
      })),
    [reviewSummaries]
  );

  return (
    <div className="space-y-3">
      <div className="card-surface rounded-[20px] px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
          <button
            type="button"
            onClick={onBackToProjects}
            className="min-h-[44px] px-3.5 rounded-full border border-line bg-surface-raised text-[13px] font-medium text-ink-2 hover:text-ink hover:border-line-strong inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>My Projects</span>
          </button>

          <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto max-w-full">
            <span className="text-[15px] leading-[20px] font-medium text-ink truncate min-w-0 max-w-full sm:max-w-[360px]">
              {project.name}
            </span>
            <button
              type="button"
              onClick={onRenameProject}
              aria-label={`Edit details for ${project.name}`}
              title="Edit project details"
              className="w-11 h-11 -my-2 rounded-full border border-transparent text-ink-3 hover:text-ink hover:bg-surface-sunk inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <Pencil size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {project.clientName && (
            <span className="inline-flex items-center gap-2 text-[13px] leading-[18px] text-ink-3 truncate max-w-full sm:max-w-[200px]">
              <span aria-hidden="true" className="hidden sm:inline text-ink-3">&middot;</span>
              <span className="truncate">{project.clientName}</span>
            </span>
          )}

          {onChangeStatus && project.status !== 'archived' ? (
            <SelectDropdown
              id={`project-status-${project.id}`}
              value={project.status}
              options={PROJECT_STATUS_OPTIONS}
              onChange={(nextStatus) => onChangeStatus(nextStatus)}
              ariaLabel="Project status"
              menuLabel="Project status"
              size="xs"
              align="left"
              minMenuWidth={184}
              matchTriggerWidth={false}
              renderValue={(option) => (
                <span className="inline-flex items-center gap-1.5 text-ink-2">
                  {option.icon}
                  <span className="text-ink">{option.label}</span>
                </span>
              )}
            />
          ) : statusTone === 'archived' ? (
            <span className="inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface-raised px-2 text-xs font-medium leading-4 text-ink-3">
              <Archive size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
              <span>{PROJECT_STATUS_LABELS[project.status]}</span>
            </span>
          ) : (
            <StatusChip
              status={statusTone}
              label={PROJECT_STATUS_LABELS[project.status]}
              size="sm"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {!creatingNewReview && reviewSummaries.length > 0 && onSelectReview && (
            <SelectDropdown
              id="review-version-select"
              value={activeReviewId ?? latestSummary?.id ?? ''}
              options={reviewOptions}
              onChange={onSelectReview}
              ariaLabel="Review version history"
              menuLabel="Review history"
              leadingIcon={<History size={14} strokeWidth={1.75} />}
              size="sm"
              align="right"
              minMenuWidth={248}
              maxMenuWidth={320}
              matchTriggerWidth={false}
              renderValue={(option) => (
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{option.label}</span>
                  {option.badge && (
                    <span className="hidden sm:inline text-[12px] font-normal text-ink-3">
                      {option.badge}
                    </span>
                  )}
                </span>
              )}
            />
          )}

          {creatingNewReview && onCancelNewReview ? (
            <button
              type="button"
              onClick={onCancelNewReview}
              className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Back to Review #{latestSummary?.reviewVersion ?? project.reviewCount}
            </button>
          ) : (
            onStartNewReview &&
            !viewingReadOnlyReview && (
              <button
                type="button"
                onClick={onStartNewReview}
                className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>New review</span>
              </button>
            )
          )}

          {onExportProject && (
            <button
              type="button"
              onClick={onExportProject}
              title="Export project backup"
              aria-label="Export backup"
              className="min-h-[44px] min-w-[44px] px-3.5 rounded-full border border-line bg-transparent text-ink-2 hover:text-ink hover:border-line-strong text-[13px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <Download size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Export backup</span>
            </button>
          )}
        </div>
      </div>

      {viewingReadOnlyReview && latestSummary && onSelectReview && (
        <div
          role="status"
          className="rounded-[16px] border border-unclear-border bg-unclear-bg px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Lock size={15} strokeWidth={1.75} aria-hidden="true" className="text-unclear mt-0.5 shrink-0" />
            <p className="text-[13px] leading-[19px] text-ink">
              Viewing an older review snapshot (read-only). Changes are locked so history stays intact.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectReview(latestSummary.id)}
            className="min-h-[44px] px-4 rounded-full border border-line-strong bg-surface-raised text-ink text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Return to Review #{latestSummary.reviewVersion}
          </button>
        </div>
      )}

      {creatingNewReview && (
        <div
          role="status"
          className="rounded-[16px] border border-line-strong bg-surface-sunk px-4 py-3 text-[13px] leading-[19px] text-ink-2"
        >
          Adding <span className="font-medium text-ink">Review #{(latestSummary?.reviewVersion ?? project.reviewCount) + 1}</span> to{' '}
          <span className="font-medium text-ink">{project.name}</span>. Previous reviews will remain saved in history.
        </div>
      )}
    </div>
  );
});
