import React from 'react';
import {
  Youtube,
  RefreshCw,
  Search,
  Play,
  ExternalLink,
  Calendar,
  Tv,
  AlertCircle,
} from 'lucide-react';
import type { YouTubeSubscription, YouTubeVideo } from '../../services/youtubeService';

const YouTubeSkeleton = () => (
  <div className="space-y-6 animate-pulse">
    <div className="h-32 bg-slate-800 rounded-2xl"></div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      {[...Array(8)].map((_, i) => (
        <div key={i} className="h-64 bg-slate-800 rounded-2xl"></div>
      ))}
    </div>
  </div>
);

export interface YouTubeVideoFeedProps {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedChannelId: string;
  setSelectedChannelId: (id: string) => void;
  subscriptions: YouTubeSubscription[];
  filteredVideos: YouTubeVideo[];
  recentVideosCount: number;
  isLoading: boolean;
  accessToken: string;
  activeVideoUrl: string | null;
  setActiveVideoUrl: (url: string | null) => void;
  onSyncNow: () => void;
}

export const YouTubeVideoFeed: React.FC<YouTubeVideoFeedProps> = ({
  searchQuery,
  setSearchQuery,
  selectedChannelId,
  setSelectedChannelId,
  subscriptions,
  filteredVideos,
  recentVideosCount,
  isLoading,
  accessToken,
  activeVideoUrl,
  setActiveVideoUrl,
  onSyncNow,
}) => {
  return (
    <>
      <div className="space-y-6">
        {/* Controls Bar: Channel Filter & Search */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-lg">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recent updates by title or channel..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500/50 transition"
            />
          </div>

          <div className="flex items-center gap-3">
            <select
              value={selectedChannelId}
              onChange={(e) => setSelectedChannelId(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-red-500 transition cursor-pointer"
            >
              <option value="all">All Subscribed Channels ({subscriptions.length})</option>
              {subscriptions.map((sub) => (
                <option key={sub.id} value={sub.snippet.resourceId.channelId}>
                  {sub.snippet.title}
                </option>
              ))}
            </select>

            <button
              onClick={onSyncNow}
              disabled={isLoading || !accessToken}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition border border-slate-700 cursor-pointer disabled:opacity-50"
              title="Sync Now"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync Now</span>
            </button>
          </div>
        </div>

        {/* Videos Grid */}
        {isLoading && recentVideosCount === 0 ? (
          <YouTubeSkeleton />
        ) : filteredVideos.length === 0 ? (
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-red-500/10 text-red-400 flex items-center justify-center mx-auto border border-red-500/20">
              <Youtube className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-white">No Video Updates Found</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                No recent uploads matched your filter. Try selecting a different channel or refreshing your feed.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredVideos.map((video, index) => {
              const videoId =
                typeof video.id === 'string'
                  ? video.id
                  : video.id?.videoId || video.snippet.resourceId?.videoId;
              const thumb =
                video.snippet.thumbnails?.medium?.url ||
                video.snippet.thumbnails?.high?.url ||
                video.snippet.thumbnails?.default?.url;
              const pubDate = new Date(video.snippet.publishedAt).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });

              return (
                <div
                  key={videoId || index}
                  className="group bg-slate-900 border border-slate-800 hover:border-red-500/40 rounded-2xl overflow-hidden shadow-xl transition-all duration-300 flex flex-col"
                >
                  {/* Thumbnail Cover */}
                  <div className="relative aspect-video overflow-hidden bg-slate-950">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={video.snippet.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-slate-900 text-slate-600">
                        <Youtube className="w-10 h-10" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-80" />

                    {/* Play Button Overlay */}
                    {videoId && (
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40 backdrop-blur-[2px]">
                        <button
                          onClick={() =>
                            setActiveVideoUrl(
                              `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1`
                            )
                          }
                          className="w-12 h-12 rounded-full bg-red-600 text-white flex items-center justify-center shadow-2xl hover:scale-110 transition cursor-pointer"
                          title="Play Video"
                        >
                          <Play className="w-5 h-5 fill-white ml-0.5" />
                        </button>
                      </div>
                    )}

                    {/* Published Date Badge */}
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/80 backdrop-blur-md border border-red-500/30 text-[10px] font-bold text-red-300">
                      <Calendar className="w-3 h-3" />
                      <span>{pubDate}</span>
                    </div>
                  </div>

                  {/* Content Info */}
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1.5">
                      <h3 className="text-xs sm:text-sm font-bold text-white group-hover:text-red-300 transition line-clamp-2 leading-snug">
                        {video.snippet.title}
                      </h3>
                      <p className="text-[11px] font-medium text-slate-400 truncate flex items-center gap-1">
                        <Tv className="w-3 h-3 text-red-400 shrink-0" />
                        <span>{video.snippet.channelTitle}</span>
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                      {videoId ? (
                        <a
                          href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 text-slate-400 hover:text-white transition text-[11px]"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-red-400" />
                          <span>Open on YouTube</span>
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-500">YouTube Upload</span>
                      )}

                      {videoId && (
                        <button
                          onClick={() =>
                            setActiveVideoUrl(
                              `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1`
                            )
                          }
                          className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold text-[11px] flex items-center gap-1 transition cursor-pointer shadow-md shadow-red-600/30"
                        >
                          <Play className="w-3 h-3 fill-white" />
                          <span>Watch</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Video Player Modal */}
      {activeVideoUrl && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-950">
              <div className="flex items-center gap-2">
                <Youtube className="w-5 h-5 text-red-500 animate-pulse" />
                <h3 className="text-sm font-bold text-white">YouTube Video Player</h3>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={(() => {
                    try {
                      const match = activeVideoUrl.match(/\/embed\/([^/?]+)/);
                      if (match && match[1]) {
                        return `https://www.youtube.com/watch?v=${match[1]}`;
                      }
                    } catch (err) {
                      console.warn('[YouTubeTab] Failed extracting YouTube watch URL:', err);
                    }
                    return 'https://www.youtube.com';
                  })()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 hover:text-white flex items-center gap-1.5 transition font-medium border border-slate-700"
                  title="If embedding is restricted by the publisher, click here to watch directly on YouTube"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-red-500" />
                  <span>Watch on YouTube</span>
                </a>
                <button
                  onClick={() => setActiveVideoUrl(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="relative aspect-video bg-black">
              <iframe
                src={activeVideoUrl}
                title="YouTube video player"
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            <div className="p-3 bg-slate-950 text-slate-400 text-[11px] text-center border-t border-slate-800 flex items-center justify-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>
                Publisher restricted embed playback (Playback ID error)? Click the{' '}
                <strong>Watch on YouTube</strong> button to open the video directly.
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
