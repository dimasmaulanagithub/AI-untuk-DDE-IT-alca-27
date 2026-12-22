import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  Link2,
  Folder,
  ChevronRight,
  FileImage,
  PenTool,
  FileText,
  Layers,
  File as FileIcon,
  Loader2,
  FolderOpen,
  Columns2,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  KeyRound,
  Check,
} from 'lucide-react';
import type {
  AssetStatus,
  AssetTypeCategory,
  BreadcrumbItem,
  DriveAsset,
  DriveFolderItem,
} from '../types/drive';
import {
  formatBytes,
  formatTimestamp,
  getFileExtension,
  statusLabel,
  typeCategoryLabel,
} from '../services/driveApi';
import type { DriveConnection } from '../services/driveClient';

interface AssetPortalLandingProps {
  connection: DriveConnection | null;
  rootFolderId: string;
  breadcrumbs: BreadcrumbItem[];
  subfolders: DriveFolderItem[];
  assets: DriveAsset[];
  isLoading: boolean;
  folderError: string | null;
  downloadingAssetId: string | null;
  isSigningIn: boolean;
  authNotice: string | null;
  onOpenFolder: (folderId: string, name?: string) => void;
  onRefresh: () => void;
  onDownloadAsset: (asset: DriveAsset) => void;
  onCopyLink: (asset: DriveAsset) => void;
  onCompareAsset: (asset: DriveAsset) => void;
  onOpenInStudio: (asset?: DriveAsset) => void;
  onGoToSetup: () => void;
  onSignInGoogle: () => void;
}

