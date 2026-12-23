import React from 'react';
import {
  LogIn,
  ExternalLink,
  AlertTriangle,
  Key,
  ShieldCheck,
  Laptop,
  Globe,
  Copy,
  Check,
} from 'lucide-react';

export interface YouTubeAuthPanelProps {
  isTauriEnv: boolean;
  popupBlocked: boolean;
  isLoading: boolean;
  manualToken: string;
  setManualToken: (val: string) => void;
  copiedKey: string | null;
  setCopiedKey: (val: string | null) => void;
  googleClientId: string;
  onOpenGoogleOAuthInBrowser: () => void;
  onHandleGoogleIdentityDirect: () => void;
  onHandleFirebaseGoogleSignIn: () => void;
  onSaveManualToken: () => void;
}

export const YouTubeAuthPanel: React.FC<YouTubeAuthPanelProps> = ({
  isTauriEnv,
  popupBlocked,
  isLoading,
  manualToken,
  setManualToken,
  copiedKey,
  setCopiedKey,
  googleClientId,
  onOpenGoogleOAuthInBrowser,
  onHandleGoogleIdentityDirect,
  onHandleFirebaseGoogleSignIn,
  onSaveManualToken,
}) => {
  const currentUri =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname.replace(/\/+$/, '')}`
      : 'http://localhost:3000';

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 max-w-xl mx-auto shadow-xl text-center space-y-4">
      <div className="w-16 h-16 rounded-2xl bg-red-500/10 text-red-400 flex items-center justify-center mx-auto border border-red-500/20">
        <ShieldCheck className="w-8 h-8" />
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-center gap-2">
          <h3 className="text-base font-bold text-white">Google & YouTube Authorization</h3>
          {isTauriEnv && (
            <span className="px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-800/60 text-[10px] font-mono flex items-center gap-1">
              <Laptop className="w-3 h-3" /> Desktop Tauri
            </span>
          )}
        </div>
        <p className="text-xs text-slate-400">
          Authenticate via Google OAuth to load your subscribed YouTube channels and track video releases.
        </p>
      </div>

      {/* Desktop Sandbox / Popup Blocked Fallback Card */}
      {(popupBlocked || isTauriEnv) && (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-600/40 text-left space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Desktop Sandbox / Browser Popup Restrained</span>
          </div>
          <p className="text-[11px] text-amber-200/90 leading-relaxed font-mono">
            Embedded webview popups are blocked by security policy (<code className="text-amber-300">tauri://localhost</code>). Authorize directly in your default browser or paste an OAuth access token below.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenGoogleOAuthInBrowser}
              className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-red-950/40 transition cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Authorize in Default Browser</span>
            </button>
            <button
              type="button"
              onClick={onHandleGoogleIdentityDirect}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs border border-slate-700 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <span>Try 1-Click Popup</span>
            </button>
          </div>
        </div>
      )}

      <div className="pt-1 flex flex-col gap-3">
        {!isTauriEnv && (
          <div className="grid grid-cols-1 gap-2.5">
            <button
              onClick={onHandleFirebaseGoogleSignIn}
              disabled={isLoading}
              className="py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 disabled:bg-red-900/50 text-white font-bold text-xs transition shadow-lg shadow-red-600/30 cursor-pointer flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" /> {isLoading ? 'Opening Sign In...' : 'Sign In with Google'}
            </button>
          </div>
        )}

        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t border-slate-800"></div>
          <span className="flex-shrink mx-4 text-[10px] text-slate-500 uppercase tracking-widest">
            or connect with access token
          </span>
          <div className="flex-grow border-t border-slate-800"></div>
        </div>

        <div className="space-y-2">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="password"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="Paste access token (ya29...) or redirect URL..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500 transition font-mono"
              />
            </div>
            <button
              onClick={onSaveManualToken}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition cursor-pointer"
            >
              Connect
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span>Auto-detects token from redirect URL</span>
            <button
              type="button"
              onClick={onOpenGoogleOAuthInBrowser}
              className="text-red-400 hover:text-red-300 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Get token via Google OAuth</span>
            </button>
          </div>
        </div>

        {/* Authorized Redirect URI Inspector & Troubleshooting Panel */}
        <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl space-y-2 text-left">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Authorized OAuth Redirect URI Config
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(currentUri);
                setCopiedKey('redirect_uri');
                setTimeout(() => setCopiedKey(null), 2000);
              }}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-mono flex items-center gap-1 transition cursor-pointer"
            >
              {copiedKey === 'redirect_uri' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
              <span>{copiedKey === 'redirect_uri' ? 'Copied!' : 'Copy URI'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-400 font-mono bg-slate-900 p-2 rounded border border-slate-800/80 truncate">
            {currentUri}
          </p>
          <p className="text-[10px] text-slate-500 leading-normal">
            If Google displays <strong>Error 400: redirect_uri_mismatch</strong>, add this exact URL above into your Google Cloud Console Credentials under <em>Authorized redirect URIs</em> for Client ID <code className="text-slate-400 font-mono">{googleClientId}</code>.
          </p>
        </div>
      </div>
    </div>
  );
};
