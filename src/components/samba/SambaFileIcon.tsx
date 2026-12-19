import React from 'react';
import { BookOpen, Disc, FileAudio, FileCode2, FileText, FileVideo, Image } from 'lucide-react';
import { getFileCategory } from '../../utils/mediaExtractor';

export const SambaFileIcon: React.FC<{ fileName: string }> = ({ fileName }) => {
  const category = getFileCategory(fileName);
  switch (category) {
    case 'video':
      return <FileVideo className="w-4 h-4 text-indigo-400 shrink-0" />;
    case 'disc_images':
      return <Disc className="w-4 h-4 text-rose-400 shrink-0" />;
    case 'audio':
      return <FileAudio className="w-4 h-4 text-cyan-400 shrink-0" />;
    case 'books':
      return <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />;
    case 'subtitles':
      return <FileText className="w-4 h-4 text-emerald-400 shrink-0" />;
    case 'artwork':
      return <Image className="w-4 h-4 text-fuchsia-400 shrink-0" />;
    case 'metadata':
      return <FileCode2 className="w-4 h-4 text-purple-400 shrink-0" />;
    default:
      return <FileVideo className="w-4 h-4 text-slate-400 shrink-0" />;
  }
};
