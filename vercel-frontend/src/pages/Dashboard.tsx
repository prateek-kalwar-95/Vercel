import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, FolderGit2, Plus, RefreshCw, SearchX, Unlink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppNavigation } from '../context/NavigationContext';
import { Deployment, DeploymentStatus, useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { API_BASE, getDeploymentUrl } from '../lib/config';
import { getAuthHeaders } from '../lib/supabase';
import {
  deleteDeploymentRemote,
  getProjectGroupKey,
  promoteDeployment,
  triggerRedeploy,
} from '../lib/deploymentApi';
import { Button } from '../components/ui/Button';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { SearchInput } from '../components/SearchInput';
import { FilterDropdown, FilterOption } from '../components/FilterDropdown';
import { DeploymentTable } from '../components/DeploymentTable';
import { DeploymentTableSkeleton } from '../components/SkeletonLoader';
import { EmptyState } from '../components/EmptyState';
import { ImportRepositoryModal } from '../components/ImportRepositoryModal';
import { AssignDomainModal } from '../components/AssignDomainModal';

type StatusFilter = 'ALL' | 'LIVE' | 'IN_PROGRESS' | 'QUEUED' | 'FAILED';
type SortOrder = 'NEWEST' | 'OLDEST';

const STATUS_OPTIONS: FilterOption<StatusFilter>[] = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'LIVE', label: 'Live' },
  { value: 'IN_PROGRESS', label: 'Building' },
  { value: 'QUEUED', label: 'Queued' },
  { value: 'FAILED', label: 'Failed' },
];

const SORT_OPTIONS: FilterOption<SortOrder>[] = [
  { value: 'NEWEST', label: 'Newest first' },
  { value: 'OLDEST', label: 'Oldest first' },
];

const IN_PROGRESS_STATUSES: DeploymentStatus[] = [
  'CLONING',
  'UPLOADING',
  'BUILDING',
  'DEPLOYING',
];

