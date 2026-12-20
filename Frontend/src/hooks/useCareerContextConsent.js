import { useState, useRef, useCallback, useEffect } from "react";
import {
  CONSENT_CATEGORY_METADATA,
  DEFAULT_DENY_PERMISSIONS,
  SUPPORTED_CONSENT_KEYS,
  getContextConsent,
  updateContextConsent,
} from "../services/careerContextConsentService.js";

/**
 * Manages persisted Career Strategist data-sharing consent preferences.
 * Never infers granted permissions from optimistic state; only confirmed server
 * responses update `permissions` and `isVerified`.
 */
export function useCareerContextConsent({ onUnauthorized } = {}) {
  const [permissions, setPermissions] = useState(DEFAULT_DENY_PERMISSIONS);
  const [isPersisted, setIsPersisted] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [savingCategories, setSavingCategories] = useState({});
  const [isRevokingAll, setIsRevokingAll] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [saveError, setSaveError] = useState(null);

  const isMountedRef = useRef(true);
  const abortRef = useRef(null);
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const loadConsent = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setLoadError(null);

    try {
      const res = await getContextConsent({
        signal: controller.signal,
        onUnauthorized: onUnauthorizedRef.current,
      });
      if (!isMountedRef.current || controller.signal.aborted) return null;

      setPermissions(res.permissions);
      setIsPersisted(res.isPersisted);
      setUpdatedAt(res.updatedAt);
      setIsVerified(true);
      setIsLoading(false);
      return res;
    } catch (err) {
      if (!isMountedRef.current || err?.isAborted || controller.signal.aborted) return null;
      setPermissions(DEFAULT_DENY_PERMISSIONS);
      setIsVerified(false);
      setIsLoading(false);
      setLoadError(err);
      return null;
    }
  }, []);

  const toggleCategory = useCallback(async (categoryKey, nextEnabled) => {
    if (!SUPPORTED_CONSENT_KEYS.includes(categoryKey)) return null;

    setSaveError(null);
    setSavingCategories((prev) => ({ ...prev, [categoryKey]: true }));

    try {
      const res = await updateContextConsent({
        permissions: { [categoryKey]: Boolean(nextEnabled) },
        onUnauthorized: onUnauthorizedRef.current,
      });
      if (!isMountedRef.current) return null;

      setPermissions(res.permissions);
      setIsPersisted(res.isPersisted);
      setUpdatedAt(res.updatedAt);
      setIsVerified(true);
      setLoadError(null);
      return res;
    } catch (err) {
      if (!isMountedRef.current) return null;
      setSaveError(err);
      return null;
    } finally {
      if (isMountedRef.current) {
        setSavingCategories((prev) => {
          const next = { ...prev };
          delete next[categoryKey];
          return next;
        });
      }
    }
  }, []);

  const revokeAll = useCallback(async () => {
    setSaveError(null);
    setIsRevokingAll(true);

    try {
      const res = await updateContextConsent({
        permissions: DEFAULT_DENY_PERMISSIONS,
        onUnauthorized: onUnauthorizedRef.current,
      });
      if (!isMountedRef.current) return null;

      setPermissions(res.permissions);
      setIsPersisted(res.isPersisted);
      setUpdatedAt(res.updatedAt);
      setIsVerified(true);
      setLoadError(null);
      return res;
    } catch (err) {
      if (!isMountedRef.current) return null;
      setSaveError(err);
      return null;
    } finally {
      if (isMountedRef.current) {
        setIsRevokingAll(false);
      }
    }
  }, []);

  const enabledCategories = CONSENT_CATEGORY_METADATA.filter(
    (item) => permissions[item.key] === true
  );

  return {
    permissions,
    categories: CONSENT_CATEGORY_METADATA,
    enabledCategories,
    enabledCount: enabledCategories.length,
    isPersisted,
    isVerified,
    updatedAt,
    isLoading,
    savingCategories,
    isRevokingAll,
    loadError,
    saveError,
    loadConsent,
    toggleCategory,
    revokeAll,
    clearSaveError: () => setSaveError(null),
  };
}

export default useCareerContextConsent;
