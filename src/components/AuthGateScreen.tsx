import { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  type ConfirmationResult,
} from 'firebase/auth';
import { ArrowRight, Droplets, KeyRound, Mail, Phone } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

interface AuthGateScreenProps {
  onSignupIntent: () => void;
}

type AuthMode = 'signin' | 'signup';
type AuthMethod = 'email' | 'phone';

function mapAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet in Firebase Console. Enable Email/Password or Phone under Authentication → Sign-in method, or use Google.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In to continue.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-phone-number':
      return 'Enter a valid phone number including country code (e.g., +91 9876543210).';
    case 'auth/invalid-verification-code':
      return 'The 6-digit verification code is incorrect. Please check and try again.';
    case 'auth/code-expired':
      return 'The verification code expired. Request a new SMS code.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing.';
    default:
      return err instanceof Error ? err.message : 'Unable to complete authentication.';
  }
}

function normalizeE164(countryCode: string, localNumber: string): string {
  const cleanedLocal = localNumber.replace(/[^\d+]/g, '');
  if (cleanedLocal.startsWith('+')) {
    return cleanedLocal;
  }
  const cc = countryCode.trim().startsWith('+')
    ? countryCode.trim().replace(/[^\d+]/g, '')
    : `+${countryCode.replace(/[^\d]/g, '')}`;
  return `${cc}${cleanedLocal.replace(/[^\d]/g, '')}`;
}

export function AuthGateScreen({ onSignupIntent }: AuthGateScreenProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [method, setMethod] = useState<AuthMethod>('email');

  // Email fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Phone OTP fields
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [sentToPhone, setSentToPhone] = useState('');

  const [busy, setBusy] = useState<'email' | 'phone' | 'otp' | 'google' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    return () => {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // Ignore cleanup errors on unmount
        }
        recaptchaRef.current = null;
      }
    };
  }, []);

  const resetPhoneStep = () => {
    setConfirmation(null);
    setOtpCode('');
    setSentToPhone('');
    setErrorMsg(null);
  };

  const handleModeSwitch = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
  };

  const handleMethodSwitch = (nextMethod: AuthMethod) => {
    setMethod(nextMethod);
    setErrorMsg(null);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setBusy('email');
    setErrorMsg(null);
    try {
      if (mode === 'signup') {
        onSignupIntent();
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await sendEmailVerification(cred.user);
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = normalizeE164(countryCode, phoneInput);
    if (formatted.length < 10) {
      setErrorMsg('Please enter a valid mobile number.');
      return;
    }

    setBusy('phone');
    setErrorMsg(null);
    try {
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // Ignore stale verifier
        }
        recaptchaRef.current = null;
      }
      const verifier = new RecaptchaVerifier(auth, 'pathoz-recaptcha-container', {
        size: 'invisible',
      });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(auth, formatted, verifier);
      setConfirmation(result);
      setSentToPhone(formatted);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmation) return;
    const code = otpCode.trim();
    if (code.length < 6) {
      setErrorMsg('Enter the 6-digit code sent to your phone.');
      return;
    }

    setBusy('otp');
    setErrorMsg(null);
    if (mode === 'signup') {
      onSignupIntent();
    }
    try {
      await confirmation.confirm(code);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleAuth = async () => {
    setBusy('google');
    setErrorMsg(null);
    if (mode === 'signup') {
      onSignupIntent();
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7f8] flex flex-col justify-between">
      <div id="pathoz-recaptcha-container" />

      <header className="px-6 sm:px-10 py-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center">
            <Droplets className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
            Pathoz
          </span>
        </div>
        <span className="text-xs text-slate-500">
          PGICH · Department of Pathology
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-[420px] rounded-2xl border border-slate-200/90 bg-white p-7 sm:p-8 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="text-center">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'signin' ? 'Sign in to Pathoz' : 'Create your Pathoz account'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              {mode === 'signin'
                ? 'Hematology Laboratory Workstation'
                : 'Register with email, phone number, or Google'}
            </p>
          </div>

          {/* Mode Toggle: Sign In / Sign Up */}
          <div className="mt-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleModeSwitch('signin')}
              className={`rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('signup')}
              className={`rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* Method Tabs: Email / Phone */}
          <div className="mt-5 flex border-b border-slate-200">
            <button
              type="button"
              onClick={() => handleMethodSwitch('email')}
              className={`flex-1 pb-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                method === 'email'
                  ? 'border-teal-700 text-teal-800'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email</span>
            </button>
            <button
              type="button"
              onClick={() => handleMethodSwitch('phone')}
              className={`flex-1 pb-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                method === 'phone'
                  ? 'border-teal-700 text-teal-800'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Phone Number</span>
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs leading-relaxed text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Email Form */}
          {method === 'email' && (
            <form onSubmit={handleEmailSubmit} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@hospital.org"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy !== null}
                className="w-full mt-1 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span>
                  {busy === 'email'
                    ? mode === 'signup'
                      ? 'Creating account...'
                      : 'Signing in...'
                    : mode === 'signup'
                      ? 'Sign Up with Email'
                      : 'Sign In with Email'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* Phone OTP Form */}
          {method === 'phone' && !confirmation && (
            <form onSubmit={handleSendOtp} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Mobile Number
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="text"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    aria-label="Country code"
                    className="w-20 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 font-mono text-sm text-slate-900 text-center focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                  <input
                    type="tel"
                    required
                    autoComplete="tel-national"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="98765 43210"
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  We will send a 6-digit SMS code to verify your number.
                </p>
              </div>

              <button
                type="submit"
                disabled={busy !== null}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span>
                  {busy === 'phone'
                    ? 'Sending code...'
                    : mode === 'signup'
                      ? 'Send Sign-Up Code'
                      : 'Send Sign-In Code'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {method === 'phone' && confirmation && (
            <form onSubmit={handleVerifyOtp} className="mt-5 space-y-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600">
                  Code sent to <span className="font-mono font-medium text-slate-900">{sentToPhone}</span>
                </span>
                <button
                  type="button"
                  onClick={resetPhoneStep}
                  className="font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  Change
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  6-Digit SMS Code
                </label>
                <div className="relative mt-1.5">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-4 py-2.5 font-mono text-base tracking-[0.3em] text-slate-900 placeholder:text-slate-300 focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy !== null}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span>{busy === 'otp' ? 'Verifying...' : 'Verify & Continue'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* Divider */}
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-medium text-slate-400">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          {/* Google Sign-In / Sign-Up */}
          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={busy !== null}
            className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.29v3.09A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.63H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.37l3.99-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.69 1.29 6.63l3.99 3.09c.95-2.84 3.6-4.95 6.72-4.95z"
              />
            </svg>
            <span>
              {busy === 'google'
                ? 'Connecting...'
                : mode === 'signup'
                  ? 'Sign Up with Google'
                  : 'Continue with Google'}
            </span>
          </button>
        </div>
      </main>

      <footer className="px-6 sm:px-10 py-4 text-center text-xs text-slate-400">
        Post Graduate Institute of Child Health · Sector 30, Noida
      </footer>
    </div>
  );
}
