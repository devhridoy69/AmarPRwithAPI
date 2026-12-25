import React, { useState, useEffect, useCallback } from 'react';
import { X, UserPlus, Trash2, Key, Activity, Users, Search } from 'lucide-react';
import { authHeaders } from '../lib/authToken';
import {
  TEAM_PERMISSION_GROUPS,
  TEAM_ROLE_PRESETS,
  TEAM_ROLE_LABELS,
  expandPermissions
} from '../lib/teamPermissions';

// Team management — main admin only. Create sub admin / marketing officer
// IDs, set permissions, disable/reset/delete, and see the activity log.
export const TeamManagementModal = ({ isOpen, onClose, showToast }) => {
  const [tab, setTab] = useState('members');
  const [members, setMembers] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // member or 'new'
  const [form, setForm] = useState({ name: '', loginId: '', role: 'marketing_officer', password: '', permissions: [...TEAM_ROLE_PRESETS.marketing_officer], active: true });
  const [resetFor, setResetFor] = useState(null);
  const [resetPassword, setResetPassword] = useState('');
  const [activitySearch, setActivitySearch] = useState('');
  const [activityMember, setActivityMember] = useState('all');

  const api = useCallback(async (path, options = {}) => {
    const res = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(options.headers || {}) }
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
      throw new Error(json.message || json.error || 'Request failed');
    }
    return json;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [m, a] = await Promise.all([api('/api/team/members'), api('/api/team/activity')]);
      setMembers(m.members || []);
      setActivity(a.entries || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [isOpen, load]);

  if (!isOpen) return null;

  const openNew = () => {
    setForm({ name: '', loginId: '', role: 'marketing_officer', password: '', permissions: [...TEAM_ROLE_PRESETS.marketing_officer], active: true });
    setEditing('new');
  };

  const openEdit = (member) => {
    setForm({
      name: member.name,
      loginId: member.login_id,
      role: member.role,
      password: '',
      permissions: expandPermissions(member.permissions),
      active: member.active !== false
    });
    setEditing(member);
  };

  const applyRole = (role) => {
    setForm((f) => ({ ...f, role, permissions: [...TEAM_ROLE_PRESETS[role]] }));
  };

  const togglePermission = (perm) => {
    setForm((f) => {
      if (f.permissions.includes(perm)) {
        // Turning view-all off also turns edit-all off (edit implies view).
        const drop = perm === 'doctors.view_all' ? [perm, 'doctors.edit_all'] : [perm];
        return { ...f, permissions: f.permissions.filter((p) => !drop.includes(p)) };
      }
      // expandPermissions adds the implied basic view/edit actions.
      return { ...f, permissions: expandPermissions([...f.permissions, perm]) };
    });
  };

  const setGroupPermissions = (groupPerms, on) => {
    setForm((f) => ({
      ...f,
      permissions: on
        ? [...new Set([...f.permissions, ...groupPerms])]
        : f.permissions.filter((p) => !groupPerms.includes(p))
    }));
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      if (editing === 'new') {
        await api('/api/team/members', { method: 'POST', body: JSON.stringify(form) });
        showToast?.('Team member created. Share the ID and password with them.');
      } else {
        await api(`/api/team/members/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: form.name, role: form.role, permissions: form.permissions, active: form.active })
        });
        showToast?.('Team member updated.');
      }
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleActive = async (member) => {
    try {
      await api(`/api/team/members/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: member.active === false })
      });
      showToast?.(member.active === false ? 'Member enabled.' : 'Member disabled. They cannot log in now.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (member) => {
    if (!window.confirm(`Delete team member "${member.name}" (${member.login_id})?`)) return;
    try {
      await api(`/api/team/members/${member.id}`, { method: 'DELETE' });
      showToast?.('Team member deleted.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const doReset = async (e) => {
    e.preventDefault();
    try {
      await api(`/api/team/members/${resetFor.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: resetPassword })
      });
      showToast?.('Password reset. Share the new password with the member.');
      setResetFor(null);
      setResetPassword('');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const filteredActivity = activity.filter((entry) => {
    if (activityMember !== 'all' && entry.actor_id !== activityMember) return false;
    if (!activitySearch.trim()) return true;
    const q = activitySearch.trim().toLowerCase();
    return `${entry.actor_name} ${entry.action} ${entry.target}`.toLowerCase().includes(q);
  });

  const inputCls = 'w-full px-3 py-2 rounded-xl bg-[#124a5a] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-hidden focus:border-teal-400/50';
  const labelCls = 'block text-xs font-semibold text-slate-300 mb-1';

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#0d3f4d] rounded-2xl border border-white/10 shadow-2xl my-4">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-teal-300" /> Team — Sub Admin &amp; Marketing Officer
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">Create team IDs, set permissions, and track activity. Only the main admin can manage the team.</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer" title="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2 px-4 sm:px-6 pt-4">
          <button type="button" onClick={() => setTab('members')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${tab === 'members' ? 'bg-[#2fa866] text-white' : 'bg-white/5 text-slate-300'}`}>
            Team Members ({members.length})
          </button>
          <button type="button" onClick={() => setTab('activity')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1.5 ${tab === 'activity' ? 'bg-[#2fa866] text-white' : 'bg-white/5 text-slate-300'}`}>
            <Activity className="w-3.5 h-3.5" /> Activity Log
          </button>
          {tab === 'members' && !editing && (
            <button type="button" onClick={openNew} className="ml-auto px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#2fa866] hover:bg-[#279a5c] text-white cursor-pointer flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5" /> Create Member
            </button>
          )}
        </div>

        {error && <div className="mx-4 sm:mx-6 mt-3 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 text-xs">{error}</div>}
        {loading && <div className="px-6 py-8 text-center text-sm text-slate-400">Loading…</div>}

        {!loading && tab === 'members' && !editing && (
          <div className="p-4 sm:p-6 space-y-2">
            {members.length === 0 && (
              <p className="text-sm text-slate-400 text-center py-6">No team member yet. Click “Create Member” to add a Sub Admin or Marketing Officer.</p>
            )}
            {members.map((member) => (
              <div key={member.id} className="flex flex-wrap items-center gap-2 px-3 py-3 rounded-xl bg-white/5 border border-white/5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {member.name}
                    <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full bg-teal-500/20 text-teal-200">{TEAM_ROLE_LABELS[member.role] || member.role}</span>
                    {member.active === false && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-200">Disabled</span>}
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono truncate">
                    ID: {member.login_id} · {(member.permissions || []).length} permissions
                    {member.last_login_at ? ` · Last login: ${new Date(member.last_login_at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })}` : ' · Never logged in'}
                  </p>
                </div>
                <button type="button" onClick={() => openEdit(member)} className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold cursor-pointer">Edit / Permissions</button>
                <button type="button" onClick={() => { setResetFor(member); setResetPassword(''); }} className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold cursor-pointer flex items-center gap-1"><Key className="w-3 h-3" /> Reset Password</button>
                <button type="button" onClick={() => toggleActive(member)} className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold cursor-pointer">{member.active === false ? 'Enable' : 'Disable'}</button>
                <button type="button" onClick={() => remove(member)} className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer" title="Delete member"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        )}

        {!loading && tab === 'members' && editing && (
          <form onSubmit={save} className="p-4 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Full Name</label>
                <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div>
                <label className={labelCls}>Login ID (phone or username)</label>
                <input className={inputCls} value={form.loginId} onChange={(e) => setForm({ ...form, loginId: e.target.value })} disabled={editing !== 'new'} required />
              </div>
              <div>
                <label className={labelCls}>Role</label>
                <select className={inputCls} value={form.role} onChange={(e) => applyRole(e.target.value)}>
                  <option value="sub_admin">Sub Admin</option>
                  <option value="marketing_officer">Marketing Officer</option>
                </select>
              </div>
              {editing === 'new' && (
                <div>
                  <label className={labelCls}>Password (min 8 characters)</label>
                  <input type="password" className={inputCls} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={8} required />
                </div>
              )}
            </div>
            <div>
              <p className={labelCls}>Permissions — prottek action alada kore select koro ({form.permissions.length} selected)</p>
              <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                {TEAM_PERMISSION_GROUPS.map(({ group, permissions }) => {
                  const groupKeys = permissions.map(([key]) => key);
                  const selectedCount = groupKeys.filter((k) => form.permissions.includes(k)).length;
                  return (
                    <div key={group} className="rounded-xl bg-white/5 border border-white/5 p-2.5">
                      <div className="flex items-center justify-between gap-2 mb-1.5 px-1">
                        <span className="text-xs font-bold text-teal-200">{group} <span className="text-slate-500 font-medium">({selectedCount}/{groupKeys.length})</span></span>
                        <span className="flex gap-1">
                          <button type="button" onClick={() => setGroupPermissions(groupKeys, true)} className="px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-200 text-[10px] font-semibold cursor-pointer">Select All</button>
                          <button type="button" onClick={() => setGroupPermissions(groupKeys, false)} className="px-2 py-0.5 rounded-md bg-white/10 text-slate-300 text-[10px] font-semibold cursor-pointer">None</button>
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                        {permissions.map(([perm, label]) => (
                          <label key={perm} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/5 text-xs text-slate-200 cursor-pointer">
                            <input type="checkbox" checked={form.permissions.includes(perm)} onChange={() => togglePermission(perm)} className="accent-emerald-500" />
                            {label}
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500 mt-2">Team management always stays with the main admin only. View/Edit All Doctors are off by default — without them a member only sees doctors they added.</p>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-emerald-500" />
              Active (can log in)
            </label>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl bg-white/10 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#2fa866] hover:bg-[#279a5c] text-white text-xs font-semibold cursor-pointer">{editing === 'new' ? 'Create Member' : 'Save Changes'}</button>
            </div>
          </form>
        )}

        {!loading && tab === 'activity' && (
          <div className="p-4 sm:p-6 space-y-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[160px]">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                <input className={`${inputCls} pl-8`} placeholder="Search activity…" value={activitySearch} onChange={(e) => setActivitySearch(e.target.value)} />
              </div>
              <select className={`${inputCls} w-auto`} value={activityMember} onChange={(e) => setActivityMember(e.target.value)}>
                <option value="all">All members</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5 max-h-[50vh] overflow-y-auto pr-1">
              {filteredActivity.length === 0 && <p className="text-sm text-slate-400 text-center py-6">No activity yet.</p>}
              {filteredActivity.map((entry) => (
                <div key={entry.id} className="px-3 py-2 rounded-xl bg-white/5 border border-white/5 text-xs">
                  <span className="font-semibold text-white">{entry.actor_name}</span>
                  <span className="text-slate-400"> ({TEAM_ROLE_LABELS[entry.actor_role] || entry.actor_role}) — </span>
                  <span className="text-teal-200 font-medium">{entry.action.replaceAll('_', ' ')}</span>
                  {entry.target && <span className="text-slate-300"> · {entry.target}</span>}
                  <span className="block text-[11px] text-slate-500 mt-0.5">{new Date(entry.at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {resetFor && (
          <form onSubmit={doReset} className="mx-4 sm:mx-6 mb-6 p-4 rounded-xl bg-white/5 border border-white/10 space-y-3">
            <p className="text-sm font-semibold text-white">Reset password — {resetFor.name} ({resetFor.login_id})</p>
            <input type="password" className={inputCls} placeholder="New password (min 8 characters)" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} minLength={8} required />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setResetFor(null)} className="px-4 py-2 rounded-xl bg-white/10 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#2fa866] text-white text-xs font-semibold cursor-pointer">Reset Password</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
