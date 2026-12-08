import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase.ts';
import type {
  CategoryName,
  CleanupResourceInput,
  CleanupResultItem,
  DemoProduct,
  ImportItemResult,
  ImportJobProgress,
  ShopifyStoreConnection,
} from '../shared/types.ts';

export interface StoredImportJob {
  id: string;
  ownerId: string;
  shopDomain: string;
  jobType: 'single' | 'bulk' | 'template' | 'collection';
  templateId?: string;
  templateName?: string;
  totalCount: number;
  successCount: number;
  failedCount: number;
  status: 'running' | 'completed' | 'completed_with_errors' | 'failed';
  createdAtMs: number;
}

export interface StoredImportedResource {
  id: string;
  ownerId: string;
  shopDomain: string;
  resourceType: 'product' | 'collection';
  demoKey: string;
  shopifyResourceId: string;
  title: string;
  category?: string;
  templateName?: string;
  /** The import run (job id) that created it; missing for items from before batches were recorded. */
  batchId?: string;
  status: 'imported' | 'failed' | 'removed';
  errorMessage?: string;
  createdAtMs: number;
}

export interface ShopifyServerConfig {
  oauthConfigured: boolean;
  apiVersion: string;
  scopes: string;
  callbackUrl: string;
  webhookUrl: string;
  defaultMediaBaseUrl: string;
}

interface AppContextValue {
  /** Running inside the Shopify admin (store connected automatically, no Google sign-in). */
  isEmbedded: boolean;
  user: User | null;
  authReady: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;

  shopifyStore: ShopifyStoreConnection | null;
  shopifyConfig: ShopifyServerConfig | null;
  shopifyLoading: boolean;
  connectModalOpen: boolean;
  setConnectModalOpen: (open: boolean) => void;
  connectWithOAuth: (shopDomain: string) => Promise<void>;
  connectWithToken: (shopDomain: string, accessToken: string) => Promise<void>;
  disconnectStore: () => Promise<void>;
  /** fetch() with the SeedShop session attached (for routes not wrapped here). */
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;

  mediaBaseUrl: string;
  setMediaBaseUrl: (url: string) => void;

  importJobs: StoredImportJob[];
  importedResources: StoredImportedResource[];
  /** Catalog ids of products that SeedShop has imported and that are still in the store. */
  importedProductIds: Set<string>;
  /** Re-reads SeedShop's items from the store (skipped if it ran in the last few seconds). */
  refreshImportedResources: () => void;
  customProducts: DemoProduct[];
  addCustomProduct: (input: {
    title: string;
    description: string;
    price: number;
    category: CategoryName;
    productType: string;
    vendor: string;
    sku: string;
    tags: string[];
    status: 'ACTIVE' | 'DRAFT';
  }) => Promise<void>;

  activeJob: ImportJobProgress | null;
  dismissActiveJob: () => void;
  startProductImport: (productIds: string[], customToInclude?: DemoProduct[]) => Promise<void>;
  startTemplateImport: (templateId: string) => Promise<void>;
  startCollectionImport: (collectionId: string) => Promise<void>;
  cleanupResources: (resources: Array<{ id: string; resourceType: 'product' | 'collection'; shopifyResourceId: string; title: string }>) => Promise<CleanupResultItem[]>;
}

const AppContext = createContext<AppContextValue | null>(null);

// Batch sizes for the browser-driven import (the server caps them at 5 and 10).
const PRODUCTS_PER_BATCH = 4;
const COLLECTIONS_PER_BATCH = 10;
const CLEANUP_PER_BATCH = 20;

/** What /api/shopify/import/plan returns: everything to import, in order. */
interface ImportPlan {
  jobType: ImportJobProgress['jobType'];
  templateId?: string;
  templateName?: string;
  templateTag?: string;
  collections: Array<{ id: string; title: string; slug: string; category: string }>;
  products: Array<{ id: string; title: string; category: string; collectionSlugs: string[] }>;
  customProducts: DemoProduct[];
  totalCount: number;
}

function tsToMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

/** Numeric Shopify id, so a GID and a plain id for the same item compare equal. */
function resourceKey(idOrGid: string): string {
  return idOrGid.split('/').pop() || idOrGid;
}

/** Recorded resource ids are `res_<jobId>_<index>`, so the job that created one is in its id. */
function batchIdFromRecordId(id: string): string | undefined {
  return /^res_(.+)_\d+$/.exec(id)?.[1];
}

