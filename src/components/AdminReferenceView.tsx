import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Pencil,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AGE_GROUP_LABELS, HEMATOLOGY_SPECS } from '../lib/hematologyEngine';
import {
  adminUpdateStaffMember,
  createManagedStaffProfile,
  deleteManagedStaffProfile,
  seedDepartmentStaffProfiles,
  updateOwnStaffDetails,
} from '../lib/lisService';
import {
  hasFullAccessRole,
  STAFF_ROLE_LIST,
  STAFF_ROLE_META,
  type AgeGroup,
  type StaffProfile,
  type StaffRole,
} from '../types/lis';

interface AdminReferenceViewProps {
  staffProfile: StaffProfile;
  ownAccountUid: string;
  canSwitchProfiles: boolean;
  staffRoster: StaffProfile[];
  profileOnlyMode?: boolean;
  onProfileUpdated: (next: StaffProfile) => void;
  onSelectActiveProfile: (uid: string) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const AGE_GROUPS: AgeGroup[] = [
  'neonate',
  'infant',
  'child_1_6',
  'child_6_12',
  'adult_male',
  'adult_female',
];

interface ProfileFormState {
  displayName: string;
  role: StaffRole;
  designation: string;
  employeeId: string;
  medicalRegNo: string;
  unitSection: string;
  shift: string;
  contactExtension: string;
}

const emptyManagedForm = (role: StaffRole = 'technician'): ProfileFormState => ({
  displayName: '',
  role,
  designation: STAFF_ROLE_META[role].defaultDesignation,
  employeeId: '',
  medicalRegNo: '',
  unitSection: STAFF_ROLE_META[role].defaultSection,
  shift: 'Day Duty (08:00–16:00)',
  contactExtension: '',
});

export function AdminReferenceView({
  staffProfile,
  ownAccountUid,
  canSwitchProfiles,
  staffRoster,
  profileOnlyMode = false,
  onProfileUpdated,
  onSelectActiveProfile,
  onToast,
}: AdminReferenceViewProps) {
  const isFullAccess = hasFullAccessRole(staffProfile.role) && !profileOnlyMode;
  const [subTab, setSubTab] = useState<'staff' | 'ranges'>('staff');
  const [roleFilter, setRoleFilter] = useState<'ALL' | StaffRole>('ALL');
  const [selectedBracket, setSelectedBracket] = useState<AgeGroup>('neonate');

  // Self / active profile form
  const [ownForm, setOwnForm] = useState({
    displayName: staffProfile.displayName,
    designation: staffProfile.designation,
    employeeId: staffProfile.employeeId ?? '',
    medicalRegNo: staffProfile.medicalRegNo,
    unitSection: staffProfile.unitSection ?? STAFF_ROLE_META[staffProfile.role].defaultSection,
    shift: staffProfile.shift ?? 'Day Duty (08:00–16:00)',
    contactExtension: staffProfile.contactExtension ?? '',
  });
  const [savingOwn, setSavingOwn] = useState(false);

  // Add / Edit individual profile modal
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffProfile | null>(null);
  const [memberForm, setMemberForm] = useState<ProfileFormState>(emptyManagedForm());
  const [savingMember, setSavingMember] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [seedingProfiles, setSeedingProfiles] = useState(false);

  useEffect(() => {
    setOwnForm({
      displayName: staffProfile.displayName,
      designation: staffProfile.designation,
      employeeId: staffProfile.employeeId ?? '',
      medicalRegNo: staffProfile.medicalRegNo,
      unitSection: staffProfile.unitSection ?? STAFF_ROLE_META[staffProfile.role].defaultSection,
      shift: staffProfile.shift ?? 'Day Duty (08:00–16:00)',
      contactExtension: staffProfile.contactExtension ?? '',
    });
  }, [staffProfile.uid, staffProfile.displayName, staffProfile.designation, staffProfile.role]);

  const roleCounts = useMemo(() => {
    const counts: Record<StaffRole, number> = {
      technician: 0,
      junior_resident: 0,
      senior_resident: 0,
      consultant: 0,
    };
    for (const s of staffRoster) {
      counts[s.role] = (counts[s.role] ?? 0) + 1;
    }
    return counts;
  }, [staffRoster]);

  const filteredRoster = useMemo(() => {
    if (roleFilter === 'ALL') return staffRoster;
    return staffRoster.filter((m) => m.role === roleFilter);
  }, [staffRoster, roleFilter]);

  const handleSaveOwnProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOwn(true);
    try {
      await updateOwnStaffDetails(staffProfile.uid, ownForm);
      onProfileUpdated({
        ...staffProfile,
        displayName: ownForm.displayName.trim(),
        designation: ownForm.designation.trim(),
        employeeId: ownForm.employeeId.trim(),
        medicalRegNo: ownForm.medicalRegNo.trim(),
        unitSection: ownForm.unitSection.trim(),
        shift: ownForm.shift.trim(),
        contactExtension: ownForm.contactExtension.trim(),
      });
      onToast('Updated individual staff profile details.', 'success');
    } catch {
      onToast('Could not update profile.', 'error');
    } finally {
      setSavingOwn(false);
    }
  };

