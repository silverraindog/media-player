import React, { useState, useMemo, useEffect } from 'react';
import { generateId } from '../utils/idGenerator';
import {
  Server,
  HardDrive,
  CheckCircle2,
  XCircle,
  RefreshCw,
  FolderOpen,
  Terminal,
  Activity,
  ShieldAlert,
} from 'lucide-react';
import { SambaConfig, CustomMountPath } from '../types';
import { VolumeMountInfo, checkPathExists, runSambaNetworkProbe, checkMountFsAccess } from '../utils/tauriBridge';
import { normalizeCustomMountPaths } from '../utils/customMountUtils';
import { SambaPathDiagnosticCard } from './SambaPathDiagnosticCard';
import { WhoAmIDiagnosticModal } from './samba-mount/WhoAmIDiagnosticModal';
import { MountPosixDiagnosticPanel, MountAccessResultState, ProcessUserInfoState } from './samba-mount/MountPosixDiagnosticPanel';
import { CustomMountPathsSection } from './samba-mount/CustomMountPathsSection';
import { PermissionFixerSection } from './samba-mount/PermissionFixerSection';
import { MountConfigFormSection } from './samba-mount/MountConfigFormSection';
import { SystemMountsSidebar } from './samba-mount/SystemMountsSidebar';
import { NetworkDiagnosticsModal } from './samba-mount/NetworkDiagnosticsModal';

interface SambaMountHubProps {
  sambaConfig: SambaConfig;
  setSambaConfig: (config: SambaConfig | ((prev: SambaConfig) => SambaConfig)) => void;
  isConnected: boolean;
  onTestConnection: () => Promise<void> | void;
  isTesting: boolean;
  connectionDetails: Record<string, unknown> | null;
  isMountedInFinder: boolean;
  mountedVolumeInfo: VolumeMountInfo | null;
  systemVolumes: Array<string | Record<string, unknown>>;
  isDesktopApp: boolean;
  onSyncPath?: (path: string) => void;
}

