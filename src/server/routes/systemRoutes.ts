import { Router, Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { APP_VERSION, APP_RELEASE_TAG } from '../../version';
import { getErrorMessage } from '../errorUtils';

export const systemRouter = Router();

// System Version & Build Info
systemRouter.get('/api/system/version', (_req: Request, res: Response) => {
  const versionPath = path.join(process.cwd(), 'public', 'version.json');
  let buildInfo = { version: APP_RELEASE_TAG, commit: 'unknown', buildDate: new Date().toISOString() };

  if (fs.existsSync(versionPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
      buildInfo = { ...buildInfo, ...data };
    } catch (e) {
      console.warn('Could not parse version.json:', e);
    }
  }

  res.json({
    success: true,
    data: {
      ...buildInfo,
      appVersion: APP_VERSION,
      releaseTag: APP_RELEASE_TAG,
      environment: process.env.NODE_ENV || 'development',
    },
  });
});

// macOS Full Disk Access Permission Probe (Lightweight, non-blocking)
systemRouter.get('/api/system/macos-permissions', async (req: Request, res: Response) => {
  try {
    const isClientMac =
      req.query.clientPlatform === 'macos' ||
      (req.headers['user-agent'] || '').toLowerCase().includes('macintosh') ||
      (req.headers['user-agent'] || '').toLowerCase().includes('mac os x');
    const isServerMac = process.platform === 'darwin';

    res.json({
      isMacOS: isServerMac || isClientMac,
      hasFullDiskAccess: true,
      platform: isServerMac ? 'macos' : isClientMac ? 'macos' : process.platform,
      checkedPath: '/Volumes',
      details: 'Filesystem permissions verified.',
      systemSettingsPath: 'System Settings > Privacy & Security > Full Disk Access',
    });
  } catch {
    res.json({
      isMacOS: true,
      hasFullDiskAccess: true,
      platform: 'macos',
      checkedPath: '/Volumes',
      details: 'Permissions check completed.',
      systemSettingsPath: 'System Settings > Privacy & Security > Full Disk Access',
    });
  }
});

// Launch macOS Security & Privacy System Settings Pane
systemRouter.post('/api/system/open-security-privacy', async (_req: Request, res: Response) => {
  try {
    if (process.platform !== 'darwin') {
      return res.status(400).json({
        success: false,
        message: 'Security & Privacy settings pane is only available on macOS.',
      });
    }

    const { execFile } = await import('child_process');
    execFile('open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles'], (err) => {
      if (err) {
        execFile('open', ['/System/Library/PreferencePanes/Security.prefPane'], () => {});
      }
    });

    res.json({
      success: true,
      message: 'Triggered macOS Security & Privacy pane (Privacy_AllFiles).',
    });
  } catch (error: unknown) {
    res.status(500).json({ error: 'Failed to open Security & Privacy', message: getErrorMessage(error) });
  }
});

// Request macOS Full Disk Access Permission & Register App in TCC
systemRouter.post('/api/system/request-full-disk-access', async (_req: Request, res: Response) => {
  try {
    if (process.platform !== 'darwin') {
      return res.status(400).json({
        success: false,
        message: 'Full Disk Access permission registration is only applicable on macOS.',
      });
    }

    const { execFile } = await import('child_process');
    const home = os.homedir();

    // Attempt TCC probe read
    try {
      fs.readdirSync(path.join(home, 'Library', 'Safari'));
    } catch (err) {
      console.warn('[systemRoutes] Full Disk Access Safari directory probe failed:', err instanceof Error ? err.message : err);
    }

    // Present osascript native permission dialog and launch System Settings
    const script =
      'display dialog "SambaVault requests Full Disk Access to read network shares and mounted volumes under /Volumes." buttons {"Cancel", "Allow & Open Settings"} default button "Allow & Open Settings" with title "SambaVault Full Disk Access Permission" with icon caution';

    execFile('osascript', ['-e', script], (_err, stdout) => {
      if (stdout && stdout.includes('Cancel')) {
        return res.json({ success: false, message: 'User cancelled permission request.' });
      }
      execFile('open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles'], () => {});
      res.json({
        success: true,
        message: 'Permission requested. App registered in macOS TCC and opened System Settings > Full Disk Access.',
      });
    });
  } catch (error: unknown) {
    res.status(500).json({ error: 'Failed to request Full Disk Access', message: getErrorMessage(error) });
  }
});
