import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  ArrowUpRight,
  CalendarPlus,
  Clock,
  Download,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  PROJECT_STATUS_LABELS,
  type CreateProjectInput,
  type ProjectRecord,
} from '../types/project.ts';
import {
  archiveProject,
  createProject,
  deleteProject,
  exportProjectBundle,
  importProjectBundleFromText,
  listProjects,
  restoreProject,
  updateProject,
} from '../lib/projectStore.ts';
import {
  computeDashboardMetrics,
  downloadProjectExport,
  formatProjectDate,
  getProjectStatusTone,
} from '../lib/projectUtils.ts';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { Footer, type FooterNavigateOptions } from '../components/Footer.tsx';
import { StatusChip } from '../components/StatusChip.tsx';
import { DeleteProjectModal, ProjectFormModal } from '../components/ProjectModal.tsx';
import {
  DropdownActionMenu,
  SelectDropdown,
  type ActionMenuItem,
  type SelectOption,
} from '../components/DropdownMenu.tsx';

type ProjectFilterMode = 'active' | 'archived' | 'all';
type ProjectSortMode = 'updated' | 'created';

const SORT_OPTIONS: readonly SelectOption<ProjectSortMode>[] = [
  {
    value: 'updated',
    label: 'Recently updated',
    icon: <Clock size={14} strokeWidth={1.75} className="text-ink-3" />,
  },
  {
    value: 'created',
    label: 'Recently created',
    icon: <CalendarPlus size={14} strokeWidth={1.75} className="text-ink-3" />,
  },
];

