"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/app/data/AuthContext";
import { getUserProfile } from "@/app/data/userProfiles";
import {
  acceptFollowRequest,
  declineFollowRequest,
  getFollowers,
  getPendingFollowRequests,
  removeFollower,
  type PendingFollowRequest,
} from "@/app/data/follows";

type ListedFollower = PendingFollowRequest & {
  displayName: string;
  username: string | null;
};

type FollowTab = "requests" | "followers";

export default function FollowersPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<FollowTab>("requests");
  const [requests, setRequests] = useState<ListedFollower[]>([]);
  const [followers, setFollowers] = useState<ListedFollower[]>([]);
  const [loadedUid, setLoadedUid] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ uid: string; message: string } | null>(null);
  const [actionError, setActionError] = useState("");
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const creatorUid = user?.uid;
    if (!creatorUid) return;

    let cancelled = false;
    void Promise.all([
      getPendingFollowRequests(creatorUid),
      getFollowers(creatorUid),
    ])
      .then(async ([pending, currentFollowers]) => {
        const relationships = [...pending, ...currentFollowers];
        const uniqueUids = [...new Set(relationships.map((item) => item.followerUid))];
        const profiles = await Promise.all(
          uniqueUids.map((followerUid) =>
            getUserProfile(followerUid, false).catch(() => null),
          ),
        );
        const profileByUid = new Map(
          uniqueUids.map((followerUid, index) => [followerUid, profiles[index]] as const),
        );
        const describe = (item: PendingFollowRequest): ListedFollower => {
          const profile = profileByUid.get(item.followerUid);
          return {
            ...item,
            displayName: profile?.displayName ?? "Private member",
            username: profile?.username ?? null,
          };
        };

        if (cancelled) return;
        setRequests(pending.map(describe));
        setFollowers(currentFollowers.map(describe));
        setLoadError(null);
        setLoadedUid(creatorUid);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error("Could not load creator follow management:", {
          creatorUid,
          error,
        });
        setLoadError({
          uid: creatorUid,
          message: "We couldn't load your follow requests and followers. Please try again.",
        });
        setLoadedUid(creatorUid);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid, reloadKey]);

  async function runAction(
    followerUid: string,
    action: "accept" | "decline" | "remove",
  ) {
    const creatorUid = user?.uid;
    if (!creatorUid || busyUid) return;

    setBusyUid(followerUid);
    setActionError("");
    try {
      if (action === "accept") await acceptFollowRequest(creatorUid, followerUid);
      if (action === "decline") await declineFollowRequest(creatorUid, followerUid);
      if (action === "remove") await removeFollower(creatorUid, followerUid);
      setLoadedUid(null);
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      console.error("Could not update creator follower:", {
        creatorUid,
        followerUid,
        action,
        error,
      });
      setActionError(
        error instanceof Error
          ? error.message
          : "We couldn't update this follow. Please try again.",
      );
    } finally {
      setBusyUid(null);
    }
  }

  const isLoading = !user || loadedUid !== user.uid;
  const visibleLoadError = user && loadError?.uid === user.uid ? loadError.message : "";
  const listedItems = activeTab === "requests" ? requests : followers;

  return (
    <div className="mx-auto min-w-0 max-w-5xl">
      <p className="text-sm font-medium text-[#9277a8]">Creator workspace</p>
      <h1 className="mt-1 font-serif text-3xl text-[#30283a] sm:text-4xl">Followers</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#827a89]">
        Review requests when your profile is private, or manage people who already follow you.
      </p>

      <div className="mt-7 flex gap-2 border-b border-[#e9e3eb]" role="tablist" aria-label="Follower management">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "requests"}
          onClick={() => setActiveTab("requests")}
          className={`min-h-11 border-b-2 px-4 text-sm ${activeTab === "requests" ? "border-[#75558c] font-medium text-[#75558c]" : "border-transparent text-[#827a89]"}`}
        >
          Requests ({requests.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "followers"}
          onClick={() => setActiveTab("followers")}
          className={`min-h-11 border-b-2 px-4 text-sm ${activeTab === "followers" ? "border-[#75558c] font-medium text-[#75558c]" : "border-transparent text-[#827a89]"}`}
        >
          Following you ({followers.length})
        </button>
      </div>

      {visibleLoadError && (
        <div role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p>{visibleLoadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoadedUid(null);
              setReloadKey((key) => key + 1);
            }}
            className="mt-2 font-medium underline"
          >
            Try again
          </button>
        </div>
      )}
      {actionError && <p role="alert" className="mt-5 text-sm text-red-700">{actionError}</p>}

      {isLoading ? (
        <div role="status" className="mt-6 rounded-3xl border border-[#e9e3eb] bg-white p-8 text-sm text-[#827a89]">
          Loading your followers...
        </div>
      ) : visibleLoadError ? null : listedItems.length === 0 ? (
        <section className="mt-6 rounded-3xl border border-dashed border-[#dcd2e2] bg-white px-6 py-12 text-center">
          <h2 className="font-serif text-2xl text-[#59406f]">
            {activeTab === "requests" ? "No pending requests" : "No followers yet"}
          </h2>
          <p className="mt-2 text-sm text-[#827a89]">
            {activeTab === "requests"
              ? "New requests will appear here when your profile is private."
              : "People who follow your profile will appear here."}
          </p>
        </section>
      ) : (
        <ul className="mt-6 space-y-3">
          {listedItems.map((follower) => (
            <li key={follower.followerUid} className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e9e3eb] bg-white p-4 sm:p-5">
              <div className="min-w-0">
                <p className="break-words font-medium text-[#30283a]">{follower.displayName}</p>
                {follower.username ? (
                  <p className="mt-1 text-sm text-[#827a89]">@{follower.username}</p>
                ) : (
                  <p className="mt-1 text-xs text-[#a098a5]">Private member · {follower.followerUid.slice(0, 8)}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {activeTab === "requests" ? (
                  <>
                    <button
                      type="button"
                      disabled={busyUid === follower.followerUid}
                      onClick={() => void runAction(follower.followerUid, "decline")}
                      className="min-h-10 rounded-full border border-[#dcd2e2] px-4 text-sm font-medium text-[#75558c] hover:bg-[#f7f3f8] disabled:opacity-50"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={busyUid === follower.followerUid}
                      onClick={() => void runAction(follower.followerUid, "accept")}
                      className="min-h-10 rounded-full bg-[#75558c] px-4 text-sm font-medium text-white hover:bg-[#59406f] disabled:opacity-50"
                    >
                      {busyUid === follower.followerUid ? "Saving..." : "Accept"}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busyUid === follower.followerUid}
                    onClick={() => void runAction(follower.followerUid, "remove")}
                    className="min-h-10 rounded-full border border-[#dcd2e2] px-4 text-sm font-medium text-[#75558c] hover:bg-[#f7f3f8] disabled:opacity-50"
                  >
                    {busyUid === follower.followerUid ? "Removing..." : "Remove follower"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
