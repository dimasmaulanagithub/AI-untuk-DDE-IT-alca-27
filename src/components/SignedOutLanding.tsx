import React, { useState } from 'react';
import {
  History,
  Link2,
  SlidersHorizontal,
  FolderOpen,
  AlertCircle,
} from 'lucide-react';
import { DEFAULT_ROOT_FOLDER_ID, extractFolderIdFromInput } from '../services/driveApi';

interface SignedOutLandingProps {
  rootFolderId: string;
  onChangeRootFolderId: (folderId: string) => void;
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  rootFolderId,
  onChangeRootFolderId,
  onSignIn,
  isSigningIn,
  notice,
}) => {
  const [folderInput, setFolderInput] = useState(rootFolderId);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [isEditingFolder, setIsEditingFolder] = useState(false);

  const handleApplyFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = extractFolderIdFromInput(folderInput);
    if (!parsed) {
      setFolderError('Tautan atau ID folder Google Drive tidak valid.');
      return;
    }
    setFolderError(null);
    onChangeRootFolderId(parsed);
    setFolderInput(parsed);
    setIsEditingFolder(false);
  };

  return (
    <div className="bg-white text-slate-900 flex flex-col">
      {/* Main Split Content */}
      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto w-full px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left: Core Value & Connect Box */}
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4">
              <p className="text-xs font-medium text-blue-700 tracking-wide">
                Integrasi Langsung Google Drive
              </p>
              <h1
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight"
                style={{ textWrap: 'balance' }}
              >
                Kelola revisi aset desain tanpa hapus file lama atau rename manual.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Hubungkan akun Google Anda untuk membuka folder gudang desain secara langsung.
                Setiap unggahan revisi akan menimpa konten file utama sambil mengunci versi
                sebelumnya di riwayat bawaan Google Drive, menjaga nama file tetap rapi dan tautan
                berbagi tetap aktif.
              </p>
            </div>

            {/* Target Folder Configuration */}
            <div className="border border-slate-200 rounded-lg p-5 bg-slate-50/70 space-y-3 max-w-xl">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <FolderOpen className="w-4 h-4 text-slate-500" />
                  <span>Folder Gudang Desain Target</span>
                </div>
                {!isEditingFolder && (
                  <button
                    type="button"
                    onClick={() => {
                      setFolderInput(rootFolderId);
                      setIsEditingFolder(true);
                    }}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
                  >
                    Ubah Folder
                  </button>
                )}
              </div>

              {!isEditingFolder ? (
                <div className="flex items-center justify-between gap-3">
                  <code className="font-mono text-xs text-slate-800 truncate">
                    {rootFolderId}
                  </code>
                  {rootFolderId === DEFAULT_ROOT_FOLDER_ID && (
                    <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                      Folder utama Anda
                    </span>
                  )}
                </div>
              ) : (
                <form onSubmit={handleApplyFolder} className="space-y-2.5">
                  <input
                    type="text"
                    value={folderInput}
                    onChange={(e) => setFolderInput(e.target.value)}
                    placeholder="Tempel tautan folder Google Drive atau Folder ID"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  {folderError && (
                    <p className="text-xs text-red-600">{folderError}</p>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      Simpan Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFolderInput(DEFAULT_ROOT_FOLDER_ID);
                        onChangeRootFolderId(DEFAULT_ROOT_FOLDER_ID);
                        setFolderError(null);
                        setIsEditingFolder(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Reset Default
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFolderError(null);
                        setIsEditingFolder(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </form>
              )}
            </div>

            {notice && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 border border-amber-200 bg-amber-50 rounded-lg text-xs text-amber-900 max-w-xl"
              >
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            {/* Official Google Sign-In Button */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn ? 'Menghubungkan ke Google...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
              <p className="text-xs text-slate-500">
                Memerlukan akses Google Drive untuk membaca folder, memperbarui revisi file, dan
                menyimpan catatan perubahan. Setiap perubahan file selalu meminta konfirmasi Anda.
              </p>
            </div>
          </div>

          {/* Right: Concrete Capabilities Breakdown (No fake workspace data) */}
          <div className="lg:col-span-5 border border-slate-200 rounded-lg divide-y divide-slate-200 bg-white">
            <div className="p-5">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Alur Kerja yang Terbuka Setelah Masuk
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Dirancang khusus untuk folder aset logo, template, gambar, vektor, dan PDF.
              </p>
            </div>

            <div className="p-5 flex gap-3.5">
              <History className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  Timpa File Tanpa Rename Manual
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Seret file revisi langsung ke baris aset di tabel. Versi lama otomatis terkunci di
                  riwayat revisi Google Drive dan dapat dipulihkan satu klik kapan saja.
                </p>
              </div>
            </div>

            <div className="p-5 flex gap-3.5">
              <SlidersHorizontal className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  Perbandingan Visual & Catatan Revisi
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Bandingkan dua versi gambar, SVG, atau PDF secara berdampingan atau dengan slider
                  geser, lengkap dengan catatan perubahan dan status Draft, Revisi, atau Final.
                </p>
              </div>
            </div>

            <div className="p-5 flex gap-3.5">
              <Link2 className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  Satu Tautan Permanen untuk Versi Terbaru
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Karena ID file tidak berubah saat revisi diunggah, tautan yang sudah Anda kirim ke
                  klien atau tim akan selalu membuka versi desain paling mutakhir.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
