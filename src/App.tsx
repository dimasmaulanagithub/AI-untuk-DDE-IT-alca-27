import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Search,
  Upload,
  RefreshCw,
  LogOut,
  ChevronRight,
  AlertCircle,
  Loader2,
  Menu,
  X,
  CheckCircle2,
  FolderOpen,
  FolderGit2,
} from 'lucide-react';
import { clearAccessToken, googleSignIn, initAuth, logout } from './services/auth';
import { DEFAULT_ROOT_FOLDER_ID, statusLabel } from './services/driveApi';
import {
  clientCreateSubfolder,
  clientEnablePublicLinkSharing,
  clientFetchLatestFileBlob,
  clientGetFolderMetadata,
  clientListFolderContents,
  clientListSubfolders,
  clientRestoreRevisionAsLatest,
  clientToggleRevisionKeepForever,
  clientTrashDriveFile,
  clientUpdateAssetMetadata,
  clientUploadAssetRevision,
  clientUploadNewAsset,
  fetchBridgeServerStatus,
  type DriveConnection,
} from './services/driveClient';
import type {
  AssetStatus,
  AssetTypeCategory,
  BreadcrumbItem,
  DriveAsset,
  DriveFolderItem,
  DriveRevision,
  FolderTreeNode,
  PendingConfirmAction,
} from './types/drive';
import { SignedOutLanding } from './components/SignedOutLanding';
import { AssetPortalLanding } from './components/AssetPortalLanding';
import { NoLoginSetupView } from './components/NoLoginSetupView';
import { FolderSidebar } from './components/FolderSidebar';
import { AssetTable, type SortDirection, type SortField } from './components/AssetTable';
import { AssetInspectorDrawer } from './components/AssetInspectorDrawer';
import { UploadRevisionModal } from './components/UploadRevisionModal';
import { VisualDiffModal } from './components/VisualDiffModal';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { CreateSubfolderModal } from './components/CreateSubfolderModal';

const ROOT_FOLDER_STORAGE_KEY = 'gudang_desain_root_folder_id';
const BRIDGE_URL_STORAGE_KEY = 'gudang_desain_bridge_url';

type AppTab = 'portal' | 'studio' | 'setup';

function updateTreeNode(
  node: FolderTreeNode,
  targetId: string,
  updater: (n: FolderTreeNode) => FolderTreeNode
): FolderTreeNode {
  if (node.id === targetId) {
    return updater(node);
  }
  if (node.children.length === 0) return node;
  let changed = false;
  const nextChildren = node.children.map((child) => {
    const updated = updateTreeNode(child, targetId, updater);
    if (updated !== child) changed = true;
    return updated;
  });
  return changed ? { ...node, children: nextChildren } : node;
}

function findNodeById(node: FolderTreeNode | null, targetId: string): FolderTreeNode | null {
  if (!node) return null;
  if (node.id === targetId) return node;
  for (const child of node.children) {
    const found = findNodeById(child, targetId);
    if (found) return found;
  }
  return null;
}

function findBreadcrumbPath(
  node: FolderTreeNode | null,
  targetId: string
): BreadcrumbItem[] | null {
  if (!node) return null;
  if (node.id === targetId) {
    return [{ id: node.id, name: node.name }];
  }
  for (const child of node.children) {
    const subPath = findBreadcrumbPath(child, targetId);
    if (subPath) {
      return [{ id: node.id, name: node.name }, ...subPath];
    }
  }
  return null;
}

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

