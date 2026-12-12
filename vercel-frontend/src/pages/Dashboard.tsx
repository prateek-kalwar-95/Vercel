import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, FolderGit2, Plus, RefreshCw, SearchX } from 'lucide-react';
import { useAppNavigation } from '../context/NavigationContext';
import { Deployment, DeploymentStatus, useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { Button } from '../components/ui/Button';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { SearchInput } from '../components/SearchInput';
import { FilterDropdown, FilterOption } from '../components/FilterDropdown';
import { DeploymentTable } from '../components/DeploymentTable';
import { DeploymentTableSkeleton } from '../components/SkeletonLoader';
import { EmptyState } from '../components/EmptyState';
import { ImportRepositoryModal } from '../components/ImportRepositoryModal';

import { API_BASE, getDeploymentUrl } from '../lib/config';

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
  const hasHydrated = useStore((state) => state.hasHydrated);
  const addDeployment = useStore((state) => state.addDeployment);
  const deleteDeployment = useStore((state) => state.deleteDeployment);
  const showToast = useToast((state) => state.showToast);

  const navigate = useNavigate();
  const { goToDashboard } = useAppNavigation();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortOrder, setSortOrder] = useState<SortOrder>('NEWEST');
  const [importOpen, setImportOpen] = useState(initialImportOpen);
  const [deleteTarget, setDeleteTarget] = useState<Deployment | null>(null);
  const [redeployingId, setRedeployingId] = useState<string | null>(null);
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
        if (data.status === 'live') {
          useStore.getState().updateDeploymentStatus(
            d.id,
            'LIVE',
            `[System] Deployment completed successfully.`,
            data.url || getDeploymentUrl(d.id)
          );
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
      const matchesQuery =
        !query ||
        d.repoName.toLowerCase().includes(query) ||
        d.id.toLowerCase().includes(query) ||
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
      const res = await fetch(`${API_BASE}/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl: deployment.repoUrl,
          rootDir: deployment.rootDir || '',
          branch: deployment.branch || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to redeploy');
      }

      const newId: string = data.id;
      addDeployment({
        id: newId,
        repoUrl: deployment.repoUrl,
        repoName: deployment.repoName,
        rootDir: deployment.rootDir,
        branch: deployment.branch,
        status: 'CLONING',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Redeployment initiated — ID: ${newId}`,
          `[System] Connecting to live log stream...`,
        ],
      });

      showToast(`Redeployment ${newId} started`, 'success');
      navigate(`/deployments/${newId}`);
    } catch (err: any) {
      showToast(err.message || 'Failed to redeploy', 'error');
    } finally {
      setRedeployingId(null);
    }
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    deleteDeployment(deleteTarget.id);
    showToast(`Deleted deployment ${deleteTarget.id}`, 'info');
    setDeleteTarget(null);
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
          redeployingId={redeployingId}
          onOpen={(id) => navigate(`/deployments/${id}`)}
          onCopyUrl={(url) => void handleCopyUrl(url)}
          onRedeploy={(d) => void handleRedeploy(d)}
          onRequestDelete={(d) => setDeleteTarget(d)}
        />
      )}

      {/* Import Git Repository Modal */}
      <ImportRepositoryModal open={importOpen} onClose={handleCloseImportModal} />

      {/* Delete Confirmation Dialog */}
      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete deployment"
        description={
          deleteTarget
            ? `Are you sure you want to remove "${deleteTarget.repoName}" (${deleteTarget.id}) from your dashboard? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
