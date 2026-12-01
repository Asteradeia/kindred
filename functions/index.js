"use strict";

import { getFirestore, FieldPath, FieldValue } from "firebase-admin/firestore";
import { initializeApp } from "firebase-admin/app";
import { createHash } from "node:crypto";
import { HttpsError, onCall } from "firebase-functions/v2/https";

initializeApp();
const db = getFirestore();

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_CALLS = 30;
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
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

export const getPublicCommissionListings = onCall(
  {
    enforceAppCheck: !runningInEmulator,
    maxInstances: 5,
    timeoutSeconds: 15,
  },
  async (request) => {
    const ipAddress = request.rawRequest.ip || "unknown";
    const rateLimitKey = createHash("sha256").update(`commission-feed:${ipAddress}`).digest("hex");
    await applyCallerRateLimit(rateLimitKey);

    const listingsSnapshot = await db.collection("commissionListings")
      .where("status", "==", "published")
      .orderBy(FieldPath.documentId())
      .limit(100)
      .get();
    const creatorUids = [...new Set(listingsSnapshot.docs
      .map((listing) => listing.get("creatorUid"))
      .filter((uid) => typeof uid === "string" && UID_PATTERN.test(uid)))];
    if (creatorUids.length === 0) return { listings: [] };

    const profiles = await db.getAll(...creatorUids.map((uid) => db.collection("users").doc(uid)));
    const publicCreators = new Set(profiles
      .filter((profile) => profile.exists
        && profile.get("profileComplete") === true
        && (profile.get("profileVisibility") === undefined || profile.get("profileVisibility") === "public"))
      .map((profile) => profile.id));

    return {
      listings: listingsSnapshot.docs
        .filter((listing) => publicCreators.has(listing.get("creatorUid")))
        .map((listing) => {
          const data = listing.data();
          return {
            id: listing.id,
            creatorUid: data.creatorUid,
            creatorName: data.creatorName,
            creatorUsername: data.creatorUsername,
            title: data.title,
            description: data.description,
            coverImagePath: data.coverImagePath ?? null,
            galleryImagePaths: data.galleryImagePaths ?? [],
            category: data.category,
            tags: data.tags ?? [],
            themes: data.themes ?? [],
            styles: data.styles ?? [],
            priceType: data.priceType,
            startingPrice: data.startingPrice ?? null,
            basePrice: data.basePrice ?? data.startingPrice ?? null,
            packages: data.packages ?? [],
            turnaround: data.turnaround ?? "",
            turnaroundAmount: data.turnaroundAmount ?? null,
            turnaroundUnit: data.turnaroundUnit ?? "days",
            revisionPolicy: data.revisionPolicy ?? "",
            licensingTerms: data.licensingTerms ?? "",
            terms: data.terms ?? "",
            additionalOptions: data.additionalOptions ?? [],
            optionGroups: data.optionGroups ?? [],
            extras: data.extras ?? [],
            availability: data.availability,
            status: data.status,
            formFields: data.formFields ?? [],
          };
        }),
    };
  },
);

export const getPublicShopProducts = onCall(
  {
    enforceAppCheck: !runningInEmulator,
    maxInstances: 5,
    timeoutSeconds: 15,
  },
  async (request) => {
    const ipAddress = request.rawRequest.ip || "unknown";
    const rateLimitKey = createHash("sha256").update(`shop-products:${ipAddress}`).digest("hex");
    await applyCallerRateLimit(rateLimitKey);

    const productsSnapshot = await db.collection("shopProducts")
      .where("status", "==", "published")
      .orderBy(FieldPath.documentId())
      .limit(100)
      .get();
    const creatorUids = [...new Set(productsSnapshot.docs
      .map((product) => product.get("creatorUid"))
      .filter((uid) => typeof uid === "string" && UID_PATTERN.test(uid)))];
    if (creatorUids.length === 0) return { products: [] };

    const profiles = await db.getAll(...creatorUids.map((uid) => db.collection("users").doc(uid)));
    const publicCreators = new Set(profiles
      .filter((profile) => profile.exists
        && profile.get("profileComplete") === true
        && (profile.get("profileVisibility") === undefined || profile.get("profileVisibility") === "public"))
      .map((profile) => profile.id));

    return {
      products: productsSnapshot.docs
        .filter((product) => publicCreators.has(product.get("creatorUid")))
        .map((product) => {
          const data = product.data();
          return {
            id: product.id,
            creatorUid: data.creatorUid,
            creatorName: data.creatorName,
            creatorUsername: data.creatorUsername,
            title: data.title,
            description: data.description,
            imagePath: data.imagePath ?? null,
            category: data.category,
            type: data.type,
            price: data.price,
            quantityAvailable: data.quantityAvailable,
            variations: data.variations ?? [],
            turnaroundAmount: data.turnaroundAmount ?? null,
            turnaroundUnit: data.turnaroundUnit ?? null,
            status: data.status,
          };
        }),
    };
  },
);