function PortalAssetPreview({ asset }: { asset: DriveAsset }) {
  const [imgFailed, setImgFailed] = useState(false);
  const ext = getFileExtension(asset.name).toUpperCase() || 'FILE';

  if (asset.thumbnailLink && !imgFailed && (asset.isImage || asset.isPdf)) {
    // Request sharper thumbnail size when Google provides =s220
    const enhancedThumb = asset.thumbnailLink.replace(/=s\d+$/, '=s640');
    return (
      <div
        className={`h-44 w-full border-b border-slate-200 flex items-center justify-center overflow-hidden p-4 ${
          asset.isImage ? 'checkerboard-bg' : 'bg-slate-50'
        }`}
      >
        <img
          src={enhancedThumb}
          alt={asset.name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="max-w-full max-h-full object-contain transition-transform duration-150 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  let IconComp = FileIcon;
  let iconTone = 'text-slate-500';
  if (asset.category === 'image') {
    IconComp = FileImage;
    iconTone = 'text-blue-600';
  } else if (asset.category === 'vector') {
    IconComp = PenTool;
    iconTone = 'text-violet-600';
  } else if (asset.category === 'pdf') {
    IconComp = FileText;
    iconTone = 'text-red-600';
  } else if (asset.category === 'source') {
    IconComp = Layers;
    iconTone = 'text-amber-600';
  }

  return (
    <div className="h-44 w-full border-b border-slate-200 bg-slate-50/90 flex flex-col items-center justify-center gap-2">
      <div className="w-11 h-11 rounded-lg border border-slate-200 bg-white flex items-center justify-center">
        <IconComp className={`w-5 h-5 ${iconTone}`} />
      </div>
      <span className="font-mono text-[11px] font-medium text-slate-500">{ext}</span>
    </div>
  );
}

export const AssetPortalLanding: React.FC<AssetPortalLandingProps> = ({
  connection,
  rootFolderId,
  breadcrumbs,
  subfolders,
  assets,
  isLoading,
  folderError,
  downloadingAssetId,
  isSigningIn,
  authNotice,
  onOpenFolder,
  onRefresh,
  onDownloadAsset,
  onCopyLink,
  onCompareAsset,
  onOpenInStudio,
  onGoToSetup,
  onSignInGoogle,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AssetStatus | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<AssetTypeCategory>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (typeFilter !== 'all' && a.category !== typeFilter) return false;
      if (q) {
        const hitName = a.name.toLowerCase().includes(q);
        const hitNote = a.latestNote.toLowerCase().includes(q);
        if (!hitName && !hitNote) return false;
      }
      return true;
    });
  }, [assets, searchQuery, statusFilter, typeFilter]);

  const filteredSubfolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return subfolders;
    return subfolders.filter((f) => f.name.toLowerCase().includes(q));
  }, [subfolders, searchQuery]);

  const handleCopy = (asset: DriveAsset) => {
    onCopyLink(asset);
    setCopiedId(asset.id);
    setTimeout(() => setCopiedId((prev) => (prev === asset.id ? null : prev)), 1600);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white">
      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-slate-50/50">
        <div className="max-w-6xl mx-auto px-6 py-12 lg:py-14 space-y-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium text-blue-700">
              Portal Unduh Aset Tim · Selalu Versi Terbaru
            </p>
            <h1
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight"
              style={{ textWrap: 'balance' }}
            >
              Pilih aset desain yang Anda butuhkan dan unduh langsung dalam satu klik.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              Seluruh logo, template, dan file desain di halaman ini terhubung langsung ke folder
              Google Drive Gudang Desain. Setiap kali tim desain mengunggah revisi baru, aset di
              sini otomatis diperbarui tanpa mengubah nama file.
            </p>
          </div>

          {connection && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-2xl pt-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari logo, template, poster, atau catatan revisi..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Segarkan Daftar</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main Content */}
      <section className="max-w-6xl mx-auto px-6 py-10">
        {!connection ? (
          /* Unconnected State: Zero Fake Data — Show Both Connection Paths Clearly */
          <div className="space-y-6">
            {authNotice && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-4 border border-amber-200 bg-amber-50 rounded-lg text-xs text-amber-900"
              >
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Path 01: No-Login Bridge (Recommended for Team Portal) */}
              <div className="lg:col-span-7 border border-slate-200 rounded-lg p-6 bg-white flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-blue-700">
                    01. Mode Tanpa Login Google (Rekomendasi untuk Anggota)
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Buka portal download & unggah revisi tanpa login Google
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Pasang jembatan Google Apps Script gratis dalam 1 menit di akun pemilik folder (
                    <code className="font-mono text-xs text-slate-800">{rootFolderId}</code>).
                    Setelah aktif, siapa pun di tim Anda bisa membuka halaman ini, memilih aset,
                    dan klik <strong>Unduh</strong> tanpa perlu login akun Google — dan desainer
                    bisa langsung kirim revisi otomatis ke Google Drive.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={onGoToSetup}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Buka Panduan Setup Tanpa Login (1 Menit)</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Path 02: Instant Google Sign-In */}
              <div className="lg:col-span-5 border border-slate-200 rounded-lg p-6 bg-slate-50/70 flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-600">
                    02. Masuk Langsung dengan Akun Google
                  </div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Langsung akses folder Drive Anda sekarang
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Jika Anda pemilik folder dan ingin langsung mengelola versi atau mencoba portal
                    unduh sekarang tanpa memasang Apps Script dulu, masuk dengan akun Google Anda.
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-200/80 space-y-2.5">
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    disabled={isSigningIn}
                    className="gsi-material-button w-full"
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
                        {isSigningIn ? 'Menghubungkan...' : 'Sign in with Google'}
                      </span>
                    </div>
                  </button>
                  <p className="text-[11px] text-slate-500">
                    Data diambil langsung dari Google Drive Anda dengan izin akses pengguna.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Connected Live Asset Catalog */
          <div className="space-y-8">
            {/* Breadcrumb + Filter Bar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              {/* Breadcrumbs */}
              <nav aria-label="Navigasi folder" className="flex items-center flex-wrap gap-1.5 text-sm">
                {breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                      <button
                        type="button"
                        onClick={() => !isLast && onOpenFolder(crumb.id, crumb.name)}
                        className={`whitespace-nowrap ${
                          isLast
                            ? 'font-display font-semibold text-slate-900 cursor-default'
                            : 'text-slate-500 hover:text-slate-900 cursor-pointer'
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  );
                })}
                <span className="text-slate-300 mx-1" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {filteredAssets.length} aset
                </span>
              </nav>

              {/* Status & Type Filter Controls */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  {(
                    [
                      { key: 'all', label: 'Semua' },
                      { key: 'final', label: 'Final' },
                      { key: 'review', label: 'Revisi' },
                      { key: 'draft', label: 'Draft' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        statusFilter === tab.key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as AssetTypeCategory)}
                  aria-label="Filter tipe file"
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                >
                  {(['all', 'image', 'vector', 'pdf', 'source', 'other'] as AssetTypeCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {typeCategoryLabel(cat)}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            {folderError ? (
              <div className="p-8 border border-red-200 bg-red-50/60 rounded-lg text-center space-y-3 max-w-lg mx-auto">
                <AlertCircle className="w-6 h-6 text-red-600 mx-auto" />
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Gagal Memuat Aset dari Google Drive
                </h3>
                <p className="text-xs text-slate-600">{folderError}</p>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                >
                  Coba Lagi
                </button>
              </div>
            ) : isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                  >
                    <div className="h-44 bg-slate-100 animate-pulse" />
                    <div className="p-4 space-y-3">
                      <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
                      <div className="h-3 w-1/2 bg-slate-100 rounded animate-pulse" />
                      <div className="h-9 w-full bg-slate-100 rounded animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {/* Subfolders Navigation Row */}
                {filteredSubfolders.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-xs font-semibold text-slate-500">Kategori / Subfolder</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {filteredSubfolders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => onOpenFolder(folder.id, folder.name)}
                          className="flex items-center gap-3 p-3.5 text-left border border-slate-200 rounded-lg bg-white hover:border-blue-400 hover:bg-blue-50/30 transition-colors cursor-pointer group"
                        >
                          <Folder className="w-4 h-4 text-slate-500 group-hover:text-blue-600 shrink-0" />
                          <span className="text-sm font-medium text-slate-900 truncate">
                            {folder.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Asset Catalog Grid */}
                {filteredAssets.length === 0 ? (
                  <div className="py-16 text-center border border-slate-200 rounded-lg bg-slate-50/40 px-6">
                    <FolderOpen className="w-6 h-6 text-slate-400 mx-auto mb-3" />
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      {searchQuery || statusFilter !== 'all' || typeFilter !== 'all'
                        ? 'Tidak ada aset yang cocok dengan filter'
                        : 'Belum ada file desain di folder ini'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {searchQuery || statusFilter !== 'all' || typeFilter !== 'all'
                        ? 'Coba ubah kata kunci atau reset filter untuk melihat semua aset.'
                        : 'Pilih subfolder di atas atau buka tab Kelola Versi untuk mengunggah aset pertama.'}
                    </p>
                    {searchQuery || statusFilter !== 'all' || typeFilter !== 'all' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setStatusFilter('all');
                          setTypeFilter('all');
                        }}
                        className="mt-4 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        Reset Filter
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenInStudio()}
                        className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                      >
                        Buka Kelola & Unggah Aset
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredAssets.map((asset) => {
                      const ext = getFileExtension(asset.name).toUpperCase() || 'FILE';
                      const versionDisplay = asset.trackedVersionCount
                        ? `v${asset.trackedVersionCount}`
                        : asset.version
                        ? `r${asset.version}`
                        : 'v1';
                      const statusTone =
                        asset.status === 'final'
                          ? 'text-emerald-700 font-medium'
                          : asset.status === 'review'
                          ? 'text-amber-700 font-medium'
                          : 'text-slate-500';
                      const isDownloading = downloadingAssetId === asset.id;

                      return (
                        <article
                          key={asset.id}
                          className="group border border-slate-200 rounded-lg bg-white overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
                        >
                          <PortalAssetPreview asset={asset} />

                          <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                            <div className="space-y-1.5">
                              <h3
                                className="font-display text-sm font-semibold text-slate-900 truncate"
                                title={asset.name}
                              >
                                {asset.name}
                              </h3>

                              {/* Unboxed metadata line with clean separators (Zero-Pill Discipline) */}
                              <div className="flex items-center flex-wrap gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
                                <span className="text-slate-800 font-medium">{versionDisplay}</span>
                                <span aria-hidden="true">·</span>
                                <span className={`font-sans ${statusTone}`}>
                                  {statusLabel(asset.status)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{ext}</span>
                                <span aria-hidden="true">·</span>
                                <span>{formatBytes(asset.size)}</span>
                              </div>

                              <p
                                className="text-xs text-slate-500 line-clamp-2 pt-0.5 min-h-[2rem]"
                                title={asset.latestNote || undefined}
                              >
                                {asset.latestNote ||
                                  `Diperbarui ${formatTimestamp(asset.modifiedTime)}`}
                              </p>
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                              <button
                                type="button"
                                disabled={isDownloading}
                                onClick={() => onDownloadAsset(asset)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                              >
                                {isDownloading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                <span>{isDownloading ? 'Mengunduh...' : 'Unduh Aset'}</span>
                              </button>

                              <button
                                type="button"
                                title="Salin tautan permanen"
                                onClick={() => handleCopy(asset)}
                                className="p-2 text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer shrink-0"
                              >
                                {copiedId === asset.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Link2 className="w-3.5 h-3.5" />
                                )}
                              </button>

                              {asset.isVisualComparable && (
                                <button
                                  type="button"
                                  title="Bandingkan riwayat versi"
                                  onClick={() => onCompareAsset(asset)}
                                  className="p-2 text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer shrink-0"
                                >
                                  <Columns2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
