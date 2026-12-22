import React, { useState } from 'react';

interface Profile {
  id: string;
  name: string;
  role: 'Admin' | 'Family Member' | 'Kid';
  avatar: string;
}

export const FamilyProfilesManager: React.FC = () => {
  const [profiles, setProfiles] = useState<Profile[]>([
    { id: 'p1', name: 'Angus', role: 'Admin', avatar: '👑' },
    { id: 'p2', name: 'Sarah', role: 'Family Member', avatar: '🎬' },
    { id: 'p3', name: 'Kids Room', role: 'Kid', avatar: '🧸' },
  ]);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'Family Member' | 'Kid'>('Family Member');

  const addProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setProfiles([
      ...profiles,
      {
        id: `prof-${Date.now()}`,
        name: newName.trim(),
        role: newRole,
        avatar: newRole === 'Kid' ? '🧸' : '🍿',
      },
    ]);
    setNewName('');
  };

  return (
    <div className="bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6">
      <div>
        <h3 className="text-xl font-bold text-white flex items-center gap-2">
          <span>👥</span> Role-Based Access Control & Family Profiles
        </h3>
        <p className="text-slate-400 text-xs mt-1">
          Manage user accounts, content restriction PINs for kids profiles, and administrative permissions.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {profiles.map((p) => (
          <div key={p.id} className="bg-slate-950 border border-slate-800 p-4 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-2xl">{p.avatar}</span>
              <div>
                <h4 className="font-semibold text-white text-sm">{p.name}</h4>
                <span className="text-xs text-indigo-400 font-medium">{p.role}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={addProfile} className="flex gap-3 pt-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New profile name..."
          className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-indigo-500"
        />
        <select
          value={newRole}
          onChange={(e) => setNewRole(e.target.value as any)}
          className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-indigo-500"
        >
          <option value="Family Member">Family Member</option>
          <option value="Kid">Kid (Restricted)</option>
        </select>
        <button
          type="submit"
          disabled={!newName.trim()}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm rounded-xl disabled:opacity-50 transition-all"
        >
          Add Profile
        </button>
      </form>
    </div>
  );
};
