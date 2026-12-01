"use strict";

import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { initializeApp } from "firebase-admin/app";
import { HttpsError, onCall } from "firebase-functions/v2/https";

initializeApp();
const db = getFirestore();

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_CALLS = 30;
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const runningInEmulator = process.env.FUNCTIONS_EMULATOR === "true";

async function applyCallerRateLimit(uid) {
  const rateLimitRef = db.collection("_internalRateLimits").doc(uid);
  const now = Date.now();

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(rateLimitRef);
    const current = snapshot.exists ? snapshot.data() : {};
    const previousWindowStart = Number(current.windowStartedAtMs);
    const inCurrentWindow = Number.isFinite(previousWindowStart)
      && now >= previousWindowStart
      && now - previousWindowStart < RATE_LIMIT_WINDOW_MS;
    const windowStartedAtMs = inCurrentWindow ? previousWindowStart : now;
    const callCount = inCurrentWindow ? Number(current.callCount) || 0 : 0;

    if (callCount >= RATE_LIMIT_MAX_CALLS) {
      throw new HttpsError(
        "resource-exhausted",
        "Too many profile-count requests. Try again shortly.",
      );
    }

    transaction.set(rateLimitRef, {
      windowStartedAtMs,
      callCount: callCount + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
}

async function canReadProfileCounts(callerUid, targetUid, profile) {
  if (callerUid === targetUid) return true;

  const visibility = profile.profileVisibility === undefined
    ? "public"
    : profile.profileVisibility;
  if (visibility === "public") return true;
  if (visibility !== "private") return false;

  const acceptedFollow = await db
    .collection("users")
    .doc(targetUid)
    .collection("followers")
    .doc(callerUid)
    .get();
  return acceptedFollow.exists && acceptedFollow.get("status") === "following";
}

async function getAggregateCounts(uid) {
  const followersQuery = db
    .collection("users")
    .doc(uid)
    .collection("followers")
    .where("status", "==", "following")
    .count();
  const followingQuery = db
    .collectionGroup("followers")
    .where("followerUid", "==", uid)
    .where("status", "==", "following")
    .count();

  const [followersSnapshot, followingSnapshot] = await Promise.all([
    followersQuery.get(),
    followingQuery.get(),
  ]);
  return {
    followersCount: followersSnapshot.data().count,
    followingCount: followingSnapshot.data().count,
  };
}

export const getProfileFollowCounts = onCall(
  {
    enforceAppCheck: !runningInEmulator,
    maxInstances: 5,
    timeoutSeconds: 15,
  },
  async (request) => {
    const callerUid = request.auth?.uid;
    if (!callerUid) {
      throw new HttpsError("unauthenticated", "Sign in to view follow counts.");
    }

    const data = request.data;
    if (
      !data
      || typeof data !== "object"
      || Array.isArray(data)
      || Object.keys(data).length !== 1
      || typeof data.targetUid !== "string"
      || !UID_PATTERN.test(data.targetUid)
    ) {
      throw new HttpsError("invalid-argument", "A valid targetUid is required.");
    }

    await applyCallerRateLimit(callerUid);

    const targetUid = data.targetUid;
    const profileSnapshot = await db.collection("users").doc(targetUid).get();
    if (!profileSnapshot.exists || profileSnapshot.get("profileComplete") !== true) {
      throw new HttpsError("not-found", "Profile not found.");
    }

    const profile = profileSnapshot.data();
    if (!(await canReadProfileCounts(callerUid, targetUid, profile))) {
      // Match the missing-profile response so private-profile existence cannot be enumerated.
      throw new HttpsError("not-found", "Profile not found.");
    }

    return getAggregateCounts(targetUid);
  },
);
