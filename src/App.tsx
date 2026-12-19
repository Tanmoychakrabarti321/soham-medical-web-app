import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Activity,
  BookOpen,
  Droplets,
  FileCheck2,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  MailCheck,
  Menu,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { auth, resetFirestoreNetwork } from './lib/firebase';
import {
  fetchExistingStaffProfile,
  seedSamplePgichCases,
  subscribeAuditLogs,
  subscribeLabOrders,
  subscribePatients,
  subscribeStaffProfiles,
} from './lib/lisService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGateScreen } from './components/AuthGateScreen';
import { RoleOnboardingScreen } from './components/RoleOnboardingScreen';
import { OverviewView } from './components/OverviewView';
import { PatientsView } from './components/PatientsView';
import { SampleTrackingView } from './components/SampleTrackingView';
import { HematologyWorkbenchView } from './components/HematologyWorkbenchView';
import { ServiceWorkbenchView } from './components/ServiceWorkbenchView';
import { VerificationQueueView } from './components/VerificationQueueView';
import { ReportsArchiveView } from './components/ReportsArchiveView';
import { AdminReferenceView } from './components/AdminReferenceView';
import { NewOrderModal } from './components/NewOrderModal';
import { ReportPrintModal } from './components/ReportPrintModal';
import { BarcodeLabelsModal } from './components/BarcodeLabelsModal';
import {
  getOrderServiceCategory,
  hasFullAccessRole,
  SERVICE_CATEGORY_LIST,
  SERVICE_META,
  STAFF_ROLE_META,
  type AuditLog,
  type LabOrder,
  type Patient,
  type ServiceCategory,
  type StaffProfile,
} from './types/lis';

type NavTab =
  | 'overview'
  | 'patients'
  | 'tracking'
  | 'workbench'
  | 'verification'
  | 'reports'
  | 'admin'
  | 'profile';

const TECHNICIAN_ALLOWED_TABS: NavTab[] = ['tracking', 'reports', 'profile'];

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Dashboard',
  patients: 'Patients',
  tracking: 'Sample Collection',
  workbench: 'Lab Result Entry',
  verification: 'Doctor Sign-Off',
  reports: 'Reports',
  admin: 'Team & Ranges',
  profile: 'My Profile',
};

interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

function PathozWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [needsEmailVerify, setNeedsEmailVerify] = useState(false);
  const [verifyingCheck, setVerifyingCheck] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);

  const [ownProfile, setOwnProfile] = useState<StaffProfile | null>(null);
  const [activeProfileUid, setActiveProfileUid] = useState<string | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const signupIntentRef = useRef(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [retryingConnection, setRetryingConnection] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedService, setSelectedService] = useState<'ALL' | ServiceCategory>('ALL');
  const [workbenchService, setWorkbenchService] = useState<ServiceCategory>('hematology');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Live Firestore collections
  const [patients, setPatients] = useState<Patient[]>([]);
  const [orders, setOrders] = useState<LabOrder[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [staffRoster, setStaffRoster] = useState<StaffProfile[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  // Active modals & selected records
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [preselectedPatient, setPreselectedPatient] = useState<Patient | null>(null);
  const [reportOrderId, setReportOrderId] = useState<string | null>(null);
  const [barcodeOrderId, setBarcodeOrderId] = useState<string | null>(null);

  // Global quick lookup
  const [quickQuery, setQuickQuery] = useState('');
  const [quickFocused, setQuickFocused] = useState(false);

  // Client-side TAT clock (updates every 30s — zero Firestore polling)
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const hydrateVerifiedUser = useCallback(async (user: User) => {
    setProfileError(null);
    try {
      const existing = await fetchExistingStaffProfile(user);
      const requestedSignup = signupIntentRef.current;
      signupIntentRef.current = false;

      if (!existing) {
        setOwnProfile(null);
        setActiveProfileUid(null);
        setNeedsOnboarding(true);
      } else if (requestedSignup && hasFullAccessRole(existing.role)) {
        setOwnProfile(existing);
        setActiveProfileUid(existing.uid);
        setNeedsOnboarding(true);
      } else {
        setOwnProfile(existing);
        setActiveProfileUid(existing.uid);
        setNeedsOnboarding(false);
        if (!hasFullAccessRole(existing.role)) {
          setActiveTab('tracking');
        }
      }
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Unable to initialize staff profile.',
      );
    }
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setProfileError(null);
      setVerifyFeedback(null);
      if (!user) {
        setNeedsEmailVerify(false);
        setOwnProfile(null);
        setActiveProfileUid(null);
        setNeedsOnboarding(false);
        setPatients([]);
        setOrders([]);
        setAuditLogs([]);
        setStaffRoster([]);
        setAuthReady(true);
        return;
      }

      const isVerifiedIdentity = Boolean(user.emailVerified || user.phoneNumber);
      if (!isVerifiedIdentity) {
        setNeedsEmailVerify(true);
        setOwnProfile(null);
        setActiveProfileUid(null);
        setNeedsOnboarding(false);
        setAuthReady(true);
        return;
      }

      setNeedsEmailVerify(false);
      await hydrateVerifiedUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, [hydrateVerifiedUser]);

  const handleCheckEmailVerified = async () => {
    if (!auth.currentUser) return;
    setVerifyingCheck(true);
    setVerifyFeedback(null);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      if (auth.currentUser.emailVerified || auth.currentUser.phoneNumber) {
        setNeedsEmailVerify(false);
        await hydrateVerifiedUser(auth.currentUser);
      } else {
        setVerifyFeedback('Email is not verified yet. Please click the link sent to your inbox.');
      }
    } catch {
      setVerifyFeedback('Could not check verification status. Please try again.');
    } finally {
      setVerifyingCheck(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setResendingEmail(true);
    setVerifyFeedback(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setVerifyFeedback('Verification email sent again. Check your inbox or spam folder.');
    } catch {
      setVerifyFeedback('Please wait a moment before requesting another verification email.');
    } finally {
      setResendingEmail(false);
    }
  };

  // Authenticated Firestore Subscriptions
  const ownUid = ownProfile?.uid ?? null;
  useEffect(() => {
    if (!authReady || !ownUid || needsEmailVerify) return;
    setDataLoading(true);
    let loadedOrders = false;
    let loadedPatients = false;
    const markDone = () => {
      if (loadedOrders && loadedPatients) setDataLoading(false);
    };

    const unsubPatients = subscribePatients((list) => {
      setPatients(list);
      loadedPatients = true;
      markDone();
    });
    const unsubOrders = subscribeLabOrders((list) => {
      setOrders(list);
      loadedOrders = true;
      markDone();
    });
    const unsubAudit = subscribeAuditLogs((list) => {
      setAuditLogs(list);
    });
    const unsubStaff = subscribeStaffProfiles((list) => {
      setStaffRoster(list);
      const mine = list.find((s) => s.uid === ownUid);
      if (mine) setOwnProfile(mine);
    });

    return () => {
      unsubPatients();
      unsubOrders();
      unsubAudit();
      unsubStaff();
    };
  }, [authReady, ownUid, needsEmailVerify]);

  // Only real full-access accounts can switch active individual duty profiles
  const canSwitchProfiles = ownProfile ? hasFullAccessRole(ownProfile.role) : false;

  const staffProfile = useMemo(() => {
    if (!ownProfile) return null;
    if (!canSwitchProfiles || !activeProfileUid || activeProfileUid === ownProfile.uid) {
      return ownProfile;
    }
    return staffRoster.find((p) => p.uid === activeProfileUid && p.active) ?? ownProfile;
  }, [ownProfile, canSwitchProfiles, activeProfileUid, staffRoster]);

  const isFullAccess = staffProfile ? hasFullAccessRole(staffProfile.role) : false;
  const isOperatingAsOtherProfile = Boolean(
    ownProfile && staffProfile && ownProfile.uid !== staffProfile.uid,
  );

  // Enforce strict Technician route boundary (only Sample Collection, Reports, My Profile)
  useEffect(() => {
    if (!staffProfile) return;
    if (!isFullAccess && !TECHNICIAN_ALLOWED_TABS.includes(activeTab)) {
      setActiveTab('tracking');
    } else if (isFullAccess && activeTab === 'profile') {
      setActiveTab('admin');
    }
  }, [staffProfile, isFullAccess, activeTab]);

  const pendingVerifyCount = useMemo(
    () => orders.filter((o) => o.status === 'pending_verification').length,
    [orders],
  );
  const inLabCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'received' ||
          o.status === 'in_analysis' ||
          o.status === 'grossing' ||
          o.status === 'staining' ||
          o.status === 'reporting',
      ).length,
    [orders],
  );
  const collectionCount = useMemo(
    () => orders.filter((o) => o.status === 'registered' || o.status === 'collected').length,
    [orders],
  );
  const verifiedCount = useMemo(
    () => orders.filter((o) => o.status === 'verified').length,
    [orders],
  );

  const reportOrder = useMemo(
    () => orders.find((o) => o.id === reportOrderId) ?? null,
    [orders, reportOrderId],
  );
  const barcodeOrder = useMemo(
    () => orders.find((o) => o.id === barcodeOrderId) ?? null,
    [orders, barcodeOrderId],
  );

  const quickMatches = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return [];
    return orders
      .filter(
        (o) =>
          o.accessionId.toLowerCase().includes(q) ||
          o.patientSnapshot.uhid.toLowerCase().includes(q) ||
          o.patientSnapshot.fullName.toLowerCase().includes(q) ||
          o.verificationCode.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [orders, quickQuery]);

  const handleSeedSamples = async () => {
    if (!staffProfile || !isFullAccess) return;
    setSeeding(true);
    try {
      const count = await seedSamplePgichCases(staffProfile);
      pushToast(`Loaded ${count} multi-service PGICH pathology cases.`, 'success');
    } catch {
      pushToast('Could not load sample cases.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleOpenWorkbench = (order: LabOrder) => {
    if (!isFullAccess) {
      setActiveTab('tracking');
      return;
    }
    const cat = getOrderServiceCategory(order);
    setWorkbenchService(cat);
    setSelectedOrderId(order.id);
    setActiveTab('workbench');
  };

  const handleOpenNewOrder = (patient: Patient | null = null) => {
    setPreselectedPatient(patient);
    setNewOrderOpen(true);
  };

  const handleSwitchProfile = (nextUid: string) => {
    if (!canSwitchProfiles) return;
    const target = staffRoster.find((s) => s.uid === nextUid) ?? ownProfile;
    setActiveProfileUid(nextUid);
    if (target) {
      const nextFull = hasFullAccessRole(target.role);
      if (!nextFull) {
        setActiveTab('tracking');
      }
      pushToast(
        `Switched to ${target.displayName} (${STAFF_ROLE_META[target.role].label}).`,
        'info',
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    pushToast('Signed out of Pathoz.', 'info');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f5f7f8] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center mx-auto">
            <Droplets className="w-5 h-5" />
          </div>
          <p className="font-display text-base font-bold text-slate-900">Pathoz</p>
          <p className="text-xs text-slate-500">Opening laboratory workspace...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthGateScreen
        onSignupIntent={() => {
          signupIntentRef.current = true;
        }}
      />
    );
  }

  if (needsEmailVerify) {
    return (
      <div className="min-h-screen bg-[#f5f7f8] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
            <MailCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Verify Your Email</h1>
            <p className="mt-1.5 text-sm text-slate-600">
              We sent a verification link to{' '}
              <span className="font-medium text-slate-900">{firebaseUser.email}</span>. Click the
              link in your inbox, then continue below.
            </p>
          </div>

          {verifyFeedback && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {verifyFeedback}
            </div>
          )}

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={handleCheckEmailVerified}
              disabled={verifyingCheck}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${verifyingCheck ? 'animate-spin' : ''}`} />
              <span>{verifyingCheck ? 'Checking...' : "I've Verified — Continue"}</span>
            </button>

            <button
              type="button"
              onClick={handleResendVerification}
              disabled={resendingEmail}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              {resendingEmail ? 'Sending...' : 'Resend Verification Email'}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Use a different account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (needsOnboarding || !staffProfile || !ownProfile) {
    if (profileError) {
      let readableError = profileError;
      try {
        const parsed = JSON.parse(profileError) as { error?: string };
        if (parsed?.error) readableError = parsed.error;
      } catch {
        // Keep raw message if not JSON
      }
      const isOfflineErr =
        readableError.toLowerCase().includes('offline') ||
        readableError.toLowerCase().includes('unavailable');
      return (
        <div className="min-h-screen bg-[#f5f7f8] flex items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6">
            <h1 className="text-base font-bold text-slate-900">
              {isOfflineErr ? 'Connection Interrupted' : 'Profile Setup Issue'}
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {isOfflineErr
                ? 'Could not reach the Pathoz database stream. If you are on a hospital/office network, VPN, or using an ad-blocker, allow firestore.googleapis.com and retry.'
                : readableError}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={retryingConnection}
                onClick={async () => {
                  setRetryingConnection(true);
                  try {
                    await resetFirestoreNetwork();
                    await hydrateVerifiedUser(firebaseUser);
                  } finally {
                    setRetryingConnection(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${retryingConnection ? 'animate-spin' : ''}`} />
                {retryingConnection ? 'Reconnecting...' : 'Retry Connection'}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Return to Sign In
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <RoleOnboardingScreen
        firebaseUser={firebaseUser}
        existingProfile={ownProfile}
        onCompleted={(profile) => {
          setOwnProfile(profile);
          setActiveProfileUid(profile.uid);
          setNeedsOnboarding(false);
          setActiveTab(hasFullAccessRole(profile.role) ? 'overview' : 'tracking');
          pushToast(
            `Welcome, ${profile.displayName} (${STAFF_ROLE_META[profile.role].label}).`,
            'success',
          );
        }}
        onCancel={
          ownProfile
            ? () => {
                setNeedsOnboarding(false);
              }
            : undefined
        }
        onSignOut={handleSignOut}
      />
    );
  }

  type NavItem = {
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
    highlight?: boolean;
  };

  const workflowNav: NavItem[] = isFullAccess
    ? [
        { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'tracking', label: '1. Collection', icon: Activity, count: collectionCount },
        { id: 'workbench', label: '2. Lab Entry', icon: FlaskConical, count: inLabCount },
        {
          id: 'verification',
          label: '3. Sign-Off',
          icon: ShieldCheck,
          count: pendingVerifyCount,
          highlight: pendingVerifyCount > 0,
        },
        {
          id: 'reports',
          label: '4. Reports',
          icon: FileCheck2,
          count: verifiedCount,
        },
      ]
    : [
        { id: 'tracking', label: '1. Collection', icon: Activity, count: collectionCount },
        {
          id: 'reports',
          label: '2. Reports',
          icon: FileCheck2,
          count: verifiedCount,
        },
      ];

  const directoryNav: NavItem[] = isFullAccess
    ? [
        { id: 'patients', label: 'Patients', icon: Users, count: patients.length },
        { id: 'admin', label: 'Team & Ranges', icon: BookOpen },
      ]
    : [{ id: 'profile', label: 'My Profile', icon: UserCircle2 }];

  const isPrintingModal = Boolean(reportOrder || barcodeOrder);
  const activeRoleMeta = STAFF_ROLE_META[staffProfile.role];

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setActiveTab(item.id);
          setMobileMenuOpen(false);
        }}
        className={`w-full rounded-xl px-3 py-2.5 text-[13px] font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          active
            ? 'bg-teal-50 text-teal-900 font-semibold'
            : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
        }`}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-700' : 'text-slate-400'}`} />
          <span className="truncate">{item.label}</span>
        </span>
        {item.count !== undefined && item.count > 0 && (
          <span
            className={`font-mono text-[11px] tabular-nums ${
              item.highlight
                ? 'text-amber-700 font-semibold'
                : active
                  ? 'text-teal-700 font-semibold'
                  : 'text-slate-400'
            }`}
          >
            {item.count}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#f5f7f8] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-64 border-r border-slate-200/80 bg-white flex flex-col justify-between transition-transform lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="overflow-y-auto">
          <div className="h-16 px-5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                <Droplets className="w-4 h-4" />
              </div>
              <div>
                <span className="font-display text-base font-extrabold tracking-tight text-slate-900 block leading-none">
                  Pathoz
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5 block">
                  PGICH Pathology
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3.5 space-y-5">
            <div>
              <p className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400">
                {isFullAccess ? 'Lab Workflow' : 'Technician Desk'}
              </p>
              <nav className="space-y-0.5">{workflowNav.map(renderNavButton)}</nav>
            </div>

            <div>
              <p className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400">
                {isFullAccess ? 'Directory' : 'Account'}
              </p>
              <nav className="space-y-0.5">{directoryNav.map(renderNavButton)}</nav>
            </div>
          </div>
        </div>

        {/* Staff Footer + Individual Profile Switcher (for Full-Access Accounts) */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 space-y-3">
          <div>
            <p className="text-xs font-bold text-slate-900 truncate">
              {staffProfile.displayName}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-teal-800 truncate">
              {activeRoleMeta.label}
            </p>
            <p className="text-[11px] text-slate-500 truncate">{staffProfile.designation}</p>
          </div>

          {canSwitchProfiles && staffRoster.length > 1 && (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Switch Duty Profile
              </label>
              <select
                value={staffProfile.uid}
                onChange={(e) => handleSwitchProfile(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
              >
                {staffRoster
                  .filter((p) => p.active)
                  .map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.displayName} ({STAFF_ROLE_META[p.role].shortLabel})
                    </option>
                  ))}
              </select>
            </div>
          )}

          {isOperatingAsOtherProfile && (
            <button
              type="button"
              onClick={() => handleSwitchProfile(ownProfile.uid)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100/70 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Return to {ownProfile.displayName.split(' ')[0]}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Main Content Shell */}
      <div
        className={`flex-1 flex flex-col min-w-0 lg:pl-64 ${
          isPrintingModal ? 'no-print' : ''
        }`}
      >
        {/* Clean Top Header */}
        <header className="no-print sticky top-0 z-20 h-16 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h2 className="font-display text-base font-bold text-slate-900 truncate">
              {TAB_TITLES[activeTab]}
            </h2>
          </div>

          {/* Quick Global Search */}
          <div className="relative hidden md:block w-full max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={quickQuery}
              onFocus={() => setQuickFocused(true)}
              onBlur={() => window.setTimeout(() => setQuickFocused(false), 180)}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Search patient, UHID, or Accession ID..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-10 pr-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            {quickFocused && quickQuery.trim() !== '' && (
              <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border border-slate-200 bg-white shadow-md z-30 divide-y divide-slate-100 overflow-hidden">
                {quickMatches.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-slate-500">
                    No matching orders found.
                  </p>
                ) : (
                  quickMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onMouseDown={() => {
                        setQuickQuery('');
                        if (m.status === 'verified') {
                          setReportOrderId(m.id);
                        } else if (isFullAccess) {
                          handleOpenWorkbench(m);
                        } else {
                          setActiveTab('tracking');
                        }
                      }}
                      className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-slate-900">
                          {m.accessionId}
                        </span>
                        <span className="ml-2 text-slate-700 truncate">
                          {m.patientSnapshot.fullName}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-teal-700 shrink-0">
                        {m.status === 'verified'
                          ? 'Open Report'
                          : isFullAccess
                            ? 'Open Entry'
                            : 'View'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleOpenNewOrder(null)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isFullAccess ? 'New Order' : 'New Sample'}</span>
          </button>
        </header>

        {/* Active Clinical Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1400px] w-full mx-auto">
          {isFullAccess && activeTab === 'overview' && (
            <OverviewView
              orders={orders}
              auditLogs={auditLogs}
              selectedService={selectedService}
              onChangeService={setSelectedService}
              nowMs={nowMs}
              staffProfile={staffProfile}
              loading={dataLoading}
              seeding={seeding}
              onSeedSampleData={handleSeedSamples}
              onOpenNewOrder={() => handleOpenNewOrder(null)}
              onOpenWorkbench={handleOpenWorkbench}
              onOpenReport={(o) => setReportOrderId(o.id)}
              onOpenBarcode={(o) => setBarcodeOrderId(o.id)}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {isFullAccess && activeTab === 'patients' && (
            <PatientsView
              patients={patients}
              orders={orders}
              staffProfile={staffProfile}
              loading={dataLoading}
              onStartOrderForPatient={(p) => handleOpenNewOrder(p)}
              onOpenReport={(o) => setReportOrderId(o.id)}
              onOpenWorkbench={handleOpenWorkbench}
              onToast={pushToast}
            />
          )}

          {activeTab === 'tracking' && (
            <SampleTrackingView
              orders={orders}
              selectedService={selectedService}
              onChangeService={setSelectedService}
              nowMs={nowMs}
              staffProfile={staffProfile}
              loading={dataLoading}
              onOpenNewOrder={() => handleOpenNewOrder(null)}
              onOpenWorkbench={handleOpenWorkbench}
              onOpenBarcode={(o) => setBarcodeOrderId(o.id)}
              onOpenReport={(o) => setReportOrderId(o.id)}
              onToast={pushToast}
            />
          )}

          {isFullAccess && activeTab === 'workbench' && (
            <div className="space-y-5">
              {/* 4-Service Bench Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
                  {SERVICE_CATEGORY_LIST.map((cat) => {
                    const meta = SERVICE_META[cat];
                    const active = workbenchService === cat;
                    const count = orders.filter(
                      (o) =>
                        o.status !== 'rejected' &&
                        o.status !== 'verified' &&
                        getOrderServiceCategory(o) === cat,
                    ).length;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setWorkbenchService(cat);
                          setSelectedOrderId(null);
                        }}
                        className={`rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer flex items-center gap-2 ${
                          active
                            ? `${meta.accentBg} ${meta.accentText}`
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <span>{meta.shortLabel}</span>
                        <span className="font-mono text-[11px] opacity-75 tabular-nums">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500">
                  {SERVICE_META[workbenchService].workflowLabel}
                </p>
              </div>

              {workbenchService === 'hematology' ? (
                <HematologyWorkbenchView
                  orders={orders}
                  selectedOrderId={selectedOrderId}
                  nowMs={nowMs}
                  staffProfile={staffProfile}
                  onSelectOrder={setSelectedOrderId}
                  onOpenReport={(o) => setReportOrderId(o.id)}
                  onOpenBarcode={(o) => setBarcodeOrderId(o.id)}
                  onToast={pushToast}
                />
              ) : (
                <ServiceWorkbenchView
                  orders={orders}
                  selectedOrderId={selectedOrderId}
                  selectedService={workbenchService}
                  nowMs={nowMs}
                  staffProfile={staffProfile}
                  onSelectOrder={setSelectedOrderId}
                  onOpenReport={(o) => setReportOrderId(o.id)}
                  onOpenBarcode={(o) => setBarcodeOrderId(o.id)}
                  onToast={pushToast}
                />
              )}
            </div>
          )}

          {isFullAccess && activeTab === 'verification' && (
            <VerificationQueueView
              orders={orders}
              selectedService={selectedService}
              onChangeService={setSelectedService}
              nowMs={nowMs}
              staffProfile={staffProfile}
              onReviewOrder={handleOpenWorkbench}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsArchiveView
              orders={orders}
              selectedService={selectedService}
              onChangeService={setSelectedService}
              onOpenReport={(o) => setReportOrderId(o.id)}
            />
          )}

          {isFullAccess && activeTab === 'admin' && (
            <AdminReferenceView
              staffProfile={staffProfile}
              ownAccountUid={ownProfile.uid}
              canSwitchProfiles={canSwitchProfiles}
              staffRoster={staffRoster}
              onProfileUpdated={(updated) => {
                if (updated.uid === ownProfile.uid) setOwnProfile(updated);
              }}
              onSelectActiveProfile={handleSwitchProfile}
              onToast={pushToast}
            />
          )}

          {!isFullAccess && activeTab === 'profile' && (
            <AdminReferenceView
              staffProfile={staffProfile}
              ownAccountUid={ownProfile.uid}
              canSwitchProfiles={false}
              staffRoster={staffRoster}
              profileOnlyMode
              onProfileUpdated={(updated) => {
                if (updated.uid === ownProfile.uid) setOwnProfile(updated);
              }}
              onSelectActiveProfile={handleSwitchProfile}
              onToast={pushToast}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {newOrderOpen && (
        <NewOrderModal
          patients={patients}
          preselectedPatient={preselectedPatient}
          defaultService={
            activeTab === 'workbench'
              ? workbenchService
              : selectedService === 'ALL'
                ? 'hematology'
                : selectedService
          }
          staffProfile={staffProfile}
          onClose={() => {
            setNewOrderOpen(false);
            setPreselectedPatient(null);
          }}
          onOrderCreated={(order, openTarget) => {
            setNewOrderOpen(false);
            setPreselectedPatient(null);
            if (openTarget === 'barcode' || !isFullAccess) {
              setBarcodeOrderId(order.id);
            } else {
              handleOpenWorkbench(order);
            }
          }}
          onToast={pushToast}
        />
      )}

      {reportOrder && (
        <ReportPrintModal
          order={reportOrder}
          onClose={() => setReportOrderId(null)}
        />
      )}

      {barcodeOrder && (
        <BarcodeLabelsModal
          order={barcodeOrder}
          onClose={() => setBarcodeOrderId(null)}
        />
      )}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-5 right-5 z-50 space-y-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-xl border px-4 py-3 text-xs font-medium shadow-sm ${
                t.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : t.tone === 'error'
                    ? 'border-rose-200 bg-rose-50 text-rose-900'
                    : 'border-slate-200 bg-white text-slate-900'
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PathozWorkspace />
    </ErrorBoundary>
  );
}
