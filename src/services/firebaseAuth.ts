import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId
  );
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

function getFirebaseAuthInstance(): Auth | null {
  if (!isFirebaseConfigured()) {
    return null;
  }
  if (!cachedApp) {
    cachedApp =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            apiKey: firebaseConfig.apiKey,
            authDomain: firebaseConfig.authDomain,
            projectId: firebaseConfig.projectId,
            appId: firebaseConfig.appId,
          });
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  return cachedAuth;
}

export function subscribeFirebaseAuth(
  callback: (user: User | null) => void
): () => void {
  const auth = getFirebaseAuthInstance();
  if (!auth) {
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function signInWithFirebaseEmail(
  email: string,
  password: string
): Promise<{ user: User; token: string }> {
  const auth = getFirebaseAuthInstance();
  if (!auth) {
    throw new Error(
      'Firebase Authentication is not configured in environment variables.'
    );
  }
  const cred = await signInWithEmailAndPassword(auth, email, password);
  const token = await cred.user.getIdToken();
  return { user: cred.user, token };
}

export async function signUpWithFirebaseEmail(
  email: string,
  password: string
): Promise<{ user: User; token: string }> {
  const auth = getFirebaseAuthInstance();
  if (!auth) {
    throw new Error(
      'Firebase Authentication is not configured in environment variables.'
    );
  }
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const token = await cred.user.getIdToken();
  return { user: cred.user, token };
}

export async function signInWithFirebaseGoogle(): Promise<{
  user: User;
  token: string;
}> {
  const auth = getFirebaseAuthInstance();
  if (!auth) {
    throw new Error(
      'Firebase Authentication is not configured in environment variables.'
    );
  }
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  const token = await cred.user.getIdToken();
  return { user: cred.user, token };
}

export async function refreshFirebaseToken(): Promise<string | null> {
  const auth = getFirebaseAuthInstance();
  if (!auth?.currentUser) return null;
  return auth.currentUser.getIdToken();
}

export async function signOutFirebase(): Promise<void> {
  const auth = getFirebaseAuthInstance();
  if (auth) {
    await signOut(auth);
  }
}
