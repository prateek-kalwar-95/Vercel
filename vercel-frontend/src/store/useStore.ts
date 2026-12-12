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

export interface Deployment {
  id: string;
  repoUrl: string;
  repoName: string;
  rootDir?: string;
  branch?: string;
  status: DeploymentStatus;
  createdAt: string;
  duration?: number;
  url?: string;
  logs: string[];
}

interface AppState {
  deployments: Deployment[];
  hasHydrated: boolean;
  setHasHydrated: (hydrated: boolean) => void;
  addDeployment: (deployment: Deployment) => void;
  updateDeploymentStatus: (
    id: string,
    status: DeploymentStatus,
    log?: string,
    url?: string
  ) => void;
  appendLog: (id: string, log: string) => void;
  setLogs: (id: string, logs: string[]) => void;
  setDeploymentUrl: (id: string, url: string) => void;
  deleteDeployment: (id: string) => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      deployments: [],
      hasHydrated: false,
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),
      addDeployment: (deployment) =>
        set((state) => ({
          deployments: [deployment, ...state.deployments],
        })),
      updateDeploymentStatus: (id, status, log, url) =>
        set((state) => ({
          deployments: state.deployments.map((d) => {
            if (d.id === id) {
              return {
                ...d,
                status,
                url: url || d.url,
                logs: log ? [...d.logs, log] : d.logs,
              };
            }
            return d;
          }),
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
        set((state) => ({
          deployments: state.deployments.filter((d) => d.id !== id),
        })),
    }),
    {
      name: 'vercel-deployments',
      partialize: (state) => ({ deployments: state.deployments }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
