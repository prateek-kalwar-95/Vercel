import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Folder,
  GitBranch,
  Globe,
  Lock,
  Plus,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  EnvVarDraft,
  GUEST_TTL_OPTIONS,
  parseDotEnvText,
  USER_TTL_OPTIONS,
} from '../lib/deploymentApi';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { GitHubIcon } from './ui/GitHubIcon';

export interface DetectedProject {
  dir: string;
  name: string;
  kind: 'frontend' | 'backend' | 'other';
  framework: string;
  hasBuildScript: boolean;
  buildScript?: string;
}

interface RepositorySelectorProps {
  cloneUrl: string;
  projects: DetectedProject[];
  selectedDir: string;
  customDir: string;
  useCustomDir: boolean;
  branch: string;
  ttlMinutes: number | null;
  isSignedIn: boolean;
  envVars: EnvVarDraft[];
  onSelectDir: (dir: string) => void;
  onChangeCustomDir: (dir: string) => void;
  onToggleCustomDir: () => void;
  onChangeBranch: (branch: string) => void;
  onChangeTtlMinutes: (minutes: number | null) => void;
  onChangeEnvVars: (vars: EnvVarDraft[]) => void;
}

export function RepositorySelector({
  cloneUrl,
  projects,
  selectedDir,
  customDir,
  useCustomDir,
  branch,
  ttlMinutes,
  isSignedIn,
  envVars,
  onSelectDir,
  onChangeCustomDir,
  onToggleCustomDir,
  onChangeBranch,
  onChangeTtlMinutes,
  onChangeEnvVars,
}: RepositorySelectorProps) {
  const [buildSettingsOpen, setBuildSettingsOpen] = useState(false);
  const [envOpen, setEnvOpen] = useState(false);
  const envFileRef = useRef<HTMLInputElement>(null);

  const frontendProjects = projects.filter((p) => p.kind === 'frontend');
  const nonFrontendProjects = projects.filter((p) => p.kind !== 'frontend');
  const activeDir = useCustomDir ? customDir.trim() : selectedDir;
  const selectedProject = projects.find((p) => p.dir === activeDir);
  const selectedFrontend = frontendProjects.find((p) => p.dir === activeDir);
  const ttlOptions = isSignedIn ? USER_TTL_OPTIONS : GUEST_TTL_OPTIONS;
  const configuredCount = envVars.filter((v) => v.key.trim().length > 0).length;

  const shortRepo = cloneUrl
    .replace(/^https?:\/\/github\.com\//, '')
    .replace(/\.git$/, '');

  const presetLabel = selectedFrontend
    ? selectedFrontend.framework
    : activeDir
    ? 'Custom / Static'
    : 'No frontend detected';

  const handlePasteEnv = (e: React.ClipboardEvent<HTMLInputElement>, rowIndex: number) => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('=') && !text.includes('\n')) return;
    const parsed = parseDotEnvText(text);
    if (parsed.length === 0) return;

    e.preventDefault();
    const next = [...envVars];
    next.splice(rowIndex, 1, ...parsed);
    onChangeEnvVars(next);
  };

  const handleImportEnvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseDotEnvText(text);
      if (parsed.length > 0) {
        const nonEmpty = envVars.filter((v) => v.key.trim() || v.value);
        onChangeEnvVars([...nonEmpty, ...parsed]);
        setEnvOpen(true);
      }
    } catch {
      // Ignore unreadable file
    }
  };

  return (
    <div className="space-y-5">
      {/* Importing from GitHub summary strip */}
      <div className="rounded-[8px] border border-[#292929] bg-[#141414] px-4 py-3 space-y-1.5">
        <div className="text-[12px] text-[#85858D]">Importing from GitHub</div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-[#FAFAFA]">
          <span className="inline-flex items-center gap-2 font-medium min-w-0">
            <GitHubIcon size={15} className="text-[#FAFAFA] shrink-0" />
            <span className="truncate">{shortRepo}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[#A1A1AA]">
            <GitBranch className="h-3.5 w-3.5 text-[#85858D]" />
            <span>{branch.trim() || 'main'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[#A1A1AA]">
            <Folder className="h-3.5 w-3.5 text-[#85858D]" />
            <span>{activeDir || 'not selected'}</span>
          </span>
        </div>
      </div>

      <p className="text-[13px] text-[#85858D]">
        Configure your frontend build settings, live duration, and environment variables.
      </p>

      {/* Row 1: Branch + Keep deployment live */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="deploy-branch" className="block text-[12px] font-medium text-[#85858D]">
            Branch
          </label>
          <div className="flex h-10 items-center gap-2 rounded-[8px] border border-[#292929] bg-[#111111] px-3 focus-within:border-[#3B82F6] focus-within:ring-2 focus-within:ring-[#3B82F6]/20 transition-colors">
            <GitBranch className="h-3.5 w-3.5 text-[#85858D] shrink-0" aria-hidden="true" />
            <input
              id="deploy-branch"
              type="text"
              value={branch}
              onChange={(e) => onChangeBranch(e.target.value)}
              placeholder="main"
              className="w-full bg-transparent font-mono text-[13px] text-[#FAFAFA] placeholder:text-[#85858D] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="deploy-ttl-select" className="block text-[12px] font-medium text-[#85858D]">
            Keep deployment live
          </label>
          <div className="relative">
            <select
              id="deploy-ttl-select"
              aria-label="Keep deployment live duration"
              value={ttlMinutes === null ? 'permanent' : String(ttlMinutes)}
              onChange={(e) => {
                const val = e.target.value;
                onChangeTtlMinutes(val === 'permanent' ? null : Number(val));
              }}
              className="h-10 w-full appearance-none rounded-[8px] border border-[#292929] bg-[#111111] pl-3 pr-8 text-[13px] font-medium text-[#FAFAFA] transition-colors hover:border-[#404040] focus-visible:outline-none focus-visible:border-[#3B82F6] focus-visible:ring-2 focus-visible:ring-[#3B82F6]/20 cursor-pointer"
            >
              {ttlOptions.map((option) => {
                const optionValue = option.minutes === null ? 'permanent' : String(option.minutes);
                return (
                  <option
                    key={optionValue}
                    value={optionValue}
                    className="bg-[#111111] text-[#FAFAFA]"
                  >
                    {option.label}
                  </option>
                );
              })}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#85858D]"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      <div className="border-t border-[#222222]" />

      {/* Row 2: Root Directory + Application Preset */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="root-directory-field"
              className="block text-[12px] font-medium text-[#85858D]"
            >
              Root Directory
            </label>
            {frontendProjects.length > 0 && (
              <button
                type="button"
                onClick={onToggleCustomDir}
                className="text-[11px] text-[#85858D] hover:text-[#FAFAFA] transition-colors"
              >
                {useCustomDir ? 'Use detected' : 'Edit'}
              </button>
            )}
          </div>

          {frontendProjects.length > 0 && !useCustomDir ? (
            frontendProjects.length === 1 ? (
              <div
                id="root-directory-field"
                className="flex h-10 items-center gap-2 rounded-[8px] border border-[#292929] bg-[#111111] px-3 text-[13px] font-mono text-[#FAFAFA]"
              >
                <Folder className="h-3.5 w-3.5 text-[#85858D] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {selectedDir === '.' ? './ (root)' : selectedDir}
                </span>
              </div>
            ) : (
              <div className="relative">
                <Folder
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#85858D]"
                  aria-hidden="true"
                />
                <select
                  id="root-directory-field"
                  value={selectedDir}
                  onChange={(e) => onSelectDir(e.target.value)}
                  className="h-10 w-full appearance-none rounded-[8px] border border-[#292929] bg-[#111111] pl-9 pr-8 font-mono text-[13px] text-[#FAFAFA] hover:border-[#404040] focus-visible:outline-none focus-visible:border-[#3B82F6] cursor-pointer"
                >
                  {frontendProjects.map((proj) => (
                    <option key={proj.dir} value={proj.dir} className="bg-[#111111]">
                      {proj.dir === '.' ? './ (root)' : proj.dir}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#85858D]"
                  aria-hidden="true"
                />
              </div>
            )
          ) : (
            <div className="flex h-10 items-center gap-2 rounded-[8px] border border-[#292929] bg-[#111111] px-3 focus-within:border-[#3B82F6] focus-within:ring-2 focus-within:ring-[#3B82F6]/20 transition-colors">
              <Folder className="h-3.5 w-3.5 text-[#85858D] shrink-0" aria-hidden="true" />
              <input
                id="root-directory-field"
                type="text"
                value={customDir}
                onChange={(e) => onChangeCustomDir(e.target.value)}
                placeholder="e.g. client, apps/web, . (root)"
                className="w-full bg-transparent font-mono text-[13px] text-[#FAFAFA] placeholder:text-[#85858D] focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-[12px] font-medium text-[#85858D]">Application Preset</div>
          <div className="flex h-10 items-center justify-between gap-2 rounded-[8px] border border-[#292929] bg-[#111111] px-3 text-[13px] text-[#FAFAFA]">
            <span className="flex items-center gap-2 min-w-0">
              <Globe
                className={`h-3.5 w-3.5 shrink-0 ${
                  selectedFrontend ? 'text-[#4ADE80]' : 'text-[#85858D]'
                }`}
                aria-hidden="true"
              />
              <span className="truncate font-medium">{presetLabel}</span>
            </span>
            {selectedFrontend && (
              <span className="text-[11px] font-medium text-[#4ADE80] shrink-0">Frontend</span>
            )}
          </div>
        </div>
      </div>

      {/* Missing Frontend Code Warning */}
      {frontendProjects.length === 0 && (
        <div className="rounded-[8px] border border-[#FBBF24]/30 bg-[#FBBF24]/10 p-3.5 space-y-1.5">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#FBBF24]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>No frontend code was found in this repository.</span>
          </div>
          {nonFrontendProjects.length > 0 && (
            <p className="text-[12px] text-[#FAFAFA]/85">
              Detected only non-frontend folder(s):{' '}
              <span className="font-mono">
                {nonFrontendProjects
                  .map((p) => `${p.dir === '.' ? 'root' : p.dir} (${p.framework})`)
                  .join(', ')}
              </span>
              . PushPort builds and hosts frontend / static apps only.
            </p>
          )}
          <p className="text-[12px] text-[#A1A1AA]">
            Enter the exact folder path or paste the GitHub tree URL in{' '}
            <strong className="text-[#FAFAFA]">Root Directory</strong> above (for example:{' '}
            <code className="font-mono text-[#FAFAFA]">client</code> or{' '}
            <code className="font-mono text-[#FAFAFA]">
              https://github.com/user/repo/tree/main/client
            </code>
            ).
          </p>
        </div>
      )}

      {selectedProject?.kind === 'backend' && (
        <div className="flex items-start gap-2.5 rounded-[8px] border border-[#FBBF24]/25 bg-[#FBBF24]/10 p-3 text-[12px] text-[#FBBF24]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <strong className="font-mono">{selectedProject.dir}</strong> appears to be a backend
            service ({selectedProject.framework}). PushPort serves static builds (
            <code className="font-mono">dist/</code>, <code className="font-mono">build/</code>,{' '}
            <code className="font-mono">out/</code>).
          </span>
        </div>
      )}

      {/* Accordion Cards: Build & Output Settings + Environment Variables */}
      <div className="space-y-2.5">
        {/* Build and Output Settings */}
        <div className="rounded-[8px] border border-[#292929] bg-[#111111] overflow-hidden">
          <button
            type="button"
            onClick={() => setBuildSettingsOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#171717]/60 transition-colors"
          >
            <span className="flex items-center gap-2 text-[13px] font-medium text-[#FAFAFA]">
              {buildSettingsOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[#85858D]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[#85858D]" />
              )}
              <span>Build and Output Settings</span>
            </span>
            <span className="text-[11px] font-mono text-[#85858D]">
              {selectedFrontend?.framework === 'Static HTML'
                ? 'Static files'
                : selectedFrontend?.hasBuildScript
                ? 'npm run build'
                : 'Auto'}
            </span>
          </button>

          {buildSettingsOpen && (
            <div className="border-t border-[#292929] bg-[#0A0A0A] px-4 py-3.5 space-y-3 text-[12px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="text-[#85858D]">Build Command</div>
                  <div className="rounded-[6px] border border-[#292929] bg-[#111111] px-2.5 py-1.5 font-mono text-[#FAFAFA] truncate">
                    {selectedFrontend?.framework === 'Static HTML'
                      ? 'None (plain HTML/CSS/JS)'
                      : selectedFrontend?.hasBuildScript
                      ? `npm run build (${selectedFrontend.buildScript})`
                      : 'npm install && npm run build'}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[#85858D]">Output Directory</div>
                  <div className="rounded-[6px] border border-[#292929] bg-[#111111] px-2.5 py-1.5 font-mono text-[#FAFAFA]">
                    dist / build / out
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-[#85858D]">
                Runs inside an isolated non-root Docker container and publishes static output to Cloudflare R2.
              </p>
            </div>
          )}
        </div>

        {/* Environment Variables */}
        <div className="rounded-[8px] border border-[#292929] bg-[#111111] overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setEnvOpen((prev) => !prev);
              if (!envOpen && envVars.length === 0) {
                onChangeEnvVars([{ key: '', value: '', isSecret: false }]);
              }
            }}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#171717]/60 transition-colors"
          >
            <span className="flex items-center gap-2 text-[13px] font-medium text-[#FAFAFA]">
              {envOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[#85858D]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[#85858D]" />
              )}
              <span>Environment Variables</span>
            </span>
            {configuredCount > 0 && (
              <span className="rounded-full border border-[#292929] bg-[#171717] px-2 py-0.5 text-[11px] font-mono text-[#A1A1AA]">
                {configuredCount}
              </span>
            )}
          </button>

          {envOpen && (
            <div className="border-t border-[#292929] bg-[#0A0A0A] p-3.5 space-y-2.5">
              <p className="text-[11px] text-[#85858D]">
                Optional <code className="font-mono text-[#A1A1AA]">VITE_*</code> /{' '}
                <code className="font-mono text-[#A1A1AA]">REACT_APP_*</code> keys injected at
                build time. Paste <code className="font-mono">.env</code> lines into any Key field.
              </p>

              <div className="space-y-2">
                {envVars.map((row, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center"
                  >
                    <Input
                      value={row.key}
                      onChange={(e) => {
                        const val = e.target.value;
                        onChangeEnvVars(
                          envVars.map((item, i) => (i === idx ? { ...item, key: val } : item))
                        );
                      }}
                      onPaste={(e) => handlePasteEnv(e, idx)}
                      placeholder="VITE_API_URL"
                      className="sm:w-44 font-mono text-[12px] h-9 bg-[#111111]"
                    />
                    <Input
                      type={row.isSecret ? 'password' : 'text'}
                      value={row.value}
                      onChange={(e) => {
                        const val = e.target.value;
                        onChangeEnvVars(
                          envVars.map((item, i) => (i === idx ? { ...item, value: val } : item))
                        );
                      }}
                      placeholder="Value"
                      className="flex-1 font-mono text-[12px] h-9 bg-[#111111]"
                    />
                    <div className="flex items-center gap-1 shrink-0 justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeEnvVars(
                            envVars.map((item, i) =>
                              i === idx ? { ...item, isSecret: !item.isSecret } : item
                            )
                          )
                        }
                        title={
                          row.isSecret
                            ? 'Secret (masked after save) — click to switch to Config'
                            : 'Config (readable after save) — click to mark as Secret'
                        }
                        className={`h-9 px-2 rounded-[6px] border text-[11px] inline-flex items-center gap-1 transition-colors ${
                          row.isSecret
                            ? 'border-[#FBBF24]/30 bg-[#FBBF24]/10 text-[#FBBF24]'
                            : 'border-[#292929] bg-[#111111] text-[#85858D] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {row.isSecret ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Unlock className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeEnvVars(envVars.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove variable"
                        className="h-9 px-2 rounded-[6px] border border-[#292929] bg-[#111111] text-[#85858D] hover:text-[#F87171] hover:border-[#F87171]/30 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onChangeEnvVars([...envVars, { key: '', value: '', isSecret: false }])
                  }
                  className="gap-1 h-8 text-[12px]"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </Button>
                <input
                  ref={envFileRef}
                  type="file"
                  accept=".env,.txt,text/plain"
                  onChange={(e) => void handleImportEnvFile(e)}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => envFileRef.current?.click()}
                  className="gap-1 h-8 text-[12px]"
                >
                  <Upload className="h-3 w-3" />
                  Import .env
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
