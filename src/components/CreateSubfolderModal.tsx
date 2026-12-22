import React, { useState } from 'react';
import { FolderPlus, Loader2, X, AlertCircle } from 'lucide-react';

interface CreateSubfolderModalProps {
  isOpen: boolean;
  parentFolderName: string;
  onClose: () => void;
  onConfirmCreate: (name: string) => Promise<void>;
}

export const CreateSubfolderModal: React.FC<CreateSubfolderModalProps> = ({
  isOpen,
  parentFolderName,
  onClose,
  onConfirmCreate,
}) => {
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMessage('Nama subfolder wajib diisi.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await onConfirmCreate(trimmed);
      setName('');
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal membuat subfolder di Google Drive.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-folder-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-slate-700" />
            <h2
              id="create-folder-title"
              className="font-display text-sm font-semibold text-slate-900"
            >
              Konfirmasi Buat Subfolder Baru
            </h2>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <p className="text-xs text-slate-600">
            Folder baru akan dibuat di Google Drive di dalam folder{' '}
            <span className="font-semibold text-slate-900">{parentFolderName}</span>.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Subfolder
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Logo Brand, Template IG, Banner Q2"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {errorMessage && (
            <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !name.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isSubmitting ? 'Membuat...' : 'Konfirmasi Buat Folder'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
