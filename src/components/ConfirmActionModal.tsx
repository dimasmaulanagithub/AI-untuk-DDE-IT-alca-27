import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import type { PendingConfirmAction } from '../types/drive';

interface ConfirmActionModalProps {
  action: PendingConfirmAction | null;
  onClose: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({ action, onClose }) => {
  const [isRunning, setIsRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!action) return null;

  const handleConfirm = async () => {
    setIsRunning(true);
    setErrorMessage(null);
    try {
      await action.onConfirm();
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Operasi Google Drive gagal dijalankan.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {action.tone === 'danger' ? (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
            )}
            <h2
              id="confirm-modal-title"
              className="font-display text-sm font-semibold text-slate-900"
            >
              {action.title}
            </h2>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-[13px] text-slate-600 leading-relaxed">{action.description}</p>

          {action.detailItems && action.detailItems.length > 0 && (
            <dl className="border border-slate-200 rounded-md bg-slate-50/70 divide-y divide-slate-200 text-xs">
              {action.detailItems.map((item) => (
                <div
                  key={item.label}
                  className="px-3 py-2 flex items-center justify-between gap-3"
                >
                  <dt className="text-slate-500 shrink-0">{item.label}</dt>
                  <dd className="font-mono text-slate-900 font-medium truncate text-right">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {errorMessage && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMessage}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={handleConfirm}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-md transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
              action.tone === 'danger'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {isRunning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isRunning ? 'Memproses...' : action.confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
