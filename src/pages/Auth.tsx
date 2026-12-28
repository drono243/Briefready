import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { ArrowLeft, Check, Circle, Eye, EyeOff, Info } from 'lucide-react';
import {
  DEMO_EMAIL,
  DEMO_PASSWORD,
  getRemainingLockoutSeconds,
  getSignupPasswordRules,
  logInAsDemo,
  logInLocal,
  signUpLocal,
  validateEmail,
  validateLoginPassword,
  validateSignupPassword,
  type ResolvedAccount,
} from '../lib/auth.ts';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { isPlainLeftClick } from '../lib/siteConfig.ts';
import { IconSwap, SwapText } from '../components/TextSwap.tsx';
import { BrandMark } from '../components/BrandMark.tsx';

const HomeShaderBackground = lazy(() => import('../components/HomeShaderBackground.tsx'));

type AuthMode = 'signup' | 'login';
type SubmitPhase = 'idle' | 'working' | 'done';

interface AuthProps {
  mode: AuthMode;
  theme: ThemeMode;
  onSwitchMode: (nextMode: AuthMode) => void;
  onAuthSuccess: (account: ResolvedAccount) => void;
  onNavigate: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: { sourceEl?: HTMLElement | null }
  ) => void;
  onContinueWithoutAccount: () => void;
}

