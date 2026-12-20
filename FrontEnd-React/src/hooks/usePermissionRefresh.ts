import { useCallback, useEffect, useRef } from "react";
import { authApi } from "../redux/api/authApi";
import { useAppDispatch, useAppSelector } from "../redux/hooks";
import { profileLoaded } from "../redux/slices/authSlice";

/** The least time between two looks at the session, whatever the window does. */
const EVERY_MS = 15_000;

/**
 * Reads the session once more and stores it only when something in it changed: what the person may do, and what the screens show of them and
 * of their school (name, role, the school's name). For the window being opened again (below) and for the live line, when somebody changes
 * any of it (hooks/useLiveNotifications.ts).
 */
export function useReadSessionAgain() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const tenant = useAppSelector((state) => state.auth.tenant);
  const seen = useRef<string>("");
  seen.current = JSON.stringify([user, tenant]);
  const signedIn = !!user && user.role !== "super_admin";
  const allowed = useRef(signedIn);
  allowed.current = signedIn;

  return useCallback(async () => {
    if (!allowed.current) return;
    try {
      const res = await dispatch(authApi.endpoints.getMe.initiate(undefined, { forceRefetch: true, subscribe: false })).unwrap();
      if (JSON.stringify([res.data.user, res.data.tenant]) !== seen.current) dispatch(profileLoaded(res.data));
    } catch {
      // A session that is over was already ended by the request layer; a server that cannot be reached is tried again next time.
    }
  }, [dispatch]);
}

/**
 * Keeps what the signed-in person may do up to date (the school's Permissions page): when the window is opened again (a tab brought back, the
 * laptop woken) the session is read once more, so a box the school ticked or cleared reaches the menu without signing in again. The server
 * checks every request by the school's current list anyway; this only keeps the menu and the pages honest. Nothing is stored when nothing changed.
 */
export function usePermissionRefresh() {
  const user = useAppSelector((state) => state.auth.user);
  const signedIn = !!user && user.role !== "super_admin";
  const readAgain = useReadSessionAgain();
  const last = useRef(0);

  // The posts a person holds (class teacher...) are each board's own, so another board is another menu.
  const mediumId = useAppSelector((state) => state.medium.mediumId);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!signedIn || shown.current === mediumId) return;
    shown.current = mediumId;
    void readAgain();
  }, [mediumId, readAgain, signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    const look = () => {
      if (document.visibilityState !== "visible" || Date.now() - last.current < EVERY_MS) return;
      last.current = Date.now();
      void readAgain();
    };
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [readAgain, signedIn]);
}
