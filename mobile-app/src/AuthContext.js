import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import AsyncStorage, { pausePersonalStorage } from './personalStorage';
import RawAsyncStorage from '@react-native-async-storage/async-storage';
import { createAccountDeletionFlow, isDeletionLocked } from './accountDeletionFlow';
import { requestAccountDeletion } from './accountDeletionApi';
import { clearPersonalData } from './clearPersonalData';
import { clearCallbacks } from './callbackRegistry';
import { apiFetch, setUnauthorizedHandler, setAccountDeletionToken, isAccountDeletionInProgress, retireAccountDeletionToken, isAccountSessionUnavailable } from './api';
import { getPushToken } from './notifications';
import { setNotificationCenterUser, pauseNotificationStorage } from './notificationCenter';
import { driverOnboardingPendingKey, readDriverOnboardingSeen } from './driverOnboarding';

const AuthContext = createContext({});

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [isTestAccount, setIsTestAccount] = useState(false);
  const roleRequestRef = useRef(false);
  const [role, setRole] = useState(null);
  const [userId, setUserId] = useState(null);
  const [needsProfileSetup, setNeedsProfileSetup] = useState(false);
  // null = unknown (offline start, old backend): the onboarding is not shown.
  const [driverOnboardingSeen, setDriverOnboardingSeen] = useState(null);
  // null until the local pending key for the current user has been read.
  const [driverOnboardingPending, setDriverOnboardingPending] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accountDeletion, setAccountDeletion] = useState(null);
  const [deletionNotice, setDeletionNotice] = useState('');
  const deletionFlowRef = useRef(null);
  const deletionCompletedRef = useRef(false);
  if (!deletionFlowRef.current) {
    deletionFlowRef.current = createAccountDeletionFlow({
      storage: RawAsyncStorage, request: requestAccountDeletion, cleanup: clearPersonalData,
      onSession: deletionToken => {
        setAccountDeletionToken(deletionToken);
        pausePersonalStorage(Boolean(deletionToken) || deletionCompletedRef.current);
        pauseNotificationStorage(Boolean(deletionToken) || deletionCompletedRef.current);
        if (deletionToken) clearCallbacks();
      },
      onComplete: notice => {
        deletionCompletedRef.current = true;
        retireAccountDeletionToken(deletionFlowRef.current.getState()?.token);
        setIsTestAccount(false);
        setToken(null); setRole(null); setUserId(null); setNeedsProfileSetup(false);
        setDriverOnboardingSeen(null);
        setDeletionNotice(notice);
      },
    });
  }
  useEffect(() => deletionFlowRef.current.subscribe(setAccountDeletion), []);


  const applyUserId = useCallback(async (nextUserId, expectedToken) => {
    if (expectedToken && isAccountSessionUnavailable(expectedToken)) return;
    const normalizedUserId = nextUserId == null ? null : String(nextUserId);
    setUserId(normalizedUserId);
    await setNotificationCenterUser(normalizedUserId);
    if (expectedToken && isAccountSessionUnavailable(expectedToken)) return;
    if (normalizedUserId) {
      await AsyncStorage.setItem('userId', normalizedUserId);
    } else {
      await AsyncStorage.removeItem('userId');
    }
  }, []);

  const forceLogout = useCallback(async () => {
    if (isDeletionLocked(deletionFlowRef.current.getState())) return;
    deletionFlowRef.current.dismissBlocked();
    await AsyncStorage.multiRemove(['token', 'role', 'userId', 'isTestAccount']);
    setIsTestAccount(false);
    setToken(null);
    setRole(null);
    setUserId(null);
    await setNotificationCenterUser(null);
    setNeedsProfileSetup(false);
    setDriverOnboardingSeen(null);
  }, []);

  // Register global unauthorized handler early to catch 401s during initial load
  useEffect(() => {
    setUnauthorizedHandler(forceLogout);
  }, [forceLogout]);

  useEffect(() => {
    async function load() {
      try {
        await deletionFlowRef.current.restore();
        const restoredDeletion = deletionFlowRef.current.getState();
        if (restoredDeletion) { setToken(restoredDeletion.token); return; }
        const storedToken = await AsyncStorage.getItem('token');
        const storedUserId = await AsyncStorage.getItem('userId');
        if (storedUserId) {
          setUserId(storedUserId);
          await setNotificationCenterUser(storedUserId);
        }
        if (storedToken) {
          setToken(storedToken);
          setIsTestAccount((await AsyncStorage.getItem('isTestAccount')) === 'true');
          try {
            const me = await apiFetch('/auth/me', {
              headers: { Authorization: `Bearer ${storedToken}` },
            });
            if (isAccountSessionUnavailable(storedToken)) return;
            setIsTestAccount(me.isTestAccount === true);
            await AsyncStorage.setItem('isTestAccount', String(me.isTestAccount === true));
            await applyUserId(me.id, storedToken);
            setDriverOnboardingSeen(readDriverOnboardingSeen(me));
            const r = me.role === 'BOTH' ? null : me.role;
            setRole(r);
            if (r) {
              if (isAccountSessionUnavailable(token)) return;
    await AsyncStorage.setItem('role', r);
            } else {
              await AsyncStorage.removeItem('role');
            }
          } catch {
            const storedRole = await AsyncStorage.getItem('role');
            if (storedRole) setRole(storedRole);
          }
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [applyUserId]);


  const login = async (tok, r, metadata = {}) => {
    deletionCompletedRef.current = false;
    pausePersonalStorage(false); pauseNotificationStorage(false);
    setIsTestAccount(metadata.isTestAccount === true);
    await AsyncStorage.setItem('isTestAccount', String(metadata.isTestAccount === true));
    setDeletionNotice('');
    await AsyncStorage.setItem('token', tok);
    setToken(tok);
    let profile = null;
    try {
      profile = await apiFetch('/auth/me', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (isAccountSessionUnavailable(tok)) return;
      setIsTestAccount(profile.isTestAccount === true);
      await AsyncStorage.setItem('isTestAccount', String(profile.isTestAccount === true));
      await applyUserId(profile.id, tok);
      setDriverOnboardingSeen(readDriverOnboardingSeen(profile));
    } catch {}
    if (isAccountSessionUnavailable(tok)) return;

    if (r) {
      const roleValue = profile?.role || r;
      const roleVal = roleValue === 'BOTH' ? null : roleValue;
      if (roleVal) {
        await AsyncStorage.setItem('role', roleVal);
      } else {
        await AsyncStorage.removeItem('role');
      }
      setRole(roleVal);
    } else {
      try {
        const me = profile || await apiFetch('/auth/me', {
          headers: { Authorization: `Bearer ${tok}` },
        });
        if (isAccountSessionUnavailable(tok)) return;
        await applyUserId(me.id, tok);
        setDriverOnboardingSeen(readDriverOnboardingSeen(me));
        const roleVal = me.role === 'BOTH' ? null : me.role;
        if (roleVal) {
          await AsyncStorage.setItem('role', roleVal);
        } else {
          await AsyncStorage.removeItem('role');
        }
        setRole(roleVal);
      } catch {
        await forceLogout();
      }
    }
  };

  useEffect(() => {
    if (!token || isDeletionLocked(accountDeletion)) return;
    let cancelled = false;
    async function register() {
      try {
        const expoToken = await getPushToken();
        if (cancelled || isAccountDeletionInProgress()) return;
        if (expoToken) {
          await apiFetch('/auth/push-token', {
            method: 'PUT',
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify({ token: expoToken }),
          });
          // Mark user consent to receive pushes on the backend
          await apiFetch('/auth/push-consent', {
            method: 'PUT',
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify({ consent: true }),
          });
        }
      } catch (e) {
        console.log('push token error', e.message);
      }
    }
    register();
    return () => { cancelled = true; };
  }, [token, accountDeletion]);

  const logout = useCallback(async () => {
    await forceLogout();
  }, [forceLogout]);

  const selectRole = async (r, fromRegistration = false) => {
    if (!token || roleRequestRef.current) return;
    roleRequestRef.current = true;
    try {
      const result = await apiFetch('/auth/role', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ role: r }),
      });
      if (isAccountSessionUnavailable(token)) return;
      await AsyncStorage.setItem('role', r);
      if (isAccountSessionUnavailable(token)) return;
      await AsyncStorage.setItem('isTestAccount', String(result.isTestAccount === true));
      if (isAccountSessionUnavailable(token)) return;
      setIsTestAccount(result.isTestAccount === true);
      const seen = readDriverOnboardingSeen(result);
      if (seen !== null) setDriverOnboardingSeen(seen);
      setNeedsProfileSetup(fromRegistration && !(r === 'DRIVER' &&
        result.isTestAccount === true && result.demoDriverProfileReady === true));
      setRole(r);
    } finally {
      roleRequestRef.current = false;
    }
  };

  const clearNeedsProfileSetup = useCallback(() => {
    setNeedsProfileSetup(false);
  }, []);

  const saveDriverOnboardingSeen = useCallback(async (authToken, pendingKey) => {
    await apiFetch('/auth/driver-onboarding', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (isAccountSessionUnavailable(authToken)) return;
    await AsyncStorage.removeItem(pendingKey);
    setDriverOnboardingPending(false);
    setDriverOnboardingSeen(true);
  }, []);

  // A save that failed earlier (offline) is retried on the next start or login;
  // while the key exists the onboarding stays hidden.
  useEffect(() => {
    setDriverOnboardingPending(null);
    if (!token || !userId || isDeletionLocked(accountDeletion)) return undefined;
    let cancelled = false;
    const pendingKey = driverOnboardingPendingKey(userId);
    (async () => {
      let pending = false;
      try { pending = Boolean(await AsyncStorage.getItem(pendingKey)); } catch {}
      if (cancelled) return;
      setDriverOnboardingPending(pending);
      if (!pending) return;
      try { await saveDriverOnboardingSeen(token, pendingKey); } catch {}
    })();
    return () => { cancelled = true; };
  }, [token, userId, accountDeletion, saveDriverOnboardingSeen]);

  // Closes the onboarding at once; a network error never blocks the user.
  const markDriverOnboardingSeen = useCallback(async () => {
    setDriverOnboardingSeen(true);
    if (!token || !userId) return;
    const pendingKey = driverOnboardingPendingKey(userId);
    setDriverOnboardingPending(true);
    try {
      await AsyncStorage.setItem(pendingKey, '1');
      await saveDriverOnboardingSeen(token, pendingKey);
    } catch (e) {
      console.log('driver onboarding save error', e?.message);
    }
  }, [token, userId, saveDriverOnboardingSeen]);

  return (
    <AuthContext.Provider value={{ token, role, isTestAccount, userId, needsProfileSetup, loading, login, logout, selectRole, clearNeedsProfileSetup,
      driverOnboardingSeen, driverOnboardingPending, markDriverOnboardingSeen,
      accountDeletion, deletionNotice,
      beginAccountDeletion: () => deletionFlowRef.current.begin(token),
      retryAccountDeletion: () => deletionFlowRef.current.retry(),
      exitUnconfirmedDeletion: () => deletionFlowRef.current.exitUnconfirmed(),
      dismissBlockedDeletion: () => deletionFlowRef.current.dismissBlocked(),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