// Shopify's product search can take a little while to include brand-new items, so a
// just-imported item missing from the store list is not yet treated as deleted.
const STORE_SEARCH_GRACE_MS = 2 * 60 * 1000;

/**
 * Combines the recorded history with what is actually in the store. The store decides
 * whether an item still exists: recorded items that were deleted outside SeedShop (for
 * example in Shopify admin) show as removed, and items this tab or account never saw,
 * such as imports from before a reload, are added. Recorded rows keep failures.
 */
function mergeWithStoreResources(
  recorded: StoredImportedResource[],
  store: StoredImportedResource[] | null,
  storeLoadedAtMs: number
): StoredImportedResource[] {
  const withBatch = recorded.map((r) =>
    r.batchId ? r : { ...r, batchId: batchIdFromRecordId(r.id) }
  );
  if (!store) return withBatch;
  const storeByKey = new Map(store.map((r) => [resourceKey(r.shopifyResourceId), r]));
  const reconciled = withBatch.map((r) => {
    const inStore = storeByKey.get(resourceKey(r.shopifyResourceId));
    if (
      r.status === 'imported' &&
      !inStore &&
      storeLoadedAtMs - r.createdAtMs > STORE_SEARCH_GRACE_MS
    ) {
      return { ...r, status: 'removed' as const };
    }
    return inStore?.batchId && !r.batchId ? { ...r, batchId: inStore.batchId } : r;
  });
  const recordedKeys = new Set(recorded.map((r) => resourceKey(r.shopifyResourceId)));
  const extra = store.filter((r) => !recordedKeys.has(resourceKey(r.shopifyResourceId)));
  return [...reconciled, ...extra].sort((a, b) => b.createdAtMs - a.createdAtMs);
}

// Re-check the store when the merchant comes back to the app, at most this often.
const STORE_REFRESH_MIN_INTERVAL_MS = 15 * 1000;

/**
 * True when SeedShop runs inside the Shopify admin. There the store that opened the app
 * is connected automatically, so store switching, token entry and the separate Google
 * account are standalone-website features only.
 */
