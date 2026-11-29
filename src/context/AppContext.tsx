import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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

  mediaBaseUrl: string;
  setMediaBaseUrl: (url: string) => void;

  importJobs: StoredImportJob[];
  importedResources: StoredImportedResource[];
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

function tsToMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [shopifyStore, setShopifyStore] = useState<ShopifyStoreConnection | null>(null);
  const [shopifySessionToken, setShopifySessionToken] = useState<string | null>(null);
  const [shopifyConfig, setShopifyConfig] = useState<ShopifyServerConfig | null>(null);
  const [shopifyLoading, setShopifyLoading] = useState(true);
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  const [mediaBaseUrl, setMediaBaseUrl] = useState('');

  const [firestoreJobs, setFirestoreJobs] = useState<StoredImportJob[]>([]);
  const [firestoreResources, setFirestoreResources] = useState<StoredImportedResource[]>([]);
  const [localJobs, setLocalJobs] = useState<StoredImportJob[]>([]);
  const [localResources, setLocalResources] = useState<StoredImportedResource[]>([]);
  const [customProducts, setCustomProducts] = useState<DemoProduct[]>([]);

  const [activeJob, setActiveJob] = useState<ImportJobProgress | null>(null);
  const pollingRef = useRef<number | null>(null);
  const recordedJobsRef = useRef<Set<string>>(new Set());

  const apiFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || {});
      if (shopifySessionToken) {
        headers.set('Authorization', `Bearer ${shopifySessionToken}`);
      }
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, {
        ...init,
        headers,
        credentials: 'include',
      });
    },
    [shopifySessionToken]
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

  // Firebase Auth listener
  useEffect(() => {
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
        if (sessRes.ok && !embeddedConnected) {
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

  const pollJobUntilDone = useCallback(
    (jobId: string) => {
      if (pollingRef.current) {
        window.clearInterval(pollingRef.current);
      }

      const fetchOnce = async () => {
        try {
          const res = await apiFetch(`/api/shopify/import/jobs/${encodeURIComponent(jobId)}`);
          if (!res.ok) return;
          const job = (await res.json()) as ImportJobProgress;
          setActiveJob(job);
          if (job.status !== 'running') {
            if (pollingRef.current) {
              window.clearInterval(pollingRef.current);
              pollingRef.current = null;
            }
            void persistCompletedJob(job);
          }
        } catch (err) {
          console.error('Job poll error:', err);
        }
      };

      void fetchOnce();
      pollingRef.current = window.setInterval(fetchOnce, 700);
    },
    [apiFetch, persistCompletedJob]
  );

  useEffect(() => {
    return () => {
      if (pollingRef.current) {
        window.clearInterval(pollingRef.current);
      }
    };
  }, []);

  const startProductImport = useCallback(
    async (productIds: string[], customToInclude: DemoProduct[] = []) => {
      if (!shopifyStore) {
        setConnectModalOpen(true);
        return;
      }
      const res = await apiFetch('/api/shopify/import/products', {
        method: 'POST',
        body: JSON.stringify({
          productIds,
          customProducts: customToInclude,
          mediaBaseUrl,
        }),
      });
      const data = (await res.json()) as { jobId?: string; totalCount?: number; error?: string };
      if (!res.ok || !data.jobId) {
        throw new Error(data.error || 'Failed to start Shopify product import.');
      }
      pollJobUntilDone(data.jobId);
    },
    [shopifyStore, apiFetch, mediaBaseUrl, pollJobUntilDone]
  );

  const startTemplateImport = useCallback(
    async (templateId: string) => {
      if (!shopifyStore) {
        setConnectModalOpen(true);
        return;
      }
      const res = await apiFetch('/api/shopify/import/template', {
        method: 'POST',
        body: JSON.stringify({ templateId, mediaBaseUrl }),
      });
      const data = (await res.json()) as { jobId?: string; error?: string };
      if (!res.ok || !data.jobId) {
        throw new Error(data.error || 'Failed to start store template import.');
      }
      pollJobUntilDone(data.jobId);
    },
    [shopifyStore, apiFetch, mediaBaseUrl, pollJobUntilDone]
  );

  const startCollectionImport = useCallback(
    async (collectionId: string) => {
      if (!shopifyStore) {
        setConnectModalOpen(true);
        return;
      }
      const res = await apiFetch('/api/shopify/import/collection', {
        method: 'POST',
        body: JSON.stringify({ collectionId, mediaBaseUrl }),
      });
      const data = (await res.json()) as { jobId?: string; error?: string };
      if (!res.ok || !data.jobId) {
        throw new Error(data.error || 'Failed to start collection import.');
      }
      pollJobUntilDone(data.jobId);
    },
    [shopifyStore, apiFetch, mediaBaseUrl, pollJobUntilDone]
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
      const res = await apiFetch('/api/shopify/cleanup', {
        method: 'POST',
        body: JSON.stringify({ resources: payload }),
      });
      const data = (await res.json()) as { results?: CleanupResultItem[]; error?: string };
      if (!res.ok || !data.results) {
        throw new Error(data.error || 'Failed to clean up Shopify demo resources.');
      }

      const deletedIds = new Set(
        data.results
          .filter((r) => r.status === 'deleted' || r.status === 'not_found')
          .map((r) => r.shopifyResourceId)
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
          if (deletedIds.has(item.shopifyResourceId)) {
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
  const importedResources = user ? firestoreResources : localResources;

  return (
    <AppContext.Provider
      value={{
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
        mediaBaseUrl,
        setMediaBaseUrl,
        importJobs,
        importedResources,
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