export default function App() {
  // Active Top-Level Navigation Tab (Portal Anggota is default landing page)
  const [activeTab, setActiveTab] = useState<AppTab>('portal');

  // Auth & Bridge Connection State
  const [isCheckingBoot, setIsCheckingBoot] = useState(true);
  const [isServerManagedBridge, setIsServerManagedBridge] = useState(false);
  const [savedBridgeUrl, setSavedBridgeUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(BRIDGE_URL_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  // Optional write PIN kept strictly in memory (never in localStorage)
  const [bridgeSecret, setBridgeSecret] = useState<string>('');

  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Resolve active DriveConnection (Server Bridge > Local Bridge > Google OAuth)
  const connection = useMemo<DriveConnection | null>(() => {
    if (isServerManagedBridge) {
      return {
        mode: 'bridge',
        isServerManaged: true,
        bridgeSecret: bridgeSecret.trim() || undefined,
      };
    }
    if (savedBridgeUrl.trim()) {
      return {
        mode: 'bridge',
        isServerManaged: false,
        bridgeUrl: savedBridgeUrl.trim(),
        bridgeSecret: bridgeSecret.trim() || undefined,
      };
    }
    if (token) {
      return { mode: 'oauth', token };
    }
    return null;
  }, [isServerManagedBridge, savedBridgeUrl, bridgeSecret, token]);

  // Root & Active Folder State
  const [rootFolderId, setRootFolderId] = useState<string>(() => {
    try {
      return localStorage.getItem(ROOT_FOLDER_STORAGE_KEY) || DEFAULT_ROOT_FOLDER_ID;
    } catch {
      return DEFAULT_ROOT_FOLDER_ID;
    }
  });
  const [rootNode, setRootNode] = useState<FolderTreeNode | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string>(rootFolderId);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);

  // Active Folder Contents
  const [subfolders, setSubfolders] = useState<DriveFolderItem[]>([]);
  const [assets, setAssets] = useState<DriveAsset[]>([]);
  const [isLoadingFolder, setIsLoadingFolder] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [downloadingAssetId, setDownloadingAssetId] = useState<string | null>(null);

  // Studio Filters, Search, Sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AssetStatus | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<AssetTypeCategory>('all');
  const [sortField, setSortField] = useState<SortField>('modifiedTime');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Selection, Inspector & Modals
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [revisionRefreshNonce, setRevisionRefreshNonce] = useState(0);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isDraggingPageFile, setIsDraggingPageFile] = useState(false);

  const [uploadModalState, setUploadModalState] = useState<{
    isOpen: boolean;
    initialFile: File | null;
    lockedTargetAsset: DriveAsset | null;
  }>({
    isOpen: false,
    initialFile: null,
    lockedTargetAsset: null,
  });

  const [compareModalState, setCompareModalState] = useState<{
    asset: DriveAsset | null;
    revisions?: DriveRevision[];
    leftRevId?: string;
    rightRevId?: string;
  }>({ asset: null });

  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);
  const [isCreateSubfolderOpen, setIsCreateSubfolderOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setAuthNotice('Sesi Google Drive Anda telah berakhir. Silakan masuk kembali untuk melanjutkan.');
  }, []);

  // Boot: Check server-managed Bridge status + Firebase Auth state
  useEffect(() => {
    let authDone = false;
    let bridgeDone = false;
    const maybeFinishBoot = () => {
      if (authDone && bridgeDone) setIsCheckingBoot(false);
    };

    fetchBridgeServerStatus().then((status) => {
      setIsServerManagedBridge(status.serverConfigured);
      bridgeDone = true;
      maybeFinishBoot();
    });

    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        authDone = true;
        maybeFinishBoot();
      },
      () => {
        setUser(null);
        setToken(null);
        authDone = true;
        maybeFinishBoot();
      }
    );

    return unsubscribe;
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
    } catch (err: any) {
      console.error('Sign in failed:', err);
      setAuthNotice(
        'Proses masuk dibatalkan atau jendela pop-up diblokir. Izinkan pop-up browser lalu coba lagi.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setSelectedAssetId(null);
    if (!isServerManagedBridge && !savedBridgeUrl) {
      setAssets([]);
      setSubfolders([]);
      setRootNode(null);
    }
  };

  const handleConnectBridge = (bridgeUrl: string, secret: string) => {
    const trimmed = bridgeUrl.trim();
    setSavedBridgeUrl(trimmed);
    setBridgeSecret(secret.trim());
    try {
      localStorage.setItem(BRIDGE_URL_STORAGE_KEY, trimmed);
    } catch {
      // Ignore storage error
    }
    showToast('Mode Tanpa Login berhasil diaktifkan.');
  };

  const handleDisconnectBridge = () => {
    setSavedBridgeUrl('');
    setBridgeSecret('');
    try {
      localStorage.removeItem(BRIDGE_URL_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    if (!token) {
      setAssets([]);
      setSubfolders([]);
      setRootNode(null);
    }
    showToast('Koneksi Bridge lokal diputus.');
  };

  const handleChangeRootFolderId = useCallback((newRootId: string) => {
    setRootFolderId(newRootId);
    setActiveFolderId(newRootId);
    setSelectedAssetId(null);
    setRootNode(null);
    setBreadcrumbs([]);
    try {
      localStorage.setItem(ROOT_FOLDER_STORAGE_KEY, newRootId);
    } catch {
      // Ignore storage error
    }
  }, []);

  // Load Root Folder Metadata & Initial Contents
  const loadRootAndFolder = useCallback(
    async (targetRootId: string, activeConn: DriveConnection) => {
      setIsLoadingFolder(true);
      setFolderError(null);
      try {
        const [meta, contents] = await Promise.all([
          clientGetFolderMetadata(targetRootId, activeConn),
          clientListFolderContents(targetRootId, activeConn),
        ]);

        const childrenNodes: FolderTreeNode[] = contents.folders.map((f) => ({
          id: f.id,
          name: f.name,
          parentId: targetRootId,
          children: [],
          isLoaded: false,
          isLoading: false,
          isExpanded: false,
        }));

        setRootNode({
          id: meta.id,
          name: meta.name,
          parentId: null,
          children: childrenNodes,
          isLoaded: true,
          isLoading: false,
          isExpanded: true,
        });
        setActiveFolderId(meta.id);
        setBreadcrumbs([{ id: meta.id, name: meta.name }]);
        setSubfolders(contents.folders);
        setAssets(contents.assets);
        setSelectedAssetId(null);
      } catch (err: any) {
        if (err?.name === 'DriveAuthError') {
          handleAuthExpired();
          return;
        }
        setFolderError(
          err?.message ||
            'Tidak dapat membuka folder Google Drive tersebut. Pastikan koneksi aktif dan memiliki akses ke folder ini.'
        );
      } finally {
        setIsLoadingFolder(false);
      }
    },
    [handleAuthExpired]
  );

  // Trigger root load when connection or rootFolderId changes
  useEffect(() => {
    if (connection) {
      loadRootAndFolder(rootFolderId, connection);
    }
  }, [connection, rootFolderId, loadRootAndFolder]);

  // Load a specific folder's contents
  const loadFolder = useCallback(
    async (folderId: string, fallbackName?: string) => {
      if (!connection) return;
      setActiveFolderId(folderId);
      setSelectedAssetId(null);
      setIsLoadingFolder(true);
      setFolderError(null);
      setIsMobileSidebarOpen(false);

      try {
        const contents = await clientListFolderContents(folderId, connection);
        setSubfolders(contents.folders);
        setAssets(contents.assets);

        setRootNode((prev) => {
          if (!prev) return prev;
          const updatedTree = updateTreeNode(prev, folderId, (node) => ({
            ...node,
            isLoaded: true,
            isLoading: false,
            isExpanded: true,
            children: contents.folders.map((f) => {
              const existingChild = node.children.find((c) => c.id === f.id);
              return existingChild
                ? { ...existingChild, name: f.name }
                : {
                    id: f.id,
                    name: f.name,
                    parentId: folderId,
                    children: [],
                    isLoaded: false,
                    isLoading: false,
                    isExpanded: false,
                  };
            }),
          }));

          const computedPath = findBreadcrumbPath(updatedTree, folderId);
          if (computedPath) {
            setBreadcrumbs(computedPath);
          } else if (fallbackName) {
            setBreadcrumbs((prevCrumbs) => {
              const existingIdx = prevCrumbs.findIndex((c) => c.id === folderId);
              if (existingIdx !== -1) return prevCrumbs.slice(0, existingIdx + 1);
              return [...prevCrumbs, { id: folderId, name: fallbackName }];
            });
          }

          return updatedTree;
        });
      } catch (err: any) {
        if (err?.name === 'DriveAuthError') {
          handleAuthExpired();
          return;
        }
        setFolderError(err?.message || 'Gagal memuat isi folder Google Drive.');
      } finally {
        setIsLoadingFolder(false);
      }
    },
    [connection, handleAuthExpired]
  );

  // Lazy expand/collapse subfolder in sidebar tree
  const handleToggleExpandFolder = useCallback(
    async (folderId: string) => {
      if (!connection || !rootNode) return;
      const target = findNodeById(rootNode, folderId);
      if (!target) return;

      if (target.isLoaded) {
        setRootNode((prev) =>
          prev
            ? updateTreeNode(prev, folderId, (n) => ({
                ...n,
                isExpanded: !n.isExpanded,
              }))
            : prev
        );
        return;
      }

      setRootNode((prev) =>
        prev
          ? updateTreeNode(prev, folderId, (n) => ({
              ...n,
              isLoading: true,
            }))
          : prev
      );

      try {
        const childFolders = await clientListSubfolders(folderId, connection);
        setRootNode((prev) =>
          prev
            ? updateTreeNode(prev, folderId, (n) => ({
                ...n,
                isLoaded: true,
                isLoading: false,
                isExpanded: true,
                children: childFolders.map((f) => ({
                  id: f.id,
                  name: f.name,
                  parentId: folderId,
                  children: [],
                  isLoaded: false,
                  isLoading: false,
                  isExpanded: false,
                })),
              }))
            : prev
        );
      } catch (err: any) {
        if (err?.name === 'DriveAuthError') {
          handleAuthExpired();
          return;
        }
        setRootNode((prev) =>
          prev
            ? updateTreeNode(prev, folderId, (n) => ({
                ...n,
                isLoading: false,
              }))
            : prev
        );
      }
    },
    [connection, rootNode, handleAuthExpired]
  );

  // 1-Click Direct Download for Team Portal
  const handleDownloadAsset = useCallback(
    async (asset: DriveAsset) => {
      if (!connection) return;
      setDownloadingAssetId(asset.id);
      try {
        const blob = await clientFetchLatestFileBlob(asset.id, connection, asset.name);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = asset.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast(`Mengunduh "${asset.name}" (versi terbaru).`);
      } catch (err: any) {
        if (err?.name === 'DriveAuthError') {
          handleAuthExpired();
          return;
        }
        showToast(err?.message || `Gagal mengunduh "${asset.name}".`, 'error');
      } finally {
        setDownloadingAssetId(null);
      }
    },
    [connection, handleAuthExpired, showToast]
  );

  // Filter Counts
  const assetCountsByType = useMemo(() => {
    const counts: Record<AssetTypeCategory, number> = {
      all: assets.length,
      image: 0,
      vector: 0,
      pdf: 0,
      source: 0,
      other: 0,
    };
    for (const a of assets) {
      counts[a.category] = (counts[a.category] || 0) + 1;
    }
    return counts;
  }, [assets]);

  const assetCountsByStatus = useMemo(() => {
    const counts: Record<AssetStatus | 'all', number> = {
      all: assets.length,
      draft: 0,
      review: 0,
      final: 0,
    };
    for (const a of assets) {
      counts[a.status] = (counts[a.status] || 0) + 1;
    }
    return counts;
  }, [assets]);

  // Filtered & Sorted Studio Lists
  const filteredFolders = useMemo(() => {
    if (statusFilter !== 'all' || typeFilter !== 'all') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return subfolders;
    return subfolders.filter((f) => f.name.toLowerCase().includes(q));
  }, [subfolders, searchQuery, statusFilter, typeFilter]);

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = assets.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (typeFilter !== 'all' && a.category !== typeFilter) return false;
      if (q) {
        const matchName = a.name.toLowerCase().includes(q);
        const matchNote = a.latestNote.toLowerCase().includes(q);
        if (!matchName && !matchNote) return false;
      }
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name, 'id');
      } else if (sortField === 'size') {
        cmp = a.size - b.size;
      } else if (sortField === 'status') {
        const order: Record<AssetStatus, number> = { final: 3, review: 2, draft: 1 };
        cmp = order[a.status] - order[b.status];
      } else {
        cmp = new Date(a.modifiedTime).getTime() - new Date(b.modifiedTime).getTime();
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [assets, searchQuery, statusFilter, typeFilter, sortField, sortDirection]);

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) || null,
    [assets, selectedAssetId]
  );

  const activeFolderName =
    breadcrumbs[breadcrumbs.length - 1]?.name || rootNode?.name || 'Gudang Desain';

  const hasActiveFilters =
    searchQuery.trim().length > 0 || statusFilter !== 'all' || typeFilter !== 'all';

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'name' ? 'asc' : 'desc');
    }
  };

  // Copy Permanent Share Link
  const handleCopyPermanentLink = useCallback(
    async (asset: DriveAsset) => {
      const link = asset.webViewLink || `https://drive.google.com/file/d/${asset.id}/view`;
      try {
        await navigator.clipboard.writeText(link);
        showToast(`Tautan permanen "${asset.name}" disalin ke clipboard.`);
      } catch {
        showToast('Gagal menyalin tautan secara otomatis. Salin dari panel inspektor.', 'error');
      }
    },
    [showToast]
  );

  // Upload New Asset (Confirmed via UploadRevisionModal)
  const handleConfirmUploadNew = async (params: {
    file: File;
    customFileName: string;
    status: AssetStatus;
    note: string;
    keepForever: boolean;
  }) => {
    if (!connection) return;
    try {
      const created = await clientUploadNewAsset({
        parentId: activeFolderId,
        file: params.file,
        customFileName: params.customFileName,
        status: params.status,
        note: params.note,
        keepForever: params.keepForever,
        authorName: user?.displayName || user?.email || 'Tim Desain',
        conn: connection,
      });
      setAssets((prev) => [created, ...prev]);
      setSelectedAssetId(created.id);
      setRevisionRefreshNonce((n) => n + 1);
      showToast(`Aset "${created.name}" berhasil diunggah ke Google Drive.`);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') handleAuthExpired();
      throw err;
    }
  };

  // Upload Revision Overwriting Existing Asset (Confirmed via UploadRevisionModal)
  const handleConfirmUploadRevision = async (params: {
    targetAsset: DriveAsset;
    file: File;
    status: AssetStatus;
    note: string;
    keepForever: boolean;
  }) => {
    if (!connection) return;
    try {
      const updated = await clientUploadAssetRevision({
        existingAsset: params.targetAsset,
        file: params.file,
        status: params.status,
        note: params.note,
        keepForever: params.keepForever,
        authorName: user?.displayName || user?.email || 'Tim Desain',
        conn: connection,
      });
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setSelectedAssetId(updated.id);
      setRevisionRefreshNonce((n) => n + 1);
      showToast(
        `Revisi baru "${updated.name}" tersimpan tanpa rename manual (versi v${
          updated.trackedVersionCount || 'terbaru'
        }).`
      );
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') handleAuthExpired();
      throw err;
    }
  };

  // Create Subfolder (Confirmed via CreateSubfolderModal)
  const handleConfirmCreateSubfolder = async (name: string) => {
    if (!connection) return;
    try {
      await clientCreateSubfolder(activeFolderId, name, connection);
      await loadFolder(activeFolderId);
      showToast(`Subfolder "${name}" berhasil dibuat.`);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') handleAuthExpired();
      throw err;
    }
  };

  // Explicit Confirmation Handlers for Inspector Mutations
  const handleRequestSaveMetadata = (
    asset: DriveAsset,
    nextStatus: AssetStatus,
    nextNote: string
  ) => {
    if (!connection) return;
    setConfirmAction({
      title: 'Konfirmasi Perbarui Status & Catatan',
      description:
        'Perubahan status dan catatan revisi akan disimpan langsung pada metadata file di Google Drive.',
      detailItems: [
        { label: 'Nama file', value: asset.name },
        { label: 'Status baru', value: statusLabel(nextStatus) },
        ...(nextNote.trim() ? [{ label: 'Catatan', value: nextNote.trim() }] : []),
      ],
      confirmLabel: 'Simpan Perubahan',
      tone: 'primary',
      onConfirm: async () => {
        try {
          const updated = await clientUpdateAssetMetadata({
            existingAsset: asset,
            status: nextStatus,
            note: nextNote,
            authorName: user?.displayName || user?.email || 'Tim Desain',
            conn: connection,
          });
          setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
          setRevisionRefreshNonce((n) => n + 1);
          showToast(`Status "${updated.name}" diperbarui ke ${statusLabel(updated.status)}.`);
        } catch (err: any) {
          if (err?.name === 'DriveAuthError') handleAuthExpired();
          throw err;
        }
      },
    });
  };

  const handleRequestRestoreRevision = (asset: DriveAsset, revision: DriveRevision) => {
    if (!connection) return;
    setConfirmAction({
      title: `Pulihkan Versi v${revision.versionNumber}?`,
      description:
        'Konten dari versi lama tersebut akan diunggah ulang sebagai versi aktif terbaru. Seluruh riwayat revisi sebelumnya tetap tersimpan aman dan nama file maupun tautan tidak berubah.',
      detailItems: [
        { label: 'Aset', value: asset.name },
        { label: 'Sumber pemulihan', value: `v${revision.versionNumber}` },
        { label: 'Catatan otomatis', value: `Dipulihkan dari versi v${revision.versionNumber}` },
      ],
      confirmLabel: `Pulihkan v${revision.versionNumber}`,
      tone: 'primary',
      onConfirm: async () => {
        try {
          const updated = await clientRestoreRevisionAsLatest({
            existingAsset: asset,
            revision,
            authorName: user?.displayName || user?.email || 'Tim Desain',
            conn: connection,
          });
          setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
          setRevisionRefreshNonce((n) => n + 1);
          showToast(`Versi v${revision.versionNumber} berhasil dipulihkan sebagai versi terbaru.`);
        } catch (err: any) {
          if (err?.name === 'DriveAuthError') handleAuthExpired();
          throw err;
        }
      },
    });
  };

  const handleRequestToggleKeepForever = (asset: DriveAsset, revision: DriveRevision) => {
    if (!connection) return;
    const nextKeep = !revision.keepForever;
    setConfirmAction({
      title: nextKeep
        ? `Kunci Permanen Versi v${revision.versionNumber}?`
        : `Lepas Kunci Permanen Versi v${revision.versionNumber}?`,
      description: nextKeep
        ? 'Google Drive akan menyimpan versi ini secara permanen dan tidak menghapusnya otomatis setelah 30 hari.'
        : 'Versi ini akan kembali mengikuti kebijakan retensi standar Google Drive (dapat dihapus otomatis setelah 30 hari jika bukan versi terbaru).',
      detailItems: [
        { label: 'Aset', value: asset.name },
        { label: 'Versi', value: `v${revision.versionNumber}` },
      ],
      confirmLabel: nextKeep ? 'Kunci Permanen' : 'Lepas Kunci',
      tone: 'primary',
      onConfirm: async () => {
        try {
          await clientToggleRevisionKeepForever(asset.id, revision.id, nextKeep, connection);
          setRevisionRefreshNonce((n) => n + 1);
          showToast(
            nextKeep
              ? `Versi v${revision.versionNumber} dikunci permanen.`
              : `Kunci permanen versi v${revision.versionNumber} dilepas.`
          );
        } catch (err: any) {
          if (err?.name === 'DriveAuthError') handleAuthExpired();
          throw err;
        }
      },
    });
  };

  const handleRequestEnablePublicLink = (asset: DriveAsset, onDone: () => void) => {
    if (!connection) return;
    setConfirmAction({
      title: 'Aktifkan Akses Tautan Publik (Lihat Saja)?',
      description:
        'Siapa saja yang memiliki tautan permanen Google Drive file ini akan dapat melihat dan mengunduh versi terbarunya tanpa perlu meminta izin manual.',
      detailItems: [
        { label: 'Aset', value: asset.name },
        { label: 'Hak akses baru', value: 'Siapa saja dengan tautan (Viewer)' },
      ],
      confirmLabel: 'Aktifkan Akses Publik',
      tone: 'primary',
      onConfirm: async () => {
        try {
          await clientEnablePublicLinkSharing(asset.id, connection);
          onDone();
          showToast(`Akses lihat publik diaktifkan untuk "${asset.name}".`);
        } catch (err: any) {
          if (err?.name === 'DriveAuthError') handleAuthExpired();
          throw err;
        }
      },
    });
  };

  const handleRequestTrashAsset = (asset: DriveAsset) => {
    if (!connection) return;
    setConfirmAction({
      title: 'Pindahkan Aset ke Sampah Google Drive?',
      description:
        'File ini akan dipindahkan ke folder Sampah (Trash) di Google Drive Anda dan tidak lagi muncul di tabel gudang desain.',
      detailItems: [
        { label: 'Nama file', value: asset.name },
        { label: 'Status saat ini', value: statusLabel(asset.status) },
      ],
      confirmLabel: 'Pindahkan ke Sampah',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await clientTrashDriveFile(asset.id, connection);
          setAssets((prev) => prev.filter((a) => a.id !== asset.id));
          setSelectedAssetId(null);
          showToast(`"${asset.name}" dipindahkan ke Sampah Google Drive.`);
        } catch (err: any) {
          if (err?.name === 'DriveAuthError') handleAuthExpired();
          throw err;
        }
      },
    });
  };

  if (isCheckingBoot) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-5 h-5 animate-spin text-slate-800" />
        <p className="text-xs font-medium">Menyiapkan koneksi Gudang Desain...</p>
      </div>
    );
  }

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col bg-white text-slate-900 relative"
      onDragOver={(e) => {
        if (connection && activeTab === 'studio' && e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDraggingPageFile(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDraggingPageFile(false);
        }
      }}
      onDrop={(e) => {
        if (!connection || activeTab !== 'studio') return;
        e.preventDefault();
        setIsDraggingPageFile(false);
        const dropped = e.dataTransfer.files?.[0];
        if (dropped) {
          setUploadModalState({
            isOpen: true,
            initialFile: dropped,
            lockedTargetAsset: null,
          });
        }
      }}
    >
      {/* Global 3-Zone Top Bar */}
      <header className="h-14 px-5 border-b border-slate-200 bg-white flex items-center justify-between gap-6 shrink-0 z-20">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          {activeTab === 'studio' && connection && (
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              aria-label="Buka navigasi folder"
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('portal')}
            className="flex items-center gap-2 cursor-pointer"
          >
            <div className="w-6 h-6 rounded bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FolderGit2 className="w-3.5 h-3.5" />
            </div>
            <span className="font-display font-bold text-sm tracking-tight text-slate-900 whitespace-nowrap">
              Gudang Desain
            </span>
          </button>
        </div>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav aria-label="Navigasi utama" className="flex items-center gap-6 text-[13px] font-medium overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('portal')}
            className={`py-4 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'portal'
                ? 'border-slate-900 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Portal Aset
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`py-4 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'studio'
                ? 'border-slate-900 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Kelola Versi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('setup')}
            className={`py-4 border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'setup'
                ? 'border-slate-900 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            Setup Tanpa Login
          </button>
        </nav>

        {/* Zone 3: Single Primary Contextual Action */}
        <div className="flex items-center gap-2 shrink-0">
          {connection ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setUploadModalState({
                    isOpen: true,
                    initialFile: null,
                    lockedTargetAsset: null,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Unggah / Revisi</span>
              </button>
              {connection.mode === 'oauth' && (
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Keluar dari akun Google"
                  className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Hubungkan Drive
            </button>
          )}
        </div>
      </header>

      {/* Active Tab Content */}
      {activeTab === 'portal' && (
        <AssetPortalLanding
          connection={connection}
          rootFolderId={rootFolderId}
          breadcrumbs={breadcrumbs}
          subfolders={subfolders}
          assets={assets}
          isLoading={isLoadingFolder}
          folderError={folderError}
          downloadingAssetId={downloadingAssetId}
          isSigningIn={isLoggingIn}
          authNotice={authNotice}
          onOpenFolder={(id, name) => loadFolder(id, name)}
          onRefresh={() => connection && loadFolder(activeFolderId)}
          onDownloadAsset={handleDownloadAsset}
          onCopyLink={handleCopyPermanentLink}
          onCompareAsset={(asset) => setCompareModalState({ asset })}
          onOpenInStudio={(asset) => {
            if (asset) setSelectedAssetId(asset.id);
            setActiveTab('studio');
          }}
          onGoToSetup={() => setActiveTab('setup')}
          onSignInGoogle={handleLogin}
        />
      )}

      {activeTab === 'setup' && (
        <NoLoginSetupView
          rootFolderId={rootFolderId}
          isServerManagedBridge={isServerManagedBridge}
          savedBridgeUrl={savedBridgeUrl}
          savedBridgeSecret={bridgeSecret}
          onChangeRootFolderId={handleChangeRootFolderId}
          onConnectBridge={handleConnectBridge}
          onDisconnectBridge={handleDisconnectBridge}
          onGoToPortal={() => setActiveTab('portal')}
        />
      )}

      {activeTab === 'studio' && (
        !connection ? (
          <div className="flex-1 overflow-y-auto">
            <SignedOutLanding
              rootFolderId={rootFolderId}
              onChangeRootFolderId={handleChangeRootFolderId}
              onSignIn={handleLogin}
              isSigningIn={isLoggingIn}
              notice={authNotice}
            />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* Desktop Sidebar */}
            <div className="hidden lg:flex h-full">
              <FolderSidebar
                rootFolderId={rootFolderId}
                rootNode={rootNode}
                activeFolderId={activeFolderId}
                typeFilter={typeFilter}
                statusFilter={statusFilter}
                assetCountsByType={assetCountsByType}
                assetCountsByStatus={assetCountsByStatus}
                onSelectFolder={(id) => loadFolder(id)}
                onToggleExpandFolder={handleToggleExpandFolder}
                onSelectTypeFilter={setTypeFilter}
                onSelectStatusFilter={setStatusFilter}
                onRequestCreateSubfolder={() => setIsCreateSubfolderOpen(true)}
                onChangeRootFolderId={handleChangeRootFolderId}
              />
            </div>

            {/* Mobile Sidebar Drawer */}
            {isMobileSidebarOpen && (
              <div className="fixed inset-0 z-40 lg:hidden flex">
                <div
                  className="fixed inset-0 bg-slate-900/40"
                  onClick={() => setIsMobileSidebarOpen(false)}
                />
                <div className="relative z-10 h-full flex bg-white shadow-xl">
                  <FolderSidebar
                    rootFolderId={rootFolderId}
                    rootNode={rootNode}
                    activeFolderId={activeFolderId}
                    typeFilter={typeFilter}
                    statusFilter={statusFilter}
                    assetCountsByType={assetCountsByType}
                    assetCountsByStatus={assetCountsByStatus}
                    onSelectFolder={(id) => loadFolder(id)}
                    onToggleExpandFolder={handleToggleExpandFolder}
                    onSelectTypeFilter={(c) => {
                      setTypeFilter(c);
                      setIsMobileSidebarOpen(false);
                    }}
                    onSelectStatusFilter={(s) => {
                      setStatusFilter(s);
                      setIsMobileSidebarOpen(false);
                    }}
                    onRequestCreateSubfolder={() => {
                      setIsMobileSidebarOpen(false);
                      setIsCreateSubfolderOpen(true);
                    }}
                    onChangeRootFolderId={(id) => {
                      setIsMobileSidebarOpen(false);
                      handleChangeRootFolderId(id);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setIsMobileSidebarOpen(false)}
                    className="absolute top-3 right-3 p-1.5 text-slate-500 hover:text-slate-900 bg-white rounded-md"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Main Studio Area */}
            <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
              {/* Breadcrumb + Search + Filters Toolbar */}
              <div className="px-5 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                  <nav
                    aria-label="Jalur folder"
                    className="hidden xl:flex items-center gap-1 text-xs shrink-0 mr-2"
                  >
                    {breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === breadcrumbs.length - 1;
                      return (
                        <React.Fragment key={crumb.id}>
                          {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                          <button
                            type="button"
                            onClick={() => !isLast && loadFolder(crumb.id, crumb.name)}
                            className={`truncate max-w-[140px] whitespace-nowrap ${
                              isLast
                                ? 'font-semibold text-slate-900 cursor-default'
                                : 'text-slate-500 hover:text-slate-900 cursor-pointer'
                            }`}
                          >
                            {crumb.name}
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </nav>

                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama file atau catatan revisi..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <div className="hidden md:flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                    {(
                      [
                        { key: 'all', label: 'Semua' },
                        { key: 'draft', label: 'Draft' },
                        { key: 'review', label: 'Revisi' },
                        { key: 'final', label: 'Final' },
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
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
                  <span className="font-mono tabular-nums whitespace-nowrap">
                    {filteredAssets.length} aset
                    {filteredFolders.length > 0 ? ` · ${filteredFolders.length} folder` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => loadFolder(activeFolderId)}
                    disabled={isLoadingFolder}
                    title="Muat ulang dari Google Drive"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFolder ? 'animate-spin' : ''}`} />
                    <span>Segarkan</span>
                  </button>
                </div>
              </div>

              {/* Workspace Split: Dense Table + Right Inspector Drawer */}
              <div className="flex-1 min-h-0 flex overflow-hidden">
                <main className="flex-1 min-w-0 overflow-y-auto flex flex-col">
                  {folderError ? (
                    <div className="p-8 max-w-lg mx-auto my-auto text-center space-y-3">
                      <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center mx-auto">
                        <AlertCircle className="w-5 h-5 text-red-600" />
                      </div>
                      <h3 className="font-display text-sm font-semibold text-slate-900">
                        Gagal Memuat Folder Google Drive
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{folderError}</p>
                      <div className="flex items-center justify-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => loadRootAndFolder(rootFolderId, connection)}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                        >
                          Coba Lagi
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('setup')}
                          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          Periksa Pengaturan
                        </button>
                      </div>
                    </div>
                  ) : (
                    <AssetTable
                      folders={filteredFolders}
                      assets={filteredAssets}
                      isLoading={isLoadingFolder}
                      selectedAssetId={selectedAssetId}
                      hasActiveFilters={hasActiveFilters}
                      sortField={sortField}
                      sortDirection={sortDirection}
                      onToggleSort={handleToggleSort}
                      onOpenFolder={(folder) => loadFolder(folder.id, folder.name)}
                      onSelectAsset={(asset) => setSelectedAssetId(asset.id)}
                      onDropRevisionOnAsset={(asset, file) =>
                        setUploadModalState({
                          isOpen: true,
                          initialFile: file,
                          lockedTargetAsset: asset,
                        })
                      }
                      onClickUploadRevision={(asset) =>
                        setUploadModalState({
                          isOpen: true,
                          initialFile: null,
                          lockedTargetAsset: asset,
                        })
                      }
                      onClickCompareAsset={(asset) => setCompareModalState({ asset })}
                      onCopyPermanentLink={handleCopyPermanentLink}
                      onClickUploadNew={() =>
                        setUploadModalState({
                          isOpen: true,
                          initialFile: null,
                          lockedTargetAsset: null,
                        })
                      }
                      onResetFilters={() => {
                        setSearchQuery('');
                        setStatusFilter('all');
                        setTypeFilter('all');
                      }}
                    />
                  )}
                </main>

                {selectedAsset && (
                  <AssetInspectorDrawer
                    asset={selectedAsset}
                    connection={connection}
                    revisionRefreshNonce={revisionRefreshNonce}
                    onClose={() => setSelectedAssetId(null)}
                    onAuthExpired={handleAuthExpired}
                    onClickUploadRevision={(asset) =>
                      setUploadModalState({
                        isOpen: true,
                        initialFile: null,
                        lockedTargetAsset: asset,
                      })
                    }
                    onClickCompareRevisions={(asset, revisions, revA, revB) =>
                      setCompareModalState({
                        asset,
                        revisions,
                        leftRevId: revA,
                        rightRevId: revB,
                      })
                    }
                    onCopyPermanentLink={handleCopyPermanentLink}
                    onRequestSaveMetadata={handleRequestSaveMetadata}
                    onRequestRestoreRevision={handleRequestRestoreRevision}
                    onRequestToggleKeepForever={handleRequestToggleKeepForever}
                    onRequestEnablePublicLink={handleRequestEnablePublicLink}
                    onRequestTrashAsset={handleRequestTrashAsset}
                  />
                )}
              </div>
            </div>
          </div>
        )
      )}

      {/* Full-Window Drop Hint (Studio mode) */}
      {isDraggingPageFile && (
        <div className="fixed inset-0 z-30 pointer-events-none bg-blue-600/8 border-2 border-dashed border-blue-600 m-3 rounded-xl flex items-center justify-center">
          <div className="px-5 py-3 bg-white border border-blue-200 rounded-lg shadow-lg flex items-center gap-2.5 text-sm font-medium text-blue-900">
            <FolderOpen className="w-4 h-4 text-blue-600" />
            <span>
              Lepas file untuk diunggah ke <strong>{activeFolderName}</strong> (otomatis mendeteksi revisi)
            </span>
          </div>
        </div>
      )}

      {/* Modals */}
      <UploadRevisionModal
        isOpen={uploadModalState.isOpen}
        initialFile={uploadModalState.initialFile}
        lockedTargetAsset={uploadModalState.lockedTargetAsset}
        folderAssets={assets}
        activeFolderName={activeFolderName}
        onClose={() =>
          setUploadModalState({ isOpen: false, initialFile: null, lockedTargetAsset: null })
        }
        onConfirmUploadNew={handleConfirmUploadNew}
        onConfirmUploadRevision={handleConfirmUploadRevision}
      />

      <VisualDiffModal
        asset={compareModalState.asset}
        initialRevisions={compareModalState.revisions}
        initialLeftRevId={compareModalState.leftRevId}
        initialRightRevId={compareModalState.rightRevId}
        connection={connection}
        onClose={() => setCompareModalState({ asset: null })}
        onAuthExpired={handleAuthExpired}
      />

      <ConfirmActionModal
        action={confirmAction}
        onClose={() => setConfirmAction(null)}
      />

      <CreateSubfolderModal
        isOpen={isCreateSubfolderOpen}
        parentFolderName={activeFolderName}
        onClose={() => setIsCreateSubfolderOpen(false)}
        onConfirmCreate={handleConfirmCreateSubfolder}
      />

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg border shadow-lg text-xs font-medium transition-opacity ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
