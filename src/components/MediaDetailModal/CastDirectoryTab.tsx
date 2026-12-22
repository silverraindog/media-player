import React from 'react';
import { Award, Clapperboard, Loader2, Star, Users } from 'lucide-react';
import { MediaMetadata } from '../../types';
import type { OmdbCastData } from './useMediaDetailActions';

interface CastDirectoryTabProps {
  media: MediaMetadata;
  omdbCastData: OmdbCastData | null;
  isLoadingCast: boolean;
}

export const CastDirectoryTab: React.FC<CastDirectoryTabProps> = ({
  media,
  omdbCastData,
  isLoadingCast,
}) => {
  return (
    <div className="space-y-5 bg-slate-950/60 p-5 rounded-xl border border-slate-800">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <span className="text-sm font-bold text-white flex items-center gap-2">
          <Users className="w-4 h-4 text-cyan-400" />
          <span>OMDb Cast, Director & Crew Directory</span>
        </span>
        <span className="text-[11px] font-mono text-indigo-400 bg-indigo-950/60 px-2.5 py-1 rounded-md border border-indigo-800/40">
          Live OMDb Feed
        </span>
      </div>

      {isLoadingCast && (
        <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-400">
          <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
          <span className="text-xs font-medium">Querying OMDB API for cast and director records...</span>
        </div>
      )}

      {omdbCastData?.error && (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-800/50 text-amber-300 text-xs">
          {omdbCastData.error} (Displaying standard vault metadata cast list below)
        </div>
      )}

      {omdbCastData && !omdbCastData.error && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Director</span>
            <span className="text-sm font-semibold text-white flex items-center gap-1.5">
              <Clapperboard className="w-4 h-4 text-indigo-400" />
              {omdbCastData.director || 'N/A'}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Writer / Creator</span>
            <span className="text-sm font-semibold text-white">
              {omdbCastData.writer || 'N/A'}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">IMDb Rating & Votes</span>
            <span className="text-sm font-semibold text-amber-300 flex items-center gap-1.5">
              <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
              {omdbCastData.imdbRating || 'N/A'}{' '}
              <span className="text-xs text-slate-400 font-normal">({omdbCastData.imdbVotes || '0'} votes)</span>
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Awards & Honors</span>
            <span className="text-xs font-medium text-emerald-300 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-emerald-400 shrink-0" />
              {omdbCastData.awards || 'None specified'}
            </span>
          </div>
        </div>
      )}

      <div className="space-y-3 pt-3">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-300 block">
          Main Cast / Actors
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {(
            (omdbCastData?.castMembers &&
              omdbCastData.castMembers.filter((c: any) => c.role === 'Actor')) ||
            media.cast ||
            []
          ).map((member: any, idx: number) => (
            <div
              key={idx}
              className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex flex-col justify-between space-y-2 shadow-sm"
            >
              <div className="w-10 h-10 rounded-full bg-indigo-950 border border-indigo-800/60 flex items-center justify-center text-indigo-300 font-bold text-sm">
                {member?.name ? member.name.charAt(0) : '?'}
              </div>
              <div>
                <span className="text-slate-100 font-semibold text-xs block truncate">
                  {member?.name || 'Actor'}
                </span>
                <span className="text-slate-400 text-[11px] block truncate">
                  {member?.role || 'Actor'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
