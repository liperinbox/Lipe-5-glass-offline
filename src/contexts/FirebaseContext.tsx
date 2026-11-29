import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  PhoneAuthProvider,
  RecaptchaVerifier,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePhoneNumber,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { ensureUserAccountDoc } from '../utils/firestoreLedger';
import { resolveUserRole, type UserRole } from '../utils/adminAuth';

export interface VerificationActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  needsReauth?: boolean;
  reauthProvider?: 'password' | 'google';
}

export interface SendPhoneCodeResult extends VerificationActionResult {
  verificationId?: string;
  normalizedPhone?: string;
}

export interface EmailConfirmCheckResult {
  confirmed: boolean;
  currentEmail: string | null;
  error?: string;
}

export interface PhoneConfirmResult extends VerificationActionResult {
  phoneNumber?: string | null;
}

interface FirebaseContextValue {
  user: User | null;
  currentEmail: string | null;
  currentPhoneNumber: string | null;
  emailVerified: boolean;
  role: UserRole;
  isAdmin: boolean;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  authNotice: string | null;
  clearAuthMessages: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  sendEmailChangeVerification: (
    newEmail: string,
    currentPassword?: string
  ) => Promise<VerificationActionResult>;
  checkEmailChangeConfirmed: (expectedEmail: string) => Promise<EmailConfirmCheckResult>;
  sendPhoneVerificationCode: (
    rawPhone: string,
    recaptchaContainerId: string
  ) => Promise<SendPhoneCodeResult>;
  confirmPhoneVerificationCode: (
    verificationId: string,
    smsCode: string,
    currentPassword?: string
  ) => Promise<PhoneConfirmResult>;
  clearPhoneRecaptcha: () => void;
  deleteUserAccount: (
    beforeAuthDelete: () => Promise<void>,
    currentPassword?: string
  ) => Promise<VerificationActionResult>;
  signOutUser: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function normalizePhoneToE164(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (/^09\d{9}$/.test(cleaned)) {
    return `+63${cleaned.slice(1)}`;
  }
  if (/^639\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export function isValidE164Phone(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(phone);
}

function getAuthErrorCode(err: unknown): string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  return (err as { code?: string }).code;
}

function formatAuthError(err: unknown): string | null {
  if (!err || typeof err !== 'object') {
    return 'Authentication failed. Please try again.';
  }
  const code = getAuthErrorCode(err);
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return null;
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Firebase Auth. Check your connection and retry.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This email address is already in use by another account.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid email or password.';
  }
  if (code === 'auth/invalid-phone-number') {
    return 'Enter a valid phone number with country code (e.g. +639171234567).';
  }
  if (code === 'auth/invalid-verification-code') {
    return 'Incorrect SMS verification code. Please check the code and try again.';
  }
  if (code === 'auth/code-expired' || code === 'auth/session-expired') {
    return 'The SMS verification code has expired. Please request a new code.';
  }
  if (code === 'auth/credential-already-in-use' || code === 'auth/phone-number-already-exists') {
    return 'This phone number is already linked to another account.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/billing-not-enabled') {
    return 'SMS verification requires Firebase Phone Auth billing or test phone numbers to be configured in Firebase Console.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'This verification sign-in provider is not enabled in Firebase Console yet. Enable it under Authentication > Sign-in method.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

async function attemptReauthentication(
  current: User,
  currentPassword?: string
): Promise<{
  ok: boolean;
  needsReauth?: boolean;
  reauthProvider?: 'password' | 'google';
  error?: string;
}> {
  const usesPassword = current.providerData.some((p) => p.providerId === 'password');
  const usesGoogle = current.providerData.some((p) => p.providerId === 'google.com');

  if (usesPassword && current.email) {
    if (!currentPassword) {
      return {
        ok: false,
        needsReauth: true,
        reauthProvider: 'password',
        error: 'For security, please enter your current password to confirm this change.',
      };
    }
    try {
      const cred = EmailAuthProvider.credential(current.email, currentPassword);
      await reauthenticateWithCredential(current, cred);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        needsReauth: true,
        reauthProvider: 'password',
        error: formatAuthError(err) ?? 'Incorrect password. Please try again.',
      };
    }
  }

  if (usesGoogle) {
    try {
      await reauthenticateWithPopup(current, googleProvider);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        needsReauth: true,
        reauthProvider: 'google',
        error:
          formatAuthError(err) ??
          'Google confirmation was cancelled. Please re-authenticate to continue.',
      };
    }
  }

  return {
    ok: false,
    error: 'Please sign out and sign back in before updating your email or phone number.',
  };
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [currentEmail, setCurrentEmail] = useState<string | null>(null);
  const [currentPhoneNumber, setCurrentPhoneNumber] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [role, setRole] = useState<UserRole>('user');
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  const applySessionRole = (nextUser: User | null): { role: UserRole; isAdmin: boolean } => {
    if (!nextUser) {
      setRole('user');
      setIsAdmin(false);
      return { role: 'user', isAdmin: false };
    }
    const resolved = resolveUserRole(nextUser.email, Boolean(nextUser.emailVerified));
    setRole(resolved.role);
    setIsAdmin(resolved.isAdmin);
    return resolved;
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setCurrentEmail(nextUser?.email ?? null);
      setCurrentPhoneNumber(nextUser?.phoneNumber ?? null);
      setEmailVerified(Boolean(nextUser?.emailVerified));
      applySessionRole(nextUser);
      setAuthReady(true);

      if (nextUser && nextUser.emailVerified) {
        void ensureUserAccountDoc(nextUser)
          .then((synced) => {
            if (auth.currentUser?.uid === nextUser.uid) {
              setRole(synced.role);
              setIsAdmin(synced.isAdmin);
            }
          })
          .catch(() => {
            // Active ledger workspace handles connection/error reporting if needed
          });
      }
    });
    return () => {
      unsubscribe();
      if (recaptchaRef.current) {
        try {
          recaptchaRef.current.clear();
        } catch {
          // Ignore cleanup errors
        }
        recaptchaRef.current = null;
      }
    };
  }, []);

  const clearAuthMessages = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const clearPhoneRecaptcha = () => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      recaptchaRef.current = null;
    }
  };

  const signInWithGoogle = async () => {
    clearAuthMessages();
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = formatAuthError(err);
      if (msg) setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    clearAuthMessages();
    setAuthBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await cred.user.reload();
      setCurrentEmail(cred.user.email ?? null);
      setCurrentPhoneNumber(cred.user.phoneNumber ?? null);
      if (!cred.user.emailVerified) {
        setEmailVerified(false);
        setRole('user');
        setIsAdmin(false);
        setAuthNotice('Please verify your email address before continuing.');
      } else {
        await cred.user.getIdToken(true);
        setEmailVerified(true);
        applySessionRole(cred.user);
        try {
          const synced = await ensureUserAccountDoc(cred.user);
          setRole(synced.role);
          setIsAdmin(synced.isAdmin);
        } catch {
          // Session role stays synced; workspace will retry doc ensure
        }
      }
    } catch (err) {
      const msg = formatAuthError(err);
      if (msg) setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const signUpWithEmail = async (email: string, password: string) => {
    clearAuthMessages();
    setAuthBusy(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await sendEmailVerification(cred.user);
      setEmailVerified(false);
      setRole('user');
      setIsAdmin(false);
      setAuthNotice(
        `Verification email sent to ${cred.user.email ?? email.trim()}. Check your inbox to confirm your account.`
      );
    } catch (err) {
      const msg = formatAuthError(err);
      if (msg) setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const resendVerificationEmail = async () => {
    const current = auth.currentUser;
    if (!current) return;
    clearAuthMessages();
    setAuthBusy(true);
    try {
      await sendEmailVerification(current);
      setAuthNotice(`Verification email resent to ${current.email ?? 'your email'}.`);
    } catch (err) {
      const msg = formatAuthError(err);
      if (msg) setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const refreshVerificationStatus = async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    clearAuthMessages();
    setAuthBusy(true);
    try {
      await current.reload();
      setCurrentEmail(current.email ?? null);
      setCurrentPhoneNumber(current.phoneNumber ?? null);
      if (current.emailVerified) {
        await current.getIdToken(true);
        setEmailVerified(true);
        applySessionRole(current);
        try {
          const synced = await ensureUserAccountDoc(current);
          setRole(synced.role);
          setIsAdmin(synced.isAdmin);
        } catch {
          // Workspace mount will retry doc ensure
        }
        return true;
      }
      setEmailVerified(false);
      setRole('user');
      setIsAdmin(false);
      setAuthError('Email is not verified yet. Please click the link in your inbox first.');
      return false;
    } catch (err) {
      const msg = formatAuthError(err);
      if (msg) setAuthError(msg);
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const sendEmailChangeVerification = async (
    newEmail: string,
    currentPassword?: string
  ): Promise<VerificationActionResult> => {
    const current = auth.currentUser;
    if (!current) {
      return { ok: false, error: 'You must be signed in to update your email.' };
    }
    const trimmed = newEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if ((current.email ?? '').trim().toLowerCase() === trimmed.toLowerCase()) {
      return { ok: true, message: 'Email is already verified and up to date.' };
    }

    try {
      await verifyBeforeUpdateEmail(current, trimmed);
      return {
        ok: true,
        message: `Verification link sent to ${trimmed}. Open your inbox and click the link, then click "Confirm Verified" below.`,
      };
    } catch (err) {
      if (getAuthErrorCode(err) === 'auth/requires-recent-login') {
        const reauthRes = await attemptReauthentication(current, currentPassword);
        if (!reauthRes.ok) {
          return reauthRes;
        }
        try {
          await verifyBeforeUpdateEmail(current, trimmed);
          return {
            ok: true,
            message: `Verification link sent to ${trimmed}. Open your inbox and click the link, then click "Confirm Verified" below.`,
          };
        } catch (retryErr) {
          return {
            ok: false,
            error: formatAuthError(retryErr) ?? 'Failed to send verification link.',
          };
        }
      }
      return {
        ok: false,
        error: formatAuthError(err) ?? 'Failed to send verification link.',
      };
    }
  };

  const checkEmailChangeConfirmed = async (
    expectedEmail: string
  ): Promise<EmailConfirmCheckResult> => {
    const current = auth.currentUser;
    if (!current) {
      return { confirmed: false, currentEmail: null, error: 'Not signed in.' };
    }
    try {
      await current.reload();
      await current.getIdToken(true);
      const refreshedEmail = current.email ?? null;
      setCurrentEmail(refreshedEmail);
      setEmailVerified(Boolean(current.emailVerified));

      const target = expectedEmail.trim().toLowerCase();
      if (refreshedEmail && refreshedEmail.toLowerCase() === target && current.emailVerified) {
        const synced = await ensureUserAccountDoc(current);
        setRole(synced.role);
        setIsAdmin(synced.isAdmin);
        return { confirmed: true, currentEmail: refreshedEmail };
      }

      return {
        confirmed: false,
        currentEmail: refreshedEmail,
        error: `Not confirmed yet. Please click the verification link sent to ${expectedEmail.trim()} and try again.`,
      };
    } catch (err) {
      return {
        confirmed: false,
        currentEmail: current.email ?? null,
        error: formatAuthError(err) ?? 'Could not check email verification status.',
      };
    }
  };

  const sendPhoneVerificationCode = async (
    rawPhone: string,
    recaptchaContainerId: string
  ): Promise<SendPhoneCodeResult> => {
    const current = auth.currentUser;
    if (!current) {
      return { ok: false, error: 'You must be signed in to update your phone number.' };
    }
    const normalized = normalizePhoneToE164(rawPhone);
    if (!isValidE164Phone(normalized)) {
      return {
        ok: false,
        error: 'Enter a valid phone number with country code (e.g. +639171234567 or 09171234567).',
      };
    }
    if ((current.phoneNumber ?? '') === normalized) {
      return {
        ok: true,
        normalizedPhone: normalized,
        message: 'Phone number is already verified and up to date.',
      };
    }

    try {
      clearPhoneRecaptcha();
      const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
        size: 'invisible',
      });
      recaptchaRef.current = verifier;
      const phoneProvider = new PhoneAuthProvider(auth);
      const verificationId = await phoneProvider.verifyPhoneNumber(normalized, verifier);
      return {
        ok: true,
        verificationId,
        normalizedPhone: normalized,
        message: `SMS verification code sent to ${normalized}. Enter the 6-digit code below to confirm.`,
      };
    } catch (err) {
      clearPhoneRecaptcha();
      return {
        ok: false,
        error: formatAuthError(err) ?? 'Could not send SMS verification code.',
      };
    }
  };

  const confirmPhoneVerificationCode = async (
    verificationId: string,
    smsCode: string,
    currentPassword?: string
  ): Promise<PhoneConfirmResult> => {
    const current = auth.currentUser;
    if (!current) {
      return { ok: false, error: 'You must be signed in to verify your phone number.' };
    }
    const trimmedCode = smsCode.trim();
    if (!/^\d{6}$/.test(trimmedCode)) {
      return { ok: false, error: 'Please enter the 6-digit SMS verification code.' };
    }

    const applyUpdate = async () => {
      const cred = PhoneAuthProvider.credential(verificationId, trimmedCode);
      await updatePhoneNumber(current, cred);
      await current.reload();
      await current.getIdToken(true);
      const verifiedPhone = current.phoneNumber ?? null;
      setCurrentPhoneNumber(verifiedPhone);
      await ensureUserAccountDoc(current);
      clearPhoneRecaptcha();
      return verifiedPhone;
    };

    try {
      const verifiedPhone = await applyUpdate();
      return {
        ok: true,
        phoneNumber: verifiedPhone,
        message: `Phone number ${verifiedPhone ?? ''} verified and saved.`,
      };
    } catch (err) {
      if (getAuthErrorCode(err) === 'auth/requires-recent-login') {
        const reauthRes = await attemptReauthentication(current, currentPassword);
        if (!reauthRes.ok) {
          return reauthRes;
        }
        try {
          const verifiedPhone = await applyUpdate();
          return {
            ok: true,
            phoneNumber: verifiedPhone,
            message: `Phone number ${verifiedPhone ?? ''} verified and saved.`,
          };
        } catch (retryErr) {
          return {
            ok: false,
            error: formatAuthError(retryErr) ?? 'Failed to verify SMS code.',
          };
        }
      }
      return {
        ok: false,
        error: formatAuthError(err) ?? 'Failed to verify SMS code.',
      };
    }
  };

  const deleteUserAccount = async (
    beforeAuthDelete: () => Promise<void>,
    currentPassword?: string
  ): Promise<VerificationActionResult> => {
    const current = auth.currentUser;
    if (!current) {
      return { ok: false, error: 'You must be signed in to delete your account.' };
    }

    clearAuthMessages();

    // Ensure session is fresh enough for deleteUser() BEFORE wiping Firestore data
    const lastSignInMs = current.metadata.lastSignInTime
      ? Date.parse(current.metadata.lastSignInTime)
      : 0;
    const needsFreshLogin =
      !Number.isFinite(lastSignInMs) || Date.now() - lastSignInMs > 4 * 60 * 1000;

    if (needsFreshLogin || currentPassword) {
      const reauthRes = await attemptReauthentication(current, currentPassword);
      if (!reauthRes.ok) {
        return reauthRes;
      }
    }

    try {
      await beforeAuthDelete();
      await deleteUser(current);
      clearPhoneRecaptcha();
      setUser(null);
      setCurrentEmail(null);
      setCurrentPhoneNumber(null);
      setEmailVerified(false);
      setRole('user');
      setIsAdmin(false);
      return { ok: true };
    } catch (err) {
      if (getAuthErrorCode(err) === 'auth/requires-recent-login') {
        const reauthRes = await attemptReauthentication(current, currentPassword);
        if (!reauthRes.ok) {
          return reauthRes;
        }
        try {
          await deleteUser(current);
          clearPhoneRecaptcha();
          setUser(null);
          setCurrentEmail(null);
          setCurrentPhoneNumber(null);
          setEmailVerified(false);
          setRole('user');
          setIsAdmin(false);
          return { ok: true };
        } catch (retryErr) {
          return {
            ok: false,
            error: formatAuthError(retryErr) ?? 'Failed to delete Firebase account.',
          };
        }
      }

      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : formatAuthError(err) ?? 'Failed to delete account. Please try again.',
      };
    }
  };

  const signOutUser = async () => {
    clearAuthMessages();
    setAuthBusy(true);
    try {
      await signOut(auth);
      setCurrentEmail(null);
      setCurrentPhoneNumber(null);
      setEmailVerified(false);
      setRole('user');
      setIsAdmin(false);
    } catch (err) {
      const msg = formatAuthError(err);
      if (msg) setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <FirebaseContext.Provider
      value={{
        user,
        currentEmail,
        currentPhoneNumber,
        emailVerified,
        role,
        isAdmin,
        authReady,
        authBusy,
        authError,
        authNotice,
        clearAuthMessages,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resendVerificationEmail,
        refreshVerificationStatus,
        sendEmailChangeVerification,
        checkEmailChangeConfirmed,
        sendPhoneVerificationCode,
        confirmPhoneVerificationCode,
        clearPhoneRecaptcha,
        deleteUserAccount,
        signOutUser,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebaseAuth(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseProvider');
  }
  return ctx;
}
