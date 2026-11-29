import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  DEFAULT_DASHBOARD_PREFERENCES,
  parseDashboardPreferences,
  type DashboardPreferences,
} from "./dashboardWidgets";

function dashboardPreferencesRef(uid: string) {
  return doc(db, "users", uid, "private", "dashboard");
}

export type DashboardPreferencesLoadResult =
  | { source: "saved" | "default"; preferences: DashboardPreferences }
  | { source: "invalid"; preferences: DashboardPreferences; reason: string };

export async function getDashboardPreferences(
  uid: string,
): Promise<DashboardPreferencesLoadResult> {
  const snapshot = await getDoc(dashboardPreferencesRef(uid));
  if (!snapshot.exists()) {
    return {
      source: "default",
      preferences: {
        ...DEFAULT_DASHBOARD_PREFERENCES,
        widgetIds: [...DEFAULT_DASHBOARD_PREFERENCES.widgetIds],
        wideWidgetIds: [...DEFAULT_DASHBOARD_PREFERENCES.wideWidgetIds],
      },
    };
  }

  const preferences = parseDashboardPreferences(snapshot.data());
  if (!preferences) {
    return {
      source: "invalid",
      preferences: {
        ...DEFAULT_DASHBOARD_PREFERENCES,
        widgetIds: [...DEFAULT_DASHBOARD_PREFERENCES.widgetIds],
        wideWidgetIds: [...DEFAULT_DASHBOARD_PREFERENCES.wideWidgetIds],
      },
      reason: "Your saved layout is out of date or invalid. It has not been changed.",
    };
  }

  return { source: "saved", preferences };
}

export async function saveDashboardPreferences(
  uid: string,
  preferences: DashboardPreferences,
): Promise<void> {
  await setDoc(dashboardPreferencesRef(uid), {
    ...parseDashboardPreferences(preferences),
    updatedAt: serverTimestamp(),
  });
}
