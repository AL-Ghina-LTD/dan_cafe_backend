import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

const globalForFirebase = globalThis as typeof globalThis & {
  firebaseAdmin?: App;
};

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set in environment`);
  }
  return value;
}

function loadServiceAccountFromEnv(): ServiceAccount {
  const privateKey = requireEnv('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n');

  return {
    projectId: requireEnv('FIREBASE_PROJECT_ID'),
    clientEmail: requireEnv('FIREBASE_CLIENT_EMAIL'),
    privateKey,
  };
}

function loadFirebaseApp(): App {
  if (globalForFirebase.firebaseAdmin) {
    return globalForFirebase.firebaseAdmin;
  }

  const existing = getApps()[0];
  if (existing) {
    globalForFirebase.firebaseAdmin = existing;
    return existing;
  }

  const serviceAccount = loadServiceAccountFromEnv();

  const app = initializeApp({
    credential: cert(serviceAccount),
    projectId: serviceAccount.projectId,
  });

  if (process.env.NODE_ENV !== 'production') {
    globalForFirebase.firebaseAdmin = app;
  }

  return app;
}

export const firebaseApp = loadFirebaseApp();
export const firebaseMessaging = () => getMessaging(firebaseApp);
