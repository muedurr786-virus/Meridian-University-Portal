import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, Save, Eraser } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatRoleLabel, type UserProfile } from '../shared/types.ts';
import { Avatar } from './Avatar.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface ProfileViewProps {
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
  onAccountDeleted: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function ProfileView({
  profile,
  onProfileUpdated,
  onAccountDeleted,
  onNotify,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [address, setAddress] = useState(profile.address);
  const [dateOfBirth, setDateOfBirth] = useState(profile.dateOfBirth);
  const [emergencyContact, setEmergencyContact] = useState(profile.emergencyContact);
  const [officeRoom, setOfficeRoom] = useState(profile.officeRoom);
  const [bio, setBio] = useState(profile.bio);

  const [saving, setSaving] = useState(false);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    setFullName(profile.fullName);
    setPhone(profile.phone);
    setAddress(profile.address);
    setDateOfBirth(profile.dateOfBirth);
    setEmergencyContact(profile.emergencyContact);
    setOfficeRoom(profile.officeRoom);
    setBio(profile.bio);
  }, [profile]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      onNotify('error', 'Full name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, string> = {
        fullName: fullName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        dateOfBirth: dateOfBirth.trim(),
        emergencyContact: emergencyContact.trim(),
        bio: bio.trim(),
      };
      if (profile.role !== 'student') {
        payload.officeRoom = officeRoom.trim();
      }
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update profile.');
      onProfileUpdated(data.profile);
      onNotify('success', 'Profile details saved.');
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearDetails = async () => {
    setActionBusy(true);
    try {
      const res = await authFetch('/api/profile/details', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete profile details.');
      onProfileUpdated(data.profile);
      setClearDialogOpen(false);
      onNotify('success', 'Optional personal details have been deleted.');
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to clear details.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setActionBusy(true);
    try {
      const res = await authFetch('/api/profile/account', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not delete student profile.');
      setDeleteDialogOpen(false);
      onAccountDeleted();
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to delete profile.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      {/* Official University Record Summary (Read-Only) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <Avatar src={profile.avatarUrl} name={profile.fullName} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xl font-semibold text-slate-900 truncate">
              {profile.fullName}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
              <span className="font-mono font-medium text-slate-900 tabular-nums">
                {profile.universityId}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatRoleLabel(profile.role)}</span>
              {profile.departmentName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{profile.departmentName}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className={profile.status === 'active' ? 'text-green-700 font-medium' : 'text-red-700 font-medium'}>
                {profile.status === 'active' ? 'Active' : 'Inactive'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {profile.email}
              {profile.program ? ` · ${profile.program}` : ''}
              {profile.academicYear ? ` · ${profile.academicYear}` : ''}
            </p>
          </div>
        </div>
        <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
          Your University ID, role, email, department, and enrollment status are issued and
          maintained solely by Admin Staff.
        </p>
      </section>

      {/* Editable Personal Details Form */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Personal Details
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Update your contact and emergency information stored on your university record.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="prof-name" className="block text-sm font-medium text-slate-700">
              Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div>
            <label htmlFor="prof-phone" className="block text-sm font-medium text-slate-700">
              Phone Number
            </label>
            <input
              id="prof-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 (555) 000-0000"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 font-mono tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div>
            <label htmlFor="prof-dob" className="block text-sm font-medium text-slate-700">
              Date of Birth
            </label>
            <input
              id="prof-dob"
              type="date"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div>
            <label htmlFor="prof-emergency" className="block text-sm font-medium text-slate-700">
              Emergency Contact
            </label>
            <input
              id="prof-emergency"
              type="text"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              placeholder="Name and phone number"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="prof-address" className="block text-sm font-medium text-slate-700">
              Residential Address
            </label>
            <input
              id="prof-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Campus hall or street address"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          {profile.role !== 'student' && (
            <div className="sm:col-span-2">
              <label htmlFor="prof-office" className="block text-sm font-medium text-slate-700">
                Office Room
              </label>
              <input
                id="prof-office"
                type="text"
                value={officeRoom}
                onChange={(e) => setOfficeRoom(e.target.value)}
                placeholder="Building and room number"
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>
          )}

          <div className="sm:col-span-2">
            <label htmlFor="prof-bio" className="block text-sm font-medium text-slate-700">
              Academic Bio / Interests
            </label>
            <textarea
              id="prof-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share a short summary of your academic focus"
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Saving…' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Delete Profile Details / Student Account Removal */}
      <section className="rounded-xl border border-red-200 bg-white p-6">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Delete Profile Details
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          Remove your saved phone number, address, date of birth, emergency contact, and bio from
          your record.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setClearDialogOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Eraser className="h-4 w-4" aria-hidden="true" />
            <span>Delete Personal Details</span>
          </button>

          {profile.role === 'student' && (
            <button
              type="button"
              onClick={() => setDeleteDialogOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete Student Profile</span>
            </button>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={clearDialogOpen}
        title="Delete personal profile details?"
        description="This clears your phone number, residential address, date of birth, emergency contact, and bio. Your official University ID and academic records remain intact."
        confirmLabel="Delete Details"
        destructive
        busy={actionBusy}
        onConfirm={handleClearDetails}
        onCancel={() => setClearDialogOpen(false)}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Permanently delete your student profile?"
        description={`This removes ${profile.universityId} and all linked course enrollments, attendance logs, and grade records from the system. You will be signed out immediately.`}
        confirmLabel="Delete Profile"
        destructive
        busy={actionBusy}
        onConfirm={handleDeleteAccount}
        onCancel={() => setDeleteDialogOpen(false)}
      />
    </div>
  );
}
