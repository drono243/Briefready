import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  PROJECT_CLIENT_MAX_LENGTH,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
  type CreateProjectInput,
  type ProjectRecord,
} from '../types/project.ts';

interface ProjectFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialProject?: ProjectRecord | null;
  onClose: () => void;
  onSubmit: (input: CreateProjectInput) => Promise<void>;
}

export function ProjectFormModal({
  open,
  mode,
  initialProject,
  onClose,
  onSubmit,
}: ProjectFormModalProps) {
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setName(mode === 'edit' && initialProject ? initialProject.name : '');
    setClientName(mode === 'edit' && initialProject?.clientName ? initialProject.clientName : '');
    setDescription(
      mode === 'edit' && initialProject?.description ? initialProject.description : ''
    );
    setError(null);
    setSubmitting(false);
    submitLockRef.current = false;
    const raf = requestAnimationFrame(() => {
      nameInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open, mode, initialProject]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitLockRef.current) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitLockRef.current) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter a project name to continue.');
      nameInputRef.current?.focus();
      return;
    }
    if (trimmedName.length > PROJECT_NAME_MAX_LENGTH) {
      setError(`Project name must be ${PROJECT_NAME_MAX_LENGTH} characters or fewer.`);
      return;
    }

    const trimmedClient = clientName.trim().slice(0, PROJECT_CLIENT_MAX_LENGTH);
    const trimmedDescription = description.trim().slice(0, PROJECT_DESCRIPTION_MAX_LENGTH);

    setError(null);
    setSubmitting(true);
    submitLockRef.current = true;

    try {
      await onSubmit({
        name: trimmedName,
        clientName: trimmedClient || undefined,
        description: trimmedDescription || undefined,
      });
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not save this project. Please try again.'
      );
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
    >
      <div
        aria-hidden="true"
        onClick={() => {
          if (!submitLockRef.current) onClose();
        }}
        className="absolute inset-0 bg-[var(--backdrop)] backdrop-blur-[2px]"
      />
      <div className="relative w-full max-w-[500px] max-h-[90dvh] overflow-y-auto card-surface rounded-[24px] p-5 sm:p-7 shadow-[var(--shadow-popover)] animate-menu-enter">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2
              id="project-modal-title"
              className="type-display text-[24px] leading-[30px] text-ink"
            >
              {mode === 'create' ? 'New project' : 'Edit project'}
            </h2>
            <p className="mt-1 text-[14px] leading-[20px] text-ink-2">
              {mode === 'create'
                ? 'Give this client request its own workspace and review history.'
                : 'Update the project details. Existing reviews stay untouched.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="w-9 h-9 rounded-full border border-line bg-transparent text-ink-2 hover:text-ink hover:bg-surface-raised inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors duration-150 disabled:opacity-50"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label
                htmlFor="project-name-input"
                className="text-[13px] leading-[18px] font-medium text-ink"
              >
                Project name <span className="text-missing">*</span>
              </label>
              <span className="text-[12px] font-medium tabular-nums text-ink-3">
                {name.length}/{PROJECT_NAME_MAX_LENGTH}
              </span>
            </div>
            <input
              ref={nameInputRef}
              id="project-name-input"
              type="text"
              value={name}
              maxLength={PROJECT_NAME_MAX_LENGTH}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. E-commerce Website"
              disabled={submitting}
              required
              className="w-full h-[44px] rounded-[12px] border border-line bg-surface-raised px-3.5 text-[15px] text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none transition-colors duration-150 disabled:opacity-60"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label
                htmlFor="project-client-input"
                className="text-[13px] leading-[18px] font-medium text-ink"
              >
                Client name <span className="text-ink-3 font-normal">(optional)</span>
              </label>
              <span className="text-[12px] font-medium tabular-nums text-ink-3">
                {clientName.length}/{PROJECT_CLIENT_MAX_LENGTH}
              </span>
            </div>
            <input
              id="project-client-input"
              type="text"
              value={clientName}
              maxLength={PROJECT_CLIENT_MAX_LENGTH}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="e.g. Sweet Crumb Bakery"
              disabled={submitting}
              className="w-full h-[44px] rounded-[12px] border border-line bg-surface-raised px-3.5 text-[15px] text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none transition-colors duration-150 disabled:opacity-60"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label
                htmlFor="project-description-input"
                className="text-[13px] leading-[18px] font-medium text-ink"
              >
                Short description <span className="text-ink-3 font-normal">(optional)</span>
              </label>
              <span className="text-[12px] font-medium tabular-nums text-ink-3">
                {description.length}/{PROJECT_DESCRIPTION_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="project-description-input"
              value={description}
              maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Optional context or note to remind you what this project covers."
              disabled={submitting}
              className="w-full rounded-[12px] border border-line bg-surface-raised px-3.5 py-2.5 text-[14px] leading-[21px] text-ink placeholder:text-ink-3 resize-none focus:border-line-strong focus:outline-none transition-colors duration-150 disabled:opacity-60"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[12px] border border-missing-border bg-missing-bg px-3.5 py-2.5 text-[13px] leading-[19px] text-ink"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[42px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium cursor-pointer transition-colors duration-150 hover:bg-surface-raised disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium cursor-pointer transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
            >
              {submitting
                ? mode === 'create'
                  ? 'Creating...'
                  : 'Saving...'
                : mode === 'create'
                  ? 'Create project'
                  : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteProjectModalProps {
  project: ProjectRecord | null;
  deleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteProjectModal({
  project,
  deleting,
  error,
  onCancel,
  onConfirm,
}: DeleteProjectModalProps) {
  useEffect(() => {
    if (!project) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleting) {
        event.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [project, deleting, onCancel]);

  if (!project) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-project-title"
    >
      <div
        aria-hidden="true"
        onClick={() => {
          if (!deleting) onCancel();
        }}
        className="absolute inset-0 bg-[var(--backdrop)] backdrop-blur-[2px]"
      />
      <div className="relative w-full max-w-[440px] max-h-[90dvh] overflow-y-auto card-surface rounded-[24px] p-5 sm:p-7 shadow-[var(--shadow-popover)] animate-menu-enter">
        <div className="flex items-start gap-3.5">
          <span className="w-10 h-10 rounded-[12px] border border-missing-border bg-missing-bg text-missing inline-flex items-center justify-center shrink-0">
            <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id="delete-project-title"
              className="type-display text-[22px] leading-[28px] text-ink"
            >
              Delete project?
            </h2>
            <p className="mt-2 text-[14px] leading-[21px] text-ink-2">
              This will permanently remove{' '}
              <span className="font-medium text-ink">{project.name}</span> and its{' '}
              {project.reviewCount === 1
                ? '1 saved review'
                : `${project.reviewCount} saved reviews`}{' '}
              from this browser. This action cannot be undone.
            </p>
            <p className="mt-2 text-[13px] leading-[19px] text-ink-3">
              Consider saving an Export backup copy first, or archive the project to keep its history.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-[12px] border border-missing-border bg-missing-bg px-3.5 py-2.5 text-[13px] text-ink"
          >
            {error}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium cursor-pointer transition-colors duration-150 hover:bg-surface-raised disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="min-h-[44px] px-5 rounded-full border border-missing-border bg-missing-bg text-missing text-[14px] font-medium cursor-pointer transition-opacity duration-150 hover:opacity-90 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {deleting ? 'Deleting...' : 'Delete project'}
          </button>
        </div>
      </div>
    </div>
  );
}
