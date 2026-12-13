import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Check, Clock, FolderInput, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { formatRemainingTtl, migrateGuestDeployments } from '../lib/deploymentApi';
import { ProjectIcon } from './ProjectIcon';
import { DeploymentStatus } from './DeploymentStatus';
import { Button } from './ui/Button';

export function MigrateGuestModal() {
  const { user, isLoading: authLoading } = useAuth();
  const hasHydrated = useStore((state) => state.hasHydrated);
  const deployments = useStore((state) => state.deployments);
  const syncCloudDeployments = useStore((state) => state.syncCloudDeployments);
  const deleteDeployment = useStore((state) => state.deleteDeployment);
  const showToast = useToast((state) => state.showToast);

  const guestDeployments = useMemo(
    () => deployments.filter((d) => !d.userId),
    [deployments]
  );

  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guestIdsKey = guestDeployments.map((d) => d.id).join(',');

  useEffect(() => {
    if (!user || guestDeployments.length === 0) return;
    setSelectedMap((prev) => {
      const next: Record<string, boolean> = {};
      for (const d of guestDeployments) {
        next[d.id] = prev[d.id] ?? true;
      }
      return next;
    });
    setError(null);
  }, [user, guestIdsKey, guestDeployments]);

  if (!hasHydrated || authLoading || !user || guestDeployments.length === 0) {
    return null;
  }

  const migrateIds = guestDeployments
    .filter((d) => Boolean(selectedMap[d.id]))
    .map((d) => d.id);
  const deleteIds = guestDeployments
    .filter((d) => !selectedMap[d.id])
    .map((d) => d.id);

  const allSelected = migrateIds.length === guestDeployments.length;

  const toggleAll = () => {
    const nextValue = !allSelected;
    const next: Record<string, boolean> = {};
    for (const d of guestDeployments) {
      next[d.id] = nextValue;
    }
    setSelectedMap(next);
  };

  const runMigration = async (toMigrate: string[], toDelete: string[]) => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await migrateGuestDeployments(toMigrate, toDelete);
      const migratedSet = new Set(result.migratedIds);

      for (const d of guestDeployments) {
        if (!migratedSet.has(d.id)) {
          deleteDeployment(d.id);
        }
      }

      syncCloudDeployments(result.deployments, result.activeByAlias);

      if (result.migratedIds.length > 0 && result.deletedIds.length > 0) {
        showToast(
          `Migrated ${result.migratedIds.length} deployment(s) and deleted ${result.deletedIds.length} unselected.`,
          'success'
        );
      } else if (result.migratedIds.length > 0) {
        showToast(
          `Migrated ${result.migratedIds.length} guest deployment(s) to your account.`,
          'success'
        );
      } else {
        showToast(
          `Deleted ${result.deletedIds.length || toDelete.length} guest deployment(s).`,
          'info'
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to process guest deployments.');
    } finally {
      setSubmitting(false);
    }
  };

  let primaryLabel = 'Confirm';
  if (migrateIds.length > 0 && deleteIds.length > 0) {
    primaryLabel = `Migrate ${migrateIds.length} & Delete ${deleteIds.length}`;
  } else if (migrateIds.length > 0) {
    primaryLabel = `Migrate ${migrateIds.length === 1 ? 'deployment' : `all (${migrateIds.length})`}`;
  } else {
    primaryLabel = `Delete all (${deleteIds.length})`;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migrate-guest-title"
    >
      <div className="w-full max-w-[540px] rounded-[10px] border border-[#292929] bg-[#111111] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto dark-scrollbar">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-[8px] border border-[#292929] bg-[#171717] flex items-center justify-center shrink-0">
                <FolderInput className="h-4 w-4 text-[#4ADE80]" />
              </div>
              <h2
                id="migrate-guest-title"
                className="text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]"
              >
                Migrate guest deployments?
              </h2>
            </div>
            <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
              Select the temporary guest projects you want to move into{' '}
              <span className="font-mono text-[#FAFAFA]">{user.email || 'your account'}</span>{' '}
              for permanent hosting. Unselected projects will be permanently deleted.
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="text-[#85858D]">
              {migrateIds.length} of {guestDeployments.length} selected for migration
            </span>
            <button
              type="button"
              onClick={toggleAll}
              disabled={submitting}
              className="text-[#FAFAFA] hover:underline font-medium"
            >
              {allSelected ? 'Unselect all' : 'Select all'}
            </button>
          </div>

          <div className="divide-y divide-[#292929] rounded-[8px] border border-[#292929] bg-[#0A0A0A] overflow-hidden max-h-[280px] overflow-y-auto dark-scrollbar">
            {guestDeployments.map((deployment) => {
              const checked = Boolean(selectedMap[deployment.id]);
              const ttl = formatRemainingTtl(deployment.expiresAt);
              return (
                <button
                  key={deployment.id}
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    setSelectedMap((prev) => ({
                      ...prev,
                      [deployment.id]: !prev[deployment.id],
                    }))
                  }
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-[#111111] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`h-4 w-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#0A0A0A]'
                          : 'border-[#404040] bg-[#111111]'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 stroke-[3]" />}
                    </span>

                    <ProjectIcon seed={deployment.repoName || deployment.id} className="h-8 w-8" />

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[13px] font-medium text-[#FAFAFA] truncate">
                          {deployment.repoName}
                        </span>
                        <span className="font-mono text-[11px] text-[#85858D] shrink-0">
                          {deployment.id}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px]">
                        <DeploymentStatus status={deployment.status} />
                        {ttl && (
                          <span className="inline-flex items-center gap-1 font-mono text-[#85858D]">
                            <Clock className="h-2.5 w-2.5 text-[#FBBF24]" />
                            {ttl}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-[6px] border shrink-0 ${
                      checked
                        ? 'border-[#4ADE80]/30 bg-[#4ADE80]/10 text-[#4ADE80]'
                        : 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]'
                    }`}
                  >
                    {checked ? 'Migrate' : 'Delete'}
                  </span>
                </button>
              );
            })}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-3 text-[12px] text-[#F87171]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-4 border-t border-[#292929] bg-[#0A0A0A]/60 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={submitting}
            onClick={() =>
              void runMigration(
                [],
                guestDeployments.map((d) => d.id)
              )
            }
            className="gap-1.5 text-[#F87171] hover:text-[#F87171] hover:bg-[#F87171]/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete all</span>
          </Button>

          <Button
            type="button"
            variant={migrateIds.length > 0 ? 'primary' : 'danger'}
            size="sm"
            isLoading={submitting}
            disabled={submitting}
            onClick={() => void runMigration(migrateIds, deleteIds)}
            className="gap-1.5"
          >
            <span>{primaryLabel}</span>
            {!submitting && <ArrowRight className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