function requireCommissionRequestId(requestId) {
  if (typeof requestId !== "string" || !REQUEST_ID_PATTERN.test(requestId)) {
    throw new HttpsError("invalid-argument", "A valid commission request ID is required.");
  }
  return requestId;
}

function validateCommissionQuote(quote) {
  const allowedKeys = [
    "price", "scope", "estimatedStartDate", "estimatedCompletionDate",
    "revisionsIncluded", "notes",
  ];
  if (!quote || typeof quote !== "object" || Array.isArray(quote)
    || Object.keys(quote).some((key) => !allowedKeys.includes(key))
    || !Number.isFinite(quote.price) || quote.price <= 0
    || typeof quote.scope !== "string" || quote.scope.trim().length === 0 || quote.scope.length > 5000
    || typeof quote.estimatedStartDate !== "string"
    || typeof quote.estimatedCompletionDate !== "string"
    || !Number.isInteger(quote.revisionsIncluded) || quote.revisionsIncluded < 0 || quote.revisionsIncluded > 100
    || (quote.notes !== undefined && (typeof quote.notes !== "string" || quote.notes.length > 2000))) {
    throw new HttpsError("invalid-argument", "Enter a valid price, scope, dates and revision allowance.");
  }
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const start = Date.parse(`${quote.estimatedStartDate}T00:00:00.000Z`);
  const completion = Date.parse(`${quote.estimatedCompletionDate}T00:00:00.000Z`);
  if (!datePattern.test(quote.estimatedStartDate)
    || !datePattern.test(quote.estimatedCompletionDate)
    || !Number.isFinite(start)
    || !Number.isFinite(completion)
    || new Date(start).toISOString().slice(0, 10) !== quote.estimatedStartDate
    || new Date(completion).toISOString().slice(0, 10) !== quote.estimatedCompletionDate
    || completion < start) {
    throw new HttpsError("invalid-argument", "Estimated completion must be on or after the estimated start date.");
  }
  return {
    price: quote.price,
    scope: quote.scope.trim(),
    estimatedStartDate: quote.estimatedStartDate,
    estimatedCompletionDate: quote.estimatedCompletionDate,
    revisionsIncluded: quote.revisionsIncluded,
    notes: (quote.notes ?? "").trim(),
  };
}

