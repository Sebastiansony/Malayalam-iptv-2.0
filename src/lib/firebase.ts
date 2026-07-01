import { initializeApp } from 'firebase/app';
import { getDatabase, ref, get, set, onValue } from 'firebase/database';
import { Playlist, UserAccount, GlobalSettings } from '../types';

// Use configuration provided in user's original HTML code to connect seamlessly
const firebaseConfig = {
  apiKey: "AIzaSyC8I8TlGGgecr5kRDGY03zCfdLV4qpSJjM",
  authDomain: "webapp-database-aa250.firebaseapp.com",
  databaseURL: "https://webapp-database-aa250-default-rtdb.firebaseio.com",
  projectId: "webapp-database-aa250",
  storageBucket: "webapp-database-aa250.firebasestorage.app",
  messagingSenderId: "94114379230",
  appId: "1:94114379230:web:065dd591d51e413578994f",
  measurementId: "G-CW5MRETQ6B"
};

let app;
let db: any = null;
let isConnected = false;

try {
  app = initializeApp(firebaseConfig);
  db = getDatabase(app);
  isConnected = true;
  console.log("✅ Firebase connected successfully using configuration keys.");
} catch (error) {
  console.warn("⚠️ Firebase initialization failed, running with local mode fallback:", error);
}

export { db, isConnected };

// Helper to read database once
export async function fbRead<T = any>(path: string): Promise<T | null> {
  if (!db) return null;
  try {
    const s = await get(ref(db, path));
    return s.exists() ? s.val() as T : null;
  } catch (e) {
    console.error(`fbRead Error at [${path}]:`, e);
    return null;
  }
}

// Helper to write database
export async function fbWrite<T = any>(path: string, value: T): Promise<boolean> {
  if (!db) return false;
  try {
    const cleanedValue = value !== undefined && value !== null
      ? JSON.parse(JSON.stringify(value))
      : value;
    await set(ref(db, path), cleanedValue);
    return true;
  } catch (e: any) {
    console.error(`fbWrite Error at [${path}]:`, e);
    return false;
  }
}

// Helper to listen for real-time changes
export function fbListen<T = any>(path: string, callback: (data: T | null) => void): (() => void) {
  if (!db) {
    callback(null);
    return () => {};
  }
  const dbRef = ref(db, path);
  const unsubscribe = onValue(dbRef, (s) => {
    callback(s.exists() ? s.val() as T : null);
  }, (err) => {
    console.error(`fbListen Error at [${path}]:`, err);
  });
  return unsubscribe;
}
