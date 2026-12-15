import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  FolderGit2,
  Globe,
  KeyRound,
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
  const [envOpen, setEnvOpen] = useState(false);
  const envFileRef = useRef<HTMLInputElement>(null);

  const frontendProjects = projects.filter((p) => p.kind === 'frontend');
  const nonFrontendProjects = projects.filter((p) => p.kind !== 'frontend');
  const activeDir = useCustomDir ? customDir.trim() : selectedDir;
  const selectedProject = projects.find((p) => p.dir === activeDir);
  const ttlOptions = isSignedIn ? USER_TTL_OPTIONS : GUEST_TTL_OPTIONS;
  const configuredCount = envVars.filter((v) => v.key.trim().length > 0).length;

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
    <div className="space-y-4 pt-4 border-t border-[#292929]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-[#FAFAFA] flex items-center gap-2">
            <FolderGit2 className="h-4 w-4 text-[#4ADE80] shrink-0" />
            <span>Select frontend directory</span>
          </h3>
          <p className="text-[12px] text-[#85858D] mt-0.5 truncate">
            {frontendProjects.length > 0
              ? `${frontendProjects.length} frontend ${
                  frontendProjects.length === 1 ? 'app' : 'apps'
                } found in `
              : 'No frontend code found in '}
            <span className="font-mono text-[#A1A1AA]">
              {cloneUrl.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '')}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="deploy-branch" className="text-[12px] text-[#85858D]">
            Branch
          </label>
          <Input
            id="deploy-branch"
            value={branch}
            onChange={(e) => onChangeBranch(e.target.value)}
            placeholder="main"
            className="h-8 w-28 text-[12px] font-mono bg-[#0A0A0A]"
          />
        </div>
      </div>

      {frontendProjects.length > 0 ? (
        <div className="grid gap-2 max-h-[240px] overflow-y-auto dark-scrollbar pr-0.5">
          {frontendProjects.map((project) => {
            const isSelected = !useCustomDir && selectedDir === project.dir;

            return (
              <button
                key={project.dir}
                type="button"
                onClick={() => onSelectDir(project.dir)}
                className={`w-full text-left rounded-[8px] border p-3 transition-colors duration-150 flex items-start justify-between gap-3 ${
                  isSelected
                    ? 'border-[#FAFAFA]/50 bg-[#171717]'
                    : 'border-[#292929] bg-[#0A0A0A] hover:border-[#404040] hover:bg-[#171717]/60'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 h-8 w-8 rounded-[6px] border border-[#4ADE80]/30 bg-[#4ADE80]/10 text-[#4ADE80] flex items-center justify-center shrink-0">
                    <Globe className="h-4 w-4" />
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] font-medium text-[#FAFAFA]">
                        {project.dir === '.' ? '/ (Repository root)' : project.dir}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-[6px] border border-[#4ADE80]/25 bg-[#4ADE80]/10 text-[#4ADE80] font-medium">
                        {project.framework}
                      </span>
                      <span className="text-[11px] text-[#4ADE80]">Frontend</span>
                    </div>
                    <p className="text-[12px] text-[#85858D] mt-1 truncate font-mono">
                      {project.hasBuildScript
                        ? `npm run build (${project.buildScript})`
                        : project.framework === 'Static HTML'
                        ? 'Static site (index.html — no build step required)'
                        : 'No build script in package.json'}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 mt-1">
                  {isSelected ? (
                    <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" />
                  ) : (
                    <div className="h-4 w-4 rounded-full border border-[#404040]" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[8px] border border-[#FBBF24]/30 bg-[#FBBF24]/10 p-3.5 space-y-2">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#FBBF24]">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>No frontend code was found in this repository.</span>
          </div>
          {nonFrontendProjects.length > 0 && (
            <p className="text-[12px] text-[#FAFAFA]/80">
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
            If your frontend lives in a subfolder or different GitHub location, enter the exact
            folder path or paste the GitHub folder URL below (for example:{' '}
            <code className="font-mono text-[#FAFAFA]">
              https://github.com/user/repo/tree/main/client
            </code>
            ).
          </p>
        </div>
      )}

      <div className="space-y-2">
        {frontendProjects.length > 0 && (
          <button
            type="button"
            onClick={onToggleCustomDir}
            className="text-[12px] text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors underline underline-offset-4"
          >
            {useCustomDir ? 'Choose from detected folders' : 'Or enter a custom frontend path'}
          </button>
        )}

        {(useCustomDir || frontendProjects.length === 0) && (
          <div className="space-y-1">
            {frontendProjects.length === 0 && (
              <label
                htmlFor="custom-frontend-dir"
                className="block text-[12px] font-medium text-[#FAFAFA]"
              >
                Exact frontend folder path or GitHub tree URL
              </label>
            )}
            <Input
              id="custom-frontend-dir"
              value={customDir}
              onChange={(e) => onChangeCustomDir(e.target.value)}
              placeholder={
                frontendProjects.length === 0
                  ? 'e.g. client, apps/web, . (root), or https://github.com/.../tree/main/frontend'
                  : 'e.g. frontend or apps/web (leave blank for root)'
              }
              className="font-mono text-[13px]"
            />
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-[#292929]">
        <div className="space-y-0.5">
          <label
            htmlFor="deploy-ttl-select"
            className="flex items-center gap-1.5 text-[13px] font-medium text-[#FAFAFA]"
          >
            <Clock className="h-3.5 w-3.5 text-[#A1A1AA]" />
            <span>Keep deployment live</span>
          </label>
          <p className="text-[11px] text-[#85858D]">
            {isSignedIn
              ? 'Permanent by default, or auto-delete after up to 2 days.'
              : 'Auto-deletes after selected time (max 3 hours without sign-in).'}
          </p>
        </div>

        <div className="relative sm:w-56 shrink-0">
          <select
            id="deploy-ttl-select"
            aria-label="Keep deployment live duration"
            value={ttlMinutes === null ? 'permanent' : String(ttlMinutes)}
            onChange={(e) => {
              const val = e.target.value;
              onChangeTtlMinutes(val === 'permanent' ? null : Number(val));
            }}
            className="h-9 w-full appearance-none rounded-[8px] border border-[#292929] bg-[#0A0A0A] pl-3 pr-8 text-[13px] font-medium text-[#FAFAFA] transition-colors hover:border-[#404040] focus-visible:outline-none focus-visible:border-[#3B82F6] focus-visible:ring-2 focus-visible:ring-[#3B82F6]/25 cursor-pointer"
          >
            {ttlOptions.map((option) => {
              const optionValue = option.minutes === null ? 'permanent' : String(option.minutes);
              return (
                <option key={optionValue} value={optionValue} className="bg-[#111111] text-[#FAFAFA]">
                  {option.label}
                </option>
              );
            })}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#85858D]"
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Collapsible Pre-Deploy Environment Variables */}
      <div className="pt-3 border-t border-[#292929] space-y-3">
        <button
          type="button"
          onClick={() => {
            setEnvOpen((prev) => !prev);
            if (!envOpen && envVars.length === 0) {
              onChangeEnvVars([{ key: '', value: '', isSecret: false }]);
            }
          }}
          className="flex w-full items-center justify-between gap-2 text-left group"
        >
          <div className="flex items-center gap-2 text-[13px] font-medium text-[#FAFAFA]">
            <KeyRound className="h-3.5 w-3.5 text-[#A1A1AA]" />
            <span>Environment Variables</span>
            {configuredCount > 0 && (
              <span className="rounded-full border border-[#292929] bg-[#171717] px-2 py-0.5 text-[11px] font-mono text-[#A1A1AA]">
                {configuredCount}
              </span>
            )}
          </div>
          <ChevronDown
            className={`h-3.5 w-3.5 text-[#85858D] transition-transform duration-150 ${
              envOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {envOpen && (
          <div className="space-y-2.5 rounded-[8px] border border-[#292929] bg-[#0A0A0A] p-3">
            <p className="text-[11px] text-[#85858D]">
              Optional <code className="font-mono text-[#A1A1AA]">VITE_*</code> /{' '}
              <code className="font-mono text-[#A1A1AA]">REACT_APP_*</code> keys injected at
              build time. Paste <code className="font-mono">.env</code> lines into any Key field.
            </p>

            <div className="space-y-2">
              {envVars.map((row, idx) => (
                <div key={idx} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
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
          </div>
        )}
      </div>

      {selectedProject?.kind === 'backend' && (
        <div className="flex items-start gap-2.5 rounded-[8px] border border-[#FBBF24]/25 bg-[#FBBF24]/10 p-3 text-[12px] text-[#FBBF24]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <strong className="font-mono">{selectedProject.dir}</strong> appears to be a backend
            service ({selectedProject.framework}). Pushport serves static builds (
            <code className="font-mono">dist/</code>, <code className="font-mono">build/</code>,{' '}
            <code className="font-mono">out/</code>).
          </span>
        </div>
      )}
    </div>
  );
}