  const openCreateProfileModal = (presetRole: StaffRole = 'technician') => {
    setEditingMember(null);
    setMemberForm(emptyManagedForm(presetRole));
    setProfileModalOpen(true);
  };

  const openEditProfileModal = (member: StaffProfile) => {
    setEditingMember(member);
    setMemberForm({
      displayName: member.displayName,
      role: member.role,
      designation: member.designation,
      employeeId: member.employeeId ?? '',
      medicalRegNo: member.medicalRegNo,
      unitSection: member.unitSection ?? STAFF_ROLE_META[member.role].defaultSection,
      shift: member.shift ?? 'Day Duty (08:00–16:00)',
      contactExtension: member.contactExtension ?? '',
    });
    setProfileModalOpen(true);
  };

  const handleSaveMemberProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFullAccess || !memberForm.displayName.trim()) return;
    setSavingMember(true);
    try {
      if (editingMember) {
        await adminUpdateStaffMember(editingMember.uid, {
          displayName: memberForm.displayName,
          role: memberForm.role,
          designation: memberForm.designation,
          employeeId: memberForm.employeeId,
          medicalRegNo: memberForm.medicalRegNo,
          unitSection: memberForm.unitSection,
          shift: memberForm.shift,
          contactExtension: memberForm.contactExtension,
          active: editingMember.active,
        });
        onToast(`Updated profile for ${memberForm.displayName}.`, 'success');
      } else {
        await createManagedStaffProfile(memberForm);
        onToast(
          `Created ${STAFF_ROLE_META[memberForm.role].label} profile for ${memberForm.displayName}.`,
          'success',
        );
      }
      setProfileModalOpen(false);
    } catch {
      onToast('Unable to save staff profile.', 'error');
    } finally {
      setSavingMember(false);
    }
  };

  const handleRoleChange = async (member: StaffProfile, newRole: StaffRole) => {
    if (!isFullAccess) return;
    setUpdatingUid(member.uid);
    try {
      await adminUpdateStaffMember(member.uid, {
        role: newRole,
        designation: member.designation,
        medicalRegNo: member.medicalRegNo,
        active: member.active,
      });
      onToast(
        `Updated ${member.displayName} role to ${STAFF_ROLE_META[newRole].label}.`,
        'success',
      );
    } catch {
      onToast('Unable to update staff role.', 'error');
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleToggleActive = async (member: StaffProfile) => {
    if (!isFullAccess || member.uid === ownAccountUid) return;
    setUpdatingUid(member.uid);
    try {
      await adminUpdateStaffMember(member.uid, {
        role: member.role,
        designation: member.designation,
        medicalRegNo: member.medicalRegNo,
        active: !member.active,
      });
      onToast(
        `${member.displayName} ${member.active ? 'deactivated' : 'reactivated'}.`,
        'info',
      );
    } catch {
      onToast('Unable to update staff access status.', 'error');
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleDeleteProfile = async (member: StaffProfile) => {
    if (!isFullAccess || member.uid === ownAccountUid) return;
    setUpdatingUid(member.uid);
    try {
      await deleteManagedStaffProfile(member.uid);
      if (staffProfile.uid === member.uid) {
        onSelectActiveProfile(ownAccountUid);
      }
      onToast(`Removed profile for ${member.displayName}.`, 'info');
    } catch {
      onToast('Unable to delete staff profile.', 'error');
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleSeedProfiles = async () => {
    if (!isFullAccess) return;
    setSeedingProfiles(true);
    try {
      const count = await seedDepartmentStaffProfiles();
      onToast(
        `Loaded ${count} individual Pathoz profiles (Technician, Junior Resident, Senior Resident & Consultant).`,
        'success',
      );
    } catch {
      onToast('Could not load sample staff profiles.', 'error');
    } finally {
      setSeedingProfiles(false);
    }
  };

  // Restricted "My Profile" view for Technicians
  if (profileOnlyMode) {
    const roleMeta = STAFF_ROLE_META[staffProfile.role];
    return (
      <div className="space-y-6 max-w-2xl">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            My Pathoz Staff Profile
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Individual workstation credentials and assigned access scope
          </p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="pb-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-base font-bold text-slate-900">{staffProfile.displayName}</p>
              <p className="mt-0.5 text-xs text-slate-600">{staffProfile.designation}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                {staffProfile.employeeId || 'ID Pending'} · {staffProfile.shift || 'Day Duty'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold text-teal-700">{roleMeta.label}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{roleMeta.accessSummary}</p>
            </div>
          </div>

          <form onSubmit={handleSaveOwnProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Full Name</label>
                <input
                  type="text"
                  required
                  value={ownForm.displayName}
                  onChange={(e) => setOwnForm({ ...ownForm, displayName: e.target.value })}
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Employee ID</label>
                <input
                  type="text"
                  value={ownForm.employeeId}
                  onChange={(e) => setOwnForm({ ...ownForm, employeeId: e.target.value })}
                  placeholder="PGICH-TEC-104"
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Duty Shift</label>
                <input
                  type="text"
                  value={ownForm.shift}
                  onChange={(e) => setOwnForm({ ...ownForm, shift: e.target.value })}
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Desk Extension</label>
                <input
                  type="text"
                  value={ownForm.contactExtension}
                  onChange={(e) => setOwnForm({ ...ownForm, contactExtension: e.target.value })}
                  placeholder="Ext. 4112"
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Assigned Section</label>
              <input
                type="text"
                value={ownForm.unitSection}
                onChange={(e) => setOwnForm({ ...ownForm, unitSection: e.target.value })}
                className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-slate-200">
              <p className="text-[11px] text-slate-500">
                Permitted Path: Sample Collection &amp; A4 Reports
              </p>
              <button
                type="submit"
                disabled={savingOwn}
                className="rounded-xl inline-flex items-center gap-1.5 bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingOwn ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Staff Role Profiles &amp; Reference Ranges
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Pathoz 4-tier individual profiles (Technician, Junior Resident, Senior Resident, Consultant) and pediatric/adult hematology intervals
          </p>
        </div>

        <div className="inline-flex border border-slate-200 bg-slate-100 p-0.5 self-start">
          <button
            type="button"
            onClick={() => setSubTab('staff')}
            className={`px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
              subTab === 'staff' ? 'bg-white text-slate-900' : 'text-slate-600'
            }`}
          >
            4-Role Staff Profiles ({staffRoster.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ranges')}
            className={`px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
              subTab === 'ranges' ? 'bg-white text-slate-900' : 'text-slate-600'
            }`}
          >
            Pediatric &amp; Adult Ranges
          </button>
        </div>
      </div>

      {subTab === 'ranges' ? (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
            {AGE_GROUPS.map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setSelectedBracket(grp)}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  selectedBracket === grp
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {AGE_GROUP_LABELS[grp]}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3">Panel</th>
                  <th className="py-2.5 px-3">Parameter</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-3 text-right">Reference Interval</th>
                  <th className="py-2.5 px-3 text-right">Critical Low (LL)</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Critical High (HH)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {HEMATOLOGY_SPECS.map((spec) => {
                  const r = spec.ranges[selectedBracket];
                  return (
                    <tr key={spec.key} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pl-5 pr-3 font-mono text-[11px] uppercase text-slate-500">
                        {spec.panel}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{spec.label}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                        {spec.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-900 tabular-nums">
                        {r.low.toFixed(spec.decimals)} – {r.high.toFixed(spec.decimals)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-rose-700 tabular-nums">
                        {r.criticalLow !== undefined ? `≤ ${r.criticalLow.toFixed(spec.decimals)}` : '—'}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right font-mono text-rose-700 tabular-nums">
                        {r.criticalHigh !== undefined ? `≥ ${r.criticalHigh.toFixed(spec.decimals)}` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 4-Tier Role Access Matrix Strip */}
          <div className="rounded-2xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            {STAFF_ROLE_LIST.map((role) => {
              const meta = STAFF_ROLE_META[role];
              const active = roleFilter === role;
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(active ? 'ALL' : role)}
                  className={`p-4 text-left transition-colors cursor-pointer ${
                    active ? 'bg-teal-50/70' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{meta.label}</span>
                    <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      {roleCounts[role]}
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-[11px] font-medium ${
                      meta.hasFullAccess ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {meta.hasFullAccess
                      ? 'Full Access · All Pathoz Modules'
                      : 'Restricted · Collection & A4 Reports Only'}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Active Signatory Profile Editor */}
            <section className="rounded-2xl xl:col-span-4 border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-2 text-slate-900">
                <ShieldCheck className="w-4 h-4 text-teal-700" />
                <h2 className="text-sm font-semibold">Active Signatory Profile</h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Credentials printed on verified Pathoz reports and audit entries.
              </p>

              <form onSubmit={handleSaveOwnProfile} className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Full Name</label>
                  <input
                    type="text"
                    required
                    value={ownForm.displayName}
                    onChange={(e) => setOwnForm({ ...ownForm, displayName: e.target.value })}
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Clinical Designation
                  </label>
                  <input
                    type="text"
                    required
                    value={ownForm.designation}
                    onChange={(e) => setOwnForm({ ...ownForm, designation: e.target.value })}
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Employee ID</label>
                    <input
                      type="text"
                      value={ownForm.employeeId}
                      onChange={(e) => setOwnForm({ ...ownForm, employeeId: e.target.value })}
                      placeholder="PGICH-CON-001"
                      className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Reg. No.</label>
                    <input
                      type="text"
                      value={ownForm.medicalRegNo}
                      onChange={(e) => setOwnForm({ ...ownForm, medicalRegNo: e.target.value })}
                      placeholder="UPMC-44102"
                      className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Shift</label>
                    <input
                      type="text"
                      value={ownForm.shift}
                      onChange={(e) => setOwnForm({ ...ownForm, shift: e.target.value })}
                      className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Extension</label>
                    <input
                      type="text"
                      value={ownForm.contactExtension}
                      onChange={(e) =>
                        setOwnForm({ ...ownForm, contactExtension: e.target.value })
                      }
                      placeholder="Ext. 4101"
                      className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Department Section
                  </label>
                  <input
                    type="text"
                    value={ownForm.unitSection}
                    onChange={(e) => setOwnForm({ ...ownForm, unitSection: e.target.value })}
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-slate-200">
                  <span className="text-xs text-slate-500">
                    Role:{' '}
                    <span className="font-semibold text-slate-900">
                      {STAFF_ROLE_META[staffProfile.role].label}
                    </span>
                  </span>
                  <button
                    type="submit"
                    disabled={savingOwn}
                    className="rounded-xl inline-flex items-center gap-1.5 bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingOwn ? 'Saving...' : 'Save Profile'}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Individual Profiles Directory */}
            <section className="rounded-2xl xl:col-span-8 border border-slate-200 bg-white">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-teal-700" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Individual Staff Profiles Directory
                    {roleFilter !== 'ALL' ? ` — ${STAFF_ROLE_META[roleFilter].label}` : ''}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {roleFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setRoleFilter('ALL')}
                      className="text-xs text-teal-700 hover:underline cursor-pointer mr-1"
                    >
                      Show All
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSeedProfiles}
                    disabled={seedingProfiles}
                    className="rounded-2xl inline-flex items-center gap-1.5 border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5 text-teal-700" />
                    <span>{seedingProfiles ? 'Loading...' : 'Load 4 Role Profiles'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openCreateProfileModal(roleFilter === 'ALL' ? 'technician' : roleFilter)
                    }
                    className="rounded-xl inline-flex items-center gap-1.5 bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add Individual Profile</span>
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-200">
                {filteredRoster.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-900">
                      No profiles in this role tier yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Add an individual staff profile or load the 4 starter department profiles (Technician, Junior Resident, Senior Resident, Consultant).
                    </p>
                  </div>
                ) : (
                  filteredRoster.map((member) => {
                    const isOwnAccount = member.uid === ownAccountUid;
                    const isActiveProfile = member.uid === staffProfile.uid;
                    const roleMeta = STAFF_ROLE_META[member.role];

                    return (
                      <div
                        key={member.uid}
                        className={`p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
                          isActiveProfile ? 'bg-teal-50/40' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-900">
                              {member.displayName}
                            </span>
                            {isOwnAccount && (
                              <span className="text-[11px] font-medium text-teal-700">
                                (Signed-In Account)
                              </span>
                            )}
                            {isActiveProfile && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3 h-3" />
                                Active Workstation Profile
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-700">
                            {member.designation}
                            {member.employeeId ? (
                              <span className="ml-2 font-mono text-[11px] text-slate-500">
                                {member.employeeId}
                              </span>
                            ) : null}
                            {member.medicalRegNo ? (
                              <span className="ml-2 font-mono text-[11px] text-slate-500">
                                · Reg: {member.medicalRegNo}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {member.unitSection || roleMeta.defaultSection}
                            {member.shift ? ` · ${member.shift}` : ''}
                            {member.contactExtension ? ` · ${member.contactExtension}` : ''}
                          </p>
                          <p
                            className={`text-[11px] font-medium ${
                              roleMeta.hasFullAccess ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {roleMeta.label}: {roleMeta.accessSummary}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            disabled={updatingUid === member.uid}
                            value={member.role}
                            onChange={(e) =>
                              handleRoleChange(member, e.target.value as StaffRole)
                            }
                            aria-label={`Role for ${member.displayName}`}
                            className="rounded-2xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:bg-slate-50"
                          >
                            {STAFF_ROLE_LIST.map((r) => (
                              <option key={r} value={r}>
                                {STAFF_ROLE_META[r].label}
                              </option>
                            ))}
                          </select>

                          {canSwitchProfiles && !isActiveProfile && member.active && (
                            <button
                              type="button"
                              onClick={() => onSelectActiveProfile(member.uid)}
                              className="inline-flex items-center gap-1 border border-teal-200 bg-teal-50/70 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/70 cursor-pointer whitespace-nowrap"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Use Profile</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditProfileModal(member)}
                            title="Edit Individual Profile"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {!isOwnAccount && (
                            <button
                              type="button"
                              disabled={updatingUid === member.uid}
                              onClick={() => handleToggleActive(member)}
                              className={`px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                member.active
                                  ? 'text-emerald-700 hover:text-rose-700'
                                  : 'text-rose-700 hover:text-emerald-700'
                              }`}
                            >
                              {member.active ? '● Active' : '✖ Suspended'}
                            </button>
                          )}

                          {!isOwnAccount && (
                            <button
                              type="button"
                              disabled={updatingUid === member.uid}
                              onClick={() => handleDeleteProfile(member)}
                              title="Remove Profile"
                              className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Create / Edit Individual Profile Modal */}
      {profileModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="rounded-2xl w-full max-w-lg border border-slate-200 bg-white">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                {editingMember
                  ? `Edit Individual Profile — ${editingMember.displayName}`
                  : 'Create Individual Pathoz Staff Profile'}
              </h2>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMemberProfile} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={memberForm.displayName}
                    onChange={(e) =>
                      setMemberForm({ ...memberForm, displayName: e.target.value })
                    }
                    placeholder="e.g., Dr. Priya Sharma / Amit Kumar"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Staff Role Tier *
                  </label>
                  <select
                    value={memberForm.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as StaffRole;
                      setMemberForm({
                        ...memberForm,
                        role: nextRole,
                        designation: editingMember
                          ? memberForm.designation
                          : STAFF_ROLE_META[nextRole].defaultDesignation,
                        unitSection: editingMember
                          ? memberForm.unitSection
                          : STAFF_ROLE_META[nextRole].defaultSection,
                      });
                    }}
                    className="rounded-2xl mt-1 w-full border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {STAFF_ROLE_LIST.map((r) => (
                      <option key={r} value={r}>
                        {STAFF_ROLE_META[r].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                <span className="font-semibold text-slate-900">
                  {STAFF_ROLE_META[memberForm.role].label} Access:
                </span>{' '}
                <span
                  className={
                    STAFF_ROLE_META[memberForm.role].hasFullAccess
                      ? 'text-emerald-700 font-medium'
                      : 'text-amber-800 font-medium'
                  }
                >
                  {STAFF_ROLE_META[memberForm.role].accessSummary}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Clinical Designation *
                  </label>
                  <input
                    type="text"
                    required
                    value={memberForm.designation}
                    onChange={(e) =>
                      setMemberForm({ ...memberForm, designation: e.target.value })
                    }
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Employee ID</label>
                  <input
                    type="text"
                    value={memberForm.employeeId}
                    onChange={(e) =>
                      setMemberForm({ ...memberForm, employeeId: e.target.value })
                    }
                    placeholder="PGICH-SR-312"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Medical / Lab Reg. No.
                  </label>
                  <input
                    type="text"
                    value={memberForm.medicalRegNo}
                    onChange={(e) =>
                      setMemberForm({ ...memberForm, medicalRegNo: e.target.value })
                    }
                    placeholder="UPMC-PGICH-..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Duty Shift</label>
                  <input
                    type="text"
                    value={memberForm.shift}
                    onChange={(e) => setMemberForm({ ...memberForm, shift: e.target.value })}
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Assigned Desk / Section
                  </label>
                  <input
                    type="text"
                    value={memberForm.unitSection}
                    onChange={(e) =>
                      setMemberForm({ ...memberForm, unitSection: e.target.value })
                    }
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Extension</label>
                  <input
                    type="text"
                    value={memberForm.contactExtension}
                    onChange={(e) =>
                      setMemberForm({ ...memberForm, contactExtension: e.target.value })
                    }
                    placeholder="Ext. 4115"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMember}
                  className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingMember
                    ? 'Saving...'
                    : editingMember
                      ? 'Save Profile Changes'
                      : 'Create Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