export const sendCommissionQuote = onCall(
  {
    enforceAppCheck: !runningInEmulator,
    maxInstances: 5,
    timeoutSeconds: 15,
  },
  async (call) => {
    const callerUid = call.auth?.uid;
    if (!callerUid) throw new HttpsError("unauthenticated", "Sign in to send a quote.");
    const requestId = requireCommissionRequestId(call.data?.requestId);
    const quote = validateCommissionQuote(call.data?.quote);
    await applyCallerRateLimit(callerUid);

    const requestRef = db.collection("commissionRequests").doc(requestId);
    const messageRef = requestRef.collection("messages").doc();
    await db.runTransaction(async (transaction) => {
      const requestSnapshot = await transaction.get(requestRef);
      if (!requestSnapshot.exists) throw new HttpsError("not-found", "Commission request not found.");
      const request = requestSnapshot.data();
      if (request.creatorUid !== callerUid) throw new HttpsError("permission-denied", "Only the creator can quote this request.");
      if (!["submitted", "underDiscussion", "quoteSent"].includes(request.status)) {
        throw new HttpsError("failed-precondition", "This request cannot receive a quote in its current state.");
      }
      transaction.create(messageRef, {
        senderUid: callerUid,
        type: "quote",
        quote,
        createdAt: FieldValue.serverTimestamp(),
      });
      transaction.update(requestRef, {
        status: "quoteSent",
        currentQuoteId: messageRef.id,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    return { quoteId: messageRef.id };
  },
);

export const acceptCommissionQuote = onCall(
  {
    enforceAppCheck: !runningInEmulator,
    maxInstances: 5,
    timeoutSeconds: 15,
  },
  async (call) => {
    const callerUid = call.auth?.uid;
    if (!callerUid) throw new HttpsError("unauthenticated", "Sign in to accept a quote.");
    const requestId = requireCommissionRequestId(call.data?.requestId);
    if (typeof call.data?.quoteId !== "string" || !REQUEST_ID_PATTERN.test(call.data.quoteId)) {
      throw new HttpsError("invalid-argument", "A valid quote ID is required.");
    }
    await applyCallerRateLimit(callerUid);

    const requestRef = db.collection("commissionRequests").doc(requestId);
    const orderRef = db.collection("commissionOrders").doc(requestId);
    const quoteRef = requestRef.collection("messages").doc(call.data.quoteId);
    return db.runTransaction(async (transaction) => {
      const [requestSnapshot, orderSnapshot] = await Promise.all([
        transaction.get(requestRef),
        transaction.get(orderRef),
      ]);
      if (!requestSnapshot.exists) throw new HttpsError("not-found", "Commission request not found.");
      const request = requestSnapshot.data();
      if (request.requesterUid !== callerUid) throw new HttpsError("permission-denied", "Only the customer can accept this quote.");
      if (request.status === "accepted" && request.orderId === orderRef.id
        && request.acceptedQuoteId === quoteRef.id && orderSnapshot.exists) {
        return { orderId: orderRef.id, alreadyAccepted: true };
      }
      if (request.status !== "quoteSent" || request.currentQuoteId !== quoteRef.id) {
        throw new HttpsError("failed-precondition", "This quote is no longer awaiting a response.");
      }
      if (orderSnapshot.exists) throw new HttpsError("already-exists", "An order already exists for this request.");

      const quoteSnapshot = await transaction.get(quoteRef);
      if (!quoteSnapshot.exists || quoteSnapshot.get("type") !== "quote"
        || quoteSnapshot.get("senderUid") !== request.creatorUid) {
        throw new HttpsError("failed-precondition", "The current quote could not be verified.");
      }
      const acceptedQuote = quoteSnapshot.get("quote");
      transaction.create(orderRef, {
        requestId,
        listingId: request.listingId,
        listingTitle: request.listingTitle,
        requesterUid: request.requesterUid,
        creatorUid: request.creatorUid,
        listingSnapshot: request.listingSnapshot ?? null,
        selectedOptions: request.selectedOptions ?? [],
        selectedExtras: request.selectedExtras ?? [],
        formAnswers: request.formAnswers ?? {},
        initialMessage: request.initialMessage,
        acceptedQuote,
        acceptedQuoteId: quoteRef.id,
        estimatedStartDate: acceptedQuote.estimatedStartDate,
        estimatedCompletionDate: acceptedQuote.estimatedCompletionDate,
        status: "accepted",
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(requestRef, {
        status: "accepted",
        orderId: orderRef.id,
        acceptedQuoteId: quoteRef.id,
        acceptedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { orderId: orderRef.id, alreadyAccepted: false };
    });
  },
);

export const declineCommissionQuote = onCall(
  {
    enforceAppCheck: !runningInEmulator,
    maxInstances: 5,
    timeoutSeconds: 15,
  },
  async (call) => {
    const callerUid = call.auth?.uid;
    if (!callerUid) throw new HttpsError("unauthenticated", "Sign in to decline a quote.");
    const requestId = requireCommissionRequestId(call.data?.requestId);
    if (typeof call.data?.quoteId !== "string" || !REQUEST_ID_PATTERN.test(call.data.quoteId)) {
      throw new HttpsError("invalid-argument", "A valid quote ID is required.");
    }
    await applyCallerRateLimit(callerUid);

    const requestRef = db.collection("commissionRequests").doc(requestId);
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(requestRef);
      if (!snapshot.exists) throw new HttpsError("not-found", "Commission request not found.");
      const request = snapshot.data();
      if (request.requesterUid !== callerUid) throw new HttpsError("permission-denied", "Only the customer can decline this quote.");
      if (request.status !== "quoteSent" || request.currentQuoteId !== call.data.quoteId) {
        throw new HttpsError("failed-precondition", "This quote is no longer awaiting a response.");
      }
      transaction.update(requestRef, {
        status: "declined",
        declinedQuoteId: call.data.quoteId,
        declinedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    return { status: "declined" };
  },
);
