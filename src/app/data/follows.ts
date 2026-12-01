import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from "firebase/firestore";
import { db, getProfileFollowCountsCallable } from "@/lib/firebase";

export type FollowStatus = "none" | "pending" | "following";

export interface PendingFollowRequest {
  followerUid: string;
  createdAt: Timestamp | null;
}

export interface FollowCounts {
  followers: number;
  following: number;
}

/** Retrieves aggregate totals from the authenticated backend without reading edges. */
export async function getFollowCounts(uid: string): Promise<FollowCounts> {
  const { data } = await getProfileFollowCountsCallable({ targetUid: uid });
  if (
    !Number.isSafeInteger(data.followersCount)
    || data.followersCount < 0
    || !Number.isSafeInteger(data.followingCount)
    || data.followingCount < 0
  ) {
    throw new Error("The follow-count service returned invalid totals.");
  }
  return {
    followers: data.followersCount,
    following: data.followingCount,
  };
}

function followRef(creatorUid: string, followerUid: string) {
  return doc(db, "users", creatorUid, "followers", followerUid);
}

function firebaseErrorCode(error: unknown): string | null {
  return error instanceof Error && "code" in error && typeof error.code === "string"
    ? error.code
    : null;
}

export async function getFollowStatus(
  creatorUid: string,
  followerUid: string,
): Promise<FollowStatus> {
  const snapshot = await getDoc(followRef(creatorUid, followerUid));
  if (!snapshot.exists()) return "none";

  const status: unknown = snapshot.data().status;
  if (status === "pending" || status === "following") return status;
  throw new Error("The saved follow record has an invalid status.");
}

export async function followCreator(
  creatorUid: string,
  followerUid: string,
): Promise<Exclude<FollowStatus, "none">> {
  if (creatorUid === followerUid) {
    throw new Error("You cannot follow your own profile.");
  }

  const currentStatus = await getFollowStatus(creatorUid, followerUid);
  if (currentStatus !== "none") return currentStatus;

  const reference = followRef(creatorUid, followerUid);
  try {
    await setDoc(reference, {
      followerUid,
      status: "following",
      createdAt: serverTimestamp(),
    });
    return "following";
  } catch (error: unknown) {
    if (firebaseErrorCode(error) !== "permission-denied") throw error;

    await setDoc(reference, {
      followerUid,
      status: "pending",
      createdAt: serverTimestamp(),
    });
    return "pending";
  }
}

export async function getPendingFollowRequests(
  creatorUid: string,
): Promise<PendingFollowRequest[]> {
  const requests = query(
    collection(db, "users", creatorUid, "followers"),
    where("status", "==", "pending"),
  );
  const snapshot = await getDocs(requests);
  return snapshot.docs.map((request) => ({
    followerUid: request.id,
    createdAt: (request.data().createdAt as Timestamp | undefined) ?? null,
  }));
}

export async function getFollowers(
  creatorUid: string,
): Promise<PendingFollowRequest[]> {
  const followers = query(
    collection(db, "users", creatorUid, "followers"),
    where("status", "==", "following"),
  );
  const snapshot = await getDocs(followers);
  return snapshot.docs.map((follower) => ({
    followerUid: follower.id,
    createdAt: (follower.data().createdAt as Timestamp | undefined) ?? null,
  }));
}

export async function acceptFollowRequest(
  creatorUid: string,
  followerUid: string,
): Promise<void> {
  await updateDoc(followRef(creatorUid, followerUid), {
    status: "following",
    updatedAt: serverTimestamp(),
  });
}

export async function declineFollowRequest(
  creatorUid: string,
  followerUid: string,
): Promise<void> {
  await deleteDoc(followRef(creatorUid, followerUid));
}

export async function cancelFollowRequest(
  creatorUid: string,
  followerUid: string,
): Promise<void> {
  if (await getFollowStatus(creatorUid, followerUid) === "pending") {
    await deleteDoc(followRef(creatorUid, followerUid));
  }
}

export async function unfollowCreator(
  creatorUid: string,
  followerUid: string,
): Promise<void> {
  if (await getFollowStatus(creatorUid, followerUid) === "following") {
    await deleteDoc(followRef(creatorUid, followerUid));
  }
}

export async function removeFollower(
  creatorUid: string,
  followerUid: string,
): Promise<void> {
  await deleteDoc(followRef(creatorUid, followerUid));
}
