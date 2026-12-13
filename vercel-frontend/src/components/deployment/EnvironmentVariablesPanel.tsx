import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Code2,
  Eye,
  EyeOff,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DeploymentEnvVarItem,
  EnvVarDraft,
  fetchDeploymentEnvVars,
  parseDotEnvText,
  saveDeploymentEnvVars,
} from '../../lib/deploymentApi';
import { useToast } from '../../store/useToast';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

interface EnvironmentVariablesPanelProps {
  deploymentId: string;
  onRedeploy: () => void;
  isRedeploying?: boolean;
}

type TypeFilter = 'all' | 'secret' | 'config';

function formatShortDate(dateStr?: string): string {
  if (!dateStr) return 'Saved';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'Saved';
  return `Updated ${new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(date)}`;
}

function buildPreserveDrafts(items: DeploymentEnvVarItem[]): EnvVarDraft[] {
  return items.map((item) => ({
    key: item.key,
    value: item.isSecret ? '' : item.value,
    isSecret: item.isSecret,
    keepExistingSecret: item.isSecret,
  }));
}

export function EnvironmentVariablesPanel({
  deploymentId,
  onRedeploy,
  isRedeploying = false,
}: EnvironmentVariablesPanelProps) {
  const showToast = useToast((state) => state.showToast);

  const [items, setItems] = useState<DeploymentEnvVarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [needsRedeploy, setNeedsRedeploy] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  // Add modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [isSecretType, setIsSecretType] = useState(true);
  const [drafts, setDrafts] = useState<EnvVarDraft[]>([
    { key: '', value: '', isSecret: true },
  ]);
  const [showDraftValues, setShowDraftValues] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadEnvVars = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await fetchDeploymentEnvVars(deploymentId);
      setItems(list);
    } catch (err: any) {
      setLoadError(err?.message || 'Could not load environment variables.');
    } finally {
      setLoading(false);
    }
  }, [deploymentId]);

  useEffect(() => {
    setNeedsRedeploy(false);
    setRevealedKeys({});
    void loadEnvVars();
  }, [loadEnvVars]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter === 'secret' && !item.isSecret) return false;
      if (typeFilter === 'config' && item.isSecret) return false;
      if (!q) return true;
      return item.key.toLowerCase().includes(q);
    });
  }, [items, search, typeFilter]);

  const openAddModal = () => {
    setIsSecretType(true);
    setDrafts([{ key: '', value: '', isSecret: true }]);
    setShowDraftValues({});
    setModalError(null);
    setModalOpen(true);
  };

  const handleDeleteKey = async (keyToDelete: string) => {
    if (deletingKey) return;
    setDeletingKey(keyToDelete);
    try {
      const nextPayload = buildPreserveDrafts(items.filter((i) => i.key !== keyToDelete));
      const updated = await saveDeploymentEnvVars(deploymentId, nextPayload);
      setItems(updated);
      setNeedsRedeploy(true);
      showToast(`Removed ${keyToDelete}`, 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to remove environment variable', 'error');
    } finally {
      setDeletingKey(null);
    }
  };

  const handlePasteDotEnv = (e: React.ClipboardEvent<HTMLInputElement>, rowIndex: number) => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('=') && !text.includes('\n')) return;

    const parsed = parseDotEnvText(text);
    if (parsed.length === 0) return;

    e.preventDefault();
    const mapped = parsed.map((p) => ({ ...p, isSecret: isSecretType }));
    setDrafts((prev) => {
      const next = [...prev];
      next.splice(rowIndex, 1, ...mapped);
      return next;
    });
    setModalError(null);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseDotEnvText(text);
      if (parsed.length === 0) {
        setModalError('No valid KEY=VALUE pairs found in selected file.');
        return;
      }
      const mapped = parsed.map((p) => ({ ...p, isSecret: isSecretType }));
      setDrafts((prev) => {
        const nonEmpty = prev.filter((d) => d.key.trim() || d.value);
        return [...nonEmpty, ...mapped];
      });
      setModalError(null);
    } catch {
      setModalError('Could not read the selected .env file.');
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const validNew = drafts
      .map((d) => ({
        key: d.key.trim(),
        value: d.value,
        isSecret: isSecretType,
      }))
      .filter((d) => d.key.length > 0);

    if (validNew.length === 0) {
      setModalError('Enter at least one environment variable key.');
      return;
    }

    setSaving(true);
    setModalError(null);
    try {
      const mergedMap = new Map<string, EnvVarDraft>();
      for (const existing of buildPreserveDrafts(items)) {
        mergedMap.set(existing.key, existing);
      }
      for (const added of validNew) {
        mergedMap.set(added.key, added);
      }

      const updated = await saveDeploymentEnvVars(deploymentId, Array.from(mergedMap.values()));
      setItems(updated);
      setNeedsRedeploy(true);
      setModalOpen(false);
      showToast('Environment variables saved. Click Redeploy to apply.', 'success');
    } catch (err: any) {
      setModalError(err?.message || 'Failed to save environment variables.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-[10px] border border-[#292929] bg-[#111111] p-5 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
            Environment Variables
          </h2>
          <p className="text-[13px] text-[#85858D]">
            Configure <code className="font-mono text-[#A1A1AA]">VITE_*</code> /{' '}
            <code className="font-mono text-[#A1A1AA]">REACT_APP_*</code> build variables for this
            deployment.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={openAddModal}
          className="gap-1.5 shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Environment Variable</span>
        </Button>
      </div>

      {needsRedeploy && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[8px] border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-4 py-3 text-[13px] text-[#FAFAFA]">
          <span>
            Environment variables saved. Redeploy to bake the updated values into a new build.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRedeploy}
            isLoading={isRedeploying}
            className="gap-1.5 shrink-0 border-[#3B82F6]/40"
          >
            {!isRedeploying && <RotateCcw className="h-3.5 w-3.5" />}
            <span>Redeploy now</span>
          </Button>
        </div>
      )}

      {/* Search & Filter */}
      {items.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#85858D]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search variables..."
              className="pl-9 bg-[#0A0A0A] text-[13px]"
            />
          </div>

          <div className="inline-flex rounded-[8px] border border-[#292929] bg-[#0A0A0A] p-1 shrink-0 h-10 items-center">
            {(['all', 'secret', 'config'] as TypeFilter[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setTypeFilter(type)}
                className={`px-3 py-1 rounded-[6px] text-[12px] font-medium capitalize transition-colors ${
                  typeFilter === type
                    ? 'bg-[#1C1C1C] text-[#FAFAFA]'
                    : 'text-[#85858D] hover:text-[#FAFAFA]'
                }`}
              >
                {type === 'all' ? 'All Types' : type}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="rounded-[8px] border border-[#292929] bg-[#0A0A0A] px-4 py-6 text-[13px] text-[#85858D]">
          Loading environment variables...
        </div>
      ) : loadError ? (
        <div className="flex items-center gap-2 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 px-4 py-3 text-[13px] text-[#F87171]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[8px] border border-dashed border-[#292929] bg-[#0A0A0A] px-4 py-6 text-center text-[13px] text-[#85858D]">
          No environment variables configured for this deployment yet.
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-[8px] border border-[#292929] bg-[#0A0A0A] px-4 py-6 text-center text-[13px] text-[#85858D]">
          No variables match your search.
        </div>
      ) : (
        <div className="divide-y divide-[#292929] rounded-[8px] border border-[#292929] bg-[#0A0A0A] overflow-hidden">
          {filteredItems.map((item) => {
            const isRevealed = Boolean(revealedKeys[item.key]) && !item.isSecret;
            return (
              <div
                key={item.key}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#111111] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="h-7 w-7 rounded-full border border-[#292929] bg-[#171717] flex items-center justify-center shrink-0 text-[#A1A1AA]">
                    <Code2 className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-mono text-[13px] font-medium text-[#FAFAFA] truncate">
                      {item.key}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[#85858D]">
                      <span className="inline-flex items-center gap-1">
                        {item.isSecret ? (
                          <>
                            <Lock className="h-2.5 w-2.5 text-[#FBBF24]" />
                            Secret
                          </>
                        ) : (
                          'Config'
                        )}
                      </span>
                      <span>·</span>
                      <span>{formatShortDate(item.updatedAt)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 pl-10 sm:pl-0 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {!item.isSecret ? (
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedKeys((prev) => ({
                            ...prev,
                            [item.key]: !prev[item.key],
                          }))
                        }
                        title={isRevealed ? 'Hide value' : 'Reveal value'}
                        className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#171717] transition-colors shrink-0"
                      >
                        {isRevealed ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ) : (
                      <span
                        title="Secret values cannot be revealed after saving"
                        className="p-1.5 text-[#85858D] shrink-0"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </span>
                    )}

                    <span className="font-mono text-[12px] text-[#A1A1AA] truncate max-w-[200px]">
                      {isRevealed ? item.value || '(empty)' : '••••••••••••'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDeleteKey(item.key)}
                    disabled={deletingKey === item.key}
                    title={`Remove ${item.key}`}
                    aria-label={`Remove ${item.key}`}
                    className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#F87171] hover:bg-[#F87171]/10 transition-colors shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Environment Variable Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-env-modal-title"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="w-full max-w-[560px] rounded-[10px] border border-[#292929] bg-[#111111] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <form onSubmit={handleSaveModal} className="flex flex-col min-h-0">
              <div className="p-5 sm:p-6 space-y-5 overflow-y-auto dark-scrollbar">
                <div className="flex items-center justify-between gap-4">
                  <h3
                    id="add-env-modal-title"
                    className="text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]"
                  >
                    Add Environment Variable
                  </h3>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    disabled={saving}
                    aria-label="Close modal"
                    className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Type selector (Secret vs Config) */}
                <div className="space-y-2">
                  <div className="text-[13px] font-medium text-[#FAFAFA]">Type</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIsSecretType(true)}
                      className={`text-left rounded-[8px] border p-3.5 transition-colors flex items-start justify-between gap-3 ${
                        isSecretType
                          ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                          : 'border-[#292929] bg-[#0A0A0A] hover:border-[#404040]'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className={`text-[13px] font-semibold ${isSecretType ? 'text-[#60A5FA]' : 'text-[#FAFAFA]'}`}>
                          Secret
                        </div>
                        <p className="text-[12px] text-[#A1A1AA] leading-snug">
                          You can&apos;t reveal this value after saving. Use for API keys and tokens.
                        </p>
                      </div>
                      <span
                        className={`mt-0.5 h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                          isSecretType ? 'border-[#3B82F6]' : 'border-[#404040]'
                        }`}
                      >
                        {isSecretType && <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsSecretType(false)}
                      className={`text-left rounded-[8px] border p-3.5 transition-colors flex items-start justify-between gap-3 ${
                        !isSecretType
                          ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                          : 'border-[#292929] bg-[#0A0A0A] hover:border-[#404040]'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className={`text-[13px] font-semibold ${!isSecretType ? 'text-[#60A5FA]' : 'text-[#FAFAFA]'}`}>
                          Config
                        </div>
                        <p className="text-[12px] text-[#A1A1AA] leading-snug">
                          Readable after saving. Use for non-sensitive values and URLs.
                        </p>
                      </div>
                      <span
                        className={`mt-0.5 h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                          !isSecretType ? 'border-[#3B82F6]' : 'border-[#404040]'
                        }`}
                      >
                        {!isSecretType && <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Variable draft rows */}
                <div className="space-y-3">
                  {drafts.map((draft, idx) => (
                    <div key={idx} className="space-y-2 rounded-[8px] border border-[#292929] bg-[#0A0A0A] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-[#A1A1AA]">
                          Key {drafts.length > 1 ? `#${idx + 1}` : ''}
                        </span>
                        {drafts.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDrafts((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-[11px] text-[#85858D] hover:text-[#F87171]"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <Input
                        value={draft.key}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDrafts((prev) =>
                            prev.map((d, i) => (i === idx ? { ...d, key: val } : d))
                          );
                        }}
                        onPaste={(e) => handlePasteDotEnv(e, idx)}
                        placeholder="VITE_API_URL"
                        className="font-mono text-[13px] bg-[#111111]"
                      />

                      <div className="text-[12px] font-medium text-[#A1A1AA] pt-1">Value</div>
                      <div className="relative">
                        <Input
                          type={showDraftValues[idx] ? 'text' : 'password'}
                          value={draft.value}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDrafts((prev) =>
                              prev.map((d, i) => (i === idx ? { ...d, value: val } : d))
                            );
                          }}
                          placeholder="Enter a value"
                          className="font-mono text-[13px] bg-[#111111] pr-10"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowDraftValues((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          aria-label={showDraftValues[idx] ? 'Hide value' : 'Show value'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#85858D] hover:text-[#FAFAFA]"
                        >
                          {showDraftValues[idx] ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDrafts((prev) => [
                        ...prev,
                        { key: '', value: '', isSecret: isSecretType },
                      ])
                    }
                    className="w-full gap-1.5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add new variable
                  </Button>
                </div>

                {modalError && (
                  <div className="flex items-start gap-2 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-3 text-[12px] text-[#F87171]">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{modalError}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#292929] bg-[#0A0A0A]/60 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".env,.txt,text/plain"
                    onChange={(e) => void handleImportFile(e)}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    className="gap-1.5 shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import .env
                  </Button>
                  <span className="text-[12px] text-[#85858D] hidden sm:inline">
                    or paste .env contents in Key input
                  </span>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={saving}
                  disabled={saving}
                >
                  Save
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