function getErrorMessage(err: unknown, fallback = 'Unexpected error'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

export const SambaMountHub: React.FC<SambaMountHubProps> = ({
  sambaConfig,
  setSambaConfig,
  isConnected,
  onTestConnection,
  isTesting,
  connectionDetails,
  isMountedInFinder,
  mountedVolumeInfo,
  systemVolumes,
  isDesktopApp,
  onSyncPath,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Custom Mount Paths Form State
  const [newPathInput, setNewPathInput] = useState('');
  const [newAliasInput, setNewAliasInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  // Automated Permission Fixer & Active Path State
  const [permissionPath, setPermissionPath] = useState(
    sambaConfig.hostPath || sambaConfig.mountPath || `/Volumes/${sambaConfig.share || 'media'}`
  );
  const [isFixingPermissions, setIsFixingPermissions] = useState(false);
  const [permissionLogs, setPermissionLogs] = useState<string[]>([]);
  const [permissionResult, setPermissionResult] = useState<{
    success: boolean;
    message: string;
    fixedDirs?: number;
    fixedFiles?: number;
  } | null>(null);

  useEffect(() => {
    const active = (sambaConfig.hostPath || sambaConfig.mountPath || '').trim();
    if (active) {
      setPermissionPath(active);
    }
  }, [sambaConfig.hostPath, sambaConfig.mountPath]);

  // Process Access User & Mount Diagnostics State
  const [processUserInfo, setProcessUserInfo] = useState<ProcessUserInfoState | null>(null);

  // Direct Host Path Verification State
  const [isVerifyingHostPath, setIsVerifyingHostPath] = useState(false);
  const [hostPathVerifyResult, setHostPathVerifyResult] = useState<{
    checked: boolean;
    exists: boolean;
    message: string;
    details?: unknown;
  } | null>(null);

  // Dedicated Mount Path fs.access Diagnostic State
  const [isCheckingMountAccess, setIsCheckingMountAccess] = useState(false);
  const [isTroubleshootOpen, setIsTroubleshootOpen] = useState(false);
  const [mountAccessResult, setMountAccessResult] = useState<MountAccessResultState | null>(null);

  // WhoAmI Diagnostic Tool State
  const [isWhoAmIModalOpen, setIsWhoAmIModalOpen] = useState(false);
  const [isQueryingWhoAmI, setIsQueryingWhoAmI] = useState(false);
  const [whoAmIData, setWhoAmIData] = useState<Record<string, unknown> | null>(null);

  // Network Diagnostics State
  const [isDiagnosticsModalOpen, setIsDiagnosticsModalOpen] = useState(false);
  const [diagnosticsHost, setDiagnosticsHost] = useState(sambaConfig.server || '192.168.1.100');
  const [isRunningDiagnostics, setIsRunningDiagnostics] = useState(false);
  const [diagnosticsData, setDiagnosticsData] = useState<Record<string, unknown> | null>(null);
  const [networkProbeResult, setNetworkProbeResult] = useState<{ success: boolean; output: string } | null>(null);
  const [isRunningNetworkProbe, setIsRunningNetworkProbe] = useState(false);

  const activeMountTarget = useMemo(() => {
    return (
      (sambaConfig.hostPath && sambaConfig.hostPath.trim()) ||
      (sambaConfig.mountPath && sambaConfig.mountPath.trim()) ||
      permissionPath ||
      `/Volumes/${sambaConfig.share || 'media'}`
    ).trim();
  }, [sambaConfig.hostPath, sambaConfig.mountPath, permissionPath, sambaConfig.share]);

  const handleVerifyHostPath = async (overridePath?: string) => {
    const currentPath = (
      (typeof overridePath === 'string' && overridePath.trim()) ||
      (sambaConfig.hostPath && sambaConfig.hostPath.trim()) ||
      (sambaConfig.mountPath && sambaConfig.mountPath.trim()) ||
      (permissionPath && permissionPath.trim()) ||
      ''
    ).trim();

    if (!currentPath) return;

    setPermissionPath(currentPath);
    setIsVerifyingHostPath(true);
    setHostPathVerifyResult(null);

    try {
      const res = await checkPathExists(currentPath);
      setHostPathVerifyResult({
        checked: true,
        exists: res.exists,
        message: res.message || (res.exists ? `Host path "${currentPath}" verified on system` : `Host path "${currentPath}" does not exist`),
        details: res,
      });

      setMountAccessResult({
        checked: true,
        accessible: res.accessible ?? (res.readable || false),
        accessDenied: res.accessDenied ?? false,
        exists: res.exists,
        readable: res.readable ?? false,
        writable: res.writable ?? false,
        rawPath: currentPath,
        resolvedPath: res.resolvedPath || currentPath,
        isDirectory: res.isDirectory ?? false,
        fileCount: res.fileCount ?? 0,
        errorCode: res.errorCode || null,
        message: res.message || '',
      });

      if (onTestConnection) {
        await onTestConnection();
      }
    } catch (e: unknown) {
      setHostPathVerifyResult({
        checked: true,
        exists: false,
        message: `Error verifying path: ${getErrorMessage(e, String(e))}`,
      });
    } finally {
      setIsVerifyingHostPath(false);
    }
  };

  const handleCheckMountAccess = async (targetOverride?: string) => {
    const pathToCheck = (targetOverride || activeMountTarget || '/Volumes/media').trim();
    setIsCheckingMountAccess(true);
    try {
      const res = await checkMountFsAccess(pathToCheck, 'read');
      setMountAccessResult({
        checked: true,
        accessible: res.accessible,
        accessDenied: res.accessDenied,
        exists: res.exists,
        readable: res.readable,
        writable: res.writable,
        rawPath: pathToCheck,
        resolvedPath: res.resolvedPath || pathToCheck,
        isDirectory: res.isDirectory,
        fileCount: res.fileCount,
        errorCode: res.errorCode || null,
        message: res.message,
      });
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'CHECK_FAILED');
      setMountAccessResult({
        checked: true,
        accessible: false,
        accessDenied: false,
        exists: false,
        readable: false,
        writable: false,
        rawPath: pathToCheck,
        resolvedPath: pathToCheck,
        errorCode: message,
        message: `fs.access check failed: ${message}`,
      });
    } finally {
      setIsCheckingMountAccess(false);
    }
  };

  useEffect(() => {
    if (activeMountTarget) {
      handleCheckMountAccess(activeMountTarget);
    }
  }, [sambaConfig.mountPath, sambaConfig.hostPath]);

  const fetchProcessUserInfo = async () => {
    try {
      const userAddedPaths: string[] = [];
      if (sambaConfig.hostPath) userAddedPaths.push(sambaConfig.hostPath);
      if (sambaConfig.mountPath) userAddedPaths.push(sambaConfig.mountPath);

      if (Array.isArray(sambaConfig.customMountPaths)) {
        sambaConfig.customMountPaths.forEach((cp: CustomMountPath | string) => {
          if (cp && typeof cp === 'object' && cp.path) {
            userAddedPaths.push(cp.path);
          } else if (typeof cp === 'string') {
            userAddedPaths.push(cp);
          }
        });
      }

      const uniquePaths = Array.from(new Set(userAddedPaths.map((p) => p.trim()).filter(Boolean)));
      const res = await fetch('/api/samba/user-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: uniquePaths }),
      });
      const data = await res.json();
      if (data.success) {
        setProcessUserInfo(data);
      }
    } catch (err) {
      console.warn('[SambaMountHub] Failed loading POSIX process user info:', err);
    }
  };

  useEffect(() => {
    fetchProcessUserInfo();
  }, [sambaConfig.hostPath, sambaConfig.mountPath, sambaConfig.customMountPaths]);

  const handleRunWhoAmI = async () => {
    setIsQueryingWhoAmI(true);
    try {
      const activeTarget = sambaConfig.mountPath || permissionPath || `/Volumes/${sambaConfig.share || 'media'}`;
      const res = await fetch('/api/samba/whoami', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mountPath: activeTarget, sharePath: sambaConfig.share }),
      });
      const data = await res.json();
      setWhoAmIData(data);
    } catch (err: unknown) {
      setWhoAmIData({
        success: false,
        error: getErrorMessage(err, 'Failed to query connection user identity'),
      });
    } finally {
      setIsQueryingWhoAmI(false);
    }
  };

  const handleRunNetworkProbe = async () => {
    setIsRunningNetworkProbe(true);
    setNetworkProbeResult(null);
    try {
      const res = await runSambaNetworkProbe(sambaConfig.server, sambaConfig.share);
      setNetworkProbeResult(res);
    } catch (err: unknown) {
      setNetworkProbeResult({ success: false, output: getErrorMessage(err, 'Network probe failed') });
    } finally {
      setIsRunningNetworkProbe(false);
    }
  };

  const handleFixPermissions = async (overridePath?: string) => {
    const targetPath = (overridePath || permissionPath || sambaConfig.mountPath || `/Volumes/${sambaConfig.share || 'media'}`).trim();
    if (overridePath) {
      setPermissionPath(overridePath);
    }
    setIsFixingPermissions(true);
    setPermissionResult(null);
    setPermissionLogs([`[INIT] Triggering Automated Permission Fixer on target path...`]);

    try {
      const res = await fetch('/api/samba/fix-permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPath, mode: '775' }),
      });
      const data = await res.json();

      if (data.logs) setPermissionLogs(data.logs);
      if (data.success) {
        setPermissionResult({
          success: true,
          message: data.message,
          fixedDirs: data.fixedDirs,
          fixedFiles: data.fixedFiles,
        });
      } else {
        setPermissionResult({
          success: false,
          message: data.message || 'Permission fix failed',
        });
      }
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'Network error');
      setPermissionLogs((prev) => [...prev, `[ERROR] Failed to execute permission fixer: ${message}`]);
      setPermissionResult({ success: false, message });
    } finally {
      setIsFixingPermissions(false);
    }
  };

  const handleFixAllPermissions = async () => {
    setIsFixingPermissions(true);
    setPermissionResult(null);
    setPermissionLogs([`[BULK INIT] Gathering all detected target paths for bulk permission correction sequence...`]);

    const targetSet = new Set<string>();
    if (permissionPath) targetSet.add(permissionPath.trim());
    if (sambaConfig.mountPath) targetSet.add(sambaConfig.mountPath.trim());
    if (sambaConfig.baseMountPath) targetSet.add(sambaConfig.baseMountPath.trim());

    if (Array.isArray(sambaConfig.customMountPaths)) {
      sambaConfig.customMountPaths.forEach((cp: CustomMountPath | string) => {
        const pathVal = typeof cp === 'string' ? cp : cp?.path;
        if (pathVal) targetSet.add(pathVal.trim());
      });
    }

    const targetPaths = Array.from(targetSet).filter(Boolean);

    setPermissionLogs((prev) => [
      ...prev,
      `[TARGET LIST] Discovered ${targetPaths.length} target SMB directories to scan and unlock:`,
      ...targetPaths.map((p) => `  • ${p}`),
      `[EXEC] Executing bulk POSIX chmod 775 & chown sequence across all detected read-only errors...`,
    ]);

    try {
      const res = await fetch('/api/samba/fix-permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPaths, mode: '775' }),
      });
      const data = await res.json();

      if (data.logs) setPermissionLogs((prev) => [...prev, ...data.logs]);
      if (data.success) {
        setPermissionResult({
          success: true,
          message: data.message,
          fixedDirs: data.fixedDirs,
          fixedFiles: data.fixedFiles,
        });
      } else {
        setPermissionResult({
          success: false,
          message: data.message || 'Bulk permission correction failed',
        });
      }
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'Network error');
      setPermissionLogs((prev) => [...prev, `[ERROR] Bulk permission sequence failed: ${message}`]);
      setPermissionResult({ success: false, message });
    } finally {
      setIsFixingPermissions(false);
    }
  };

  const handleRunDiagnostics = async () => {
    setIsRunningDiagnostics(true);
    setDiagnosticsData(null);

    try {
      const res = await fetch('/api/samba/network-diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ server: diagnosticsHost || sambaConfig.server || '192.168.1.100' }),
      });
      const data = await res.json();
      setDiagnosticsData(data);
    } catch (err: unknown) {
      const message = getErrorMessage(err, 'Network diagnostic suite failed');
      setDiagnosticsData({
        success: false,
        logs: [`[ERROR] Network diagnostic suite failed: ${message}`],
      });
    } finally {
      setIsRunningDiagnostics(false);
    }
  };

  const customPaths = useMemo<CustomMountPath[]>(() => {
    return normalizeCustomMountPaths(sambaConfig.customMountPaths);
  }, [sambaConfig.customMountPaths]);

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const showTemporarySuccess = (msg: string) => {
    setActionSuccessMsg(msg);
    setTimeout(() => setActionSuccessMsg(null), 3000);
  };

  const handleAddCustomPath = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError(null);

    const cleanPath = newPathInput.trim();
    if (!cleanPath) {
      setFormError('Please enter a valid directory path (e.g. /Volumes/Media or /mnt/media).');
      return;
    }

    const exists = customPaths.some(
      (p) => p.path.toLowerCase().replace(/[/\\]+$/, '') === cleanPath.toLowerCase().replace(/[/\\]+$/, '')
    );
    if (exists) {
      setFormError(`Path "${cleanPath}" is already registered in your Custom Mount Paths.`);
      return;
    }

    const defaultAlias = newAliasInput.trim() || cleanPath.split(/[/\\]/).filter(Boolean).pop() || 'Custom Share';
    const newEntry: CustomMountPath = {
      id: generateId('mount'),
      path: cleanPath,
      alias: defaultAlias,
      enabled: true,
      priority: customPaths.length + 1,
      addedAt: new Date().toISOString(),
      status: 'unverified',
    };

    const updated = [...customPaths, newEntry];
    setSambaConfig((prev) => ({
      ...prev,
      customMountPaths: updated,
      mountPath: prev.mountPath || cleanPath,
    }));

    setNewPathInput('');
    setNewAliasInput('');
    showTemporarySuccess(`Registered custom path: "${cleanPath}" (Priority #${newEntry.priority})`);
  };

  const handleApplyPreset = (presetPath: string, presetAlias: string) => {
    setNewPathInput(presetPath);
    setNewAliasInput(presetAlias);
    setFormError(null);
  };

  const handleTogglePath = (id: string) => {
    const updated = customPaths.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p));
    setSambaConfig((prev) => ({ ...prev, customMountPaths: updated }));
  };

  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    const updated = [...customPaths];
    const temp = updated[index];
    updated[index] = updated[index - 1];
    updated[index - 1] = temp;

    const reordered = updated.map((p, idx) => ({ ...p, priority: idx + 1 }));
    setSambaConfig((prev) => ({ ...prev, customMountPaths: reordered }));
    showTemporarySuccess(`Promoted "${temp.alias || temp.path}" to Priority #${index}`);
  };

  const handleMoveDown = (index: number) => {
    if (index >= customPaths.length - 1) return;
    const updated = [...customPaths];
    const temp = updated[index];
    updated[index] = updated[index + 1];
    updated[index + 1] = temp;

    const reordered = updated.map((p, idx) => ({ ...p, priority: idx + 1 }));
    setSambaConfig((prev) => ({ ...prev, customMountPaths: reordered }));
    showTemporarySuccess(`Deprioritized "${temp.alias || temp.path}" to Priority #${index + 2}`);
  };

  const handleDeletePath = (id: string, pathName: string) => {
    const updated = customPaths
      .filter((p) => p.id !== id)
      .map((p, idx) => ({ ...p, priority: idx + 1 }));

    setSambaConfig((prev) => ({
      ...prev,
      customMountPaths: updated,
      mountPath: prev.mountPath === pathName ? (updated[0]?.path || '') : prev.mountPath,
    }));
    showTemporarySuccess(`Removed custom mount path: "${pathName}"`);
  };

  const handleSetPrimary = (path: string) => {
    setSambaConfig((prev) => ({ ...prev, mountPath: path }));
    showTemporarySuccess(`Set "${path}" as active primary mount path`);
  };

  const macFinderUrl = `smb://${sambaConfig.isGuest ? '' : (sambaConfig.username ? `${sambaConfig.username}@` : '')}${sambaConfig.server || '192.168.1.150'}/${sambaConfig.share || 'media'}`;
  const linuxMountCommand = `sudo mount -t cifs //${sambaConfig.server || '192.168.1.150'}/${sambaConfig.share || 'media'} /mnt/${sambaConfig.share || 'media'} -o username=${sambaConfig.isGuest ? 'guest' : (sambaConfig.username || 'user')}${sambaConfig.password ? `,password=***` : ',guest'},iocharset=utf8,vers=3.0`;
  const windowsMountCommand = `net use Z: \\\\${sambaConfig.server || '192.168.1.150'}\\${sambaConfig.share || 'media'} ${sambaConfig.password ? sambaConfig.password : ''} /USER:${sambaConfig.username || 'user'} /PERSISTENT:YES`;

  const autoDiscoveryFailed = !isMountedInFinder && (!systemVolumes || systemVolumes.length === 0);

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Top Header Card */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 shadow-xl backdrop-blur-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-xl">
              <Server className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white flex items-center gap-2">
                Samba Network Storage Hub
                {isConnected ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Online & Reachable
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                    <XCircle className="w-3.5 h-3.5 text-slate-500" /> Offline / Unverified
                  </span>
                )}
              </h1>
              <p className="text-sm text-slate-400 mt-0.5">
                Connect your NAS, Kodi, unRAID, or Windows SMB media directory for real-time metadata indexing and artwork synchronization.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => {
                setIsWhoAmIModalOpen(true);
                handleRunWhoAmI();
              }}
              disabled={isQueryingWhoAmI}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-900 text-slate-950 font-bold rounded-lg text-sm transition-all shadow-md active:scale-95 cursor-pointer border border-emerald-500/50"
              title="Query active mount to display system user and SMB connection credentials for troubleshooting /Volumes permission issues"
            >
              <Terminal className={`w-4 h-4 text-slate-950 ${isQueryingWhoAmI ? 'animate-spin' : ''}`} />
              <span>{isQueryingWhoAmI ? 'Querying WhoAmI...' : 'WhoAmI Diagnostic'}</span>
            </button>

            <button
              onClick={handleFixAllPermissions}
              disabled={isFixingPermissions}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-500 disabled:bg-amber-900 text-slate-950 font-bold rounded-lg text-sm transition-all shadow-md active:scale-95 cursor-pointer border border-amber-500/50"
              title="Trigger a bulk permission-correction command sequence for all currently detected read-only errors and custom mount paths"
            >
              <ShieldAlert className={`w-4 h-4 text-slate-950 ${isFixingPermissions ? 'animate-spin' : ''}`} />
              <span>{isFixingPermissions ? 'Fixing All Permissions...' : 'Fix All Permissions'}</span>
            </button>

            <button
              onClick={() => {
                setIsDiagnosticsModalOpen(true);
                if (!diagnosticsData) {
                  handleRunDiagnostics();
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-medium text-sm transition-all shadow-md active:scale-95 cursor-pointer border border-indigo-500/40"
              title="Trigger ICMP Ping, Traceroute, and SMB Port/Dialect Querier suite to diagnose timeouts"
            >
              <Activity className="w-4 h-4 text-indigo-200" />
              <span>Network Diagnostics</span>
            </button>

            <button
              onClick={onTestConnection}
              disabled={isTesting}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 text-white rounded-lg font-medium text-sm transition-all shadow-md active:scale-95 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isTesting ? 'animate-spin' : ''}`} />
              {isTesting ? 'Testing Probe...' : 'Test Connection'}
            </button>
          </div>
        </div>

        {isMountedInFinder && (
          <div className="mt-4 p-3.5 bg-emerald-950/40 border border-emerald-500/30 rounded-lg flex items-center justify-between text-sm text-emerald-300">
            <div className="flex items-center gap-2.5">
              <HardDrive className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              <span>
                <strong>System Mount Detected:</strong> Local volume active at{' '}
                <code className="bg-emerald-950/80 px-1.5 py-0.5 rounded font-mono text-xs text-emerald-200">
                  {mountedVolumeInfo?.mountPath || sambaConfig.mountPath || `/Volumes/${sambaConfig.share}`}
                </code>
              </span>
            </div>
            <span className="text-xs text-emerald-400 font-medium">Native I/O Ready</span>
          </div>
        )}
      </div>

      {sambaConfig.enabled === false && (
        <div className="bg-slate-900/90 border border-amber-500/30 rounded-xl p-6 shadow-xl space-y-4">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Local Host Path Configuration</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Samba is disabled. Please specify the local directory path to scan.
              </p>
            </div>
          </div>

          <div className="flex gap-3">
            <input
              type="text"
              value={sambaConfig.hostPath || ''}
              onChange={(e) => setSambaConfig((prev) => ({ ...prev, hostPath: e.target.value }))}
              placeholder="/Volumes/media"
              className="flex-1 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg px-3 py-2 text-xs text-white font-mono"
            />
            <button
              onClick={() => handleVerifyHostPath(sambaConfig.hostPath)}
              disabled={isVerifyingHostPath}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 text-slate-950 font-bold rounded-lg text-xs transition cursor-pointer"
            >
              {isVerifyingHostPath ? 'Verifying...' : 'Verify Path'}
            </button>
          </div>

          {hostPathVerifyResult && (
            <div className={`p-3 rounded-lg border text-xs ${hostPathVerifyResult.exists ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300' : 'bg-rose-950/40 border-rose-500/30 text-rose-300'}`}>
              {hostPathVerifyResult.message}
            </div>
          )}
        </div>
      )}

      <SambaPathDiagnosticCard className="mb-6" />

      <MountPosixDiagnosticPanel
        sambaConfig={sambaConfig}
        activeMountTarget={activeMountTarget}
        isCheckingMountAccess={isCheckingMountAccess}
        mountAccessResult={mountAccessResult}
        isTroubleshootOpen={isTroubleshootOpen}
        setIsTroubleshootOpen={setIsTroubleshootOpen}
        onCheckMountAccess={handleCheckMountAccess}
        onFixPermissionsForPath={handleFixPermissions}
        isFixingPermissions={isFixingPermissions}
        onVerifyHostPath={handleVerifyHostPath}
        isVerifyingHostPath={isVerifyingHostPath}
        copiedKey={copiedKey}
        onCopy={handleCopy}
        processUserInfo={processUserInfo}
        onRefreshProcessUserInfo={fetchProcessUserInfo}
      />

      <CustomMountPathsSection
        sambaConfig={sambaConfig}
        customPaths={customPaths}
        autoDiscoveryFailed={autoDiscoveryFailed}
        actionSuccessMsg={actionSuccessMsg}
        newPathInput={newPathInput}
        setNewPathInput={setNewPathInput}
        newAliasInput={newAliasInput}
        setNewAliasInput={setNewAliasInput}
        formError={formError}
        setFormError={setFormError}
        copiedKey={copiedKey}
        onAddCustomPath={handleAddCustomPath}
        onApplyPreset={handleApplyPreset}
        onTogglePath={handleTogglePath}
        onMoveUp={handleMoveUp}
        onMoveDown={handleMoveDown}
        onSetPrimary={handleSetPrimary}
        onDeletePath={handleDeletePath}
        onCopy={handleCopy}
        onSyncPath={onSyncPath}
      />

      <PermissionFixerSection
        sambaConfig={sambaConfig}
        permissionPath={permissionPath}
        setPermissionPath={setPermissionPath}
        isVerifyingHostPath={isVerifyingHostPath}
        hostPathVerifyResult={hostPathVerifyResult}
        isFixingPermissions={isFixingPermissions}
        onFixPermissions={() => handleFixPermissions()}
        onFixAllPermissions={handleFixAllPermissions}
        isRunningNetworkProbe={isRunningNetworkProbe}
        onRunNetworkProbe={handleRunNetworkProbe}
        networkProbeResult={networkProbeResult}
        onVerifyHostPath={handleVerifyHostPath}
        permissionResult={permissionResult}
        permissionLogs={permissionLogs}
        onClearLogs={() => setPermissionLogs([])}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <MountConfigFormSection
          sambaConfig={sambaConfig}
          setSambaConfig={setSambaConfig}
          setPermissionPath={setPermissionPath}
          isVerifyingHostPath={isVerifyingHostPath}
          isTesting={isTesting}
          onVerifyHostPath={handleVerifyHostPath}
          hostPathVerifyResult={hostPathVerifyResult}
          macFinderUrl={macFinderUrl}
          linuxMountCommand={linuxMountCommand}
          windowsMountCommand={windowsMountCommand}
          copiedKey={copiedKey}
          onCopy={handleCopy}
        />

        <SystemMountsSidebar
          connectionDetails={connectionDetails}
          systemVolumes={systemVolumes}
          isDesktopApp={isDesktopApp}
          setSambaConfig={setSambaConfig}
          onShowSuccess={showTemporarySuccess}
        />
      </div>

      <NetworkDiagnosticsModal
        isOpen={isDiagnosticsModalOpen}
        onClose={() => setIsDiagnosticsModalOpen(false)}
        diagnosticsHost={diagnosticsHost}
        setDiagnosticsHost={setDiagnosticsHost}
        isRunningDiagnostics={isRunningDiagnostics}
        onRunDiagnostics={handleRunDiagnostics}
        diagnosticsData={diagnosticsData}
      />

      <WhoAmIDiagnosticModal
        isOpen={isWhoAmIModalOpen}
        onClose={() => setIsWhoAmIModalOpen(false)}
        sambaConfig={sambaConfig}
        permissionPath={permissionPath}
        isQueryingWhoAmI={isQueryingWhoAmI}
        whoAmIData={whoAmIData}
        processUserInfo={processUserInfo}
        onRunWhoAmI={handleRunWhoAmI}
        onFixAllPermissions={handleFixAllPermissions}
      />
    </div>
  );
};