interface ProjectsPageProps {
  activeProjectId: string | null;
  onOpenProject: (projectId: string) => void;
  onProjectCreated: (project: ProjectRecord) => void;
  onProjectMutated: (project: ProjectRecord) => void;
  onProjectDeleted: (projectId: string) => void;
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: FooterNavigateOptions
  ) => void;
  onOpenHowItDecides: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export default function Projects({
  activeProjectId,
  onOpenProject,
  onProjectCreated,
  onProjectMutated,
  onProjectDeleted,
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: ProjectsPageProps) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null
  );

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<ProjectFilterMode>('active');
  const [sortMode, setSortMode] = useState<ProjectSortMode>('updated');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editingProject, setEditingProject] = useState<ProjectRecord | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setStorageError(null);
    try {
      const rows = await listProjects();
      setProjects(rows);
    } catch (err) {
      setStorageError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not read saved projects from this browser.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const metrics = useMemo(() => computeDashboardMetrics(projects), [projects]);

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = projects.filter((project) => {
      if (filterMode === 'active' && project.status === 'archived') return false;
      if (filterMode === 'archived' && project.status !== 'archived') return false;
      if (!q) return true;
      const inName = project.name.toLowerCase().includes(q);
      const inClient = project.clientName?.toLowerCase().includes(q) ?? false;
      return inName || inClient;
    });
    return [...matched].sort((a, b) =>
      sortMode === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt
    );
  }, [projects, query, filterMode, sortMode]);

  const showNotice = useCallback((kind: 'success' | 'error', message: string) => {
    setNotice({ kind, message });
  }, []);

  const openCreateModal = () => {
    setOpenMenuId(null);
    setEditingProject(null);
    setFormMode('create');
    setFormOpen(true);
  };

  const openEditModal = (project: ProjectRecord) => {
    setOpenMenuId(null);
    setEditingProject(project);
    setFormMode('edit');
    setFormOpen(true);
  };

  const handleFormSubmit = async (input: CreateProjectInput) => {
    if (formMode === 'create') {
      const created = await createProject(input);
      setProjects((prev) => [created, ...prev]);
      setFormOpen(false);
      onProjectCreated(created);
      return;
    }
    if (!editingProject) return;
    const updated = await updateProject(editingProject.id, input);
    if (!updated) {
      throw new Error('This project could not be found.');
    }
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setFormOpen(false);
    setEditingProject(null);
    onProjectMutated(updated);
    showNotice('success', `Updated "${updated.name}".`);
  };

  const handleArchiveToggle = async (project: ProjectRecord) => {
    setOpenMenuId(null);
    try {
      const updated =
        project.status === 'archived'
          ? await restoreProject(project.id)
          : await archiveProject(project.id);
      if (!updated) return;
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      onProjectMutated(updated);
      showNotice(
        'success',
        updated.status === 'archived'
          ? `Archived "${updated.name}". All review history is preserved.`
          : `Restored "${updated.name}" to active projects.`
      );
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Could not update project status.'
      );
    }
  };

  const handleExport = async (project: ProjectRecord) => {
    setOpenMenuId(null);
    try {
      const bundle = await exportProjectBundle(project.id);
      if (!bundle) {
        showNotice('error', 'Project could not be exported.');
        return;
      }
      downloadProjectExport(bundle);
      showNotice('success', `Exported "${project.name}" (${bundle.reviews.length} review${bundle.reviews.length === 1 ? '' : 's'}).`);
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Could not export this project.'
      );
    }
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const rawText = await file.text();
      const { project, reviewCount } = await importProjectBundleFromText(rawText);
      setProjects((prev) => [project, ...prev]);
      showNotice(
        'success',
        `Imported "${project.name}" with ${reviewCount} review${reviewCount === 1 ? '' : 's'}. No existing projects were overwritten.`
      );
      if (project.status === 'archived') {
        setFilterMode('archived');
      } else {
        setFilterMode('active');
      }
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Could not import that backup file.'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const removedId = deleteTarget.id;
      const removedName = deleteTarget.name;
      await deleteProject(removedId);
      setProjects((prev) => prev.filter((p) => p.id !== removedId));
      onProjectDeleted(removedId);
      setDeleteTarget(null);
      showNotice('success', `Deleted "${removedName}" and its saved review history.`);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Could not delete this project.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 pt-[108px] pb-16 space-y-8">
        {/* Dashboard header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
          <div className="space-y-2 max-w-[620px]">
            <p className="text-[13px] leading-[18px] font-medium text-ink-3">
              Workspace
            </p>
            <h1
              id="projects-heading"
              tabIndex={-1}
              className="type-display text-[34px] leading-[40px] sm:text-[44px] sm:leading-[48px] text-ink outline-none"
            >
              My Projects
            </h1>
            <p className="text-[16px] leading-[24px] text-ink-2">
              Your client projects, organized in one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors duration-150 hover:bg-surface-raised"
            >
              <Upload size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>Import backup</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[44px] px-5 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-opacity duration-150 hover:opacity-90"
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        </header>

        {/* Honest local storage notice */}
        <div className="rounded-[16px] border border-line bg-surface-sunk px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[13px] leading-[19px] text-ink-2">
          <p>
            Projects are saved only in this browser. Open a project menu (&hellip;) and choose <span className="font-medium text-ink">Export backup</span> to save a copy.
          </p>
          <span className="text-[13px] leading-[18px] font-medium text-ink-3 whitespace-nowrap">
            Browser-only &middot; Export anytime
          </span>
        </div>

        {/* Status notice banner */}
        {notice && (
          <div
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`rounded-[16px] border px-4 py-3 flex items-center justify-between gap-3 text-[14px] leading-[20px] ${
              notice.kind === 'error'
                ? 'border-missing-border bg-missing-bg text-ink'
                : 'border-confirmed-border bg-confirmed-bg text-ink'
            }`}
          >
            <span>{notice.message}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-[13px] font-medium text-ink-2 hover:text-ink underline underline-offset-4 cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {storageError && (
          <div
            role="alert"
            className="rounded-[16px] border border-missing-border bg-missing-bg px-4 py-3.5 text-[14px] text-ink"
          >
            {storageError}
          </div>
        )}

        {/* Overview metrics (derived from live stored projects) */}
        <section aria-label="Project overview metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: 'Total projects', value: metrics.total },
            { label: 'In progress', value: metrics.inProgress },
            { label: 'Reviewed', value: metrics.reviewed },
            { label: 'Archived', value: metrics.archived },
          ].map((stat) => (
            <div key={stat.label} className="card-surface rounded-[20px] p-5 space-y-1.5">
              <p className="text-[13px] leading-[18px] text-ink-2">{stat.label}</p>
              <p className="type-display text-[30px] leading-[34px] tabular-nums text-ink">
                {loading ? '—' : stat.value}
              </p>
            </div>
          ))}
        </section>

        {/* Search, filter & sort bar */}
        {projects.length > 0 && (
          <section
            aria-label="Search and filter projects"
            className="flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <div className="relative flex-1 w-full md:w-auto min-w-0 max-w-[420px]">
              <Search
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by project or client name..."
                aria-label="Search projects"
                className="w-full h-[42px] rounded-full border border-line bg-surface-raised pl-10 pr-4 text-[14px] text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none transition-colors duration-150"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div
                role="tablist"
                aria-label="Filter projects by status"
                className="inline-flex items-center p-1 rounded-full border border-line bg-surface-sunk max-w-full overflow-x-auto"
              >
                {(
                  [
                    { id: 'active', label: 'Active' },
                    { id: 'archived', label: 'Archived' },
                    { id: 'all', label: 'All' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filterMode === tab.id}
                    onClick={() => setFilterMode(tab.id)}
                    className={`h-[32px] px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap cursor-pointer transition-[background-color,color,border-color,box-shadow] duration-150 ${
                      filterMode === tab.id
                        ? 'bg-surface-raised text-ink border border-line-strong shadow-[var(--shadow-card)]'
                        : 'text-ink-2 hover:text-ink border border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <SelectDropdown
                id="projects-sort"
                value={sortMode}
                options={SORT_OPTIONS}
                onChange={setSortMode}
                ariaLabel="Sort projects"
                menuLabel="Sort projects"
                leadingIcon={<ArrowUpDown size={14} strokeWidth={1.75} />}
                size="md"
                align="right"
                minMenuWidth={208}
                matchTriggerWidth={true}
              />
            </div>
          </section>
        )}

        {/* Loading skeleton / Empty state / Project cards */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-[192px] rounded-[24px] card-surface animate-skeleton" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <section className="card-surface rounded-[24px] px-6 py-14 sm:py-16 text-center flex flex-col items-center">
            <span className="w-12 h-12 rounded-[14px] border border-line bg-surface-sunk text-ink-2 inline-flex items-center justify-center mb-4">
              <FolderOpen size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h2 className="type-display text-[24px] leading-[30px] text-ink">
              No projects yet
            </h2>
            <p className="mt-2 max-w-[440px] text-[15px] leading-[22px] text-ink-2">
              Your client projects and review histories will appear here, each saved separately in this browser so nothing overwrites older work.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-6 min-h-[44px] px-6 rounded-full bg-primary-fill text-primary-text text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-opacity duration-150 hover:opacity-90"
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Create your first project</span>
            </button>
          </section>
        ) : filteredProjects.length === 0 ? (
          <section className="card-surface rounded-[24px] px-6 py-12 text-center space-y-2">
            <h2 className="text-[17px] font-medium text-ink">No matching projects</h2>
            <p className="text-[14px] text-ink-2">
              Try a different search term or switch between Active and Archived projects.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilterMode('all');
              }}
              className="mt-2 min-h-[38px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium cursor-pointer hover:bg-surface-raised transition-colors duration-150"
            >
              Clear filters
            </button>
          </section>
        ) : (
          <section aria-label="Projects list" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProjects.map((project) => {
              const isCurrent = activeProjectId === project.id;
              const menuOpen = openMenuId === project.id;
              const statusTone = getProjectStatusTone(project.status);

              return (
                <article
                  key={project.id}
                  className={`relative card-surface rounded-[24px] p-5 sm:p-6 flex flex-col justify-between gap-5 transition-colors duration-150 hover:border-line-strong ${
                    isCurrent ? 'border-line-strong' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <button
                          type="button"
                          onClick={() => onOpenProject(project.id)}
                          className="text-left group cursor-pointer max-w-full"
                        >
                          <h2 className="text-[18px] leading-[24px] font-medium text-ink group-hover:underline underline-offset-4 truncate">
                            {project.name}
                          </h2>
                        </button>
                        {project.clientName && (
                          <p className="text-[13px] leading-[18px] text-ink-2 truncate">
                            {project.clientName}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0">
                        <DropdownActionMenu
                          open={menuOpen}
                          onOpenChange={(nextOpen) => setOpenMenuId(nextOpen ? project.id : null)}
                          ariaLabel={`Actions for ${project.name}`}
                          menuLabel={`Actions for ${project.name}`}
                          triggerIcon={<MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />}
                          align="right"
                          minMenuWidth={192}
                          items={
                            [
                              {
                                id: 'open',
                                label: 'Open',
                                icon: <ArrowUpRight size={14} strokeWidth={1.75} />,
                                onSelect: () => onOpenProject(project.id),
                              },
                              {
                                id: 'edit',
                                label: 'Rename / edit',
                                icon: <Pencil size={14} strokeWidth={1.75} />,
                                onSelect: () => openEditModal(project),
                              },
                              {
                                id: 'archive',
                                label: project.status === 'archived' ? 'Restore' : 'Archive',
                                icon:
                                  project.status === 'archived' ? (
                                    <ArchiveRestore size={14} strokeWidth={1.75} />
                                  ) : (
                                    <Archive size={14} strokeWidth={1.75} />
                                  ),
                                onSelect: () => {
                                  void handleArchiveToggle(project);
                                },
                              },
                              {
                                id: 'export',
                                label: 'Export backup',
                                icon: <Download size={14} strokeWidth={1.75} />,
                                onSelect: () => {
                                  void handleExport(project);
                                },
                              },
                              {
                                id: 'delete',
                                label: 'Delete',
                                icon: <Trash2 size={14} strokeWidth={1.75} />,
                                tone: 'danger',
                                dividerBefore: true,
                                onSelect: () => {
                                  setDeleteError(null);
                                  setDeleteTarget(project);
                                },
                              },
                            ] satisfies ActionMenuItem[]
                          }
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {statusTone === 'archived' ? (
                        <>
                          <span className="inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface-raised px-2 text-xs font-medium leading-4 text-ink-3">
                            <Archive size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                            <span>{PROJECT_STATUS_LABELS[project.status]}</span>
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleArchiveToggle(project);
                            }}
                            className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-line-strong bg-surface-raised px-2.5 text-xs font-medium text-ink hover:bg-surface-sunk cursor-pointer transition-colors"
                          >
                            <ArchiveRestore size={12} strokeWidth={1.75} aria-hidden="true" />
                            <span>Restore</span>
                          </button>
                        </>
                      ) : (
                        <StatusChip
                          status={statusTone}
                          label={PROJECT_STATUS_LABELS[project.status]}
                          size="sm"
                        />
                      )}
                      {isCurrent && (
                        <span className="text-[12px] font-medium text-ink-3">
                          Currently open
                        </span>
                      )}
                    </div>

                    {project.description && (
                      <p className="text-[13px] leading-[19px] text-ink-2 line-clamp-2">
                        {project.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-4 border-t border-line space-y-3">
                    <dl className="grid grid-cols-2 gap-2 text-[12px] leading-[16px]">
                      <div>
                        <dt className="text-ink-3">Reviews</dt>
                        <dd className="mt-0.5 tabular-nums font-medium text-ink">
                          {project.reviewCount}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ink-3">Updated</dt>
                        <dd className="mt-0.5 font-medium text-ink">
                          {formatProjectDate(project.updatedAt)}
                        </dd>
                      </div>
                      {project.lastOpenedAt && (
                        <div className="col-span-2 flex items-center justify-between gap-2 text-ink-3">
                          <dt>Last opened</dt>
                          <dd className="tabular-nums">{formatProjectDate(project.lastOpenedAt)}</dd>
                        </div>
                      )}
                    </dl>

                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="w-full min-h-[40px] px-4 rounded-full border border-line-strong bg-transparent text-ink text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-150 hover:bg-surface-raised"
                    >
                      <span>{project.reviewCount > 0 ? 'Open workspace' : 'Paste request'}</span>
                      <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      <Footer
        onNavigate={onNavigate}
        onOpenHowItDecides={onOpenHowItDecides}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />

      <ProjectFormModal
        open={formOpen}
        mode={formMode}
        initialProject={editingProject}
        onClose={() => {
          setFormOpen(false);
          setEditingProject(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <DeleteProjectModal
        project={deleteTarget}
        deleting={deleting}
        error={deleteError}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
