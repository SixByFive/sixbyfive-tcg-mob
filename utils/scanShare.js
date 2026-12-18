// utils/scanShare.js
// Whether this user allows their scan photos to be kept to improve matching. Stored on the device, per user.
// null = not asked yet. Nothing is shared unless it is exactly true.
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useState } from "react";

const keyFor = (userId) => `scan_share_${String(userId).replace(/[^A-Za-z0-9._-]/g, "_")}`;

export async function getScanShare(userId) {
  const value = await SecureStore.getItemAsync(keyFor(userId));
  return value === "yes" ? true : value === "no" ? false : null;
}

export async function setScanShare(userId, allowed) {
  await SecureStore.setItemAsync(keyFor(userId), allowed ? "yes" : "no");
}

/** `[share, choose]`: share is undefined while loading, null when the user has not been asked. */
export function useScanShare(userId) {
  const [share, setShare] = useState(undefined);

  useEffect(() => {
    let live = true;
    setShare(undefined);
    if (userId) {
      getScanShare(userId)
        .catch(() => null)
        .then((value) => live && setShare(value));
    }
    return () => {
      live = false;
    };
  }, [userId]);

  const choose = useCallback(
    (allowed) => {
      setShare(allowed);
      if (userId) setScanShare(userId, allowed).catch(() => {}); // unsaved just means being asked again
    },
    [userId],
  );

  return [share, choose];
}
