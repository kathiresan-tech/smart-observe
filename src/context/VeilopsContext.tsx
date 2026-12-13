import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  isFirebaseConfigured,
  refreshFirebaseToken,
  signInWithFirebaseEmail,
  signInWithFirebaseGoogle,
  signOutFirebase,
  signUpWithFirebaseEmail,
  subscribeFirebaseAuth,
} from '../services/firebaseAuth';
import { veilopsApi } from '../services/veilopsApi';
import { DEMO_INCIDENTS, DEMO_ORGANIZATIONS } from '../data/demoData';
import type {
  ApiState,
  DataMode,
  Incident,
  Organization,
  PageId,
  TimeRange,
  UserProfile,
} from '../types/veilops';

const VALID_PAGES: PageId[] = [
  'overview',
  'infrastructure',
  'collectors',
  'ai-insights',
  'incidents',
  'privacy',
  'data-protection',
  'activity-audit',
  'organizations',
  'settings',
  'admin',
];

function parsePageFromHash(): PageId {
  const raw = window.location.hash.replace(/^#\/?/, '').trim() as PageId;
  return VALID_PAGES.includes(raw) ? raw : 'overview';
}

interface VeilopsContextValue {
  mode: DataMode;
  setMode: (nextMode: DataMode) => void;
  currentPage: PageId;
  navigate: (page: PageId) => void;
  timeRange: TimeRange;
  setTimeRange: (range: TimeRange) => void;
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  organizationsState: ApiState<Organization[]>;
  activeOrgId: string | null;
  setActiveOrgId: (orgId: string | null) => void;
  refreshOrganizations: () => Promise<void>;
  notificationsState: ApiState<Incident[]>;
  refreshNotifications: () => Promise<void>;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  signInWithCredentials: (email: string, password: string) => Promise<void>;
  signInWithFirebase: (email: string, password: string, register?: boolean) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithBearerToken: (token: string, emailHint?: string) => Promise<void>;
  signOut: () => Promise<void>;
  firebaseAvailable: boolean;
}

const VeilopsContext = createContext<VeilopsContextValue | null>(null);

const STORAGE_TOKEN_KEY = 'veilops_auth_token';
const STORAGE_USER_KEY = 'veilops_auth_user';
const STORAGE_ORG_KEY = 'veilops_active_org';

export function VeilopsProvider({ children }: { children: React.ReactNode }) {
  // Always default to real Production mode — never start in Demo Mode.
  const [mode, setModeState] = useState<DataMode>('production');
  const [currentPage, setCurrentPage] = useState<PageId>(() => parsePageFromHash());
  const [timeRange, setTimeRange] = useState<TimeRange>('24h');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_TOKEN_KEY);
    } catch {
      return null;
    }
  });

  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_USER_KEY);
      return saved ? (JSON.parse(saved) as UserProfile) : null;
    } catch {
      return null;
    }
  });

  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_ORG_KEY);
    } catch {
      return null;
    }
  });

  const [organizationsState, setOrganizationsState] = useState<ApiState<Organization[]>>({
    status: 'idle',
    data: null,
  });

  const [notificationsState, setNotificationsState] = useState<ApiState<Incident[]>>({
    status: 'idle',
    data: null,
  });

  const firebaseAvailable = isFirebaseConfigured();

  // Sync URL hash navigation
  useEffect(() => {
    const onHashChange = () => {
      setCurrentPage(parsePageFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((page: PageId) => {
    setCurrentPage(page);
    window.location.hash = `#/${page}`;
  }, []);

  const setActiveOrgId = useCallback((orgId: string | null) => {
    setActiveOrgIdState(orgId);
    try {
      if (orgId) {
        localStorage.setItem(STORAGE_ORG_KEY, orgId);
      } else {
        localStorage.removeItem(STORAGE_ORG_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Subscribe to Firebase Auth if configured
  useEffect(() => {
    if (!firebaseAvailable) return;
    const unsubscribe = subscribeFirebaseAuth(async (fbUser) => {
      if (!fbUser) return;
      try {
        const idToken = await fbUser.getIdToken();
        setToken(idToken);
        localStorage.setItem(STORAGE_TOKEN_KEY, idToken);

        const meRes = await veilopsApi.getCurrentUser({
          token: idToken,
          organizationId: activeOrgId,
        });

        if (meRes.status === 'success' && meRes.data) {
          setUser(meRes.data);
          localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(meRes.data));
        } else {
          const fallbackProfile: UserProfile = {
            uid: fbUser.uid,
            email: fbUser.email || 'authenticated-user',
            displayName: fbUser.displayName || fbUser.email || 'VEILOPS User',
            role: 'admin',
            organizationId: activeOrgId,
            authProvider: 'firebase',
          };
          setUser(fallbackProfile);
          localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(fallbackProfile));
        }
      } catch {
        // ignore token fetch error
      }
    });
    return unsubscribe;
  }, [firebaseAvailable, activeOrgId]);

  const refreshOrganizations = useCallback(async () => {
    if (mode === 'demo') {
      setOrganizationsState({
        status: 'success',
        data: DEMO_ORGANIZATIONS,
        lastUpdated: new Date().toISOString(),
      });
      if (!activeOrgId || !DEMO_ORGANIZATIONS.some((o) => o.id === activeOrgId)) {
        setActiveOrgId(DEMO_ORGANIZATIONS[0].id);
      }
      return;
    }

    setOrganizationsState((prev) => ({ ...prev, status: 'loading' }));
    const res = await veilopsApi.getOrganizations({
      token,
      organizationId: activeOrgId,
    });
    setOrganizationsState(res);
    if (res.status === 'success' && res.data && res.data.length > 0) {
      if (!activeOrgId || !res.data.some((o) => o.id === activeOrgId)) {
        setActiveOrgId(res.data[0].id);
      }
    }
  }, [mode, token, activeOrgId, setActiveOrgId]);

  const refreshNotifications = useCallback(async () => {
    if (mode === 'demo') {
      const active = DEMO_INCIDENTS.filter((i) => i.status !== 'resolved');
      setNotificationsState({
        status: active.length ? 'success' : 'empty',
        data: active,
        lastUpdated: new Date().toISOString(),
      });
      return;
    }

    setNotificationsState((prev) => ({ ...prev, status: 'loading' }));
    const res = await veilopsApi.getIncidents({
      token,
      organizationId: activeOrgId,
    });
    if (res.status === 'success' && res.data) {
      const active = res.data.filter((i) => i.status !== 'resolved');
      setNotificationsState({
        status: active.length > 0 ? 'success' : 'empty',
        data: active,
        statusCode: res.statusCode,
        lastUpdated: res.lastUpdated,
      });
    } else {
      setNotificationsState(res);
    }
  }, [mode, token, activeOrgId]);

  useEffect(() => {
    refreshOrganizations();
    refreshNotifications();
  }, [mode, token, refreshOrganizations, refreshNotifications]);

  const setMode = useCallback(
    (nextMode: DataMode) => {
      setModeState(nextMode);
      if (nextMode === 'demo') {
        setActiveOrgId(DEMO_ORGANIZATIONS[0].id);
      } else {
        // Clear any demo org selection when returning to production
        if (activeOrgId && activeOrgId.startsWith('demo-')) {
          setActiveOrgId(null);
        }
      }
    },
    [activeOrgId, setActiveOrgId]
  );

  const persistSession = useCallback(
    (nextToken: string, nextUser: UserProfile) => {
      setToken(nextToken);
      setUser(nextUser);
      try {
        localStorage.setItem(STORAGE_TOKEN_KEY, nextToken);
        localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(nextUser));
      } catch {
        // ignore
      }
      setAuthModalOpen(false);
    },
    []
  );

  const signInWithCredentials = useCallback(
    async (email: string, password: string) => {
      const res = await veilopsApi.loginWithCredentials(email, password);
      if (res.status !== 'success' || !res.data) {
        throw new Error(res.error || 'Authentication failed.');
      }
      persistSession(res.data.token, {
        ...res.data.user,
        authProvider: 'backend',
      });
    },
    [persistSession]
  );

  const signInWithFirebase = useCallback(
    async (email: string, password: string, register = false) => {
      const { user: fbUser, token: fbToken } = register
        ? await signUpWithFirebaseEmail(email, password)
        : await signInWithFirebaseEmail(email, password);

      const meRes = await veilopsApi.getCurrentUser({
        token: fbToken,
        organizationId: activeOrgId,
      });

      const profile: UserProfile =
        meRes.status === 'success' && meRes.data
          ? { ...meRes.data, authProvider: 'firebase' }
          : {
              uid: fbUser.uid,
              email: fbUser.email || email,
              displayName: fbUser.displayName || email.split('@')[0],
              role: 'admin',
              organizationId: activeOrgId,
              authProvider: 'firebase',
            };
      persistSession(fbToken, profile);
    },
    [activeOrgId, persistSession]
  );

  const signInWithGoogle = useCallback(async () => {
    const { user: fbUser, token: fbToken } = await signInWithFirebaseGoogle();
    const meRes = await veilopsApi.getCurrentUser({
      token: fbToken,
      organizationId: activeOrgId,
    });
    const profile: UserProfile =
      meRes.status === 'success' && meRes.data
        ? { ...meRes.data, authProvider: 'firebase' }
        : {
            uid: fbUser.uid,
            email: fbUser.email || 'google-user',
            displayName: fbUser.displayName || 'VEILOPS User',
            role: 'admin',
            organizationId: activeOrgId,
            authProvider: 'firebase',
          };
    persistSession(fbToken, profile);
  }, [activeOrgId, persistSession]);

  const signInWithBearerToken = useCallback(
    async (manualToken: string, emailHint?: string) => {
      const trimmed = manualToken.trim();
      if (!trimmed) throw new Error('Bearer token is required.');
      const meRes = await veilopsApi.getCurrentUser({
        token: trimmed,
        organizationId: activeOrgId,
      });
      if (meRes.status === 'unauthorized') {
        throw new Error(meRes.error || 'Token was rejected by the backend.');
      }
      const profile: UserProfile =
        meRes.status === 'success' && meRes.data
          ? { ...meRes.data, authProvider: 'token' }
          : {
              uid: 'bearer-session',
              email: emailHint?.trim() || 'api-token-session',
              displayName: emailHint?.trim() || 'API Session',
              role: 'admin',
              organizationId: activeOrgId,
              authProvider: 'token',
            };
      persistSession(trimmed, profile);
    },
    [activeOrgId, persistSession]
  );

  const signOut = useCallback(async () => {
    if (firebaseAvailable) {
      await signOutFirebase();
    }
    setToken(null);
    setUser(null);
    setActiveOrgId(null);
    try {
      localStorage.removeItem(STORAGE_TOKEN_KEY);
      localStorage.removeItem(STORAGE_USER_KEY);
    } catch {
      // ignore
    }
  }, [firebaseAvailable, setActiveOrgId]);

  // Periodically refresh Firebase token if active
  useEffect(() => {
    if (!firebaseAvailable || user?.authProvider !== 'firebase') return;
    const interval = window.setInterval(async () => {
      const fresh = await refreshFirebaseToken();
      if (fresh) {
        setToken(fresh);
        try {
          localStorage.setItem(STORAGE_TOKEN_KEY, fresh);
        } catch {
          // ignore
        }
      }
    }, 45 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [firebaseAvailable, user]);

  const activeUser: UserProfile | null = useMemo(() => {
    if (mode === 'demo') {
      return {
        uid: 'demo-user',
        email: 'sre-lead@meridian.demo',
        displayName: 'Elena Vance (Demo)',
        role: 'owner',
        organizationId: activeOrgId || DEMO_ORGANIZATIONS[0].id,
        authProvider: 'demo',
      };
    }
    return user;
  }, [mode, user, activeOrgId]);

  const value: VeilopsContextValue = {
    mode,
    setMode,
    currentPage,
    navigate,
    timeRange,
    setTimeRange,
    user: activeUser,
    token,
    isAuthenticated: mode === 'demo' || Boolean(token),
    organizationsState,
    activeOrgId,
    setActiveOrgId,
    refreshOrganizations,
    notificationsState,
    refreshNotifications,
    authModalOpen,
    setAuthModalOpen,
    signInWithCredentials,
    signInWithFirebase,
    signInWithGoogle,
    signInWithBearerToken,
    signOut,
    firebaseAvailable,
  };

  return (
    <VeilopsContext.Provider value={value}>{children}</VeilopsContext.Provider>
  );
}

export function useVeilops(): VeilopsContextValue {
  const ctx = useContext(VeilopsContext);
  if (!ctx) {
    throw new Error('useVeilops must be used inside VeilopsProvider');
  }
  return ctx;
}
