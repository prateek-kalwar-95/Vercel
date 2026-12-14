import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Globe, Loader2, X } from 'lucide-react';
import { Deployment, useStore } from '../store/useStore';
import { useToast } from '../store/useToast';
import { DEPLOY_DOMAIN, DEPLOY_PROTOCOL } from '../lib/config';
import {
  assignDeploymentDomain,
  checkDomainAvailability,
} from '../lib/deploymentApi';
import { Button } from './ui/Button';

interface AssignDomainModalProps {
  deployment: Deployment | null;
  onClose: () => void;
}

type AvailabilityState =
  | { status: 'idle'; message?: string }
  | { status: 'checking'; message?: string }
  | { status: 'available'; message: string }
  | { status: 'unavailable'; message: string };

export function AssignDomainModal({ deployment, onClose }: AssignDomainModalProps) {
  const [subdomain, setSubdomain] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [availability, setAvailability] = useState<AvailabilityState>({ status: 'idle' });

  const inputRef = useRef<HTMLInputElement>(null);
  const updateDeploymentMeta = useStore((state) => state.updateDeploymentMeta);
  const setAliasActive = useStore((state) => state.setAliasActive);
  const showToast = useToast((state) => state.showToast);

  useEffect(() => {
    if (!deployment) return;
    setSubdomain(deployment.aliasId || deployment.id);
    setError(null);
    setAvailability({ status: 'idle' });

    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);

    return () => clearTimeout(timer);
  }, [deployment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!deployment) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deployment, isSaving, onClose]);

  useEffect(() => {
    if (!deployment) return;
    const trimmed = subdomain.trim().toLowerCase();
    if (!trimmed) {
      setAvailability({ status: 'idle' });
      return;
    }

    let cancelled = false;
    setAvailability({ status: 'checking' });

    const timer = setTimeout(async () => {
      try {
        const result = await checkDomainAvailability(trimmed, deployment.id);
        if (cancelled) return;
        if (result.available) {
          setAvailability({
            status: 'available',
            message: result.isSameDeployment
              ? `${result.aliasId}.${DEPLOY_DOMAIN} is currently assigned to this deployment.`
              : `${result.aliasId}.${DEPLOY_DOMAIN} is available.`,
          });
        } else {
          setAvailability({
            status: 'unavailable',
            message:
              result.reason ||
              `"${result.aliasId}.${DEPLOY_DOMAIN}" is already taken.`,
          });
        }
      } catch (err: any) {
        if (cancelled) return;
        setAvailability({
          status: 'unavailable',
          message: err?.message || 'Invalid subdomain.',
        });
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [subdomain, deployment]);

  if (!deployment) return null;

  const isSubmitDisabled =
    !subdomain.trim() ||
    isSaving ||
    availability.status === 'checking' ||
    availability.status === 'unavailable';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitDisabled) return;

    setIsSaving(true);
    setError(null);
    try {
      const result = await assignDeploymentDomain(deployment.id, subdomain.trim());
      updateDeploymentMeta(deployment.id, {
        aliasId: result.aliasId,
        url: result.url,
      });
      setAliasActive(result.aliasId, deployment.id);
      showToast(`Assigned ${result.url.replace(/^https?:\/\//, '')}`, 'success');
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to assign domain.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-domain-title"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="w-full max-w-[460px] rounded-[10px] border border-[#292929] bg-[#111111] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit}>
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#FAFAFA]" />
                  <h2
                    id="assign-domain-title"
                    className="text-[17px] font-semibold tracking-[-0.015em] text-[#FAFAFA]"
                  >
                    Assign domain
                  </h2>
                </div>
                <p className="text-[13px] text-[#A1A1AA]">
                  Bind a custom subdomain to deployment{' '}
                  <span className="font-mono text-[#FAFAFA]">{deployment.id}</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                aria-label="Close modal"
                className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="assign-subdomain-input"
                className="block text-[13px] font-medium text-[#FAFAFA]"
              >
                Subdomain
              </label>
              <div className="flex items-center rounded-[8px] border border-[#292929] bg-[#0A0A0A] focus-within:border-[#3B82F6] focus-within:ring-2 focus-within:ring-[#3B82F6]/25 overflow-hidden">
                <input
                  ref={inputRef}
                  id="assign-subdomain-input"
                  type="text"
                  value={subdomain}
                  onChange={(e) => {
                    setSubdomain(e.target.value.toLowerCase());
                    setError(null);
                  }}
                  placeholder="my-app"
                  className="flex-1 h-10 bg-transparent px-3 font-mono text-[13px] text-[#FAFAFA] placeholder:text-[#85858D] focus:outline-none min-w-0"
                  required
                />
                <span className="px-3 h-10 flex items-center border-l border-[#292929] bg-[#171717] font-mono text-[12px] text-[#85858D] shrink-0">
                  .{DEPLOY_DOMAIN}
                </span>
              </div>
              <p className="text-[12px] text-[#85858D] font-mono truncate">
                Preview: {DEPLOY_PROTOCOL}://{subdomain.trim() || deployment.id}.{DEPLOY_DOMAIN}
              </p>

              {availability.status === 'checking' && (
                <div className="flex items-center gap-1.5 text-[12px] text-[#85858D] pt-0.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span>Checking availability...</span>
                </div>
              )}

              {availability.status === 'available' && (
                <div className="flex items-center gap-1.5 text-[12px] text-[#4ADE80] pt-0.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{availability.message}</span>
                </div>
              )}

              {availability.status === 'unavailable' && (
                <div className="flex items-start gap-1.5 text-[12px] text-[#F87171] pt-0.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{availability.message}</span>
                </div>
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-3 text-[13px] text-[#F87171]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-[#292929] bg-[#0A0A0A]/60">
            <Button type="button" variant="ghost" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSaving}
              disabled={isSubmitDisabled}
            >
              Save domain
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
