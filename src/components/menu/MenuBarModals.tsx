import React from 'react';
import { HardDrive, HelpCircle } from 'lucide-react';
import { APP_RELEASE_TAG, APP_VERSION } from '../../version';

interface MenuBarModalsProps {
  isHelpModalOpen: boolean;
  onCloseHelpModal: () => void;
  isAboutModalOpen: boolean;
  onCloseAboutModal: () => void;
}

export const MenuBarModals: React.FC<MenuBarModalsProps> = ({
  isHelpModalOpen,
  onCloseHelpModal,
  isAboutModalOpen,
  onCloseAboutModal,
}) => (
  <>
    {isHelpModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
        <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-6 shadow-2xl text-slate-200 space-y-4 max-h-[85vh] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-indigo-400 font-bold text-base">
              <HelpCircle className="w-5 h-5" />
              <span>Media Organization &amp; Naming Guide (Kodi / Jellyfin / Plex)</span>
            </div>
            <button
              onClick={onCloseHelpModal}
              className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded bg-slate-800"
            >
              Close
            </button>
          </div>

          <div className="space-y-3 text-xs leading-relaxed text-slate-300">
            <p>
              SambaVault uses standardized folder patterns to automatically categorize your media files across network shares.
            </p>

            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 font-mono space-y-2">
              <div className="text-emerald-400 font-bold">TV Series / Shows Structure:</div>
              <div className="text-slate-400">
                Series/Breaking Bad (2008)/Season 01/Breaking Bad - S01E01 - Pilot.mkv
                <br />
                Series/Breaking Bad (2008)/tvshow.nfo
                <br />
                Series/Breaking Bad (2008)/poster.jpg
              </div>

              <div className="text-indigo-400 font-bold pt-2">Movies / Feature Films Structure:</div>
              <div className="text-slate-400">
                Movies/Interstellar (2014)/Interstellar (2014) [1080p].mp4
                <br />
                Movies/Interstellar (2014)/movie.nfo
                <br />
                Movies/Interstellar (2014)/poster.jpg
              </div>

              <div className="text-cyan-400 font-bold pt-2">Music Albums Structure:</div>
              <div className="text-slate-400">
                Music/Daft Punk/Random Access Memories (2013)/01 - Give Life Back to Music.flac
                <br />
                Music/Daft Punk/Random Access Memories (2013)/album.nfo
                <br />
                Music/Daft Punk/Random Access Memories (2013)/folder.jpg
              </div>
            </div>

            <p className="text-slate-400 text-[11px]">
              Tip: You can use the <strong>View</strong> menu at the top or keyboard shortcuts (⌘1 for All, ⌘2 for TV Series, ⌘3 for Movies, ⌘4 for Music) to filter and navigate instantly.
            </p>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              onClick={onCloseHelpModal}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    )}

    {isAboutModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
        <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl text-slate-200 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-lg">
              <HardDrive className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">SambaVault Media Manager</h3>
              <p className="text-xs text-indigo-300">
                Version {APP_VERSION} • Release Tag: {APP_RELEASE_TAG}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            High-performance network media tagger, Samba SMB3 share pusher, recursive scanner, and NFO generator engineered for Kodi, Plex, Jellyfin, and local SQLite vaults.
          </p>

          <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 text-[11px] font-mono text-slate-400 space-y-1">
            <div>• Non-blocking time-sliced tree extraction</div>
            <div>• Automatic Series &amp; Season detection</div>
            <div>• Virtualized 60FPS list rendering</div>
            <div>• Instant View &amp; Filter switching</div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              onClick={onCloseAboutModal}
              className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    )}
  </>
);
