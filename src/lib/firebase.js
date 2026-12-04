import { initializeApp, getApps, getApp } from 'firebase/app';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || '',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
};

const ROOM_ID = (process.env.NEXT_PUBLIC_DARSHAN_ROOM_ID || '').trim();

export function isCloudSyncEnabled() {
  return Boolean(
    typeof window !== 'undefined' &&
      firebaseConfig.apiKey &&
      firebaseConfig.databaseURL &&
      firebaseConfig.projectId &&
      ROOM_ID
  );
}

export function getRealtimeDb() {
  if (!isCloudSyncEnabled()) return null;
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return getDatabase(app);
}

export function getRoomPath(subPath = '') {
  const base = `rooms/${ROOM_ID}`;
  return subPath ? `${base}/${subPath}` : base;
}