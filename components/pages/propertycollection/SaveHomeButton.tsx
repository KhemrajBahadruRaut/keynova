"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Heart, LoaderCircle } from "lucide-react";
import {
  clearPropertyAccess,
  PROPERTY_ACCESS_CHANGED_EVENT,
  readPropertyAccess,
  type StoredPropertyAccess,
} from "@/lib/property-access";
import {
  fetchVisitorProfile,
  toggleVisitorSavedHome,
  VisitorAccountError,
} from "@/lib/visitor-account";

let savedHomesCache: { token: string; ids: number[] } | null = null;
let savedHomesRequest: { token: string; promise: Promise<number[]> } | null = null;

function loadSavedHomeIds(token: string) {
  if (savedHomesCache?.token === token) return Promise.resolve(savedHomesCache.ids);
  if (savedHomesRequest?.token === token) return savedHomesRequest.promise;

  const promise = fetchVisitorProfile(token)
    .then((profile) => {
      const ids = profile.saved_homes.map((home) => home.id);
      savedHomesCache = { token, ids };
      return ids;
    })
    .catch((error: unknown) => {
      if (savedHomesRequest?.token === token) savedHomesRequest = null;
      throw error;
    });
  savedHomesRequest = { token, promise };
  return promise;
}

export default function SaveHomeButton({
  propertyId,
  propertyName,
}: {
  propertyId: number;
  propertyName: string;
}) {
  const router = useRouter();
  const [access, setAccess] = useState<StoredPropertyAccess | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const sync = () => {
      const nextAccess = readPropertyAccess();
      setAccess(nextAccess);
      if (!nextAccess) {
        savedHomesCache = null;
        setSaved(false);
        return;
      }
      loadSavedHomeIds(nextAccess.token)
        .then((ids) => {
          if (active) setSaved(ids.includes(propertyId));
        })
        .catch((error: unknown) => {
          if (active && error instanceof VisitorAccountError && error.status === 401) {
            clearPropertyAccess();
            savedHomesCache = null;
            setAccess(null);
            setSaved(false);
          }
        });
    };
    sync();
    window.addEventListener(PROPERTY_ACCESS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      active = false;
      window.removeEventListener(PROPERTY_ACCESS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [propertyId]);

  async function toggle() {
    if (!access) {
      router.push("/profile");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const nextIds = await toggleVisitorSavedHome(access.token, propertyId, !saved);
      savedHomesCache = { token: access.token, ids: nextIds };
      setSaved(nextIds.includes(propertyId));
      setMessage(nextIds.includes(propertyId) ? "Saved to your profile" : "Removed from saved homes");
      window.dispatchEvent(new Event(PROPERTY_ACCESS_CHANGED_EVENT));
    } catch (error) {
      if (error instanceof VisitorAccountError && error.status === 401) {
        clearPropertyAccess();
        savedHomesCache = null;
        setAccess(null);
        setSaved(false);
        setMessage("Your session expired. Sign in to save this home.");
      } else {
        setMessage(error instanceof Error ? error.message : "Unable to update saved homes.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-label={access ? `${saved ? "Remove" : "Save"} ${propertyName}` : `Sign in to save ${propertyName}`}
        aria-pressed={saved}
        title={saved ? "Remove from Saved Homes" : "Save this home"}
        className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#003251] shadow-md transition hover:bg-slate-50 disabled:opacity-60"
      >
        {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : (
          <Heart className={`h-4 w-4 ${saved ? "fill-current text-[#003251]" : ""}`} aria-hidden="true" />
        )}
      </button>
      <span className="sr-only" aria-live="polite">{message}</span>
    </>
  );
}
