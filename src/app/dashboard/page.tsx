"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/data/AuthContext";
import DashboardWidgetGrid from "./DashboardWidgetGrid";
import WidgetLibrary from "./WidgetLibrary";
import { getDashboardPreferences, saveDashboardPreferences } from "@/lib/dashboard/dashboardPreferences";
import {
  DEFAULT_DASHBOARD_PREFERENCES,
  type DashboardPreferences,
  type DashboardWidgetId,
} from "@/lib/dashboard/dashboardWidgets";

type LoadState =
  | { uid: string; status: "loading" }
  | { uid: string; status: "ready" }
  | { uid: string; status: "fallback"; message: string };

type SaveState = "idle" | "saving" | "saved" | "error";

function firebaseErrorDetails(error: unknown) {
  if (!(error instanceof Error)) return { message: String(error) };
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  return { name: error.name, message: error.message, ...(code ? { code } : {}) };
}

function defaultPreferences(): DashboardPreferences {
  return {
    ...DEFAULT_DASHBOARD_PREFERENCES,
    widgetIds: [...DEFAULT_DASHBOARD_PREFERENCES.widgetIds],
    wideWidgetIds: [...DEFAULT_DASHBOARD_PREFERENCES.wideWidgetIds],
  };
}

export default function DashboardOverviewPage() {
  const { user, profile } = useAuth();
  const [preferences, setPreferences] = useState<DashboardPreferences>(defaultPreferences);
  const [loadState, setLoadState] = useState<LoadState>({ uid: "", status: "loading" });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveVersion = useRef(0);
  const uid = user?.uid;
  const isLoading = !uid || loadState.uid !== uid || loadState.status === "loading";
  const displayName = profile?.displayName.trim() || "creator";
  const canCustomize = loadState.uid === uid && loadState.status === "ready";

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    const path = `users/${uid}/private/dashboard`;

    void getDashboardPreferences(uid)
      .then((result) => {
        if (cancelled) return;
        setPreferences(result.preferences);
        if (result.source === "invalid") {
          console.warn("Saved dashboard preferences need recovery.", {
            uid,
            path,
            reason: result.reason,
          });
          setLoadState({ uid, status: "fallback", message: result.reason });
        } else {
          setLoadState({ uid, status: "ready" });
        }
        setSaveState("idle");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const details = firebaseErrorDetails(error);
        console.error("Dashboard preference read failed.", {
          uid,
          path,
          operation: "getDoc",
          ...details,
          error,
        });
        setPreferences(defaultPreferences());
        setLoadState({
          uid,
          status: "fallback",
          message: "We couldn't read your saved layout. Default widgets are showing; your saved layout has not been changed.",
        });
        setSaveState("idle");
      });

    return () => {
      cancelled = true;
    };
  }, [loadAttempt, uid]);

  function savePreferences(
    nextPreferences: DashboardPreferences,
    replaceFallback = false,
  ) {
    const canWrite =
      loadState.uid === uid &&
      (loadState.status === "ready" || (replaceFallback && loadState.status === "fallback"));
    if (!uid || !canWrite) return;

    setPreferences(nextPreferences);
    setSaveState("saving");
    const version = ++saveVersion.current;
    const write = saveQueue.current.then(
      () => saveDashboardPreferences(uid, nextPreferences),
      () => saveDashboardPreferences(uid, nextPreferences),
    );
    saveQueue.current = write;

    void write
      .then(() => {
        if (version !== saveVersion.current) return;
        setSaveState("saved");
        if (replaceFallback) setLoadState({ uid, status: "ready" });
      })
      .catch((error: unknown) => {
        console.error("Dashboard preference write failed.", {
          uid,
          path: `users/${uid}/private/dashboard`,
          operation: "setDoc",
          ...firebaseErrorDetails(error),
          error,
        });
        if (version === saveVersion.current) setSaveState("error");
      });
  }

  function retryLoad() {
    if (!uid) return;
    setSaveState("idle");
    setLoadState({ uid, status: "loading" });
    setLoadAttempt((attempt) => attempt + 1);
  }

  function addWidget(id: DashboardWidgetId) {
    if (!preferences.widgetIds.includes(id)) {
      savePreferences({ ...preferences, widgetIds: [...preferences.widgetIds, id] });
    }
  }

  function resetLayout() {
    savePreferences(defaultPreferences(), loadState.status === "fallback");
  }

  if (isLoading) {
    return (
      <div className="flex min-h-56 items-center justify-center rounded-3xl border border-[#e9e3eb] bg-white text-sm text-[#827a89]" role="status">
        Loading your overview...
      </div>
    );
  }

  return (
    <div className="mx-auto min-w-0 max-w-6xl">
      {loadState.status === "fallback" && (
        <section role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-950">
          <div className="min-w-0 flex-1">
            <p className="font-medium">Default widgets are showing</p>
            <p className="mt-1 leading-6">{loadState.message} No changes will be saved until the saved layout loads or you choose to replace it.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={retryLoad}
              className="min-h-10 rounded-full border border-amber-300 bg-white px-4 font-medium hover:bg-amber-100"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={resetLayout}
              disabled={saveState === "saving"}
              className="min-h-10 rounded-full bg-[#75558c] px-4 font-medium text-white hover:bg-[#59406f] disabled:opacity-60"
            >
              Replace with defaults
            </button>
          </div>
        </section>
      )}

      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#9277a8]">Overview</p>
          <h1 className="mt-1 break-words font-serif text-3xl text-[#30283a] sm:text-4xl">
            Welcome back, {displayName}!
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#827a89]">
            Shape a little space for your creative work and plans.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {saveState !== "idle" && (
            <p
              role={saveState === "error" ? "alert" : "status"}
              className={`text-sm ${saveState === "error" ? "text-red-700" : "text-[#827a89]"}`}
            >
              {saveState === "saving" && "Saving layout..."}
              {saveState === "saved" && "Layout saved"}
              {saveState === "error" && "Could not save layout."}
            </p>
          )}
          {saveState === "error" && (
            <button
              type="button"
              onClick={() => savePreferences(preferences, loadState.status === "fallback")}
              className="min-h-10 rounded-full border border-[#dcd2e2] px-4 text-sm font-medium text-[#75558c] hover:bg-[#f7f3f8]"
            >
              Retry save
            </button>
          )}
          {loadState.status !== "fallback" && (
            <button
              type="button"
              onClick={resetLayout}
              className="min-h-10 rounded-full border border-[#dcd2e2] bg-white px-4 text-sm font-medium text-[#75558c] transition hover:bg-[#f7f3f8]"
            >
              Restore default layout
            </button>
          )}
        </div>
      </div>

      <DashboardWidgetGrid
        preferences={preferences}
        onChange={savePreferences}
        disabled={!canCustomize}
      />
      <WidgetLibrary
        widgetIds={preferences.widgetIds}
        onAdd={addWidget}
        disabled={!canCustomize}
      />
    </div>
  );
}
