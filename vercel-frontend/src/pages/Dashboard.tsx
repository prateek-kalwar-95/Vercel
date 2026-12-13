import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, FolderGit2, Plus, RefreshCw, SearchX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppNavigation } from '../context/NavigationContext';
import { Deployment, DeploymentStatus, useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { API_BASE, getDeploymentUrl } from '../lib/config';
import { deleteDeploymentRemote, promoteDeployment, triggerRedeploy } from '../lib/deploymentApi';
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
  const deleteDeployment = useStore((state) => state.deleteDeployment);
  const showToast = useToast((state) => state.showToast);

  const navigate = useNavigate();
  const { goToDashboard } = useAppNavigation();
  const { user, openAuthModal } = useAuth();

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
      for (const d of active) {
        const res = await fetch(`${API_BASE}/status?id=${encodeURIComponent(d.id)}`);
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
    mode: 'rollback' | 'promote'
  ) => {
    if (!user) {
      showToast('Sign in to unlock Instant Rollback and Promote', 'info');
      openAuthModal('signin');
      return;
    }
    setUpdatingAliasId(deployment.id);
    try {
      const aliasKey = deployment.aliasId || deployment.id;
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

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      const result = await deleteDeploymentRemote(deleteTarget.id);
      deleteDeployment(deleteTarget.id);
      showToast(
        `Deleted ${deleteTarget.id} (${result.deletedObjects} files removed)`,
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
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

        <Button
          variant="primary"
          size="md"
          onClick={() => setImportOpen(true)}
          className="gap-1.5 shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New deployment</span>
        </Button>
      </div>

      {/* Guest 6-Hour Notice */}
      {!user && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[8px] border border-[#292929] bg-[#111111] px-4 py-3 text-[13px]">
          <span className="text-[#A1A1AA]">
            <strong className="text-[#FAFAFA] font-medium">Guest mode:</strong> deployments stay
            live for <span className="text-[#FBBF24] font-medium">6 hours</span> and then
            auto-delete. Sign in for permanent hosting, Instant Rollback, Promote, and Custom
            Domains.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openAuthModal('signup')}
            className="shrink-0"
          >
            Sign up free
          </Button>
        </div>
      )}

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
            className="sm:w-[148px]"
          />
          <FilterDropdown
            value={sortOrder}
            options={SORT_OPTIONS}
            onChange={setSortOrder}
            ariaLabel="Sort deployments"
            className="sm:w-[148px]"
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
          onAction={() => setImportOpen(true)}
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
          onPromote={(d, mode) => void handlePromoteOrRollback(d, mode)}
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
        title="Delete deployment"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.repoName}" (${deleteTarget.id})? This will remove its files from R2 storage and take down its snapshot URL.`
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
