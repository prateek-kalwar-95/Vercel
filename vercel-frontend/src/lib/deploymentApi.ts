import { Deployment, DeploymentStatus } from '../store/useStore';
import { API_BASE, getDeploymentUrl } from './config';
import { getAuthHeaders } from './supabase';

export interface RedeployResult {
  id: string;
  aliasId: string;
  redeployOf: string;
  expiresAt?: string | null;
}

export async function triggerRedeploy(deployment: Deployment): Promise<RedeployResult> {
  const targetAlias = deployment.aliasId || deployment.id;
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/deploy`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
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
    expiresAt: data.expiresAt || null,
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
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/deployments/${encodeURIComponent(id)}/promote`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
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
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/deployments/${encodeURIComponent(id)}/domain`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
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
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/deployments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete deployment');
  }
  return data as DeleteDeploymentResult;
}

function mapRawStatus(raw: string): DeploymentStatus {
  switch (raw) {
    case 'live':
      return 'LIVE';
    case 'deploying':
      return 'DEPLOYING';
    case 'building':
      return 'BUILDING';
    case 'queued':
      return 'QUEUED';
    case 'uploading':
      return 'UPLOADING';
    case 'failed':
      return 'FAILED';
    default:
      return 'CLONING';
  }
}

export async function fetchCloudDeployments(accessToken: string): Promise<{
  deployments: Deployment[];
  activeByAlias: Record<string, string>;
}> {
  const res = await fetch(`${API_BASE}/deployments`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error('Failed to sync saved deployments');
  }

  const data = (await res.json()) as {
    deployments: Array<Record<string, any>>;
    activeByAlias: Record<string, string>;
  };

  const mapped: Deployment[] = (data.deployments || []).map((row) => {
    const status = mapRawStatus(row.status);
    const aliasId = row.alias_id || row.id;
    return {
      id: row.id,
      userId: row.user_id || null,
      repoUrl: row.repo_url,
      repoName: row.repo_name,
      rootDir: row.root_dir || '',
      branch: row.branch || undefined,
      aliasId,
      redeployOf: row.redeploy_of || undefined,
      expiresAt: row.expires_at || null,
      status,
      createdAt: row.created_at,
      duration: typeof row.duration === 'number' ? row.duration : undefined,
      url:
        row.url ||
        (status === 'LIVE' ? getDeploymentUrl(aliasId) : undefined),
      snapshotUrl: row.snapshot_url || getDeploymentUrl(row.id),
      logs: [],
    };
  });

  return {
    deployments: mapped,
    activeByAlias: data.activeByAlias || {},
  };
}

export function formatRemainingTtl(expiresAt?: string | null): string | null {
  if (!expiresAt) return null;
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return null;
  if (diffMs <= 0) return 'Expired';

  const totalMinutes = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m left`;
  }
  return `${Math.max(1, minutes)}m left`;
}
