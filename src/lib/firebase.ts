import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup as firebaseSignInWithPopup,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import type { Auth, AuthProvider, User, UserCredential } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

interface TauriGlobalsCarrier {
  __TAURI_IPC__?: unknown;
  __TAURI__?: unknown;
}

export interface FirebaseAuthLikeError extends Error {
  code?: string;
  isTauriDesktop?: boolean;
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

// Initialize Firebase
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
export const auth: Auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/youtube.readonly');
googleProvider.addScope('https://www.googleapis.com/auth/youtube.force-ssl');

// Enhanced signInWithPopup that handles Tauri desktop & iframe sandboxes cleanly
export const signInWithPopup = async (
  authInstance: Auth,
  providerInstance: AuthProvider
): Promise<UserCredential> => {
  const carrier = typeof window !== 'undefined' ? (window as unknown as TauriGlobalsCarrier) : null;
  const isTauri =
    typeof window !== 'undefined' &&
    Boolean(
      carrier?.__TAURI_IPC__ ||
        carrier?.__TAURI__ ||
        window.location.protocol === 'tauri:' ||
        window.location.origin.includes('tauri.localhost') ||
        window.location.origin.includes('tauri://')
    );

  if (isTauri) {
    const tauriErr: FirebaseAuthLikeError = new Error(
      'Tauri desktop environment detected. Use system browser authorization with http://localhost:3000.'
    );
    tauriErr.code = 'auth/cancelled-popup-request';
    tauriErr.isTauriDesktop = true;
    throw tauriErr;
  }

  try {
    return await firebaseSignInWithPopup(authInstance, providerInstance);
  } catch (error: unknown) {
    if (getErrorCode(error) === 'auth/cancelled-popup-request') {
      console.warn('[Auth Diagnostics] Popup request cancelled due to sandbox constraints or popup blocker.');
    }
    throw error;
  }
};

export { signOut, onAuthStateChanged, GoogleAuthProvider };
export type { User };