export function Dashboard({ initialImportOpen = false }: { initialImportOpen?: boolean }) {
  const deployments = useStore((state) => state.deployments);
  const activeByAlias = useStore((state) => state.activeByAlias);
  const hasHydrated = useStore((state) => state.hasHydrated);
  const addDeployment = useStore((state) => state.addDeployment);
  const setAliasActive = useStore((state) => state.setAliasActive);
  const deleteDeployments = useStore((state) => state.deleteDeployments);
  const showToast = useToast((state) => state.showToast);

  const navigate = useNavigate();
  const { goToDashboard } = useAppNavigation();
  const { user, githubConnected, githubUsername, openAuthModal, connectGitHub, disconnectGitHub } =
    useAuth();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortOrder, setSortOrder] = useState<SortOrder>('NEWEST');
  const [importOpen, setImportOpen] = useState(initialImportOpen);
  const [deleteTarget, setDeleteTarget] = useState<Deployment | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [assignDomainTarget, setAssignDomainTarget] = useState<Deployment | null>(null);
  const [redeployingId, setRedeployingId] = useState<string | null>(null);
  const [updatingAliasId, setUpdatingAliasId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    setImportOpen(initialImportOpen);
  }, [initialImportOpen]);

  const syncActiveDeployments = useCallback(async () => {
    const active = useStore
      .getState()
      .deployments.filter((d) => d.status !== 'LIVE' && d.status !== 'FAILED');

    if (active.length === 0) {
      setSyncError(null);
      return;
    }

    setIsSyncing(true);
    try {
      const authHeaders = await getAuthHeaders();
      for (const d of active) {
        const res = await fetch(`${API_BASE}/status?id=${encodeURIComponent(d.id)}`, {
          headers: authHeaders,
        });
        if (!res.ok) {
          throw new Error(`Status check failed (${res.status})`);
        }
        const data = await res.json();
        const aliasKey = data.aliasId || d.aliasId || d.id;

        if (data.status === 'live') {
          const liveUrl = data.url || getDeploymentUrl(aliasKey);
          useStore.getState().updateDeploymentStatus(
            d.id,
            'LIVE',
            `[System] Deployment completed successfully.`,
            liveUrl,
            {
              aliasId: aliasKey,
              snapshotUrl: data.snapshotUrl || getDeploymentUrl(d.id),
              duration: typeof data.duration === 'number' ? data.duration : undefined,
            }
          );
          useStore
            .getState()
            .setAliasActive(aliasKey, data.activeDeploymentId || d.id);
        } else if (data.status === 'failed') {
          useStore.getState().updateDeploymentStatus(
            d.id,
            'FAILED',
            data.error ? `[Error] ${data.error}` : `[Error] Deployment failed.`
          );
        } else if (data.status === 'building') {
          useStore.getState().updateDeploymentStatus(d.id, 'BUILDING');
        } else if (data.status === 'deploying') {
          useStore.getState().updateDeploymentStatus(d.id, 'DEPLOYING');
        } else if (data.status === 'queued') {
          useStore.getState().updateDeploymentStatus(d.id, 'QUEUED');
        } else if (data.status === 'uploading') {
          useStore.getState().updateDeploymentStatus(d.id, 'UPLOADING');
        }
      }
      setSyncError(null);
    } catch (err: any) {
      setSyncError(err.message || 'Unable to reach deployment API for status updates.');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    const hasActive = deployments.some(
      (d) => d.status !== 'LIVE' && d.status !== 'FAILED'
    );
    if (!hasActive) {
      setSyncError(null);
      return;
    }

    void syncActiveDeployments();
    const interval = setInterval(() => {
      void syncActiveDeployments();
    }, 3000);

    return () => clearInterval(interval);
  }, [deployments, syncActiveDeployments]);

  const filteredDeployments = useMemo(() => {
    const query = search.trim().toLowerCase();

      const filtered = deployments.filter((d) => {
      if (d.expiresAt && new Date(d.expiresAt).getTime() <= Date.now()) {
        return false;
      }

      const matchesQuery =
        !query ||
        d.repoName.toLowerCase().includes(query) ||
        d.id.toLowerCase().includes(query) ||
        (d.aliasId && d.aliasId.toLowerCase().includes(query)) ||
        (d.url && d.url.toLowerCase().includes(query));

      if (!matchesQuery) return false;

      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'LIVE') return d.status === 'LIVE';
      if (statusFilter === 'FAILED') return d.status === 'FAILED';
      if (statusFilter === 'QUEUED') return d.status === 'QUEUED';
      if (statusFilter === 'IN_PROGRESS') return IN_PROGRESS_STATUSES.includes(d.status);
      return true;
    });

    return [...filtered].sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      return sortOrder === 'NEWEST' ? timeB - timeA : timeA - timeB;
    });
  }, [deployments, search, statusFilter, sortOrder]);

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Copied URL to clipboard', 'success');
    } catch {
      showToast('Failed to copy URL', 'error');
    }
  };

  const handleRedeploy = async (deployment: Deployment) => {
    setRedeployingId(deployment.id);
    try {
      const result = await triggerRedeploy(deployment);
      addDeployment({
        id: result.id,
        userId: user?.id || null,
        userEmail: user?.email || null,
        repoUrl: deployment.repoUrl,
        repoName: deployment.repoName,
        rootDir: deployment.rootDir,
        branch: deployment.branch,
        aliasId: result.aliasId,
        redeployOf: result.redeployOf,
        expiresAt: result.expiresAt || null,
        status: 'CLONING',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Redeployment initiated — ID: ${result.id} (alias: ${result.aliasId})`,
          `[System] Connecting to live log stream...`,
        ],
      });

      showToast(`Redeployment ${result.id} started`, 'success');
      navigate(`/deployments/${result.id}`);
    } catch (err: any) {
      showToast(err.message || 'Failed to redeploy', 'error');
    } finally {
      setRedeployingId(null);
    }
  };

  const handlePromoteOrRollback = async (
    deployment: Deployment,
    mode: 'rollback' | 'promote',
    targetAliasId?: string
  ) => {
    if (!user) {
      showToast('Sign in to unlock Instant Rollback and Promote', 'info');
      openAuthModal('signin');
      return;
    }
    setUpdatingAliasId(deployment.id);
    try {
      const aliasKey = targetAliasId || deployment.aliasId || deployment.id;
      const result = await promoteDeployment(deployment.id, aliasKey);
      setAliasActive(result.aliasId, result.activeDeploymentId);
      useStore.getState().updateDeploymentMeta(deployment.id, {
        aliasId: result.aliasId,
        url: result.url,
      });
      showToast(
        mode === 'rollback'
          ? `Rolled back ${result.aliasId} to ${deployment.id}`
          : `Promoted ${deployment.id} to Production`,
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Failed to switch active deployment', 'error');
    } finally {
      setUpdatingAliasId(null);
    }
  };

  const deleteProjectBuilds = useMemo(() => {
    if (!deleteTarget) return [];
    const targetKey = getProjectGroupKey(deleteTarget);
    return deployments.filter((d) => getProjectGroupKey(d) === targetKey);
  }, [deleteTarget, deployments]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      const relatedIds = deleteProjectBuilds.map((b) => b.id);
      const result = await deleteDeploymentRemote(deleteTarget.id, {
        scope: 'project',
        relatedIds,
      });
      const removedIds =
        result.deletedIds && result.deletedIds.length > 0
          ? result.deletedIds
          : relatedIds.length > 0
          ? relatedIds
          : [deleteTarget.id];
      deleteDeployments(removedIds);
      showToast(
        `Deleted ${deleteTarget.repoName} (${removedIds.length} build${removedIds.length === 1 ? '' : 's'}, ${result.deletedObjects} R2 files removed)`,
        'info'
      );
      setDeleteTarget(null);
    } catch (err: any) {
      showToast(err.message || 'Failed to delete deployment', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCloseImportModal = () => {
    setImportOpen(false);
    if (initialImportOpen) {
      goToDashboard();
    }
  };

  const hasFilters = Boolean(search.trim()) || statusFilter !== 'ALL';

  const handleNewDeploymentClick = () => {
    if (user) {
      navigate('/new');
    } else {
      setImportOpen(true);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="min-w-0">
          <div className="flex items-baseline gap-3">
            <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em] text-[#FAFAFA] leading-tight">
              Deployments
            </h1>
            <span
              aria-label={`${deployments.length} total deployments`}
              className="text-[18px] sm:text-[20px] font-normal text-[#85858D] tabular-nums"
            >
              {deployments.length}
            </span>
          </div>
          {user?.email && (
            <p className="text-[12px] text-[#85858D] font-mono mt-0.5 truncate">
              {user.email}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {user && githubConnected && (
            <div className="inline-flex items-center rounded-[8px] border border-[#292929] bg-[#111111] overflow-hidden">
              <button
                type="button"
                onClick={() => navigate('/new')}
                title="Import from your GitHub repositories"
                className="inline-flex items-center gap-2 h-9 px-3 text-[13px] font-medium text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors"
              >
                <span className="h-2 w-2 rounded-full bg-[#4ADE80]" />
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                  />
                </svg>
                <span className="hidden sm:inline">@{githubUsername || 'github'}</span>
              </button>
              <button
                type="button"
                onClick={() => void disconnectGitHub()}
                title="Disconnect GitHub"
                aria-label="Disconnect GitHub"
                className="h-9 px-2 border-l border-[#292929] text-[#85858D] hover:text-[#F87171] hover:bg-[#1C1C1C] transition-colors"
              >
                <Unlink className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {user && !githubConnected && (
            <Button
              variant="outline"
              size="md"
              onClick={() => void connectGitHub()}
              className="gap-2 shrink-0"
              title="Connect GitHub to deploy public and private repositories"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                />
              </svg>
              <span className="hidden sm:inline">Connect GitHub</span>
              <span className="sm:hidden">GitHub</span>
            </Button>
          )}

          <Button
            variant="primary"
            size="md"
            onClick={handleNewDeploymentClick}
            className="gap-1.5 shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New deployment</span>
          </Button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search by project or ID..."
          className="flex-1"
        />

        <div className="grid grid-cols-2 sm:flex items-center gap-3 shrink-0">
          <FilterDropdown
            value={statusFilter}
            options={STATUS_OPTIONS}
            onChange={setStatusFilter}
            ariaLabel="Filter deployments by status"
            className="w-full sm:w-[148px] min-w-0"
          />
          <FilterDropdown
            value={sortOrder}
            options={SORT_OPTIONS}
            onChange={setSortOrder}
            ariaLabel="Sort deployments"
            className="w-full sm:w-[148px] min-w-0"
          />
        </div>
      </div>

      {/* Real API Sync Error Banner */}
      {syncError && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 px-4 py-3 text-[13px] text-[#F87171]"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{syncError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void syncActiveDeployments()}
            isLoading={isSyncing}
            className="gap-1.5 shrink-0 border-[#F87171]/30 text-[#FAFAFA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Listing / Skeleton / Empty States */}
      {!hasHydrated ? (
        <DeploymentTableSkeleton rows={4} />
      ) : deployments.length === 0 ? (
        <EmptyState
          icon={<FolderGit2 className="h-5 w-5" />}
          title="No deployments yet"
          description="Import a GitHub repository to build and deploy your first static project."
          actionLabel="New deployment"
          onAction={handleNewDeploymentClick}
        />
      ) : filteredDeployments.length === 0 ? (
        <EmptyState
          icon={<SearchX className="h-5 w-5" />}
          title="No matching deployments"
          description={
            hasFilters
              ? 'No deployments match your current search or status filter.'
              : 'No deployments found.'
          }
          actionLabel={hasFilters ? 'Clear filters' : undefined}
          onAction={
            hasFilters
              ? () => {
                  setSearch('');
                  setStatusFilter('ALL');
                }
              : undefined
          }
        />
      ) : (
        <DeploymentTable
          deployments={filteredDeployments}
          allDeployments={deployments}
          activeByAlias={activeByAlias}
          redeployingId={redeployingId}
          updatingAliasId={updatingAliasId}
          onOpen={(id) => navigate(`/deployments/${id}`)}
          onCopyUrl={(url) => void handleCopyUrl(url)}
          onRedeploy={(d) => void handleRedeploy(d)}
          onPromote={(d, mode, targetAliasId) =>
            void handlePromoteOrRollback(d, mode, targetAliasId)
          }
          onAssignDomain={(d) => {
            if (!user) {
              showToast('Sign in to assign custom domains', 'info');
              openAuthModal('signin');
              return;
            }
            setAssignDomainTarget(d);
          }}
          onRequestDelete={(d) => setDeleteTarget(d)}
        />
      )}

      {/* Import Git Repository Modal */}
      <ImportRepositoryModal open={importOpen} onClose={handleCloseImportModal} />

      {/* Assign Domain Modal */}
      <AssignDomainModal
        deployment={assignDomainTarget}
        onClose={() => setAssignDomainTarget(null)}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title={deleteProjectBuilds.length > 1 ? 'Delete project & all builds' : 'Delete deployment'}
        description={
          deleteTarget
            ? deleteProjectBuilds.length > 1
              ? `Are you sure you want to permanently delete "${deleteTarget.repoName}" and all ${deleteProjectBuilds.length} builds (${deleteProjectBuilds.map((b) => b.id).join(', ')})? This will remove every previous build, all stored R2 files, environment variables, and live URLs.`
              : `Are you sure you want to permanently delete "${deleteTarget.repoName}" (${deleteTarget.id})? This will remove its files from R2 storage and take down its live URL.`
            : ''
        }
        confirmLabel={isDeleting ? 'Deleting...' : 'Delete'}
        isLoading={isDeleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
