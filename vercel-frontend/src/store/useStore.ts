import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type DeploymentStatus = 'QUEUED' | 'CLONING' | 'UPLOADING' | 'BUILDING' | 'DEPLOYING' | 'LIVE' | 'FAILED';

export interface Deployment {
  id: string;
  repoUrl: string;
  repoName: string;
  status: DeploymentStatus;
  createdAt: string;
  duration?: number;
  url?: string;
  logs: string[];
}

interface AppState {
  deployments: Deployment[];
  addDeployment: (deployment: Deployment) => void;
  updateDeploymentStatus: (id: string, status: DeploymentStatus, log?: string, url?: string) => void;
  appendLog: (id: string, log: string) => void;
  setDeploymentUrl: (id: string, url: string) => void;
  deleteDeployment: (id: string) => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      deployments: [],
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
    }
  )
);
