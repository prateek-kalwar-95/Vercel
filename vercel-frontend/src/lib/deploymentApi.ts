import { Deployment, DeploymentStatus } from '../store/useStore';
import { DetectedProject } from '../components/RepositorySelector';
import { API_BASE, getDeploymentUrl } from './config';
import { getAuthHeaders } from './supabase';

export interface InspectRepoResult {
  cloneUrl: string;
  branch?: string;
  suggestedDir?: string;
  projects: DetectedProject[];
}

export function extractFrontendSubpath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (host === 'github.com' || host === 'www.github.com') {
        const segments = parsed.pathname.split('/').filter(Boolean);
        if ((segments[2] === 'tree' || segments[2] === 'blob') && segments.length > 4) {
          return segments.slice(4).join('/').replace(/^\/+|\/+$/g, '');
        }
        return '.';
      }
    } catch {
      // Fall through to treating as relative directory path
    }
  }

  return trimmed.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || '.';
}

export function resolveFrontendInspectionSelection(result: InspectRepoResult): {
  selectedDir: string;
  customDir: string;
  useCustomDir: boolean;
} {
  const frontendProjects = result.projects.filter((p) => p.kind === 'frontend');
  const suggested = result.suggestedDir;
  const matchingSuggested = suggested
    ? frontendProjects.find((p) => p.dir === suggested)
    : undefined;

  if (matchingSuggested) {
    return {
      selectedDir: matchingSuggested.dir,
      customDir: '',
      useCustomDir: false,
    };
  }

  if (suggested) {
    return {
      selectedDir: suggested,
      customDir: suggested,
      useCustomDir: true,
    };
  }

  if (frontendProjects.length > 0) {
    return {
      selectedDir: frontendProjects[0].dir,
      customDir: '',
      useCustomDir: false,
    };
  }

  return {
    selectedDir: '',
    customDir: '',
    useCustomDir: true,
  };
}

