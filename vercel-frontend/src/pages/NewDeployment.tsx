import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Unlink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppNavigation } from '../context/NavigationContext';
import { useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import {
  createDeployment,
  EnvVarDraft,
  extractFrontendSubpath,
  fetchGitHubRepos,
  GitHubRepoItem,
  inspectRepository,
  InspectRepoResult,
  resolveFrontendInspectionSelection,
} from '../lib/deploymentApi';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { ProjectIcon } from '../components/ProjectIcon';
import { RepositorySelector } from '../components/RepositorySelector';
import { Dashboard } from './Dashboard';

type RepoVisibilityFilter = 'all' | 'public' | 'private';

const cachedReposByUser: Record<string, GitHubRepoItem[]> = {};

function normalizeRepoInput(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^github\.com\//i.test(trimmed) || /^www\.github\.com\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function validateRepoUrl(value: string): string | null {
  const trimmed = normalizeRepoInput(value);
  if (!trimmed) return 'Enter a GitHub repository URL to deploy.';

  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return 'Only http and https repository URLs are supported.';
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      return 'Include both owner and repository name (e.g. https://github.com/user/repo).';
    }
    return null;
  } catch {
    return 'Enter a valid repository URL starting with https://';
  }
}

function formatShortDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
}

export function NewDeployment() {
  const {
    user,
    isLoading: authLoading,
    githubConnected,
    githubUsername,
    githubAvatarUrl,
    connectGitHub,
    connectGitHubWithToken,
    disconnectGitHub,
    refreshGitHubStatus,
  } = useAuth();
  const { goToDashboard } = useAppNavigation();
  const navigate = useNavigate();
  const addDeployment = useStore((state) => state.addDeployment);
  const showToast = useToast((state) => state.showToast);

  const [repos, setRepos] = useState<GitHubRepoItem[]>(() =>
    user?.id && cachedReposByUser[user.id] ? cachedReposByUser[user.id] : []
  );
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [repoSearch, setRepoSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<RepoVisibilityFilter>('all');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [showPatInput, setShowPatInput] = useState(false);
  const [patToken, setPatToken] = useState('');
  const [patSubmitting, setPatSubmitting] = useState(false);
  const [patError, setPatError] = useState<string | null>(null);

  const [repoUrl, setRepoUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectingRepoUrl, setInspectingRepoUrl] = useState<string | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);
  const [inspectResult, setInspectResult] = useState<InspectRepoResult | null>(null);
  const [selectedDir, setSelectedDir] = useState('.');
  const [customDir, setCustomDir] = useState('');
  const [useCustomDir, setUseCustomDir] = useState(false);
  const [branch, setBranch] = useState('');
  const [ttlMinutes, setTtlMinutes] = useState<number | null>(null);
  const [envVars, setEnvVars] = useState<EnvVarDraft[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);

  const accountMenuRef = useRef<HTMLDivElement>(null);
  const refreshGitHubStatusRef = useRef(refreshGitHubStatus);

  useEffect(() => {
    refreshGitHubStatusRef.current = refreshGitHubStatus;
  }, [refreshGitHubStatus]);

  const userId = user?.id ?? null;

  const loadGitHubRepos = useCallback(
    async (forceRefresh = false) => {
      if (!userId) return;
      if (!forceRefresh && cachedReposByUser[userId]) {
        setRepos(cachedReposByUser[userId]);
        return;
      }

      setReposLoading(true);
      setReposError(null);
      try {
        const data = await fetchGitHubRepos();
        const nextRepos = data.repos || [];
        cachedReposByUser[userId] = nextRepos;
        setRepos(nextRepos);
      } catch (err: any) {
        if (err.code === 'GITHUB_REAUTH' || err.code === 'GITHUB_NOT_CONNECTED') {
          delete cachedReposByUser[userId];
          void refreshGitHubStatusRef.current();
        }
        setReposError(err.message || 'Failed to load GitHub repositories.');
      } finally {
        setReposLoading(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!userId || !githubConnected) {
      if (userId && !githubConnected) {
        delete cachedReposByUser[userId];
        setRepos([]);
      }
      return;
    }
    void loadGitHubRepos(false);
  }, [userId, githubConnected, loadGitHubRepos]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [accountMenuOpen]);

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    return repos.filter((r) => {
      if (visibilityFilter === 'public' && r.private) return false;
      if (visibilityFilter === 'private' && !r.private) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (r.language && r.language.toLowerCase().includes(q))
      );
    });
  }, [repos, repoSearch, visibilityFilter]);

  const isSearchingRepos = repoSearch.trim().length > 0;
  const visibleRepos = useMemo(
    () => (isSearchingRepos ? filteredRepos : filteredRepos.slice(0, 5)),
    [filteredRepos, isSearchingRepos]
  );

  const handleConnectWithToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (patSubmitting) return;
    setPatSubmitting(true);
    setPatError(null);
    try {
      await connectGitHubWithToken(patToken);
      setPatToken('');
      setShowPatInput(false);
    } catch (err: any) {
      setPatError(err?.message || 'Failed to connect GitHub token.');
    } finally {
      setPatSubmitting(false);
    }
  };

  // Keep unauthenticated /new route identical to previous modal-over-dashboard flow
  if (!authLoading && !user) {
    return <Dashboard initialImportOpen />;
  }

  const validationError = touched ? validateRepoUrl(repoUrl) : null;

  const handleInspect = async (overrideUrl?: string) => {
    const target = normalizeRepoInput(overrideUrl ?? repoUrl);
    if (!overrideUrl) {
      setTouched(true);
      const err = validateRepoUrl(target);
      if (!target || err) return;
    }
    if (isInspecting) return;

    setRepoUrl(target);
    setIsInspecting(true);
    setInspectingRepoUrl(overrideUrl || null);
    setApiError(null);

    try {
      const result = await inspectRepository(target);
      setInspectResult(result);
      setBranch(result.branch || '');

      const selection = resolveFrontendInspectionSelection(result);
      setSelectedDir(selection.selectedDir);
      setCustomDir(selection.customDir);
      setUseCustomDir(selection.useCustomDir);
    } catch (err: any) {
      setApiError(err.message || 'Failed to inspect repository. Ensure the API server is running.');
    } finally {
      setIsInspecting(false);
      setInspectingRepoUrl(null);
    }
  };

  const handleDeploy = async () => {
    const targetUrl = inspectResult?.cloneUrl || repoUrl.trim();
    if (!targetUrl || isDeploying) return;

    const effectiveDir = useCustomDir
      ? extractFrontendSubpath(customDir)
      : selectedDir;
    if (!effectiveDir) return;

    setIsDeploying(true);
    setApiError(null);

    try {
      const data = await createDeployment({
        repoUrl: targetUrl,
        rootDir: effectiveDir,
        branch,
        ttlMinutes,
        envVars: envVars.filter((v) => v.key.trim().length > 0),
      });

      const cleanUrl = data.cloneUrl.replace(/\.git$/i, '');
      const baseRepoName = cleanUrl.split('/').pop() || 'unknown-repo';
      const displayName =
        effectiveDir && effectiveDir !== '.' ? `${baseRepoName}/${effectiveDir}` : baseRepoName;

      addDeployment({
        id: data.id,
        userId: user?.id || null,
        userEmail: data.userEmail || user?.email || null,
        repoUrl: cleanUrl,
        repoName: displayName,
        rootDir: effectiveDir === '.' ? '' : effectiveDir,
        branch: branch.trim() || undefined,
        aliasId: data.aliasId,
        expiresAt: data.expiresAt || null,
        status: 'CLONING',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Deployment initiated — ID: ${data.id}`,
          `[System] Repository: ${cleanUrl}`,
          `[System] Target directory: ${effectiveDir || '.'}${
            branch.trim() ? ` (branch: ${branch.trim()})` : ''
          }`,
        ],
      });

      showToast('Deployment started', 'success');
      navigate(`/deployments/${data.id}`, { replace: true });
    } catch (err: any) {
      setApiError(err.message || 'Failed to start deployment.');
    } finally {
      setIsDeploying(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectResult) {
      await handleInspect();
    } else {
      await handleDeploy();
    }
  };

  const activeDir = useCustomDir
    ? extractFrontendSubpath(customDir)
    : selectedDir;
  const hasDetectedFrontend = Boolean(
    inspectResult?.projects.some((p) => p.kind === 'frontend')
  );
  const canDeploy = Boolean(
    activeDir && (hasDetectedFrontend || customDir.trim().length > 0 || inspectResult?.suggestedDir)
  );

  return (
    <div className="mx-auto max-w-[780px] space-y-8 py-2 sm:py-4">
      <div className="space-y-3">
        <button
          type="button"
          onClick={goToDashboard}
          className="inline-flex items-center gap-1.5 text-[13px] text-[#85858D] hover:text-[#FAFAFA] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to deployments
        </button>

        <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em] text-[#FAFAFA] leading-tight">
          Start Building with Pushport
        </h1>
      </div>

      <section className="space-y-4">
        <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
          Import Git Repository
        </h2>

        {/* URL input bar matching Vercel /new */}
        <form onSubmit={handleUrlSubmit} className="space-y-2">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Plus
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#85858D]"
                aria-hidden="true"
              />
              <Input
                type="text"
                inputMode="url"
                value={repoUrl}
                onChange={(e) => {
                  setRepoUrl(e.target.value);
                  setInspectResult(null);
                  setApiError(null);
                }}
                onBlur={() => {
                  if (repoUrl.trim()) setTouched(true);
                }}
                placeholder="https://github.com/username/repository"
                className="h-11 pl-10 bg-[#111111] font-mono text-[13px]"
                aria-invalid={Boolean(validationError)}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={isInspecting || isDeploying}
              isLoading={isInspecting && !inspectingRepoUrl}
              className="h-11 px-5 gap-2 shrink-0"
            >
              {isInspecting && !inspectingRepoUrl ? (
                'Inspecting...'
              ) : inspectResult ? (
                <>
                  Re-scan
                </>
              ) : (
                <>
                  <span>Deploy</span>
                  <ArrowUp className="h-3.5 w-3.5" />
                </>
              )}
            </Button>
          </div>
          {validationError && (
            <p className="text-[12px] text-[#F87171]">{validationError}</p>
          )}
          {apiError && !inspectResult && !githubConnected && (
            <div className="flex items-start gap-2.5 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-3 text-[13px] text-[#F87171]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{apiError}</span>
            </div>
          )}
        </form>

        {/* Step 2: Folder selector after clicking Import or inspecting a URL */}
        {inspectResult ? (
          <div className="rounded-[10px] border border-[#292929] bg-[#111111] p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setInspectResult(null);
                  setApiError(null);
                }}
                className="inline-flex items-center gap-1.5 text-[13px] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Choose another repository
              </button>
              <span className="font-mono text-[12px] text-[#85858D] truncate">
                {inspectResult.cloneUrl.replace('https://github.com/', '')}
              </span>
            </div>

            <RepositorySelector
              cloneUrl={inspectResult.cloneUrl}
              projects={inspectResult.projects}
              selectedDir={selectedDir}
              customDir={customDir}
              useCustomDir={useCustomDir}
              branch={branch}
              ttlMinutes={ttlMinutes}
              isSignedIn={Boolean(user)}
              envVars={envVars}
              onSelectDir={(dir) => {
                setSelectedDir(dir);
                setUseCustomDir(false);
              }}
              onChangeCustomDir={setCustomDir}
              onToggleCustomDir={() => setUseCustomDir((prev) => !prev)}
              onChangeBranch={setBranch}
              onChangeTtlMinutes={setTtlMinutes}
              onChangeEnvVars={setEnvVars}
            />

            {apiError && (
              <div className="flex items-start gap-2.5 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-3 text-[13px] text-[#F87171]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{apiError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#292929]">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setInspectResult(null);
                  setApiError(null);
                }}
                disabled={isDeploying}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => void handleDeploy()}
                isLoading={isDeploying}
                disabled={isDeploying || !canDeploy}
                className="gap-1.5"
              >
                {isDeploying ? (
                  'Deploying...'
                ) : !canDeploy ? (
                  'Enter frontend path to deploy'
                ) : (
                  <>
                    Deploy {activeDir === '.' ? 'root' : activeDir}{' '}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : !githubConnected ? (
          /* Signed in, GitHub not connected yet */
          <div className="rounded-[10px] border border-[#292929] bg-[#111111] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-[15px] font-semibold text-[#FAFAFA]">
                  Connect your GitHub account
                </div>
                <p className="text-[13px] text-[#A1A1AA]">
                  Import and deploy your public and private GitHub repositories directly from this page.
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                onClick={() => void connectGitHub('/new')}
                className="gap-2 shrink-0"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                  />
                </svg>
                <span>Connect GitHub</span>
              </Button>
            </div>

            <div className="border-t border-[#292929] pt-3">
              {!showPatInput ? (
                <button
                  type="button"
                  onClick={() => setShowPatInput(true)}
                  className="text-[12px] text-[#85858D] hover:text-[#FAFAFA] transition-colors"
                >
                  Or connect with a GitHub Personal Access Token
                </button>
              ) : (
                <form onSubmit={handleConnectWithToken} className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      type="password"
                      value={patToken}
                      onChange={(e) => {
                        setPatToken(e.target.value);
                        setPatError(null);
                      }}
                      placeholder="Paste GitHub token (ghp_... or github_pat_... with repo scope)"
                      className="flex-1 bg-[#0A0A0A] font-mono text-[12px]"
                      required
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="submit"
                        variant="outline"
                        size="sm"
                        isLoading={patSubmitting}
                        disabled={!patToken.trim() || patSubmitting}
                      >
                        Save token
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setShowPatInput(false);
                          setPatError(null);
                        }}
                        disabled={patSubmitting}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                  {patError && (
                    <p className="text-[12px] text-[#F87171]">{patError}</p>
                  )}
                </form>
              )}
            </div>
          </div>
        ) : (
          /* Signed in + GitHub Connected: exact Vercel /new repo picker */
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              {/* GitHub Account Selector */}
              <div ref={accountMenuRef} className="relative sm:w-56 shrink-0">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  className="flex h-10 w-full items-center justify-between gap-2 rounded-[8px] border border-[#292929] bg-[#111111] px-3 text-[13px] font-medium text-[#FAFAFA] hover:border-[#404040] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {githubAvatarUrl ? (
                      <img
                        src={githubAvatarUrl}
                        alt={githubUsername || 'GitHub'}
                        className="h-5 w-5 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <span className="h-5 w-5 rounded-full bg-[#171717] border border-[#292929] shrink-0" />
                    )}
                    <span className="truncate">{githubUsername || 'github'}</span>
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#85858D] shrink-0" />
                </button>

                {accountMenuOpen && (
                  <div className="absolute left-0 z-30 mt-1.5 w-full rounded-[8px] border border-[#292929] bg-[#171717] py-1 shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void loadGitHubRepos(true);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-[13px] text-[#FAFAFA] hover:bg-[#1C1C1C] text-left"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-[#A1A1AA]" />
                      Refresh repositories
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void disconnectGitHub();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-[13px] text-[#F87171] hover:bg-[#F87171]/10 text-left"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      Disconnect GitHub
                    </button>
                  </div>
                )}
              </div>

              {/* Search */}
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#85858D]" />
                <Input
                  value={repoSearch}
                  onChange={(e) => setRepoSearch(e.target.value)}
                  placeholder="Search..."
                  className="pl-9 bg-[#111111] text-[13px]"
                />
              </div>

              {/* Visibility filter */}
              <div className="inline-flex rounded-[8px] border border-[#292929] bg-[#111111] p-1 shrink-0 h-10 items-center">
                {(['all', 'public', 'private'] as RepoVisibilityFilter[]).map((vis) => (
                  <button
                    key={vis}
                    type="button"
                    onClick={() => setVisibilityFilter(vis)}
                    className={`px-2.5 py-1 rounded-[6px] text-[12px] font-medium capitalize transition-colors ${
                      visibilityFilter === vis
                        ? 'bg-[#1C1C1C] text-[#FAFAFA]'
                        : 'text-[#85858D] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {vis}
                  </button>
                ))}
              </div>
            </div>

            {apiError && (
              <div className="flex items-start gap-2.5 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-3 text-[13px] text-[#F87171]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{apiError}</span>
              </div>
            )}

            {reposLoading ? (
              <div className="flex items-center justify-center gap-2 py-14 rounded-[10px] border border-[#292929] bg-[#0A0A0A] text-[13px] text-[#A1A1AA]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading your GitHub repositories...</span>
              </div>
            ) : reposError ? (
              <div className="rounded-[10px] border border-[#F87171]/30 bg-[#F87171]/10 p-5 text-[13px] text-[#F87171] space-y-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{reposError}</span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void connectGitHub()}
                >
                  Reconnect GitHub
                </Button>
              </div>
            ) : filteredRepos.length === 0 ? (
              <div className="rounded-[10px] border border-[#292929] bg-[#0A0A0A] py-12 text-center text-[13px] text-[#85858D]">
                No repositories match your search.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="divide-y divide-[#292929] rounded-[10px] border border-[#292929] bg-[#0A0A0A] overflow-hidden">
                  {visibleRepos.map((repo) => {
                    const isThisInspecting = inspectingRepoUrl === repo.url;
                    return (
                      <div
                        key={repo.id}
                        className="flex items-center justify-between gap-4 px-4 py-3.5 hover:bg-[#111111] transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <ProjectIcon seed={repo.name} className="h-8 w-8" />
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span className="text-[14px] font-medium text-[#FAFAFA] truncate">
                              {repo.name}
                            </span>
                            {repo.private && (
                              <Lock
                                className="h-3.5 w-3.5 text-[#85858D] shrink-0"
                                aria-label="Private repository"
                              />
                            )}
                            <span className="text-[13px] text-[#85858D]">
                              · {formatShortDate(repo.updatedAt)}
                            </span>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          isLoading={isThisInspecting}
                          disabled={isInspecting}
                          onClick={() => void handleInspect(repo.url)}
                          className="shrink-0 px-4"
                        >
                          {isThisInspecting ? 'Importing...' : 'Import'}
                        </Button>
                      </div>
                    );
                  })}
                </div>

                {!isSearchingRepos && filteredRepos.length > 5 && (
                  <p className="text-[12px] text-[#85858D] px-1">
                    Showing the 5 most recent repositories out of {filteredRepos.length}. Use{' '}
                    <span className="text-[#A1A1AA]">Search...</span> to find older repositories.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
