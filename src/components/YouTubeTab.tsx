import React, { useState, useEffect, useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  Youtube,
  LogIn,
  LogOut,
  ExternalLink,
  AlertCircle,
  User as UserIcon,
  BarChart3,
  Terminal,
} from 'lucide-react';
import { auth, googleProvider, signInWithPopup, signOut, onAuthStateChanged, GoogleAuthProvider, User } from '../lib/firebase';
import { fetchSubscriptions, fetchChannelUploads, loadGoogleIdentityScript, YouTubeSubscription, YouTubeVideo } from '../services/youtubeService';
import { logger } from '../utils/loggerService';
import { openExternalUrl } from '../utils/tauriBridge';
import { YouTubeAuthPanel } from './youtube/YouTubeAuthPanel';
import { YouTubeVideoFeed } from './youtube/YouTubeVideoFeed';

interface SyncLog {
  timestamp: string;
  message: string;
  type: 'info' | 'error' | 'warning';
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

interface WindowWithGoogleOAuth extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (response: GoogleTokenResponse) => void;
          error_callback?: (err: unknown) => void;
        }) => GoogleTokenClient;
      };
    };
  };
}

export const YouTubeTab: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string>(() => {
    try {
      const stored = localStorage.getItem('youtube_access_token') || '';
      if (stored === 'sample_curated_feed_active') {
        localStorage.removeItem('youtube_access_token');
        return '';
      }
      return stored;
    } catch {
      return '';
    }
  });
  const [manualToken, setManualToken] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [subscriptions, setSubscriptions] = useState<YouTubeSubscription[]>([]);
  const [recentVideos, setRecentVideos] = useState<YouTubeVideo[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isTauriEnv =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'tauri:' ||
      window.location.origin.includes('tauri.localhost') ||
      window.location.origin.includes('tauri://') ||
      Object.prototype.hasOwnProperty.call(window, '__TAURI_IPC__') ||
      Object.prototype.hasOwnProperty.call(window, '__TAURI__'));

  const [popupBlocked, setPopupBlocked] = useState(isTauriEnv);

  const GOOGLE_CLIENT_ID = '152448014679-5ppmkrq192enef9tivfum5pg90a3olaf.apps.googleusercontent.com';
  const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

  const addLog = (message: string, type: SyncLog['type'] = 'info') => {
    const timestamp = new Date().toLocaleTimeString();
    setSyncLogs((prev) => [{ timestamp, message, type }, ...prev].slice(0, 50));
  };

  const getSanitizedRedirectUri = (): string => {
    if (typeof window === 'undefined') return 'http://localhost:3000';
    const origin = window.location.origin || '';
    if (origin.startsWith('tauri://') || origin.includes('tauri.localhost') || origin.includes('localhost:1420')) {
      return 'http://localhost:3000';
    }
    if (origin.startsWith('http://') || origin.startsWith('https://')) {
      return `${origin}${window.location.pathname.replace(/\/+$/, '')}`;
    }
    return 'http://localhost:3000';
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlStr = window.location.href;
    const hash = window.location.hash || window.location.search;

    if (hash && hash.includes('access_token=')) {
      const match = hash.match(/access_token=([^&]+)/);
      if (match && match[1]) {
        const extractedToken = decodeURIComponent(match[1]);
        setAccessToken(extractedToken);
        localStorage.setItem('youtube_access_token', extractedToken);
        addLog('Extracted YouTube access token from browser OAuth redirect!', 'info');
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname);
        }
        fetchYouTubeData(extractedToken);
      }
    } else if (urlStr.includes('error=') || hash.includes('error=')) {
      const matchErr = hash.match(/error=([^&]+)/) || urlStr.match(/error=([^&]+)/);
      if (matchErr && matchErr[1]) {
        const errCode = decodeURIComponent(matchErr[1]);
        if (errCode === 'redirect_uri_mismatch' || errCode === 'invalid_request') {
          const currentUri = getSanitizedRedirectUri();
          setErrorMsg(`Google Cloud OAuth rejected this redirect URI (${errCode}). Add ${currentUri} under Authorized redirect URIs or paste an access token below.`);
          addLog(`OAuth error (${errCode}) detected for URI: ${currentUri}.`, 'warning');
        } else {
          setErrorMsg(`Google OAuth error: ${errCode}`);
          addLog(`Google OAuth error callback: ${errCode}`, 'error');
        }
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!accessToken) return;

    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      console.log('[YouTubeTab] Triggering background sync...');
      fetchYouTubeData(accessToken);
    }, 30 * 60 * 1000);

    return () => clearInterval(intervalId);
  }, [accessToken]);

  const openGoogleOAuthInBrowser = () => {
    setErrorMsg(null);
    const scope = encodeURIComponent(YOUTUBE_SCOPE);
    const rawRedirectUri = getSanitizedRedirectUri();
    const redirectUri = encodeURIComponent(rawRedirectUri);

    const oauthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${GOOGLE_CLIENT_ID}&redirect_uri=${redirectUri}&response_type=token&scope=${scope}&prompt=consent`;
    openExternalUrl(oauthUrl);
    addLog(`Opening Google Authorization in system browser with redirect_uri: ${rawRedirectUri}`, 'info');
    logger.info(`Opening Google OAuth with redirect URI: ${rawRedirectUri}`, 'Auth');
    setPopupBlocked(true);
  };

  useEffect(() => {
    if (isTauriEnv) return;
    loadGoogleIdentityScript().catch((err) => {
      console.warn('[YouTubeTab] Failed to load Google Identity script:', err);
    });
  }, [isTauriEnv]);

  const handleGoogleIdentityDirect = async () => {
    setErrorMsg(null);
    if (isTauriEnv) {
      openGoogleOAuthInBrowser();
      return;
    }

    const loaded = await loadGoogleIdentityScript();
    const oauth2 = (window as WindowWithGoogleOAuth).google?.accounts?.oauth2;
    if (!loaded || !oauth2) {
      openGoogleOAuthInBrowser();
      return;
    }

    try {
      const client = oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: YOUTUBE_SCOPE,
        callback: (response: GoogleTokenResponse) => {
          if (response && response.access_token) {
            setAccessToken(response.access_token);
            localStorage.setItem('youtube_access_token', response.access_token);
            setErrorMsg(null);
            setPopupBlocked(false);
            fetchYouTubeData(response.access_token);
            addLog('Successfully authenticated with Google Identity OAuth!', 'info');
          } else if (response && response.error) {
            console.warn('GIS error response:', response);
            setErrorMsg(`Google OAuth error: ${response.error_description || response.error}`);
            setPopupBlocked(true);
          }
        },
        error_callback: (err: unknown) => {
          console.warn('Google Identity error callback:', err);
          setPopupBlocked(true);
          setErrorMsg('Popup was blocked by your browser or desktop environment. Please use the External Browser button or paste a token.');
        },
      });
      client.requestAccessToken({ prompt: 'select_account' });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('OAuth token client error:', e);
      setPopupBlocked(true);
      setErrorMsg(`Popup failed (${msg}). Click below to authorize in your browser or paste a token.`);
    }
  };

  const handleFirebaseGoogleSignIn = async () => {
    setErrorMsg(null);
    setIsLoading(true);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken;

      if (token) {
        setAccessToken(token);
        localStorage.setItem('youtube_access_token', token);
        fetchYouTubeData(token);
        addLog('Successfully signed in with Firebase Google Auth!', 'info');
      } else {
        setErrorMsg('Signed in with Google, but no YouTube read-only access token was returned. Re-authorize in your browser or paste a valid OAuth access token.');
        addLog('Signed in without a YouTube OAuth access token.', 'warning');
      }
    } catch (e: unknown) {
      const errObj = e as { code?: string; message?: string };
      console.warn('[YouTubeTab] Firebase Auth popup result:', e);
      const isCancelled =
        errObj?.code === 'auth/cancelled-popup-request' ||
        errObj?.code === 'auth/popup-blocked' ||
        errObj?.code === 'auth/popup-closed-by-user';

      if (isCancelled) {
        addLog('Sign-in popup was closed or blocked.', 'warning');
        setPopupBlocked(true);
        setErrorMsg('Sign-in popup was blocked or closed. Use "Authorize in Default Browser" or paste a YouTube OAuth access token below.');
      } else {
        setErrorMsg(`Google Sign-in failed (${errObj?.code || errObj?.message || String(e)}). Verify your OAuth redirect URI or paste an access token below.`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveManualToken = () => {
    let token = manualToken.trim();
    if (!token) return;

    if (token.includes('access_token=')) {
      const match = token.match(/access_token=([^&]+)/);
      if (match && match[1]) {
        token = decodeURIComponent(match[1]);
      }
    }

    setAccessToken(token);
    localStorage.setItem('youtube_access_token', token);
    setManualToken('');
    setErrorMsg(null);
    setPopupBlocked(false);
    addLog('Access token set. Fetching YouTube subscriptions...', 'info');
    fetchYouTubeData(token);
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.warn('[YouTubeTab] Firebase signOut failed:', e);
    }
    setAccessToken('');
    localStorage.removeItem('youtube_access_token');
    setSubscriptions([]);
    setRecentVideos([]);
  };

  const fetchYouTubeData = async (token: string) => {
    if (!token) {
      setErrorMsg('A valid YouTube OAuth access token is required to sync subscriptions.');
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    addLog('Starting YouTube data sync...', 'info');
    try {
      const subs = await fetchSubscriptions(token);
      setSubscriptions(subs);
      addLog(`Fetched ${subs.length} subscriptions.`, 'info');

      const allVideos: YouTubeVideo[] = [];
      for (const sub of subs.slice(0, 15)) {
        const channelId = sub.snippet.resourceId.channelId;
        const vids = await fetchChannelUploads(token, channelId);
        allVideos.push(...vids);
      }

      allVideos.sort((a, b) => new Date(b.snippet.publishedAt).getTime() - new Date(a.snippet.publishedAt).getTime());
      setRecentVideos(allVideos);
      addLog('YouTube data sync completed successfully.', 'info');
    } catch (err: unknown) {
      console.error('YouTube API error:', err);
      const msg = err instanceof Error ? err.message : 'Failed to connect to YouTube API. Please re-authenticate.';
      setErrorMsg(msg);
      addLog(`Sync error: ${msg}`, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const filteredVideos = useMemo(
    () =>
      recentVideos.filter((video) => {
        if (selectedChannelId !== 'all' && video.snippet.channelId !== selectedChannelId) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const title = (video.snippet.title || '').toLowerCase();
          const channel = (video.snippet.channelTitle || '').toLowerCase();
          return title.includes(q) || channel.includes(q);
        }
        return true;
      }),
    [recentVideos, selectedChannelId, searchQuery]
  );

  const chartData = useMemo(() => {
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i);
      return d.toISOString().split('T')[0];
    }).reverse();

    const freqMap = last7Days.reduce((acc, date) => ({ ...acc, [date]: 0 }), {} as Record<string, number>);

    recentVideos.forEach((v) => {
      const date = v.snippet.publishedAt.split('T')[0];
      if (freqMap[date] !== undefined) {
        freqMap[date]++;
      }
    });

    return last7Days.map((date) => ({
      name: new Date(date).toLocaleDateString(undefined, { weekday: 'short' }),
      uploads: freqMap[date],
    }));
  }, [recentVideos]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-red-950/80 via-slate-900 to-indigo-950/80 border border-red-500/30 p-6 sm:p-8 shadow-xl">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
          <Youtube className="w-48 h-48 text-red-500" />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-semibold">
              <Youtube className="w-3.5 h-3.5" /> Firebase Authenticated YouTube Feed
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              YouTube Channel Updates
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Securely sign in with Firebase Authentication & Google OAuth to inspect new video uploads and updates across your subscribed YouTube channels.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {currentUser || accessToken ? (
              <div className="flex items-center gap-3">
                {currentUser && (
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 text-xs text-slate-200">
                    {currentUser.photoURL ? (
                      <img src={currentUser.photoURL} alt="" className="w-5 h-5 rounded-full object-cover" />
                    ) : (
                      <UserIcon className="w-4 h-4 text-red-400" />
                    )}
                    <span className="font-semibold truncate max-w-[140px]">{currentUser.displayName || currentUser.email}</span>
                  </div>
                )}
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-red-400 font-bold text-xs transition border border-red-500/30 cursor-pointer shadow-lg"
                >
                  <LogOut className="w-4 h-4" /> Sign Out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {isTauriEnv ? (
                  <button
                    onClick={openGoogleOAuthInBrowser}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition shadow-lg shadow-red-600/30 cursor-pointer active:scale-95"
                    title="Open Google authorization in your default desktop browser"
                  >
                    <ExternalLink className="w-4 h-4" /> Authorize in Browser
                  </button>
                ) : (
                  <button
                    onClick={handleFirebaseGoogleSignIn}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition shadow-lg shadow-red-600/30 cursor-pointer active:scale-95"
                  >
                    <LogIn className="w-4 h-4" /> Sign In with Google
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Activity Graph */}
      {(currentUser || accessToken) && recentVideos.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
          <div className="flex items-center gap-2 mb-6">
            <BarChart3 className="w-5 h-5 text-red-400" />
            <h3 className="text-sm font-bold text-white">Upload Activity (Last 7 Days)</h3>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                <YAxis stroke="#94a3b8" fontSize={10} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#fff', fontSize: '12px' }}
                />
                <Line type="monotone" dataKey="uploads" stroke="#ef4444" strokeWidth={2} dot={{ fill: '#ef4444' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Authentication / Token Input Box */}
      {!currentUser && !accessToken && (
        <YouTubeAuthPanel
          isTauriEnv={isTauriEnv}
          popupBlocked={popupBlocked}
          isLoading={isLoading}
          manualToken={manualToken}
          setManualToken={setManualToken}
          copiedKey={copiedKey}
          setCopiedKey={setCopiedKey}
          googleClientId={GOOGLE_CLIENT_ID}
          onOpenGoogleOAuthInBrowser={openGoogleOAuthInBrowser}
          onHandleGoogleIdentityDirect={handleGoogleIdentityDirect}
          onHandleFirebaseGoogleSignIn={handleFirebaseGoogleSignIn}
          onSaveManualToken={handleSaveManualToken}
        />
      )}

      {errorMsg && (
        <div className="bg-rose-950/40 border border-rose-500/30 rounded-xl p-4 flex items-center justify-between gap-3 text-rose-300 text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          <button
            onClick={() => setErrorMsg(null)}
            className="text-slate-400 hover:text-white text-xs p-1 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Subscribed Channels & Feed */}
      {(currentUser || accessToken) && (
        <YouTubeVideoFeed
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          selectedChannelId={selectedChannelId}
          setSelectedChannelId={setSelectedChannelId}
          subscriptions={subscriptions}
          filteredVideos={filteredVideos}
          recentVideosCount={recentVideos.length}
          isLoading={isLoading}
          accessToken={accessToken}
          activeVideoUrl={activeVideoUrl}
          setActiveVideoUrl={setActiveVideoUrl}
          onSyncNow={() => fetchYouTubeData(accessToken)}
        />
      )}

      {/* Log Viewer */}
      {(currentUser || accessToken) && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 mt-6">
          <div className="flex justify-between items-center mb-3">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-slate-400" />
              <h4 className="text-xs font-bold text-slate-300">Sync Events Log</h4>
            </div>
            <button onClick={() => setSyncLogs([])} className="text-[10px] text-slate-500 hover:text-red-400 transition cursor-pointer">
              Clear
            </button>
          </div>
          <div className="text-[10px] font-mono text-slate-400 max-h-40 overflow-y-auto space-y-1">
            {syncLogs.length === 0 ? (
              <p className="text-slate-600 italic">No sync events logged yet.</p>
            ) : (
              syncLogs.map((log, i) => (
                <div key={i} className={log.type === 'error' ? 'text-rose-400' : log.type === 'warning' ? 'text-amber-400' : 'text-slate-400'}>
                  [{log.timestamp}] {log.message}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