export async function inspectRepository(repoUrl: string): Promise<InspectRepoResult> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/inspect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ repoUrl: repoUrl.trim() }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Inspection failed (${res.status})`);
  }
  return data as InspectRepoResult;
}

export interface TtlOption {
  minutes: number | null;
  label: string;
}

export const MAX_GUEST_TTL_MINUTES = 3 * 60; // 3 hours
export const MAX_USER_TTL_MINUTES = 48 * 60; // 2 days

export const GUEST_TTL_OPTIONS: TtlOption[] = [
  { minutes: 30, label: '30 minutes' },
  { minutes: 60, label: '1 hour' },
  { minutes: 120, label: '2 hours' },
  { minutes: 180, label: '3 hours (Max)' },
];

export const USER_TTL_OPTIONS: TtlOption[] = [
  { minutes: null, label: 'No time limit (Permanent)' },
  { minutes: 30, label: '30 minutes' },
  { minutes: 60, label: '1 hour' },
  { minutes: 180, label: '3 hours' },
  { minutes: 360, label: '6 hours' },
  { minutes: 720, label: '12 hours' },
  { minutes: 1440, label: '1 day' },
  { minutes: 2880, label: '2 days (Max)' },
];

export interface EnvVarDraft {
  key: string;
  value: string;
  isSecret: boolean;
  keepExistingSecret?: boolean;
}

export interface DeploymentEnvVarItem {
  key: string;
  value: string;
  isSecret: boolean;
  updatedAt?: string;
}

export function parseDotEnvText(rawText: string): EnvVarDraft[] {
  const parsed: EnvVarDraft[] = [];
  for (const rawLine of rawText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIndex = withoutExport.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = withoutExport.slice(0, eqIndex).trim();
    let value = withoutExport.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }

    if (key) {
      parsed.push({ key, value, isSecret: false });
    }
  }
  return parsed;
}

export interface CreateDeploymentInput {
  repoUrl: string;
  rootDir: string;
  branch?: string;
  ttlMinutes?: number | null;
  envVars?: EnvVarDraft[];
}

export interface CreateDeploymentResult {
  id: string;
  aliasId: string;
  cloneUrl: string;
  expiresAt?: string | null;
  userEmail?: string | null;
}

export async function createDeployment(
  input: CreateDeploymentInput
): Promise<CreateDeploymentResult> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/deploy`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      repoUrl: input.repoUrl,
      rootDir: input.rootDir === '.' ? '' : input.rootDir,
      branch: input.branch?.trim() || undefined,
      ttlMinutes: input.ttlMinutes ?? null,
      envVars: input.envVars && input.envVars.length > 0 ? input.envVars : undefined,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Server error: ${res.status}`);
  }

  return {
    id: data.id,
    aliasId: data.aliasId || data.id,
    cloneUrl: data.cloneUrl || input.repoUrl,
    expiresAt: data.expiresAt || null,
    userEmail: data.userEmail || null,
  };
}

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

export interface DomainAvailabilityResult {
  aliasId: string;
  available: boolean;
  isSameDeployment?: boolean;
  reason?: string;
  url: string;
}

export async function checkDomainAvailability(
  subdomain: string,
  deploymentId: string
): Promise<DomainAvailabilityResult> {
  const authHeaders = await getAuthHeaders();
  const clean = subdomain.trim().toLowerCase();
  const res = await fetch(
    `${API_BASE}/alias/${encodeURIComponent(clean)}?deploymentId=${encodeURIComponent(deploymentId)}`,
    { headers: authHeaders }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Invalid subdomain.');
  }
  return data as DomainAvailabilityResult;
}

export interface DeleteDeploymentResult {
  deleted: boolean;
  id: string;
  deletedIds?: string[];
  deletedObjects: number;
  clearedAlias: string | null;
}

export interface DeleteDeploymentOptions {
  scope?: 'build' | 'project';
  relatedIds?: string[];
}

export async function deleteDeploymentRemote(
  id: string,
  options: DeleteDeploymentOptions = {}
): Promise<DeleteDeploymentResult> {
  const authHeaders = await getAuthHeaders();
  const params = new URLSearchParams();
  if (options.scope === 'project') {
    params.set('scope', 'project');
    if (options.relatedIds && options.relatedIds.length > 0) {
      params.set('relatedIds', options.relatedIds.join(','));
    }
  }
  const qs = params.toString();
  const res = await fetch(
    `${API_BASE}/deployments/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`,
    {
      method: 'DELETE',
      headers: authHeaders,
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete deployment');
  }
  return data as DeleteDeploymentResult;
}

export function getProjectGroupKey(d: Pick<Deployment, 'repoUrl' | 'rootDir'>): string {
  const cleanRepo = d.repoUrl.replace(/\.git$/i, '').trim().toLowerCase();
  const cleanDir = (d.rootDir || '').trim().toLowerCase();
  return `${cleanRepo}::${cleanDir}`;
}

export function resolveProjectSummary(
  builds: Deployment[],
  allProjectBuilds: Deployment[],
  activeByAlias: Record<string, string>
): {
  primary: Deployment;
  primaryAliasId: string;
  activeBuildId: string | null;
} {
  let primaryAliasId = builds[0].aliasId || builds[0].id;
  let activeBuildId: string | null = activeByAlias[primaryAliasId] || null;

  for (const b of allProjectBuilds) {
    const alias = b.aliasId || b.id;
    const mapped = activeByAlias[alias];
    if (mapped && allProjectBuilds.some((item) => item.id === mapped && item.status === 'LIVE')) {
      primaryAliasId = alias;
      activeBuildId = mapped;
      break;
    }
  }

  if (!activeBuildId) {
    const newestLive = allProjectBuilds.find((b) => b.status === 'LIVE');
    if (newestLive) {
      activeBuildId = newestLive.id;
      primaryAliasId = newestLive.aliasId || newestLive.id;
    }
  }

  const primary = (activeBuildId && builds.find((b) => b.id === activeBuildId)) || builds[0];
  return { primary, primaryAliasId, activeBuildId };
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

function mapCloudDeploymentRow(row: Record<string, any>): Deployment {
  const status = mapRawStatus(row.status);
  const aliasId = row.alias_id || row.id;
  return {
    id: row.id,
    userId: row.user_id || null,
    userEmail: row.user_email || null,
    repoUrl: row.repo_url,
    repoName: row.repo_name,
    rootDir: row.root_dir || '',
    branch: row.branch || undefined,
    commitHash: row.commit_hash || undefined,
    commitMessage: row.commit_message || undefined,
    aliasId,
    redeployOf: row.redeploy_of || undefined,
    expiresAt: row.expires_at || null,
    status,
    createdAt: row.created_at,
    duration: typeof row.duration === 'number' ? row.duration : undefined,
    url: row.url || (status === 'LIVE' ? getDeploymentUrl(aliasId) : undefined),
    snapshotUrl: row.snapshot_url || getDeploymentUrl(row.id),
    logs: [],
  };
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

  return {
    deployments: (data.deployments || []).map(mapCloudDeploymentRow),
    activeByAlias: data.activeByAlias || {},
  };
}

export interface MigrateGuestResult {
  migratedIds: string[];
  deletedIds: string[];
  missingIds: string[];
  deployments: Deployment[];
  activeByAlias: Record<string, string>;
}

export async function migrateGuestDeployments(
  migrateIds: string[],
  deleteIds: string[]
): Promise<MigrateGuestResult> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/deployments/migrate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ migrateIds, deleteIds }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to migrate guest deployments');
  }

  return {
    migratedIds: data.migratedIds || [],
    deletedIds: data.deletedIds || [],
    missingIds: data.missingIds || [],
    deployments: (data.deployments || []).map(mapCloudDeploymentRow),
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
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `${days}d ${remHours}h left` : `${days}d left`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m left`;
  }
  return `${Math.max(1, minutes)}m left`;
}

