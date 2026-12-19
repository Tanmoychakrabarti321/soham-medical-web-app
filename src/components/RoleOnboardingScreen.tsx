import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Droplets,
  LogOut,
  Stethoscope,
  TestTube2,
  UserCog,
} from 'lucide-react';
import { completeStaffSignup } from '../lib/lisService';
import {
  STAFF_ROLE_LIST,
  STAFF_ROLE_META,
  type StaffProfile,
  type StaffRole,
} from '../types/lis';

interface RoleOnboardingScreenProps {
  firebaseUser: User;
  existingProfile: StaffProfile | null;
  onCompleted: (profile: StaffProfile) => void;
  onCancel?: () => void;
  onSignOut: () => void;
}

const ROLE_CARDS: Record<
  StaffRole,
  {
    icon: typeof TestTube2;
    empPrefix: string;
    shortDesc: string;
  }
> = {
  technician: {
    icon: TestTube2,
    empPrefix: 'PGICH-TEC',
    shortDesc: 'Sample Collection & A4 Reports',
  },
  junior_resident: {
    icon: ClipboardCheck,
    empPrefix: 'PGICH-JR',
    shortDesc: 'Full Lab Workbench & Reporting',
  },
  senior_resident: {
    icon: Stethoscope,
    empPrefix: 'PGICH-SR',
    shortDesc: 'Full Hematopathology & Sign-Off',
  },
  consultant: {
    icon: UserCog,
    empPrefix: 'PGICH-CON',
    shortDesc: 'Full Clinical & Department Control',
  },
};

function makeEmpId(role: StaffRole): string {
  const num = Math.floor(100 + Math.random() * 899);
  return `${ROLE_CARDS[role].empPrefix}-${num}`;
}

export function RoleOnboardingScreen({
  firebaseUser,
  existingProfile,
  onCompleted,
  onCancel,
  onSignOut,
}: RoleOnboardingScreenProps) {
  const initialRole: StaffRole = existingProfile?.role ?? 'junior_resident';

  const [selectedRole, setSelectedRole] = useState<StaffRole>(initialRole);
  const [displayName, setDisplayName] = useState(
    existingProfile?.displayName ||
      firebaseUser.displayName ||
      firebaseUser.email?.split('@')[0] ||
      '',
  );
  const [designation, setDesignation] = useState(
    existingProfile?.designation || STAFF_ROLE_META[initialRole].defaultDesignation,
  );
  const [employeeId, setEmployeeId] = useState(
    existingProfile?.employeeId || makeEmpId(initialRole),
  );
  const [medicalRegNo, setMedicalRegNo] = useState(existingProfile?.medicalRegNo || '');
  const [unitSection, setUnitSection] = useState(
    existingProfile?.unitSection || STAFF_ROLE_META[initialRole].defaultSection,
  );
  const [shift, setShift] = useState(existingProfile?.shift || 'Day Duty (08:00–16:00)');
  const contactExtension = existingProfile?.contactExtension || '';
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const accountLabel = firebaseUser.email || firebaseUser.phoneNumber || 'Verified Account';

  const handleSelectRole = (nextRole: StaffRole) => {
    setSelectedRole(nextRole);
    setDesignation(STAFF_ROLE_META[nextRole].defaultDesignation);
    setUnitSection(STAFF_ROLE_META[nextRole].defaultSection);
    setEmployeeId(makeEmpId(nextRole));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setErrorMsg('Please enter your full name to continue.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const saved = await completeStaffSignup(
        firebaseUser,
        {
          displayName,
          role: selectedRole,
          designation,
          employeeId,
          medicalRegNo,
          unitSection,
          shift,
          contactExtension,
        },
        existingProfile,
      );
      onCompleted(saved);
    } catch (err) {
      let msg =
        err instanceof Error ? err.message : 'Unable to save staff profile. Please try again.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed?.error) msg = parsed.error;
      } catch {
        // Not JSON
      }
      if (msg.toLowerCase().includes('offline') || msg.toLowerCase().includes('unavailable')) {
        msg =
          'Could not reach the Pathoz database. Check your internet connection (or allow firestore.googleapis.com) and try again.';
      }
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7f8] flex flex-col justify-between">
      <header className="px-6 sm:px-10 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center">
            <Droplets className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
            Pathoz
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden sm:inline font-mono text-xs text-slate-500">
            {accountLabel}
          </span>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Back
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-8 py-8 max-w-3xl w-full mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Select Your Role
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Choose your role and confirm your profile details to enter the workspace.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Step 1: Clean 4-Role Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STAFF_ROLE_LIST.map((role) => {
              const meta = STAFF_ROLE_META[role];
              const card = ROLE_CARDS[role];
              const Icon = card.icon;
              const active = selectedRole === role;

              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => handleSelectRole(role)}
                  className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'border-teal-700 bg-teal-50/50 ring-1 ring-teal-700/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                          active
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{meta.label}</p>
                        <p className="text-xs text-slate-500">{card.shortDesc}</p>
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                        active
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Step 2: Profile Form */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Profile Details
            </h2>

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Full Name *</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Dr. Soham Das"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Designation *</label>
                <input
                  type="text"
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Employee ID</label>
                <input
                  type="text"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Registration No. (Optional)
                </label>
                <input
                  type="text"
                  value={medicalRegNo}
                  onChange={(e) => setMedicalRegNo(e.target.value)}
                  placeholder={selectedRole === 'technician' ? 'UPSMF-MLT-...' : 'UPMC-...'}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Lab Section</label>
                <input
                  type="text"
                  value={unitSection}
                  onChange={(e) => setUnitSection(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Duty Shift</label>
                <input
                  type="text"
                  value={shift}
                  onChange={(e) => setShift(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-xs text-slate-500">
                Selected role:{' '}
                <span className="font-semibold text-slate-900">
                  {STAFF_ROLE_META[selectedRole].label}
                </span>
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  {submitting
                    ? 'Saving...'
                    : `Continue as ${STAFF_ROLE_META[selectedRole].label}`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        </form>
      </main>

      <footer className="px-6 sm:px-10 py-4 text-center text-xs text-slate-400">
        Pathoz · PGICH Department of Pathology, Noida
      </footer>
    </div>
  );
}
