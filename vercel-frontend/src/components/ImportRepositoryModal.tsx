import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Link as LinkIcon, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { DetectedProject, RepositorySelector } from './RepositorySelector';

import { API_BASE } from '../lib/config';
import { getAuthHeaders } from '../lib/supabase';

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

export function ImportRepositoryModal({ open, onClose }: ImportRepositoryModalProps) {
  const [repoUrl, setRepoUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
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
  const { user } = useAuth();
  const addDeployment = useStore((state) => state.addDeployment);
  const showToast = useToast((state) => state.showToast);

  const validationError = touched ? validateRepoUrl(repoUrl) : null;
  const isUrlValid = Boolean(repoUrl.trim()) && validateRepoUrl(repoUrl) === null;

  // Reset state and focus input when modal opens
  useEffect(() => {
    if (!open) return;

    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isInspecting && !isDeploying) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, isInspecting, isDeploying, onClose]);

  if (!open) return null;

  const handleInspect = async () => {
    setTouched(true);
    const err = validateRepoUrl(repoUrl);
    if (!repoUrl.trim() || err || isInspecting) return;

    setIsInspecting(true);
    setApiError(null);

    try {
      const res = await fetch(`${API_BASE}/inspect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl: repoUrl.trim() }),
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
        className="w-full max-w-[580px] rounded-[10px] border border-[#292929] bg-[#111111] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="flex flex-col min-h-0">
          <div className="p-5 sm:p-6 space-y-5 overflow-y-auto dark-scrollbar">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                    className="text-[#FAFAFA] shrink-0"
                  >
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                    />
                  </svg>
                  <h2
                    id="import-modal-title"
                    className="text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]"
                  >
                    Import Git repository
                  </h2>
                </div>
                <p className="text-[13px] text-[#A1A1AA]">
                  Paste a GitHub repository or folder URL to choose what to deploy.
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

            {/* Repository URL Input */}
            <div className="space-y-2">
              <label
                htmlFor="modal-repo-url"
                className="block text-[13px] font-medium text-[#FAFAFA]"
              >
                Repository URL
              </label>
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
                    placeholder="https://github.com/username/repository"
                    value={repoUrl}
                    onChange={(e) => {
                      setRepoUrl(e.target.value);
                      setInspectResult(null);
                      setApiError(null);
                    }}
                    onBlur={() => setTouched(true)}
                    className="pl-9 font-mono text-[13px]"
                    aria-invalid={Boolean(validationError)}
                    required
                  />
                </div>
                {inspectResult && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleInspect}
                    isLoading={isInspecting}
                    className="h-10 shrink-0 gap-1.5"
                    title="Re-scan repository"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Re-scan
                  </Button>
                )}
              </div>

              {validationError ? (
                <p className="text-[12px] text-[#F87171]">{validationError}</p>
              ) : (
                <p className="text-[12px] text-[#85858D]">
                  We’ll check for frontend and backend folders.
                </p>
              )}
            </div>

            {/* Detected folders */}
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

            {!inspectResult ? (
              <Button
                type="submit"
                variant="primary"
                disabled={!isUrlValid || isInspecting}
                isLoading={isInspecting}
                className="gap-1.5"
              >
                {isInspecting ? (
                  'Inspecting...'
                ) : (
                  <>
                    Inspect repository <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </Button>
            ) : (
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