export interface GitHubConnectionStatus {
  connected: boolean;
  username?: string;
  avatarUrl?: string | null;
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  url: string;
  private: boolean;
  defaultBranch: string;
  updatedAt: string;
  language: string | null;
  description: string | null;
}

export async function startGitHubOAuth(
  redirectPath: string,
  accessToken: string
): Promise<string> {
  const params = new URLSearchParams({
    redirect: redirectPath.startsWith('/') ? redirectPath : '/new',
    origin: window.location.origin,
  });
  const res = await fetch(`${API_BASE}/github/oauth/start?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    const err = new Error(data.error || 'Failed to start GitHub connection') as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  return data.url as string;
}

export async function connectGitHubToken(
  providerToken: string,
  accessToken: string
): Promise<GitHubConnectionStatus> {
  const res = await fetch(`${API_BASE}/github/connect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ providerToken }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to save GitHub connection');
  }
  return data as GitHubConnectionStatus;
}

export async function fetchGitHubStatus(
  accessToken: string
): Promise<GitHubConnectionStatus> {
  const res = await fetch(`${API_BASE}/github/status`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) return { connected: false };
  return (await res.json()) as GitHubConnectionStatus;
}

export async function disconnectGitHubAccount(): Promise<void> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/github/disconnect`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to disconnect GitHub');
  }
}

export async function fetchGitHubRepos(): Promise<{
  username: string;
  repos: GitHubRepoItem[];
}> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/github/repos`, {
    headers: authHeaders,
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'Failed to load GitHub repositories') as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  return data as { username: string; repos: GitHubRepoItem[] };
}

export async function fetchDeploymentEnvVars(id: string): Promise<DeploymentEnvVarItem[]> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/deployments/${encodeURIComponent(id)}/env`, {
    headers: authHeaders,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load environment variables');
  }
  return (data.items || []) as DeploymentEnvVarItem[];
}

export async function saveDeploymentEnvVars(
  id: string,
  items: EnvVarDraft[]
): Promise<DeploymentEnvVarItem[]> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/deployments/${encodeURIComponent(id)}/env`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ items }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to save environment variables');
  }
  return (data.items || []) as DeploymentEnvVarItem[];
}
