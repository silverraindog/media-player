import React, { useState } from 'react';

export const HlsStreamRecorder: React.FC<{ title: string }> = ({ title }) => {
  const [isRecording, setIsRecording] = useState(false);
  const [recordedMb, setRecordedMb] = useState(0);

  const toggleRecord = () => {
    setIsRecording(!isRecording);
    if (!isRecording) setRecordedMb(12);
  };

  return (
    <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-2">
      <button
        onClick={toggleRecord}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
          isRecording
            ? 'bg-rose-600 text-white animate-pulse'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
        }`}
      >
        <span className={`w-2 h-2 rounded-full ${isRecording ? 'bg-white' : 'bg-rose-500'}`} />
        {isRecording ? 'Recording Stream...' : 'Record Clip'}
      </button>
      {isRecording && (
        <span className="text-xs text-rose-400 font-mono">
          {recordedMb} MB saved locally
        </span>
      )}
    </div>
  );
};