interface FieldErrors {
  email?: string;
  password?: string;
  form?: string;
  duplicateEmail?: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function shouldMountAuthShader(): boolean {
  if (typeof window === 'undefined') return false;
  if (prefersReducedMotion()) return false;
  const conn = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  if (conn?.saveData) return false;
  const cores = navigator.hardwareConcurrency;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (
    typeof cores === 'number' &&
    cores > 0 &&
    cores <= 4 &&
    typeof mem === 'number' &&
    mem > 0 &&
    mem <= 4
  ) {
    return false;
  }
  return true;
}

export default function Auth({
  mode,
  theme,
  onSwitchMode,
  onAuthSuccess,
  onNavigate,
  onContinueWithoutAccount,
}: AuthProps) {
  const isSignup = mode === 'signup';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [touched, setTouched] = useState<{ email: boolean; password: boolean }>({
    email: false,
    password: false,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [phase, setPhase] = useState<SubmitPhase>('idle');
  const [exiting, setExiting] = useState(false);
  const [lockoutSec, setLockoutSec] = useState<number>(() => getRemainingLockoutSeconds());
  const [modeAnimKey, setModeAnimKey] = useState(0);
  const [ruleAnnouncement, setRuleAnnouncement] = useState('');

  // Shader performance state: poster first, lazy shader only when visible and tab active
  const leftPanelRef = useRef<HTMLDivElement>(null);
  const [shaderAllowed, setShaderAllowed] = useState(false);
  const [panelVisible, setPanelVisible] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [panelPixelCap, setPanelPixelCap] = useState<number>(640 * 720);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const requestGenRef = useRef(0);
  const successTimerRef = useRef<number | null>(null);
  const prevRulesRef = useRef<{ minLength: boolean; notCommon: boolean }>({
    minLength: false,
    notCommon: false,
  });

  // Focus heading on initial arrival (never autofocus inputs on touch devices).
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    return () => {
      requestGenRef.current += 1;
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  // Poll lockout countdown when locked.
  useEffect(() => {
    if (lockoutSec <= 0) return;
    const timer = window.setInterval(() => {
      const next = getRemainingLockoutSeconds();
      setLockoutSec(next);
      if (next <= 0) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSec]);

  // Lazy shader mounting guarded by reduced motion, save-data, and weak device check.
  useEffect(() => {
    if (!shouldMountAuthShader()) {
      setShaderAllowed(false);
      return;
    }
    const raf = window.requestAnimationFrame(() => setShaderAllowed(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Observe panel visibility and compute capped pixel count (max pixel ratio 1.5).
  useEffect(() => {
    const node = leftPanelRef.current;
    if (!node || typeof window === 'undefined') return;

    const updateCap = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const pixels = Math.round(rect.width * rect.height * dpr * dpr);
      setPanelPixelCap(Math.max(200_000, Math.min(1280 * 720, pixels)));
    };
    updateCap();
    window.addEventListener('resize', updateCap);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          setPanelVisible(entries[0]?.isIntersecting ?? true);
        },
        { threshold: 0.05 }
      );
      observer.observe(node);
    }

    const onVisibility = () => {
      setTabVisible(document.visibilityState === 'visible');
    };
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('resize', updateCap);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const rules = useMemo(() => getSignupPasswordRules(password), [password]);

  // Announce password rule changes politely only when a rule transitions state.
  useEffect(() => {
    if (!isSignup) {
      prevRulesRef.current = { minLength: false, notCommon: false };
      return;
    }
    const prev = prevRulesRef.current;
    const messages: string[] = [];
    if (rules.minLength !== prev.minLength) {
      messages.push(
        rules.minLength
          ? 'Password length requirement met: at least 8 characters.'
          : 'Password length requirement not met: at least 8 characters.'
      );
    }
    if (rules.notCommon !== prev.notCommon) {
      messages.push(
        rules.notCommon
          ? 'Common password check passed.'
          : 'Choose a less commonly used password.'
      );
    }
    prevRulesRef.current = rules;
    if (messages.length > 0 && password.length > 0) {
      setRuleAnnouncement(messages.join(' '));
    }
  }, [isSignup, rules, password.length]);

  const formIsValid = useMemo(() => {
    if (validateEmail(email) !== null) return false;
    return isSignup
      ? validateSignupPassword(password) === null
      : validateLoginPassword(password) === null;
  }, [email, password, isSignup]);

  const switchModeSafely = useCallback(
    (nextMode: AuthMode) => {
      if (nextMode === mode) return;
      requestGenRef.current += 1;
      if (successTimerRef.current !== null) {
        window.clearTimeout(successTimerRef.current);
        successTimerRef.current = null;
      }
      setPhase('idle');
      setExiting(false);
      setErrors({});
      setTouched({ email: false, password: false });
      setSubmitAttempted(false);
      setPassword('');
      setCapsLock(false);
      setRuleAnnouncement('');
      setModeAnimKey((k) => k + 1);
      onSwitchMode(nextMode);
    },
    [mode, onSwitchMode]
  );

  const runSuccessSequence = useCallback(
    (account: ResolvedAccount) => {
      setPassword('');
      setPhase('done');
      const reduced = prefersReducedMotion();
      const doneHold = reduced ? 0 : 250;
      const exitDur = reduced ? 0 : 200;

      successTimerRef.current = window.setTimeout(() => {
        if (!reduced) {
          setExiting(true);
        }
        successTimerRef.current = window.setTimeout(() => {
          onAuthSuccess(account);
        }, exitDur);
      }, doneHold);
    },
    [onAuthSuccess]
  );

  const handlePasswordKeyEvent = (e: KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLock(e.getModifierState('CapsLock'));
    }
  };

  const handleEmailBlur = () => {
    setTouched((prev) => ({ ...prev, email: true }));
    const err = validateEmail(email);
    setErrors((prev) => ({ ...prev, email: err ?? undefined, duplicateEmail: false }));
  };

  const handlePasswordBlur = () => {
    setTouched((prev) => ({ ...prev, password: true }));
    const err = isSignup
      ? validateSignupPassword(password)
      : validateLoginPassword(password);
    setErrors((prev) => ({ ...prev, password: err ?? undefined }));
  };

  const focusSummary = () => {
    window.requestAnimationFrame(() => {
      errorSummaryRef.current?.focus({ preventScroll: false });
    });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (phase !== 'idle') return;
    if (!isSignup && lockoutSec > 0) {
      focusSummary();
      return;
    }

    setSubmitAttempted(true);
    setTouched({ email: true, password: true });

    const emailErr = validateEmail(email);
    const pwErr = isSignup
      ? validateSignupPassword(password)
      : validateLoginPassword(password);

    if (emailErr || pwErr) {
      setErrors({
        email: emailErr ?? undefined,
        password: pwErr ?? undefined,
      });
      focusSummary();
      return;
    }

    const gen = ++requestGenRef.current;
    const submittedEmail = email;
    const submittedPassword = password;
    setErrors({});
    setPhase('working');

    const result = isSignup
      ? await signUpLocal(submittedEmail, submittedPassword)
      : await logInLocal(submittedEmail, submittedPassword);

    if (requestGenRef.current !== gen) return;

    if (!result.ok) {
      setPhase('idle');
      if (result.code === 'LOCKED') {
        const secs = result.remainingSec ?? getRemainingLockoutSeconds();
        setLockoutSec(secs);
        setErrors({ form: result.message });
      } else if (result.code === 'DUPLICATE') {
        setErrors({ email: result.message, duplicateEmail: true });
      } else if (result.code === 'INVALID_EMAIL') {
        setErrors({ email: result.message });
      } else if (result.code === 'INVALID_PASSWORD') {
        setErrors({ password: result.message });
      } else {
        setErrors({ form: result.message });
      }
      focusSummary();
      return;
    }

    setLockoutSec(0);
    runSuccessSequence(result.account);
  };

  const handleFillDemo = () => {
    if (phase !== 'idle') return;
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    setErrors({});
    setTouched({ email: true, password: true });
    if (isSignup) {
      setModeAnimKey((k) => k + 1);
      onSwitchMode('login');
    }
  };

  const handleDemoLogin = () => {
    if (phase !== 'idle') return;
    requestGenRef.current += 1;
    setErrors({});
    setPhase('working');
    const result = logInAsDemo();
    if (result.ok) {
      setLockoutSec(0);
      runSuccessSequence(result.account);
    }
  };

  const showEmailError = Boolean((touched.email || submitAttempted) && errors.email);
  const showPasswordError = Boolean((touched.password || submitAttempted) && errors.password);
  const showSummary =
    submitAttempted && (Boolean(errors.email) || Boolean(errors.password) || Boolean(errors.form));

  const primaryLabel =
    phase === 'working'
      ? 'Securing your password'
      : phase === 'done'
        ? 'Done'
        : isSignup
          ? 'Create account'
          : 'Log in';

  const steps = [
    {
      num: '1',
      title: 'Create your account',
      active: true,
      done: formIsValid,
    },
    {
      num: '2',
      title: 'Paste a request or add a file',
      active: false,
      done: false,
    },
    {
      num: '3',
      title: 'Send the questions',
      active: false,
      done: false,
    },
  ];

  const shaderActive = shaderAllowed && panelVisible && tabVisible;

  return (
    <main className="min-h-screen w-full flex flex-col justify-center px-4 sm:px-6 lg:px-8 pt-24 pb-12">
      <div
        data-auth-frame="true"
        className={`auth-frame w-full max-w-[1120px] mx-auto auth-frame-enter ${
          exiting ? 'auth-frame-exit' : ''
        }`}
      >
        <div className="auth-grid grid gap-2">
          {/* Left panel with poster + lazy HomeShaderBackground */}
          <div
            ref={leftPanelRef}
            className="auth-left-panel auth-poster relative overflow-hidden rounded-[24px] p-6 sm:p-8 flex flex-col justify-between"
          >
            {shaderAllowed && (
              <Suspense fallback={null}>
                <HomeShaderBackground
                  theme={theme}
                  contained
                  paused={!shaderActive}
                  maxPixelCountOverride={panelPixelCap}
                />
              </Suspense>
            )}
            <div aria-hidden="true" className="auth-shader-scrim absolute inset-0 z-[1] pointer-events-none" />

            <div className="relative z-10 flex flex-col justify-between h-full gap-8">
              <div>
                <a
                  href="/"
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onNavigate('tool', { sourceEl: e.currentTarget });
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] -my-2 text-[17px] leading-[22px] font-medium tracking-[-0.02em] text-on-shader rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-on-shader"
                >
                  <BrandMark size={22} variant="on-shader" />
                  <span>BriefReady</span>
                </a>
              </div>

              <div className="auth-left-details space-y-6 mt-auto">
                <div className="space-y-3 max-w-[440px]">
                  <p className="font-display font-light text-[36px] xl:text-[44px] leading-[1.08] tracking-[-0.025em] text-on-shader">
                    Pick up where the last client message left off.
                  </p>
                  <p className="text-[15px] leading-[23px] text-on-shader-muted">
                    Your projects and review history stay in this browser. No cloud account, and no password reset.
                  </p>
                </div>

                <ol className="grid grid-cols-3 gap-3 list-none p-0 m-0">
                  {steps.map((step, idx) => (
                    <li
                      key={step.num}
                      style={{ animationDelay: `${idx * 40}ms` }}
                      className={`auth-step-enter rounded-[16px] p-3.5 flex flex-col justify-between min-h-[112px] ${
                        step.active ? 'auth-step-active' : 'auth-step-inactive'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-[13px] font-medium shrink-0 ${
                          step.done
                            ? 'bg-confirmed-bg text-confirmed border border-confirmed-border'
                            : step.active
                              ? 'bg-primary-fill text-primary-text'
                              : 'bg-surface-sunk text-ink border border-line-strong'
                        }`}
                      >
                        {step.done ? (
                          <Check size={14} strokeWidth={2.25} aria-hidden="true" />
                        ) : (
                          step.num
                        )}
                      </span>
                      <span className="text-[13px] leading-[18px] font-medium text-ink">
                        {step.title}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>

          {/* Right panel: Auth form */}
          <div className="bg-surface rounded-[24px] p-6 sm:p-10 lg:p-12 flex flex-col justify-center">
            <div className="w-full max-w-[380px] mx-auto space-y-6">
              <div>
                <a
                  href="/"
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onContinueWithoutAccount();
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] -ml-1 px-1 text-[14px] leading-[20px] font-medium text-ink-2 hover:text-ink transition-colors duration-150 rounded-[8px]"
                >
                  <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>Back to tool</span>
                </a>
              </div>

              <div className="space-y-1.5">
                <h1
                  id="auth-heading"
                  ref={headingRef}
                  tabIndex={-1}
                  className="type-display text-[32px] leading-[38px] text-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink rounded-[6px]"
                >
                  <SwapText text={isSignup ? 'Create your account' : 'Welcome back'} />
                </h1>
                <p className="text-[14px] leading-[21px] text-ink-3">
                  Email and password. Nothing else.
                </p>
              </div>

              <div key={modeAnimKey} className="auth-mode-enter space-y-5">
                {showSummary && (
                  <div
                    ref={errorSummaryRef}
                    role="alert"
                    tabIndex={-1}
                    className="auth-error-enter rounded-[12px] border border-missing-border bg-missing-bg p-3.5 text-[13px] leading-[19px] text-missing space-y-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-missing"
                  >
                    <p className="font-medium">Please check the details below.</p>
                    <ul className="list-disc pl-5 space-y-1">
                      {errors.form && <li>{errors.form}</li>}
                      {errors.email && (
                        <li>
                          <button
                            type="button"
                            onClick={() => emailRef.current?.focus()}
                            className="underline underline-offset-2 text-left cursor-pointer"
                          >
                            {errors.email}
                          </button>
                        </li>
                      )}
                      {errors.password && (
                        <li>
                          <button
                            type="button"
                            onClick={() => passwordRef.current?.focus()}
                            className="underline underline-offset-2 text-left cursor-pointer"
                          >
                            {errors.password}
                          </button>
                        </li>
                      )}
                    </ul>
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="auth-email" className="block text-[14px] leading-[20px] font-medium text-ink">
                      Email
                    </label>
                    <input
                      ref={emailRef}
                      id="auth-email"
                      name="email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={email}
                      disabled={phase !== 'idle'}
                      aria-invalid={showEmailError ? 'true' : undefined}
                      aria-describedby={showEmailError ? 'auth-email-error' : undefined}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEmail(val);
                        if (touched.email || submitAttempted) {
                          const nextErr = validateEmail(val);
                          setErrors((prev) => ({
                            ...prev,
                            email: nextErr ?? undefined,
                            duplicateEmail: false,
                          }));
                        }
                      }}
                      onBlur={handleEmailBlur}
                      placeholder="you@example.com"
                      className="auth-input w-full px-3.5 text-[15px] leading-[22px]"
                    />
                    {showEmailError && (
                      <p
                        id="auth-email-error"
                        className="auth-error-enter text-[13px] leading-[18px] text-missing"
                      >
                        {errors.email}{' '}
                        {errors.duplicateEmail && (
                          <button
                            type="button"
                            onClick={() => switchModeSafely('login')}
                            className="underline underline-offset-2 font-medium text-ink cursor-pointer"
                          >
                            Log in
                          </button>
                        )}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="auth-password" className="block text-[14px] leading-[20px] font-medium text-ink">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        ref={passwordRef}
                        id="auth-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={isSignup ? 'new-password' : 'current-password'}
                        value={password}
                        disabled={phase !== 'idle'}
                        aria-invalid={showPasswordError ? 'true' : undefined}
                        aria-describedby={
                          [
                            showPasswordError ? 'auth-password-error' : '',
                            isSignup ? 'auth-password-rules' : '',
                          ]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          setPassword(val);
                          if (touched.password || submitAttempted) {
                            const nextErr = isSignup
                              ? validateSignupPassword(val)
                              : validateLoginPassword(val);
                            setErrors((prev) => ({ ...prev, password: nextErr ?? undefined }));
                          }
                        }}
                        onKeyDown={handlePasswordKeyEvent}
                        onKeyUp={handlePasswordKeyEvent}
                        onBlur={handlePasswordBlur}
                        placeholder={isSignup ? 'At least 8 characters' : 'Enter your password'}
                        className="auth-input w-full pl-3.5 pr-12 text-[15px] leading-[22px]"
                      />
                      <button
                        type="button"
                        aria-pressed={showPassword}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="auth-password-icon absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-[10px] inline-flex items-center justify-center text-ink-3 hover:text-ink cursor-pointer transition-colors duration-150"
                      >
                        <IconSwap
                          state={showPassword ? 'b' : 'a'}
                          iconA={<Eye size={18} strokeWidth={1.75} />}
                          iconB={<EyeOff size={18} strokeWidth={1.75} />}
                        />
                      </button>
                    </div>
                    {capsLock && (
                      <p className="text-[12px] leading-[18px] text-unclear">
                        Caps Lock is on.
                      </p>
                    )}
                    {showPasswordError && (
                      <p
                        id="auth-password-error"
                        className="auth-error-enter text-[13px] leading-[18px] text-missing"
                      >
                        {errors.password}
                      </p>
                    )}
                  </div>

                  {/* Reserved-height region so card height never jumps between modes */}
                  <div className="min-h-[60px] flex flex-col justify-center">
                    {isSignup ? (
                      <div id="auth-password-rules" className="space-y-1.5">
                        <div className="sr-only" aria-live="polite">
                          {ruleAnnouncement}
                        </div>
                        <ul className="space-y-1.5 list-none p-0 m-0 text-[13px] leading-[18px]">
                          <li
                            className={`flex items-center gap-2 ${
                              rules.minLength ? 'text-confirmed' : 'text-ink-3'
                            }`}
                          >
                            {rules.minLength ? (
                              <Check size={14} strokeWidth={2.25} aria-hidden="true" />
                            ) : (
                              <Circle size={14} strokeWidth={1.75} aria-hidden="true" />
                            )}
                            <span>At least 8 characters</span>
                          </li>
                          <li
                            className={`flex items-center gap-2 ${
                              rules.notCommon ? 'text-confirmed' : 'text-ink-3'
                            }`}
                          >
                            {rules.notCommon ? (
                              <Check size={14} strokeWidth={2.25} aria-hidden="true" />
                            ) : (
                              <Circle size={14} strokeWidth={1.75} aria-hidden="true" />
                            )}
                            <span>Not a commonly used password</span>
                          </li>
                        </ul>
                      </div>
                    ) : (
                      <p className="text-[13px] leading-[19px] text-ink-3">
                        {lockoutSec > 0
                          ? `Login paused after 5 failed attempts. Try again in ${lockoutSec} seconds.`
                          : 'Use your browser account or try the demo credentials below.'}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={phase !== 'idle' || (!isSignup && lockoutSec > 0)}
                    className="w-full h-[52px] rounded-full bg-primary-fill text-primary-text text-[15px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity duration-150 hover:opacity-90 disabled:opacity-55 disabled:cursor-not-allowed"
                  >
                    {phase === 'done' && (
                      <IconSwap
                        state="b"
                        iconA={<span className="w-4 h-4" />}
                        iconB={<Check size={17} strokeWidth={2.25} />}
                      />
                    )}
                    <SwapText text={!isSignup && lockoutSec > 0 ? `Try again in ${lockoutSec}s` : primaryLabel} />
                  </button>
                </form>

                <p className="text-center text-[14px] leading-[20px] text-ink-3">
                  {isSignup ? 'Already have an account? ' : 'New here? '}
                  <button
                    type="button"
                    onClick={() => switchModeSafely(isSignup ? 'login' : 'signup')}
                    className="min-h-[44px] inline-flex items-center font-medium text-ink underline underline-offset-4 hover:opacity-80 cursor-pointer"
                  >
                    {isSignup ? 'Log in' : 'Create an account'}
                  </button>
                </p>

                <div className="flex items-center gap-3 text-[12px] text-ink-3" aria-hidden="true">
                  <span className="flex-1 h-px bg-line" />
                  <span>or</span>
                  <span className="flex-1 h-px bg-line" />
                </div>

                <button
                  type="button"
                  onClick={onContinueWithoutAccount}
                  className="w-full h-[48px] rounded-full border border-line-strong bg-transparent text-ink text-[14px] font-medium inline-flex items-center justify-center cursor-pointer transition-colors duration-150 hover:bg-surface-sunk"
                >
                  Continue without an account
                </button>

                <div className="rounded-[16px] bg-surface-sunk p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-[13px] leading-[19px] text-ink-2">
                    <Info size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 mt-0.5 text-ink-3" />
                    <p>
                      Demo account. Email{' '}
                      <span className="font-medium text-ink">{DEMO_EMAIL}</span>, password{' '}
                      <span className="font-medium text-ink">{DEMO_PASSWORD}</span>.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pl-6">
                    <button
                      type="button"
                      disabled={phase !== 'idle'}
                      onClick={handleFillDemo}
                      className="min-h-[44px] text-[13px] font-medium text-ink underline underline-offset-4 hover:opacity-80 cursor-pointer disabled:opacity-50"
                    >
                      Fill details
                    </button>
                    <button
                      type="button"
                      disabled={phase !== 'idle'}
                      onClick={handleDemoLogin}
                      className="min-h-[44px] text-[13px] font-medium text-ink underline underline-offset-4 hover:opacity-80 cursor-pointer disabled:opacity-50"
                    >
                      Log in as demo
                    </button>
                  </div>
                </div>

                <p className="text-center text-[12px] leading-[18px] text-ink-3">
                  By continuing you agree to the{' '}
                  <a
                    href="/terms"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onNavigate('terms', { sourceEl: e.currentTarget });
                    }}
                    className="underline underline-offset-2 text-ink-2 hover:text-ink"
                  >
                    Terms
                  </a>{' '}
                  and{' '}
                  <a
                    href="/privacy"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onNavigate('privacy', { sourceEl: e.currentTarget });
                    }}
                    className="underline underline-offset-2 text-ink-2 hover:text-ink"
                  >
                    Privacy Policy
                  </a>
                  .
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
