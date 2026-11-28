import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, GoogleAuthProvider } from 'firebase/auth';

const env = (typeof import.meta !== 'undefined' && import.meta.env)
  ? import.meta.env
  : (typeof process !== 'undefined' && process.env ? process.env : {});

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID
};

// Validate required Firebase configuration environment variables
const requiredKeys = ['apiKey', 'authDomain', 'projectId', 'appId'];
const missingKeys = requiredKeys.filter((key) => !firebaseConfig[key]);

if (missingKeys.length > 0) {
  const missingEnvVars = missingKeys
    .map((k) => `VITE_FIREBASE_${k.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()}`)
    .join(', ');
  console.error(
    `[Firebase] Missing required Firebase configuration environment variables: ${missingEnvVars}. ` +
    `Please configure them in your frontend/.env file.`
  );
}

// Initialize Firebase App instance using singleton pattern
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firebase Authentication instance
const auth = getAuth(app);

// Connect to Firebase Auth Emulator strictly in E2E mode
if (env.MODE === 'e2e' && env.VITE_USE_FIREBASE_EMULATOR === 'true') {
  if (!auth.emulatorConfig) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
}

// Initialize Google OAuth Provider
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

export { app, auth, googleProvider };
export default app;