const IS_EMBEDDED =
  typeof window !== 'undefined' &&
  (window.self !== window.top || new URLSearchParams(window.location.search).has('host'));

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [shopifyStore, setShopifyStore] = useState<ShopifyStoreConnection | null>(null);
  const [shopifySessionToken, setShopifySessionToken] = useState<string | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  sessionTokenRef.current = shopifySessionToken;
  const [shopifyConfig, setShopifyConfig] = useState<ShopifyServerConfig | null>(null);
  const [shopifyLoading, setShopifyLoading] = useState(true);
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  const [mediaBaseUrl, setMediaBaseUrl] = useState('');

  const [firestoreJobs, setFirestoreJobs] = useState<StoredImportJob[]>([]);
  const [firestoreResources, setFirestoreResources] = useState<StoredImportedResource[]>([]);
  const [localJobs, setLocalJobs] = useState<StoredImportJob[]>([]);
  const [localResources, setLocalResources] = useState<StoredImportedResource[]>([]);
  // SeedShop items read back from the connected store (null until loaded).
  const [storeResources, setStoreResources] = useState<StoredImportedResource[] | null>(null);
  const [storeLoadedAtMs, setStoreLoadedAtMs] = useState(0);
  const storeRefreshStartedRef = useRef(0);
  const [customProducts, setCustomProducts] = useState<DemoProduct[]>([]);

  const [activeJob, setActiveJob] = useState<ImportJobProgress | null>(null);
  const importRunningRef = useRef(false);
  const recordedJobsRef = useRef<Set<string>>(new Set());

  const apiFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || {});
      // Read the ref, not the state: long imports keep calling an apiFetch captured
      // before the server renewed the session.
      const sessionToken = sessionTokenRef.current;
      if (sessionToken) {
        headers.set('Authorization', `Bearer ${sessionToken}`);
      }
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, {
        ...init,
        headers,
        credentials: 'include',
      });
      // The server renews expiring Shopify access tokens and returns the new session here.
      const renewed = res.headers.get('X-SeedShop-Session');
      if (renewed && sessionTokenRef.current) {
        sessionTokenRef.current = renewed;
        setShopifySessionToken(renewed);
      }
      return res;
    },
    []
  );

  // Persist connected Shopify store metadata to Firestore (never access token)
  const syncStoreMetadataToFirestore = useCallback(
    async (firebaseUser: User, store: ShopifyStoreConnection) => {
      if (!firebaseUser.emailVerified) return;
      const safeId = `store_${store.shopDomain.replace(/[^a-zA-Z0-9]/g, '_')}`.slice(0, 128);
      const ref = doc(db, 'stores', safeId);
      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            id: safeId,
            ownerId: firebaseUser.uid,
            shopDomain: store.shopDomain.slice(0, 128),
            shopName: store.shopName.slice(0, 120),
            scopes: (store.scopes || '').slice(0, 512),
            connectionMethod: store.connectionMethod,
            status: 'connected',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            shopName: store.shopName.slice(0, 120),
            scopes: (store.scopes || '').slice(0, 512),
            connectionMethod: store.connectionMethod,
            status: 'connected',
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `stores/${safeId}`);
      }
    },
    []
  );

  // Firebase Auth listener. Inside the Shopify admin there is no separate account:
  // history stays in this browser and in the store itself.
  useEffect(() => {
    if (IS_EMBEDDED) {
      setAuthReady(true);
      return;
    }
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (currentUser && currentUser.emailVerified) {
        const profileRef = doc(db, 'userProfiles', currentUser.uid);
        try {
          const snap = await getDoc(profileRef);
          if (!snap.exists()) {
            await setDoc(profileRef, {
              uid: currentUser.uid,
              email: currentUser.email || '',
              displayName: (currentUser.displayName || 'Merchant').slice(0, 120),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(profileRef, {
              email: currentUser.email || '',
              displayName: (currentUser.displayName || 'Merchant').slice(0, 120),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.error('Profile sync skipped:', err);
        }
      }
    });
    return () => unsub();
  }, []);

  // Firestore real-time listeners when authenticated
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setFirestoreJobs([]);
      setFirestoreResources([]);
      setCustomProducts([]);
      return;
    }

    const jobsQ = query(collection(db, 'importJobs'), where('ownerId', '==', user.uid));
    const unsubJobs = onSnapshot(
      jobsQ,
      (snap) => {
        const items: StoredImportJob[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            shopDomain: String(data.shopDomain),
            jobType: data.jobType as StoredImportJob['jobType'],
            templateId: data.templateId ? String(data.templateId) : undefined,
            templateName: data.templateName ? String(data.templateName) : undefined,
            totalCount: Number(data.totalCount || 0),
            successCount: Number(data.successCount || 0),
            failedCount: Number(data.failedCount || 0),
            status: data.status as StoredImportJob['status'],
            createdAtMs: tsToMs(data.createdAt),
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setFirestoreJobs(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'importJobs')
    );

    const resQ = query(collection(db, 'importedResources'), where('ownerId', '==', user.uid));
    const unsubRes = onSnapshot(
      resQ,
      (snap) => {
        const items: StoredImportedResource[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            shopDomain: String(data.shopDomain),
            resourceType: data.resourceType as 'product' | 'collection',
            demoKey: String(data.demoKey),
            shopifyResourceId: String(data.shopifyResourceId),
            title: String(data.title),
            category: data.category ? String(data.category) : undefined,
            templateName: data.templateName ? String(data.templateName) : undefined,
            status: data.status as 'imported' | 'failed' | 'removed',
            errorMessage: data.errorMessage ? String(data.errorMessage) : undefined,
            createdAtMs: tsToMs(data.createdAt),
          };
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setFirestoreResources(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'importedResources')
    );

    const customQ = query(
      collection(db, 'customCatalogProducts'),
      where('ownerId', '==', user.uid)
    );
    const unsubCustom = onSnapshot(
      customQ,
      (snap) => {
        const items: DemoProduct[] = snap.docs.map((d) => {
          const data = d.data();
          const price = Number(data.price || 0);
          const sku = String(data.sku || 'CUSTOM-001');
          const img = String(
            data.imageUrl || '/media/images/demo_fashion_apparel_1795857725011.jpg'
          );
          return {
            id: d.id,
            handle: String(data.title || 'custom')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-'),
            title: String(data.title),
            description: String(data.description),
            price,
            category: data.category as CategoryName,
            productType: String(data.productType),
            vendor: String(data.vendor),
            sku,
            options: [{ name: 'Title', values: ['Default Title'] }],
            variants: [
              {
                id: `${d.id}-v1`,
                title: 'Default Title',
                sku,
                price: price.toFixed(2),
                optionValues: { Title: 'Default Title' },
                inventoryQuantity: 25,
              },
            ],
            imagePaths: [img],
            tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
            status: (data.status as 'ACTIVE' | 'DRAFT') || 'ACTIVE',
            collectionSlugs: [],
            isCustom: true,
          };
        });
        setCustomProducts(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'customCatalogProducts')
    );

    return () => {
      unsubJobs();
      unsubRes();
      unsubCustom();
    };
  }, [authReady, user]);

  // Initial load of Shopify config & existing session
  useEffect(() => {
    let active = true;

    // Inside the Shopify admin: the store that opened the app is connected automatically
    // (App Bridge session token -> server token exchange). Returns true on success.
    const connectEmbeddedStore = async (): Promise<boolean> => {
      if (!window.shopify?.idToken) return false;
      try {
        const idToken = await window.shopify.idToken();
        const res = await fetch('/api/shopify/embedded/session', {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = (await res.json()) as {
          sessionToken?: string;
          store?: ShopifyStoreConnection;
          error?: string;
        };
        if (!res.ok || !data.sessionToken || !data.store) {
          console.error('Embedded Shopify connect failed:', data.error || res.status);
          return false;
        }
        if (active) {
          setShopifySessionToken(data.sessionToken);
          setShopifyStore(data.store);
        }
        return true;
      } catch (err) {
        console.error('Embedded Shopify connect failed:', err);
        return false;
      }
    };

    (async () => {
      try {
        const [cfgRes, sessRes, embeddedConnected] = await Promise.all([
          fetch('/api/shopify/config'),
          fetch('/api/shopify/session', { credentials: 'include' }),
          connectEmbeddedStore(),
        ]);
        if (!active) return;

        if (cfgRes.ok) {
          const cfg = (await cfgRes.json()) as ShopifyServerConfig;
          setShopifyConfig(cfg);
          setMediaBaseUrl((prev) => prev || cfg.defaultMediaBaseUrl);
        }
        // Inside the admin only the store that opened the app may be used, never an
        // older standalone session left in this browser.
        if (sessRes.ok && !embeddedConnected && !IS_EMBEDDED) {
          const sess = (await sessRes.json()) as {
            connected: boolean;
            store: ShopifyStoreConnection | null;
          };
          if (sess.connected && sess.store) {
            setShopifyStore(sess.store);
          }
        }
      } catch (err) {
        console.error('Failed loading Shopify session:', err);
      } finally {
        if (active) setShopifyLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Listen for OAuth popup completion via postMessage
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // The OAuth callback page is served by this same app, so only trust our own origin.
      if (event.origin !== window.location.origin) {
        return;
      }
      if (event.data?.type === 'SHOPIFY_OAUTH_SUCCESS') {
        const { sessionToken, store } = event.data as {
          sessionToken?: string;
          store?: ShopifyStoreConnection;
        };
        if (sessionToken && store) {
          setShopifySessionToken(sessionToken);
          setShopifyStore(store);
          setConnectModalOpen(false);
          if (user) {
            void syncStoreMetadataToFirestore(user, store);
          }
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [user, syncStoreMetadataToFirestore]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleAuthProvider);
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const connectWithOAuth = useCallback(async (shopDomain: string) => {
    const res = await fetch(`/api/shopify/auth/url?shop=${encodeURIComponent(shopDomain)}`);
    const data = (await res.json()) as { url?: string; error?: string };
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Could not initialize Shopify OAuth URL.');
    }
    const popup = window.open(data.url, 'shopify_oauth_popup', 'width=640,height=760');
    if (!popup) {
      throw new Error('Popup was blocked by the browser. Please allow popups for this site.');
    }
  }, []);

  const connectWithToken = useCallback(
    async (shopDomain: string, accessToken: string) => {
      const res = await fetch('/api/shopify/connect-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ shopDomain, accessToken }),
      });
      const data = (await res.json()) as {
        sessionToken?: string;
        store?: ShopifyStoreConnection;
        error?: string;
      };
      if (!res.ok || !data.store || !data.sessionToken) {
        throw new Error(data.error || 'Failed to verify Shopify store token.');
      }
      setShopifySessionToken(data.sessionToken);
      setShopifyStore(data.store);
      setConnectModalOpen(false);
      if (user) {
        await syncStoreMetadataToFirestore(user, data.store);
      }
    },
    [user, syncStoreMetadataToFirestore]
  );

  const disconnectStore = useCallback(async () => {
    await apiFetch('/api/shopify/disconnect', { method: 'POST' });
    setShopifySessionToken(null);
    setShopifyStore(null);
  }, [apiFetch]);

  // Loads what SeedShop has created in the store straight from Shopify, so Import
  // History doesn't depend on this tab's memory or on signing in.
  const refreshStoreResources = useCallback(async () => {
    storeRefreshStartedRef.current = Date.now();
    const startedAt = Date.now();
    try {
      const res = await apiFetch('/api/shopify/imported-resources');
      const data = (await res.json().catch(() => ({}))) as {
        resources?: Array<{
          resourceType: 'product' | 'collection';
          shopifyGid: string;
          title: string;
          demoKey: string;
          category: string;
          templateName?: string;
          batchId?: string;
          createdAt: string;
        }>;
        error?: string;
      };
      if (!res.ok || !data.resources) throw new Error(data.error || `Request failed (${res.status})`);
      setStoreResources(
        data.resources.map((r) => ({
          id: `shop_${resourceKey(r.shopifyGid)}`,
          ownerId: 'shopify',
          shopDomain: '',
          resourceType: r.resourceType,
          demoKey: r.demoKey,
          shopifyResourceId: r.shopifyGid,
          title: r.title,
          category: r.category,
          templateName: r.templateName,
          batchId: r.batchId,
          status: 'imported' as const,
          createdAtMs: Date.parse(r.createdAt) || 0,
        }))
      );
      setStoreLoadedAtMs(startedAt);
    } catch (err) {
      console.error('Failed to load SeedShop items from Shopify:', err);
    }
  }, [apiFetch]);

  const connectedShop = shopifyStore?.shopDomain;
  useEffect(() => {
    setStoreResources(null);
    if (connectedShop) void refreshStoreResources();
  }, [connectedShop, refreshStoreResources]);

  const refreshImportedResources = useCallback(() => {
    if (!connectedShop || importRunningRef.current) return;
    if (Date.now() - storeRefreshStartedRef.current < STORE_REFRESH_MIN_INTERVAL_MS) return;
    void refreshStoreResources();
  }, [connectedShop, refreshStoreResources]);

  // Coming back to the app (e.g. after deleting products in Shopify admin) re-reads the store.
  useEffect(() => {
    if (!connectedShop) return;
    const onReturn = () => {
      if (document.visibilityState === 'visible') refreshImportedResources();
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [connectedShop, refreshImportedResources]);

  const persistCompletedJob = useCallback(
    async (job: ImportJobProgress) => {
      if (recordedJobsRef.current.has(job.jobId)) return;
      recordedJobsRef.current.add(job.jobId);

      const nowMs = Date.now();
      const jobSummary: StoredImportJob = {
        id: job.jobId,
        ownerId: user?.uid || 'local',
        shopDomain: job.shopDomain,
        jobType: job.jobType,
        templateId: job.templateId,
        templateName: job.templateName,
        totalCount: job.totalCount,
        successCount: job.successCount,
        failedCount: job.failedCount,
        status: job.status,
        createdAtMs: nowMs,
      };

      const newResources: StoredImportedResource[] = job.results
        .filter((r) => r.status === 'imported' || r.status === 'failed')
        .map((r, idx) => ({
          id: `res_${job.jobId}_${idx}`,
          ownerId: user?.uid || 'local',
          shopDomain: job.shopDomain,
          resourceType: r.resourceType,
          demoKey: r.demoKey.slice(0, 128),
          shopifyResourceId: (r.shopifyResourceId || `failed_${idx}`).slice(0, 128),
          title: r.title.slice(0, 200),
          category: r.category.slice(0, 80),
          templateName: r.templateName ? r.templateName.slice(0, 120) : undefined,
          batchId: job.jobId,
          status: r.status === 'imported' ? 'imported' : 'failed',
          errorMessage: r.errorMessage ? r.errorMessage.slice(0, 400) : undefined,
          createdAtMs: nowMs,
        }));

      if (!user || !user.emailVerified) {
        setLocalJobs((prev) => [jobSummary, ...prev]);
        setLocalResources((prev) => [...newResources, ...prev]);
        return;
      }

      try {
        await setDoc(doc(db, 'importJobs', job.jobId), {
          id: job.jobId,
          ownerId: user.uid,
          shopDomain: job.shopDomain,
          jobType: job.jobType,
          ...(job.templateId ? { templateId: job.templateId.slice(0, 64) } : {}),
          ...(job.templateName ? { templateName: job.templateName.slice(0, 120) } : {}),
          totalCount: job.totalCount,
          successCount: job.successCount,
          failedCount: job.failedCount,
          status: job.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        for (const r of newResources) {
          await setDoc(doc(db, 'importedResources', r.id), {
            id: r.id,
            ownerId: user.uid,
            shopDomain: r.shopDomain,
            resourceType: r.resourceType,
            demoKey: r.demoKey,
            shopifyResourceId: r.shopifyResourceId,
            title: r.title,
            ...(r.category ? { category: r.category } : {}),
            ...(r.templateName ? { templateName: r.templateName } : {}),
            status: r.status,
            ...(r.errorMessage ? { errorMessage: r.errorMessage } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'importJobs / importedResources');
      }
    },
    [user]
  );

  // Imports run as a series of short API calls driven from here, so each request
  // fits a serverless time limit and progress never depends on server memory.
  // Keep the tab open until the import finishes.
  const runImportJob = useCallback(
    async (planRequest: Record<string, unknown>, fallbackError: string) => {
      if (!shopifyStore) {
        setConnectModalOpen(true);
        return;
      }
      if (importRunningRef.current) {
        throw new Error('An import is already running. Wait for it to finish first.');
      }

      const post = async <T,>(url: string, body: unknown): Promise<T> => {
        const res = await apiFetch(url, { method: 'POST', body: JSON.stringify(body) });
        const data = (await res.json().catch(() => ({}))) as T & { error?: string };
        if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
        return data;
      };

      let plan: ImportPlan;
      try {
        plan = await post<ImportPlan>('/api/shopify/import/plan', planRequest);
      } catch (err) {
        throw new Error(err instanceof Error && err.message ? err.message : fallbackError);
      }

      importRunningRef.current = true;
      let job: ImportJobProgress = {
        jobId: `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
        shopDomain: shopifyStore.shopDomain,
        jobType: plan.jobType,
        templateId: plan.templateId,
        templateName: plan.templateName,
        status: 'running',
        totalCount: plan.totalCount,
        processedCount: 0,
        successCount: 0,
        failedCount: 0,
        skippedDuplicatesCount: 0,
        results: [],
        startedAt: new Date().toISOString(),
      };
      const publish = (patch: Partial<ImportJobProgress>) => {
        job = { ...job, ...patch };
        setActiveJob(job);
      };
      const addResults = (results: ImportItemResult[], throttleRemaining?: number) => {
        publish({
          results: [...job.results, ...results],
          processedCount: job.processedCount + results.length,
          successCount: job.successCount + results.filter((r) => r.status === 'imported').length,
          skippedDuplicatesCount:
            job.skippedDuplicatesCount + results.filter((r) => r.status === 'skipped_duplicate').length,
          failedCount: job.failedCount + results.filter((r) => r.status === 'failed').length,
          throttleRemaining: throttleRemaining ?? job.throttleRemaining,
        });
      };
      const failed = (
        resourceType: ImportItemResult['resourceType'],
        item: { id: string; title: string; category: string },
        err: unknown
      ): ImportItemResult => ({
        resourceType,
        demoKey: item.id,
        title: item.title,
        category: item.category,
        templateName: plan.templateName,
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : String(err),
        timestamp: new Date().toISOString(),
      });

      publish({});

      // The caller returns as soon as the plan is accepted; the batches continue below.
      void (async () => {
        try {
          // Step 1: collections
          const collectionGids: Record<string, string> = {};
          for (let i = 0; i < plan.collections.length; i += COLLECTIONS_PER_BATCH) {
            const batch = plan.collections.slice(i, i + COLLECTIONS_PER_BATCH);
            publish({ currentItemTitle: `Collection: ${batch.map((c) => c.title).join(', ')}` });
            try {
              const data = await post<{
                results: ImportItemResult[];
                collectionGids: Record<string, string>;
                throttleRemaining?: number;
              }>('/api/shopify/import/collections-batch', {
                collectionIds: batch.map((c) => c.id),
                templateName: plan.templateName,
                batchId: job.jobId,
                mediaBaseUrl,
              });
              Object.assign(collectionGids, data.collectionGids);
              addResults(data.results, data.throttleRemaining);
            } catch (err) {
              addResults(batch.map((c) => failed('collection', c, err)));
            }
          }

          // Step 2: products, a few per request
          const queue = [
            ...plan.products.map((p) => ({ ...p, custom: null as DemoProduct | null })),
            ...plan.customProducts.map((p) => ({
              id: p.id,
              title: p.title,
              category: p.category,
              collectionSlugs: [] as string[],
              custom: p as DemoProduct | null,
            })),
          ];
          const productGidsBySlug = new Map<string, string[]>();
          for (let i = 0; i < queue.length; i += PRODUCTS_PER_BATCH) {
            const batch = queue.slice(i, i + PRODUCTS_PER_BATCH);
            publish({
              currentItemTitle: batch.length > 1 ? `${batch[0].title} +${batch.length - 1} more` : batch[0].title,
            });
            try {
              const data = await post<{ results: ImportItemResult[]; throttleRemaining?: number }>(
                '/api/shopify/import/products-batch',
                {
                  productIds: batch.filter((b) => !b.custom).map((b) => b.id),
                  customProducts: batch.flatMap((b) => (b.custom ? [b.custom] : [])),
                  templateTag: plan.templateTag,
                  templateName: plan.templateName,
                  batchId: job.jobId,
                  mediaBaseUrl,
                }
              );
              for (const r of data.results) {
                if (r.status === 'failed' || !r.shopifyGid) continue;
                const source = batch.find((b) => b.id === r.demoKey);
                for (const slug of source?.collectionSlugs || []) {
                  if (!collectionGids[slug]) continue;
                  productGidsBySlug.set(slug, [...(productGidsBySlug.get(slug) || []), r.shopifyGid]);
                }
              }
              addResults(data.results, data.throttleRemaining);
            } catch (err) {
              addResults(batch.map((b) => failed('product', b, err)));
            }
          }

          // Step 3: add the imported products to their collections
          for (const [slug, collectionGid] of Object.entries(collectionGids)) {
            const productGids = productGidsBySlug.get(slug) || [];
            if (productGids.length === 0) continue;
            publish({ currentItemTitle: `Linking products to ${slug}` });
            try {
              await post('/api/shopify/import/link', { collectionGid, productGids });
            } catch (err) {
              console.error(`Failed linking products to collection ${slug}:`, err);
            }
          }

          publish({
            currentItemTitle: undefined,
            completedAt: new Date().toISOString(),
            status:
              job.failedCount === 0
                ? 'completed'
                : job.successCount > 0 || job.skippedDuplicatesCount > 0
                  ? 'completed_with_errors'
                  : 'failed',
          });
          void persistCompletedJob(job);
          void refreshStoreResources();
        } finally {
          importRunningRef.current = false;
        }
      })();
    },
    [shopifyStore, apiFetch, mediaBaseUrl, persistCompletedJob, refreshStoreResources]
  );

  const startProductImport = useCallback(
    (productIds: string[], customToInclude: DemoProduct[] = []) =>
      runImportJob(
        { kind: 'products', productIds, customProducts: customToInclude },
        'Failed to start Shopify product import.'
      ),
    [runImportJob]
  );

  const startTemplateImport = useCallback(
    (templateId: string) =>
      runImportJob({ kind: 'template', templateId }, 'Failed to start store template import.'),
    [runImportJob]
  );

  const startCollectionImport = useCallback(
    (collectionId: string) =>
      runImportJob({ kind: 'collection', collectionId }, 'Failed to start collection import.'),
    [runImportJob]
  );

  const cleanupResources = useCallback(
    async (
      resources: Array<{
        id: string;
        resourceType: 'product' | 'collection';
        shopifyResourceId: string;
        title: string;
      }>
    ): Promise<CleanupResultItem[]> => {
      if (!shopifyStore) {
        setConnectModalOpen(true);
        return [];
      }
      const payload: CleanupResourceInput[] = resources.map((r) => ({
        resourceType: r.resourceType,
        shopifyResourceId: r.shopifyResourceId,
        title: r.title,
      }));
      // Delete in small batches so each request stays well inside the function time limit.
      const allResults: CleanupResultItem[] = [];
      for (let i = 0; i < payload.length; i += CLEANUP_PER_BATCH) {
        const res = await apiFetch('/api/shopify/cleanup', {
          method: 'POST',
          body: JSON.stringify({ resources: payload.slice(i, i + CLEANUP_PER_BATCH) }),
        });
        const data = (await res.json().catch(() => ({}))) as { results?: CleanupResultItem[]; error?: string };
        if (!res.ok || !data.results) {
          if (allResults.length === 0) {
            throw new Error(data.error || 'Failed to clean up Shopify demo resources.');
          }
          break; // keep what was already removed
        }
        allResults.push(...data.results);
      }
      const data = { results: allResults };

      const deletedIds = new Set(
        data.results
          .filter((r) => r.status === 'deleted' || r.status === 'not_found')
          .map((r) => r.shopifyResourceId)
      );
      const deletedKeys = new Set([...deletedIds].map(resourceKey));

      setStoreResources((prev) =>
        prev ? prev.filter((item) => !deletedKeys.has(resourceKey(item.shopifyResourceId))) : prev
      );

      if (!user || !user.emailVerified) {
        setLocalResources((prev) =>
          prev.map((item) =>
            deletedIds.has(item.shopifyResourceId)
              ? { ...item, status: 'removed' }
              : item
          )
        );
      } else {
        for (const item of resources) {
          if (deletedIds.has(item.shopifyResourceId) && !item.id.startsWith('shop_')) {
            try {
              await updateDoc(doc(db, 'importedResources', item.id), {
                status: 'removed',
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.UPDATE, `importedResources/${item.id}`);
            }
          }
        }
      }

      return data.results;
    },
    [shopifyStore, apiFetch, user]
  );

  const addCustomProduct = useCallback(
    async (input: {
      title: string;
      description: string;
      price: number;
      category: CategoryName;
      productType: string;
      vendor: string;
      sku: string;
      tags: string[];
      status: 'ACTIVE' | 'DRAFT';
    }) => {
      if (!user || !user.emailVerified) {
        throw new Error('Sign in with Google to save custom products to the central catalog.');
      }
      const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const imageMap: Record<CategoryName, string> = {
        Fashion: '/media/images/demo_fashion_apparel_1795857725011.jpg',
        Electronics: '/media/images/demo_electronics_audio_1795857726169.jpg',
        Furniture: '/media/images/demo_furniture_chair_1795857726035.jpg',
        Beauty: '/media/images/demo_beauty_skincare_1795857726973.jpg',
        'Home Decor': '/media/images/demo_homedecor_vase_1795857726755.jpg',
        'Digital Print': '/media/images/demo_photo_prints_1795859581360.jpg',
      };
      const cleanTags = input.tags
        .map((t) => t.trim().slice(0, 50))
        .filter(Boolean)
        .slice(0, 10);

      try {
        await setDoc(doc(db, 'customCatalogProducts', id), {
          id,
          ownerId: user.uid,
          title: input.title.trim().slice(0, 180),
          description: input.description.trim().slice(0, 2000),
          price: Number(input.price),
          category: input.category,
          productType: input.productType.trim().slice(0, 100),
          vendor: input.vendor.trim().slice(0, 100),
          sku: input.sku.trim().slice(0, 64),
          imageUrl: imageMap[input.category],
          tags: cleanTags,
          status: input.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `customCatalogProducts/${id}`);
      }
    },
    [user]
  );

  const importJobs = user ? firestoreJobs : localJobs;
  const importedResources = useMemo(
    () => mergeWithStoreResources(user ? firestoreResources : localResources, storeResources, storeLoadedAtMs),
    [user, firestoreResources, localResources, storeResources, storeLoadedAtMs]
  );
  const importedProductIds = useMemo(
    () =>
      new Set(
        importedResources
          .filter((r) => r.resourceType === 'product' && r.status === 'imported' && r.demoKey)
          .map((r) => r.demoKey)
      ),
    [importedResources]
  );

  return (
    <AppContext.Provider
      value={{
        isEmbedded: IS_EMBEDDED,
        user,
        authReady,
        signInWithGoogle,
        signOutUser,
        shopifyStore,
        shopifyConfig,
        shopifyLoading,
        connectModalOpen,
        setConnectModalOpen,
        connectWithOAuth,
        connectWithToken,
        disconnectStore,
        apiFetch,
        mediaBaseUrl,
        setMediaBaseUrl,
        importJobs,
        importedResources,
        importedProductIds,
        refreshImportedResources,
        customProducts,
        addCustomProduct,
        activeJob,
        dismissActiveJob: () => setActiveJob(null),
        startProductImport,
        startTemplateImport,
        startCollectionImport,
        cleanupResources,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
