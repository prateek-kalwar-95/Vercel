import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useToast } from '../../store/useToast';

export function ToastContainer() {
  const toasts = useToast((state) => state.toasts);
  const dismissToast = useToast((state) => state.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto flex items-center justify-between gap-3 rounded-[8px] border border-[#292929] bg-[#171717] px-3.5 py-2.5 text-[13px] text-[#FAFAFA] shadow-lg transition-all duration-150"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {toast.type === 'success' && (
              <CheckCircle2 className="h-4 w-4 text-[#4ADE80] shrink-0" />
            )}
            {toast.type === 'error' && (
              <AlertCircle className="h-4 w-4 text-[#F87171] shrink-0" />
            )}
            {toast.type === 'info' && (
              <Info className="h-4 w-4 text-[#A1A1AA] shrink-0" />
            )}
            <span className="truncate">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="text-[#85858D] hover:text-[#FAFAFA] transition-colors p-0.5 rounded"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
