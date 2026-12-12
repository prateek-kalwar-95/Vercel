import { Deployment } from '../store/useStore';
import { API_BASE } from './config';

export interface RedeployResult {
  id: string;
  aliasId: string;
  redeployOf: string;
}

export async function triggerRedeploy(deployment: Deployment): Promise<RedeployResult> {
  const targetAlias = deployment.aliasId || deployment.id;
  const res = await fetch(`${API_BASE}/deploy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      repoUrl: deployment.repoUrl,
      rootDir: deployment.rootDir || '',
      branch: deployment.branch || undefined,
      aliasId: targetAlias,
      redeployOf: deployment.id,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to redeploy');
  }

  return {
    id: data.id,
    aliasId: data.aliasId || targetAlias,
    redeployOf: deployment.id,
  };
}

export interface AliasUpdateResult {
  aliasId: string;
  activeDeploymentId: string;
  url: string;
}

export async function promoteDeployment(
  id: string,
  aliasId?: string
): Promise<AliasUpdateResult> {
  const res = await fetch(`${API_BASE}/deployments/${encodeURIComponent(id)}/promote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aliasId }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update active deployment');
  }
  return data as AliasUpdateResult;
}

export async function assignDeploymentDomain(
  id: string,
  domain: string
): Promise<AliasUpdateResult> {
  const res = await fetch(`${API_BASE}/deployments/${encodeURIComponent(id)}/domain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to assign domain');
  }
  return data as AliasUpdateResult;
}

export interface DeleteDeploymentResult {
  deleted: boolean;
  id: string;
  deletedObjects: number;
  clearedAlias: string | null;
}

export async function deleteDeploymentRemote(
  id: string
): Promise<DeleteDeploymentResult> {
  const res = await fetch(`${API_BASE}/deployments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete deployment');
  }
  return data as DeleteDeploymentResult;
}
