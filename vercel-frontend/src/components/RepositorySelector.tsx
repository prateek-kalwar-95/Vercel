import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Folder,
  FolderGit2,
  Globe,
  Server,
} from 'lucide-react';
import { GUEST_TTL_OPTIONS, USER_TTL_OPTIONS } from '../lib/deploymentApi';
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
  onSelectDir: (dir: string) => void;
  onChangeCustomDir: (dir: string) => void;
  onToggleCustomDir: () => void;
  onChangeBranch: (branch: string) => void;
  onChangeTtlMinutes: (minutes: number | null) => void;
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
  onSelectDir,
  onChangeCustomDir,
  onToggleCustomDir,
  onChangeBranch,
  onChangeTtlMinutes,
}: RepositorySelectorProps) {
  const activeDir = useCustomDir ? customDir.trim() || '.' : selectedDir;
  const selectedProject = projects.find((p) => p.dir === activeDir);
  const ttlOptions = isSignedIn ? USER_TTL_OPTIONS : GUEST_TTL_OPTIONS;

  return (
    <div className="space-y-4 pt-4 border-t border-[#292929]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-[#FAFAFA] flex items-center gap-2">
            <FolderGit2 className="h-4 w-4 text-[#4ADE80] shrink-0" />
            <span>Select deployment directory</span>
          </h3>
          <p className="text-[12px] text-[#85858D] mt-0.5 truncate">
            {projects.length} {projects.length === 1 ? 'package' : 'packages'} found in{' '}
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

      {projects.length > 0 ? (
        <div className="grid gap-2 max-h-[240px] overflow-y-auto dark-scrollbar pr-0.5">
          {projects.map((project) => {
            const isSelected = !useCustomDir && selectedDir === project.dir;
            const isFrontend = project.kind === 'frontend';
            const isBackend = project.kind === 'backend';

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
                  <div
                    className={`mt-0.5 h-8 w-8 rounded-[6px] border flex items-center justify-center shrink-0 ${
                      isFrontend
                        ? 'border-[#4ADE80]/30 bg-[#4ADE80]/10 text-[#4ADE80]'
                        : isBackend
                        ? 'border-[#FBBF24]/30 bg-[#FBBF24]/10 text-[#FBBF24]'
                        : 'border-[#292929] bg-[#171717] text-[#A1A1AA]'
                    }`}
                  >
                    {isFrontend ? (
                      <Globe className="h-4 w-4" />
                    ) : isBackend ? (
                      <Server className="h-4 w-4" />
                    ) : (
                      <Folder className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] font-medium text-[#FAFAFA]">
                        {project.dir === '.' ? '/ (Repository root)' : project.dir}
                      </span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-[6px] border font-medium ${
                          isFrontend
                            ? 'border-[#4ADE80]/25 bg-[#4ADE80]/10 text-[#4ADE80]'
                            : isBackend
                            ? 'border-[#FBBF24]/25 bg-[#FBBF24]/10 text-[#FBBF24]'
                            : 'border-[#292929] bg-[#171717] text-[#A1A1AA]'
                        }`}
                      >
                        {project.framework}
                      </span>
                      {isFrontend && (
                        <span className="text-[11px] text-[#4ADE80]">Frontend</span>
                      )}
                      {isBackend && (
                        <span className="text-[11px] text-[#FBBF24]">Backend</span>
                      )}
                    </div>
                    <p className="text-[12px] text-[#85858D] mt-1 truncate font-mono">
                      {project.hasBuildScript
                        ? `npm run build (${project.buildScript})`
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
        <div className="rounded-[8px] border border-[#292929] bg-[#0A0A0A] p-3.5 text-[13px] text-[#A1A1AA]">
          No <code className="font-mono text-[#FAFAFA]">package.json</code> files were detected.
          You can deploy the root directory for plain static files or enter a custom path below.
        </div>
      )}

      <div className="space-y-2">
        <button
          type="button"
          onClick={onToggleCustomDir}
          className="text-[12px] text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors underline underline-offset-4"
        >
          {useCustomDir ? 'Choose from detected folders' : 'Or enter a custom root directory'}
        </button>

        {useCustomDir && (
          <Input
            value={customDir}
            onChange={(e) => onChangeCustomDir(e.target.value)}
            placeholder="e.g. frontend or apps/web (leave blank for root)"
            className="font-mono text-[13px]"
          />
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
