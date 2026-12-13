import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Link as LinkIcon,
  Loader2,
  Lock,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { API_BASE } from '../lib/config';
import { fetchGitHubRepos, GitHubRepoItem } from '../lib/deploymentApi';
import { getAuthHeaders } from '../lib/supabase';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { ProjectIcon } from './ProjectIcon';
import { DetectedProject, RepositorySelector } from './RepositorySelector';

interface InspectResponse {
  cloneUrl: string;
  branch?: string;
  suggestedDir?: string;
  projects: DetectedProject[];
}

interface ImportRepositoryModalProps {
  open: boolean;
  onClose: () => void;
}

type RepoVisibilityFilter = 'all' | 'public' | 'private';

function validateRepoUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return 'Only http and https repository URLs are supported.';
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      return 'Include both owner and repository name (e.g. github.com/user/repo).';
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

export function ImportRepositoryModal({ open, onClose }: ImportRepositoryModalProps) {
  const {
    user,
    githubConnected,
    githubUsername,
    githubAvatarUrl,
    openAuthModal,
    connectGitHub,
    refreshGitHubStatus,
  } = useAuth();

  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [repoSearch, setRepoSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<RepoVisibilityFilter>('all');

  const [repoUrl, setRepoUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectingRepoUrl, setInspectingRepoUrl] = useState<string | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);
  const [inspectResult, setInspectResult] = useState<InspectResponse | null>(null);
  const [selectedDir, setSelectedDir] = useState('.');
  const [customDir, setCustomDir] = useState('');
  const [useCustomDir, setUseCustomDir] = useState(false);
  const [branch, setBranch] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const addDeployment = useStore((state) => state.addDeployment);
  const showToast = useToast((state) => state.showToast);

  const validationError = touched ? validateRepoUrl(repoUrl) : null;
  const isUrlValid = Boolean(repoUrl.trim()) && validateRepoUrl(repoUrl) === null;

  const loadGitHubRepos = useCallback(async () => {
    setReposLoading(true);
    setReposError(null);
    try {
      const data = await fetchGitHubRepos();
      setRepos(data.repos || []);
    } catch (err: any) {
      if (err.code === 'GITHUB_REAUTH' || err.code === 'GITHUB_NOT_CONNECTED') {
        void refreshGitHubStatus();
      }
      setReposError(err.message || 'Failed to load GitHub repositories.');
    } finally {
      setReposLoading(false);
    }
  }, [refreshGitHubStatus]);

  useEffect(() => {
    if (!open) return;

    setApiError(null);
    setInspectResult(null);
    setInspectingRepoUrl(null);

    if (user && githubConnected) {
      void loadGitHubRepos();
    } else {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [open, user, githubConnected, loadGitHubRepos]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isInspecting && !isDeploying) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isInspecting, isDeploying, onClose]);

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

  if (!open) return null;

  const handleInspect = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? repoUrl).trim();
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
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/inspect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ repoUrl: target }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Inspection failed (${res.status})`);
      }

      const result = data as InspectResponse;
      setInspectResult(result);
      setBranch(result.branch || '');

      const suggested = result.suggestedDir;
      const matchingSuggested = suggested
        ? result.projects.find((p) => p.dir === suggested)
        : undefined;
      const firstFrontend = result.projects.find((p) => p.kind === 'frontend');

      if (matchingSuggested) {
        setSelectedDir(matchingSuggested.dir);
        setUseCustomDir(false);
      } else if (suggested) {
        setSelectedDir(suggested);
        setCustomDir(suggested);
        setUseCustomDir(true);
      } else if (firstFrontend) {
        setSelectedDir(firstFrontend.dir);
        setUseCustomDir(false);
      } else if (result.projects.length > 0) {
        setSelectedDir(result.projects[0].dir);
        setUseCustomDir(false);
      } else {
        setSelectedDir('.');
        setUseCustomDir(false);
      }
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

    const effectiveDir = useCustomDir ? customDir.trim() || '.' : selectedDir;

    setIsDeploying(true);
    setApiError(null);

    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/deploy`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          repoUrl: targetUrl,
          rootDir: effectiveDir === '.' ? '' : effectiveDir,
          branch: branch.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Server error: ${res.status}`);
      }

      const id: string = data.id;
      const cleanUrl = (data.cloneUrl || targetUrl).replace(/\.git$/i, '');
      const baseRepoName = cleanUrl.split('/').pop() || 'unknown-repo';
      const displayName =
        effectiveDir && effectiveDir !== '.' ? `${baseRepoName}/${effectiveDir}` : baseRepoName;

      addDeployment({
        id,
        userId: user?.id || null,
        repoUrl: cleanUrl,
        repoName: displayName,
        rootDir: effectiveDir === '.' ? '' : effectiveDir,
        branch: branch.trim() || undefined,
        aliasId: data.aliasId || id,
        expiresAt: data.expiresAt || null,
        status: 'CLONING',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Deployment initiated — ID: ${id}`,
          `[System] Repository: ${cleanUrl}`,
          `[System] Target directory: ${effectiveDir || '.'}${
            branch.trim() ? ` (branch: ${branch.trim()})` : ''
          }`,
        ],
      });

      showToast('Deployment started', 'success');
      onClose();
      navigate(`/deployments/${id}`, { replace: location.pathname === '/new' });
    } catch (err: any) {
      setApiError(err.message || 'Failed to start deployment. Ensure the API server is running.');
    } finally {
      setIsDeploying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectResult) {
      await handleInspect();
    } else {
      await handleDeploy();
    }
  };

  const activeDir = useCustomDir ? customDir.trim() || '.' : selectedDir;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm transition-opacity duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={() => !isInspecting && !isDeploying && onClose()}
    >
      <div
        className="w-full max-w-[660px] rounded-[10px] border border-[#292929] bg-[#111111] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="flex flex-col min-h-0">
          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto dark-scrollbar">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2
                  id="import-modal-title"
                  className="text-[20px] font-semibold tracking-[-0.02em] text-[#FAFAFA]"
                >
                  Import Git Repository
                </h2>
                <p className="text-[13px] text-[#A1A1AA]">
                  {user && githubConnected
                    ? 'Enter a Git repository URL or import directly from your GitHub account.'
                    : 'Paste a public GitHub URL for a 6-hour guest deploy, or sign in to connect GitHub.'}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={isInspecting || isDeploying}
                aria-label="Close modal"
                title="Close (Esc)"
                className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Back link when inspecting a selected repo */}
            {inspectResult && (
              <button
                type="button"
                onClick={() => {
                  setInspectResult(null);
                  setApiError(null);
                }}
                className="inline-flex items-center gap-1.5 text-[12px] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to repository selection
              </button>
            )}

            {/* Top URL Input Bar (always accessible) */}
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <LinkIcon
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#85858D]"
                    aria-hidden="true"
                  />
                  <Input
                    ref={inputRef}
                    id="modal-repo-url"
                    type="url"
                    placeholder="Enter a git repository URL..."
                    value={repoUrl}
                    onChange={(e) => {
                      setRepoUrl(e.target.value);
                      setInspectResult(null);
                      setApiError(null);
                    }}
                    onBlur={() => setTouched(true)}
                    className="pl-9 font-mono text-[13px]"
                    aria-invalid={Boolean(validationError)}
                  />
                </div>
                <Button
                  type="button"
                  variant={inspectResult ? 'outline' : 'primary'}
                  disabled={!isUrlValid || isInspecting}
                  isLoading={isInspecting && !inspectingRepoUrl}
                  onClick={() => void handleInspect()}
                  className="h-10 shrink-0 gap-1.5 px-4"
                >
                  {isInspecting && !inspectingRepoUrl
                    ? 'Inspecting...'
                    : inspectResult
                    ? 'Re-scan'
                    : 'Inspect'}
                </Button>
              </div>
              {validationError && (
                <p className="text-[12px] text-[#F87171]">{validationError}</p>
              )}
            </div>

            {/* Below URL Bar (when not yet inspecting folders) */}
            {!inspectResult && (
              <>
                {!user ? (
                  /* Guest / Not Logged In State */
                  <div className="rounded-[8px] border border-[#292929] bg-[#0A0A0A] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-[14px] font-medium text-[#FAFAFA]">
                        Sign in to connect GitHub
                      </div>
                      <p className="text-[13px] text-[#85858D] leading-relaxed">
                        Sign in first to connect your GitHub account, import public &amp; private
                        repositories, and keep deployments permanently.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          onClose();
                          openAuthModal('signup');
                        }}
                      >
                        Sign up
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          onClose();
                          openAuthModal('signin');
                        }}
                      >
                        Sign in
                      </Button>
                    </div>
                  </div>
                ) : !githubConnected ? (
                  /* Signed in, GitHub not connected yet */
                  <div className="rounded-[8px] border border-[#292929] bg-[#0A0A0A] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-[14px] font-medium text-[#FAFAFA]">
                        Connect your GitHub account
                      </div>
                      <p className="text-[13px] text-[#85858D] leading-relaxed">
                        Authorize GitHub to list and deploy both your public and private
                        repositories in one click.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      onClick={() => void connectGitHub()}
                      className="gap-2 shrink-0"
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path
                          fillRule="evenodd"
                          clipRule="evenodd"
                          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                        />
                      </svg>
                      <span>Connect GitHub</span>
                    </Button>
                  </div>
                ) : (
                  /* Signed in + GitHub Connected (Vercel-style repo list) */
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      {/* GitHub Account Badge */}
                      <div className="inline-flex items-center gap-2 h-10 px-3 rounded-[8px] border border-[#292929] bg-[#0A0A0A] text-[13px] font-medium text-[#FAFAFA] shrink-0">
                        {githubAvatarUrl ? (
                          <img
                            src={githubAvatarUrl}
                            alt={githubUsername || 'GitHub'}
                            className="h-5 w-5 rounded-full object-cover"
                          />
                        ) : (
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden="true"
                          >
                            <path
                              fillRule="evenodd"
                              clipRule="evenodd"
                              d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                            />
                          </svg>
                        )}
                        <span className="truncate max-w-[140px]">
                          {githubUsername || 'github'}
                        </span>
                      </div>

                      {/* Search */}
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#85858D]" />
                        <Input
                          value={repoSearch}
                          onChange={(e) => setRepoSearch(e.target.value)}
                          placeholder="Search..."
                          className="pl-9 text-[13px]"
                        />
                      </div>

                      {/* Visibility Filter */}
                      <div className="inline-flex rounded-[8px] border border-[#292929] bg-[#0A0A0A] p-1 shrink-0 h-10 items-center">
                        {(['all', 'public', 'private'] as RepoVisibilityFilter[]).map((vis) => (
                          <button
                            key={vis}
                            type="button"
                            onClick={() => setVisibilityFilter(vis)}
                            className={`px-2.5 py-1 rounded-[6px] text-[12px] font-medium capitalize transition-colors ${
                              visibilityFilter === vis
                                ? 'bg-[#171717] text-[#FAFAFA]'
                                : 'text-[#85858D] hover:text-[#FAFAFA]'
                            }`}
                          >
                            {vis}
                          </button>
                        ))}
                      </div>
                    </div>

                    {reposLoading ? (
                      <div className="flex items-center justify-center gap-2 py-12 rounded-[8px] border border-[#292929] bg-[#0A0A0A] text-[13px] text-[#A1A1AA]">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Loading your repositories...</span>
                      </div>
                    ) : reposError ? (
                      <div className="rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-4 text-[13px] text-[#F87171] space-y-2.5">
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
                      <div className="rounded-[8px] border border-[#292929] bg-[#0A0A0A] py-10 text-center text-[13px] text-[#85858D]">
                        No repositories found.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#292929] rounded-[8px] border border-[#292929] bg-[#0A0A0A] max-h-[280px] overflow-y-auto dark-scrollbar">
                        {filteredRepos.map((repo) => {
                          const isThisInspecting = inspectingRepoUrl === repo.url;
                          return (
                            <div
                              key={repo.id}
                              className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#1C1C1C]/60 transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <ProjectIcon seed={repo.name} className="h-8 w-8" />
                                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                  <span className="text-[14px] font-medium text-[#FAFAFA] truncate">
                                    {repo.name}
                                  </span>
                                  {repo.private && (
                                    <Lock
                                      className="h-3.5 w-3.5 text-[#85858D] shrink-0"
                                      aria-label="Private repository"
                                    />
                                  )}
                                  <span className="text-[12px] text-[#85858D]">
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
                                className="shrink-0"
                              >
                                {isThisInspecting ? 'Loading...' : 'Import'}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Detected folders after inspection */}
            {inspectResult && (
              <RepositorySelector
                cloneUrl={inspectResult.cloneUrl}
                projects={inspectResult.projects}
                selectedDir={selectedDir}
                customDir={customDir}
                useCustomDir={useCustomDir}
                branch={branch}
                onSelectDir={(dir) => {
                  setSelectedDir(dir);
                  setUseCustomDir(false);
                }}
                onChangeCustomDir={setCustomDir}
                onToggleCustomDir={() => setUseCustomDir((prev) => !prev)}
                onChangeBranch={setBranch}
              />
            )}

            {apiError && (
              <div className="flex items-start gap-2.5 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-3 text-[13px] text-[#F87171]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{apiError}</span>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-4 border-t border-[#292929] bg-[#0A0A0A]/50 shrink-0">
            <span className="text-[12px] text-[#85858D]">
              {user ? 'Saved to your account' : 'Guest deploy · auto-deletes after 6 hours'}
            </span>
            <div className="flex items-center gap-2.5 ml-auto">
              <Button
                type="button"
                variant="ghost"
                onClick={onClose}
                disabled={isInspecting || isDeploying}
              >
                Cancel
              </Button>

              {inspectResult && (
                <Button
                  type="submit"
                  variant="primary"
                  disabled={isDeploying || isInspecting}
                  isLoading={isDeploying}
                  className="gap-1.5"
                >
                  {isDeploying ? (
                    'Deploying...'
                  ) : (
                    <>
                      Deploy {activeDir === '.' ? 'root' : activeDir}{' '}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </Button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
