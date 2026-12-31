import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { StreamProbeData } from '../HLSPlayer';
import { WebAudioEqualizerPanel } from './WebAudioEqualizerPanel';
import { ChapterMarkersModal } from './ChapterMarkersModal';
import { HdrInspectorModal } from './HdrInspectorModal';
import { TranscodeQueuePanel } from './TranscodeQueuePanel';
import { HlsSubtitleSyncPanel, type LocalSubtitleTrack } from './HlsSubtitleSyncPanel';
import { MusicLyricsDrawer } from './MusicLyricsDrawer';
import type { SubtitleAppearanceConfig } from '../../utils/subtitleAppearance';

interface HlsOverlayStackProps {
  mediaElement: HTMLVideoElement | null;
  mediaId: string;
  mediaTitle: string;
  isAudio?: boolean;
  currentTrackTitle?: string;
  probeData: StreamProbeData | null;
  currentTime: number;
  showEqualizer: boolean;
  onCloseEqualizer: () => void;
  showSubtitleSync: boolean;
  onCloseSubtitleSync: () => void;
  activeSubtitleTrack: number;
  onChangeSubtitleTrack: (trackIdx: number) => void;
  subtitleOffset: number;
  onChangeSubtitleOffset: (nextOffsetMs: number) => void;
  localSubtitles?: LocalSubtitleTrack[];
  onUploadSubtitleFile?: (file: File) => void;
  onRemoveLocalSubtitle?: (id: string) => void;
  subtitleLoadError?: string | null;
  subtitleAppearance?: SubtitleAppearanceConfig;
  onChangeSubtitleAppearance?: (next: SubtitleAppearanceConfig) => void;
  showLyricsDrawer?: boolean;
  onCloseLyricsDrawer?: () => void;
  showTranscodeQueue: boolean;
  onCloseTranscodeQueue: () => void;
  showChaptersModal: boolean;
  onCloseChaptersModal: () => void;
  showHdrInspector: boolean;
  onCloseHdrInspector: () => void;
  onSeek: (targetSeconds: number) => void;
}

export const HlsOverlayStack: React.FC<HlsOverlayStackProps> = ({
  mediaElement,
  mediaId,
  mediaTitle,
  isAudio = false,
  currentTrackTitle,
  probeData,
  currentTime,
  showEqualizer,
  onCloseEqualizer,
  showSubtitleSync,
  onCloseSubtitleSync,
  activeSubtitleTrack,
  onChangeSubtitleTrack,
  subtitleOffset,
  onChangeSubtitleOffset,
  localSubtitles,
  onUploadSubtitleFile,
  onRemoveLocalSubtitle,
  subtitleLoadError,
  subtitleAppearance,
  onChangeSubtitleAppearance,
  showLyricsDrawer = false,
  onCloseLyricsDrawer,
  showTranscodeQueue,
  onCloseTranscodeQueue,
  showChaptersModal,
  onCloseChaptersModal,
  showHdrInspector,
  onCloseHdrInspector,
  onSeek,
}) => (
  <>
    <WebAudioEqualizerPanel
      mediaElement={mediaElement}
      isOpen={showEqualizer}
      onClose={onCloseEqualizer}
    />

    <HlsSubtitleSyncPanel
      isOpen={showSubtitleSync}
      onClose={onCloseSubtitleSync}
      probeData={probeData}
      activeSubtitleTrack={activeSubtitleTrack}
      onChangeSubtitleTrack={onChangeSubtitleTrack}
      subtitleOffset={subtitleOffset}
      onChangeSubtitleOffset={onChangeSubtitleOffset}
      localSubtitles={localSubtitles}
      onUploadSubtitleFile={onUploadSubtitleFile}
      onRemoveLocalSubtitle={onRemoveLocalSubtitle}
      subtitleLoadError={subtitleLoadError}
      subtitleAppearance={subtitleAppearance}
      onChangeSubtitleAppearance={onChangeSubtitleAppearance}
    />

    {isAudio && onCloseLyricsDrawer && (
      <MusicLyricsDrawer
        isOpen={showLyricsDrawer}
        onClose={onCloseLyricsDrawer}
        albumId={mediaId}
        albumTitle={mediaTitle}
        trackTitle={currentTrackTitle}
        currentTime={currentTime}
        onSeek={onSeek}
      />
    )}

    <AnimatePresence>
      {showTranscodeQueue && (
        <motion.div
          key="hls-transcode-queue-drawer"
          initial={{ opacity: 0, y: 16, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="absolute right-4 bottom-20 z-50"
        >
          <TranscodeQueuePanel compact onClose={onCloseTranscodeQueue} />
        </motion.div>
      )}
    </AnimatePresence>

    <ChapterMarkersModal
      isOpen={showChaptersModal}
      onClose={onCloseChaptersModal}
      mediaId={mediaId}
      mediaTitle={mediaTitle}
      probeChapters={probeData?.chapters}
      currentSeconds={currentTime}
      onSeek={onSeek}
    />

    <HdrInspectorModal
      isOpen={showHdrInspector}
      onClose={onCloseHdrInspector}
      mediaTitle={mediaTitle}
      probeData={probeData}
    />
  </>
);
