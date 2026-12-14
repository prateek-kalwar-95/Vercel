import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type DeploymentStatus =
  | 'QUEUED'
  | 'CLONING'
  | 'UPLOADING'
  | 'BUILDING'
  | 'DEPLOYING'
  | 'LIVE'
  | 'FAILED';

const STATUS_STAGE_ORDER: Record<DeploymentStatus, number> = {
  CLONING: 0,
  UPLOADING: 1,
  QUEUED: 2,
  BUILDING: 3,
  DEPLOYING: 4,
  LIVE: 5,
  FAILED: 5,
};

export interface Deployment {
  id: string;
  userId?: string | null;
  userEmail?: string | null;
  repoUrl: string;
  repoName: string;
  rootDir?: string;
  branch?: string;
  commitHash?: string;
  commitMessage?: string;
  aliasId?: string;
  snapshotUrl?: string;
  redeployOf?: string;
  expiresAt?: string | null;
  status: DeploymentStatus;
  createdAt: string;
  duration?: number;
  url?: string;
  logs: string[];
}

interface AppState {
  deployments: Deployment[];
  activeByAlias: Record<string, string>;
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  addDeployment: (deployment: Deployment) => void;
  updateDeploymentStatus: (
    id: string,
    status: DeploymentStatus,
    log?: string,
    url?: string,
    extra?: Partial<Deployment>
  ) => void;
  updateDeploymentMeta: (id: string, meta: Partial<Deployment>) => void;
  setAliasActive: (aliasId: string, deploymentId: string) => void;
  syncCloudDeployments: (
    cloudDeployments: Deployment[],
    cloudAliases: Record<string, string>
  ) => void;
  clearOwnedDeployments: () => void;
  appendLog: (id: string, log: string) => void;
  setLogs: (id: string, logs: string[]) => void;
  setDeploymentUrl: (id: string, url: string) => void;
  deleteDeployment: (id: string) => void;
  deleteDeployments: (ids: string[]) => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      deployments: [],
      activeByAlias: {},
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),
      addDeployment: (deployment) =>
        set((state) => ({
          deployments: [deployment, ...state.deployments],
        })),
      updateDeploymentStatus: (id, status, log, url, extra) =>
        set((state) => ({
          deployments: state.deployments.map((d) => {
            if (d.id === id) {
              return {
                ...d,
                ...extra,
                status,
                url: url || extra?.url || d.url,
                logs: log ? [...d.logs, log] : d.logs,
              };
            }
            return d;
          }),
        })),
      updateDeploymentMeta: (id, meta) =>
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === id ? { ...d, ...meta } : d
          ),
        })),
      setAliasActive: (aliasId, deploymentId) =>
        set((state) => ({
          activeByAlias: {
            ...state.activeByAlias,
            [aliasId]: deploymentId,
          },
        })),
      syncCloudDeployments: (cloudDeployments, cloudAliases) =>
        set((state) => {
          const existingById = new Map(state.deployments.map((d) => [d.id, d]));
          const cloudIds = new Set(cloudDeployments.map((d) => d.id));

          const mergedCloud = cloudDeployments.map((cd) => {
            const local = existingById.get(cd.id);
            const keepLocalProgress = Boolean(
              local && STATUS_STAGE_ORDER[local.status] > STATUS_STAGE_ORDER[cd.status]
            );
            return {
              ...cd,
              status: keepLocalProgress && local ? local.status : cd.status,
              url: cd.url || local?.url,
              snapshotUrl: cd.snapshotUrl || local?.snapshotUrl,
              duration: cd.duration ?? local?.duration,
              logs: local?.logs && local.logs.length > 0 ? local.logs : cd.logs,
            };
          });

          // Keep any active guest deployments in local state alongside cloud deployments
          const guestOnly = state.deployments.filter(
            (d) => !d.userId && !cloudIds.has(d.id)
          );

          const merged = [...mergedCloud, ...guestOnly].sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );

          return {
            deployments: merged,
            activeByAlias: {
              ...state.activeByAlias,
              ...cloudAliases,
            },
          };
        }),
      clearOwnedDeployments: () =>
        set((state) => ({
          deployments: state.deployments.filter((d) => !d.userId),
        })),
      appendLog: (id, log) =>
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === id ? { ...d, logs: [...d.logs, log] } : d
          ),
        })),
      setLogs: (id, logs) =>
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === id ? { ...d, logs } : d
          ),
        })),
      setDeploymentUrl: (id, url) =>
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === id ? { ...d, url } : d
          ),
        })),
      deleteDeployment: (id) =>
        set((state) => {
          const nextActive: Record<string, string> = {};
          for (const [alias, activeId] of Object.entries(state.activeByAlias)) {
            if (activeId !== id) {
              nextActive[alias] = activeId;
            }
          }
          return {
            deployments: state.deployments.filter((d) => d.id !== id),
            activeByAlias: nextActive,
          };
        }),
      deleteDeployments: (ids) =>
        set((state) => {
          const idSet = new Set(ids);
          const nextActive: Record<string, string> = {};
          for (const [alias, activeId] of Object.entries(state.activeByAlias)) {
            if (!idSet.has(activeId)) {
              nextActive[alias] = activeId;
            }
          }
          return {
            deployments: state.deployments.filter((d) => !idSet.has(d.id)),
            activeByAlias: nextActive,
          };
        }),
    }),
    {
      name: 'vercel-deployments',
      partialize: (state) => ({
        deployments: state.deployments,
        activeByAlias: state.activeByAlias,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
