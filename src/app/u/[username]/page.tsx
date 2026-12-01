
"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { KindredPost } from "@/app/data/posts";
import { getPosts, getPostsForCreator, subscribeToCreatorPosts, subscribeToPosts } from "@/app/lib/sharedPosts";
import {
  getFollowedCreators,
  toggleFollow,
  subscribeToFollows,
} from "@/app/lib/follows";
import { getUserProfileByUsername } from "@/app/data/userProfiles";
import {
  getPublishedCommissionListingsForCreator,
  type CommissionListing,
} from "@/app/data/commissionData";
import { getPublishedShopProductsForCreator, type ShopProduct } from "@/app/data/shopProducts";
import SecureStorageImage from "@/components/SecureStorageImage";
import {
  addCreatorPortfolioItem,
  deleteCreatorPortfolioItem,
  getCreatorPortfolio,
  type CreatorPortfolioItem,
} from "@/app/data/portfolio";
import {
  cancelFollowRequest,
  followCreator,
  getFollowStatus as readFollowStatus,
  getFollowCounts,
  unfollowCreator,
  type FollowStatus,
} from "@/app/data/follows";
import { useAuth } from "@/app/data/AuthContext";
const creators = {
  mossandmoon: {
    name: "Moss & Moon",
    username: "mossandmoon",
    avatar: "M",
    banner: "a little space to create",
    bio: "Illustrator, plant enthusiast and collector of tiny things. I like drawing forests, little creatures, magical places and things that feel like they belong in a story.",
    interests: ["Illustration", "Fantasy", "Character design", "Nature", "Digital art"],
    posts: 128,
    followers: "2.4k",
    following: 316,
    color: "#e9e1f0",
    commissions: [
      { id: "1", title: "Fantasy character illustration", price: 45, category: "Illustration", status: "Open" },
    ],
    portfolio: ["Forest spirits", "Character studies", "Little magical creatures"],
  },
  papercrow: {
    name: "PaperCrow",
    username: "papercrow",
    avatar: "P",
    banner: "stories stitched from imagination",
    bio: "Writer of fantasy, strange little tales and stories about people who probably need therapy. Original worlds, characters and the occasional poem.",
    interests: ["Writing", "Fantasy", "Poetry", "Worldbuilding"],
    posts: 86,
    followers: "1.8k",
    following: 204,
    color: "#f2e1e2",
    commissions: [
      { id: "2", title: "Short story commission", price: 25, category: "Writing", status: "Open" },
      { id: "5", title: "Poetry written for you", price: 15, category: "Writing", status: "Open" },
    ],
    portfolio: ["The Hollow Crown", "A collection of poems", "Worldbuilding"],
  },
  littlefernstudio: {
    name: "Little Fern Studio",
    username: "littlefernstudio",
    avatar: "F",
    banner: "handmade with a little love",
    bio: "Making tiny woodland friends, crochet creatures, handmade gifts and soft little things. Everything is made slowly and with care.",
    interests: ["Crochet", "Handmade", "Crafts", "Cute things"],
    posts: 54,
    followers: 892,
    following: 172,
    color: "#e9eee4",
    commissions: [
      { id: "3", title: "Handmade crochet plushie", price: 35, category: "Handmade", status: "Open" },
    ],
    portfolio: ["Woodland creatures", "Tiny frogs", "Custom plushies"],
  },
  pixelwitch: {
    name: "PixelWitch",
    username: "pixelwitch",
    avatar: "W",
    banner: "small pixels, big worlds",
    bio: "Indie game developer and pixel artist. Creating tiny characters, little environments and cosy worlds for games.",
    interests: ["Pixel art", "Game development", "Indie games", "Animation"],
    posts: 72,
    followers: 1240,
    following: 245,
    color: "#e2e7f1",
    commissions: [
      { id: "4", title: "Pixel art character", price: 20, category: "Games & Digital", status: "Open" },
    ],
    portfolio: ["Pixel characters", "Game sprites", "Environment tiles"],
  },
  inkandivy: {
    name: "Ink & Ivy",
    username: "inkandivy",
    avatar: "I",
    banner: "words for feelings without names",
    bio: "Poetry, little pieces of prose and words for the things we don't always know how to say.",
    interests: ["Poetry", "Writing", "Literature", "Romance"],
    posts: 42,
    followers: 760,
    following: 158,
    color: "#f1eadc",
    commissions: [
      { id: "5", title: "Poetry written for you", price: 15, category: "Writing", status: "Open" },
    ],
    portfolio: ["Poetry collection", "Letters never sent", "Little verses"],
  },
  starlingstudio: {
    name: "Starling Studio",
    username: "starlingstudio",
    avatar: "S",
    banner: "dreamy things in soft colours",
    bio: "Illustrator creating dreamy portraits, expressive characters and soft-coloured artwork.",
    interests: ["Illustration", "Portraits", "Digital art", "Character art"],
    posts: 96,
    followers: "3.1k",
    following: 402,
    color: "#f0e2e9",
    commissions: [
      { id: "6", title: "Custom illustrated portrait", price: 60, category: "Illustration", status: "Open" },
    ],
    portfolio: ["Portraits", "Character illustrations", "Colour studies"],
  },
};

type Creator = (typeof creators)[keyof typeof creators] & {
  uid?: string;
  profileVisibility?: "public" | "private";
  avatarUrl?: string | null;
  bannerUrl?: string | null;
};

type CreatorLookupState = {
  username: string;
  status: "found" | "not-found" | "error";
  creator: Creator | null;
};

function CreatorProfileContent() {
  const params = useParams();
  const router = useRouter();
  const username = String(params.username).toLowerCase();
  const { user } = useAuth();

  const staticCreator = creators[username as keyof typeof creators] as
    | Creator
    | undefined;
  const [creatorLookup, setCreatorLookup] =
    useState<CreatorLookupState | null>(null);
  const [profileRetry, setProfileRetry] = useState(0);
  const creator = creatorLookup?.username === username
    ? creatorLookup.status === "found"
      ? creatorLookup.creator
      : creatorLookup.status === "not-found" ? staticCreator ?? null : undefined
    : undefined;
  const isLoadingRegisteredProfile =
    creatorLookup?.username !== username;

  useEffect(() => {
    let cancelled = false;
    void getUserProfileByUsername(username, user?.uid)
      .then((profile) => {
        if (cancelled) {
          return;
        }

        const registeredCreator: Creator | null = profile
          ? {
              uid: profile.uid,
              profileVisibility: profile.profileVisibility,
              name: profile.displayName,
              username: profile.username,
              avatar:
                profile.displayName.trim().charAt(0).toUpperCase() ||
                profile.username.charAt(0).toUpperCase(),
              banner: "A little space to create",
              avatarUrl: profile.avatarUrl,
              bannerUrl: profile.bannerUrl,
              bio: profile.about,
              interests: profile.interests,
              posts: 0,
              followers: 0,
              following: 0,
              color: "#e9e1f0",
              commissions: [],
              portfolio: [],
            }
          : null;

        setCreatorLookup({
          username,
          status: profile ? "found" : "not-found",
          creator: registeredCreator,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }

        console.error("Error loading public Kindred profile:", error);
        setCreatorLookup({ username, status: "error", creator: null });
      });

    return () => {
      cancelled = true;
    };
  }, [profileRetry, user?.uid, username]);

  const [followingLocal, setFollowingLocal] = useState(false);
  const [loadedFollowState, setLoadedFollowState] = useState<{
    creatorUid: string;
    followerUid: string;
    status: FollowStatus;
  } | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  const [followErrorState, setFollowErrorState] = useState<{
    creatorUid: string | null;
    message: string;
  } | null>(null);
  const [followCounts, setFollowCounts] = useState<{
    uid: string;
    followers: number;
    following: number;
  } | null>(null);
  const [countsLoading, setCountsLoading] = useState(true);
  const [countsError, setCountsError] = useState("");
  const [commissionState, setCommissionState] = useState<{
    uid: string;
    listings: CommissionListing[];
  } | null>(null);
  const [commissionsLoading, setCommissionsLoading] = useState(true);
  const [commissionsError, setCommissionsError] = useState("");
  const [commissionsRetry, setCommissionsRetry] = useState(0);
  const [shopProductState, setShopProductState] = useState<{ uid: string; products: ShopProduct[] } | null>(null);
  const [shopProductsLoading, setShopProductsLoading] = useState(true);
  const [shopProductsError, setShopProductsError] = useState("");
  const [shopProductsRetry, setShopProductsRetry] = useState(0);
  const followingCount = creator?.uid
    ? followCounts?.uid === creator.uid ? followCounts.following : null
    : creator?.following ?? 0;
  const followersCount = creator?.uid
    ? followCounts?.uid === creator.uid ? followCounts.followers : null
    : creator?.followers ?? 0;
  const commissionListings = creator?.uid
    ? commissionState?.uid === creator.uid ? commissionState.listings : []
    : creator?.commissions ?? [];
  const shopProducts = creator?.uid && shopProductState?.uid === creator.uid
    ? shopProductState.products
    : [];
  const isOwnProfile = Boolean(creator?.uid && creator.uid === user?.uid);
  const followStatus: FollowStatus | "loading" = creator?.uid && user?.uid && !isOwnProfile
    ? loadedFollowState?.creatorUid === creator.uid && loadedFollowState.followerUid === user.uid
      ? loadedFollowState.status
      : "loading"
    : "none";
  const followError = followErrorState?.creatorUid === (creator?.uid ?? null)
    ? followErrorState.message
    : "";
  const isPrivatePreview = Boolean(
    creator?.uid &&
    creator.profileVisibility === "private" &&
    !isOwnProfile &&
    followStatus !== "following",
  );

  const refreshFollowCounts = useCallback(async (uid: string) => {
    try {
      const counts = await getFollowCounts(uid);
      setFollowCounts({ uid, ...counts });
      setCountsError("");
    } catch (error: unknown) {
      console.error("Could not load creator follow counts:", error);
      setCountsError("We couldn't load follow counts. Please try again.");
    } finally {
      setCountsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!creator?.uid || isPrivatePreview || !user?.uid) return;
    // This starts an async Firestore read; state changes only after the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshFollowCounts(creator.uid);
    const uid = creator.uid;
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshFollowCounts(uid);
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [creator?.uid, isPrivatePreview, refreshFollowCounts, user?.uid]);

  useEffect(() => {
    if (!creator?.uid || isPrivatePreview) return;
    const uid = creator.uid;
    let cancelled = false;
    void getPublishedCommissionListingsForCreator(uid)
      .then((listings) => {
        if (!cancelled) {
          setCommissionState({ uid, listings });
          setCommissionsError("");
        }
      })
      .catch((error: unknown) => {
        console.error("Could not load creator commission listings:", error);
        if (!cancelled) setCommissionsError("We couldn't load commissions. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setCommissionsLoading(false);
      });
    return () => { cancelled = true; };
  }, [creator?.uid, isPrivatePreview, commissionsRetry]);

  useEffect(() => {
    if (!creator?.uid || isPrivatePreview) return;
    let cancelled = false;
    void getPublishedShopProductsForCreator(creator.uid)
      .then((products) => {
        if (cancelled) return;
        setShopProductState({ uid: creator.uid!, products });
        setShopProductsError("");
      })
      .catch((error: unknown) => {
        console.error("Could not load creator Shop products:", error);
        if (!cancelled) setShopProductsError("We couldn't load this creator's Shop products. Please try again.");
      })
      .finally(() => { if (!cancelled) setShopProductsLoading(false); });
    return () => { cancelled = true; };
  }, [creator?.uid, isPrivatePreview, shopProductsRetry]);
  const isFollowing = creator?.uid
    ? followStatus === "following"
    : followingLocal;

  useEffect(() => {
    if (!creator?.uid || !user?.uid || creator.uid === user.uid) return;

    const creatorUid = creator.uid;
    const followerUid = user.uid;
    let cancelled = false;
    void readFollowStatus(creatorUid, followerUid)
      .then((status) => {
        if (!cancelled) {
          setLoadedFollowState({ creatorUid, followerUid, status });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error("Could not load creator follow status:", error);
          setLoadedFollowState({ creatorUid, followerUid, status: "none" });
          setFollowErrorState({
            creatorUid,
            message: "We couldn't check your follow status. Please try again.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [creator?.uid, user?.uid]);

  useEffect(() => {
    if (creator?.uid) return;

    const refreshFollowing = () => {
      setFollowingLocal(getFollowedCreators().includes(username));
    };
    queueMicrotask(refreshFollowing);
    const unsubscribe = subscribeToFollows(refreshFollowing);
    return unsubscribe;
  }, [creator?.uid, username]);

  async function handleFollowAction() {
    setFollowErrorState(null);
    if (!creator?.uid) {
      setFollowingLocal(toggleFollow(username).includes(username));
      return;
    }
    if (!user?.uid) {
      router.push(`/login?redirect=${encodeURIComponent(`/u/${username}`)}`);
      return;
    }
    if (creator.uid === user.uid || followBusy || followStatus === "loading") return;

    setFollowBusy(true);
    try {
      if (followStatus === "pending") {
        await cancelFollowRequest(creator.uid, user.uid);
        setLoadedFollowState({ creatorUid: creator.uid, followerUid: user.uid, status: "none" });
      } else if (followStatus === "following") {
        await unfollowCreator(creator.uid, user.uid);
        setLoadedFollowState({ creatorUid: creator.uid, followerUid: user.uid, status: "none" });
      } else {
        const status = await followCreator(creator.uid, user.uid);
        setLoadedFollowState({ creatorUid: creator.uid, followerUid: user.uid, status });
      }
      await refreshFollowCounts(creator.uid);
    } catch (error: unknown) {
      console.error("Could not update creator follow:", error);
      setFollowErrorState({
        creatorUid: creator.uid,
        message: error instanceof Error
          ? error.message
          : "We couldn't update your follow. Please try again.",
      });
    } finally {
      setFollowBusy(false);
    }
  }

  const [activeTab, setActiveTab] = useState("Posts");
  const [allPosts, setAllPosts] = useState<KindredPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsError, setPostsError] = useState("");
  const [postsRetry, setPostsRetry] = useState(0);
  const [portfolioState, setPortfolioState] = useState<{
    uid: string;
    items: CreatorPortfolioItem[];
  } | null>(null);
  const portfolioItems = portfolioState && portfolioState.uid === creator?.uid
    ? portfolioState.items
    : [];
  const [portfolioTitle, setPortfolioTitle] = useState("");
  const [portfolioBusy, setPortfolioBusy] = useState(false);
  const [portfolioError, setPortfolioError] = useState("");
  const [portfolioLoading, setPortfolioLoading] = useState(true);
  const [portfolioRetry, setPortfolioRetry] = useState(0);
  const portfolioFileRef = useRef<HTMLInputElement>(null);
  const creatorPortfolioLoading = Boolean(creator?.uid && (portfolioLoading || portfolioState?.uid !== creator.uid));
  const creatorCommissionsLoading = Boolean(creator?.uid && (commissionsLoading || commissionState?.uid !== creator.uid));
  const creatorShopProductsLoading = Boolean(creator?.uid && (shopProductsLoading || shopProductState?.uid !== creator.uid));

  useEffect(() => {
    if (!creator?.uid || isPrivatePreview) return;
    const creatorUid = creator.uid;
    let cancelled = false;
    void getCreatorPortfolio(creatorUid)
      .then((items) => {
        if (!cancelled) {
          setPortfolioState({ uid: creatorUid, items });
          setPortfolioError("");
        }
      })
      .catch((error: unknown) => {
        console.error("Could not load creator portfolio:", error);
        if (!cancelled) {
          setPortfolioError("We couldn't load this portfolio. Please try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setPortfolioLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [creator?.uid, isPrivatePreview, portfolioRetry]);

  async function handleAddPortfolioItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!creator?.uid || !user?.uid || !isOwnProfile) return;
    const creatorUid = creator.uid;
    const file = portfolioFileRef.current?.files?.[0];
    if (!file) {
      setPortfolioError("Choose an image for this portfolio piece.");
      return;
    }

    setPortfolioBusy(true);
    setPortfolioError("");
    try {
      await addCreatorPortfolioItem(creatorUid, portfolioTitle, file);
      setPortfolioState({
        uid: creatorUid,
        items: await getCreatorPortfolio(creatorUid),
      });
      setPortfolioTitle("");
      if (portfolioFileRef.current) portfolioFileRef.current.value = "";
    } catch (error: unknown) {
      console.error("Could not add portfolio item:", error);
      setPortfolioError(error instanceof Error ? error.message : "We couldn't add this portfolio piece.");
    } finally {
      setPortfolioBusy(false);
    }
  }

  async function handleDeletePortfolioItem(item: CreatorPortfolioItem) {
    if (!creator?.uid || !isOwnProfile) return;
    const creatorUid = creator.uid;
    setPortfolioBusy(true);
    setPortfolioError("");
    try {
      await deleteCreatorPortfolioItem(creatorUid, item);
      setPortfolioState((current) => current && current.uid === creatorUid
        ? { ...current, items: current.items.filter((existing) => existing.id !== item.id) }
        : current);
    } catch (error: unknown) {
      console.error("Could not remove portfolio item:", error);
      setPortfolioError("We couldn't remove this portfolio piece. Please try again.");
    } finally {
      setPortfolioBusy(false);
    }
  }

  useEffect(() => {
    if (!creator || isPrivatePreview) return;

    const refreshPosts = () => {
      const loadPosts = creator.uid
        ? getPostsForCreator(creator.uid)
        : getPosts().then((posts) => posts.filter((post) =>
            post.username?.trim().toLowerCase() === username.trim().toLowerCase(),
          ));
      setPostsLoading(true);
      setPostsError("");
      void loadPosts
        .then((posts) => {
          setAllPosts(posts);
          setPostsLoading(false);
        })
        .catch((error: unknown) => {
          console.error("Could not load Kindred posts:", error);
          setPostsError("We couldn't load these posts. Please try again.");
          setPostsLoading(false);
        });
    };
    queueMicrotask(refreshPosts);

    const unsubscribe = creator.uid
      ? subscribeToCreatorPosts(creator.uid, refreshPosts)
      : subscribeToPosts(refreshPosts);
    return unsubscribe;
  }, [creator, isPrivatePreview, username, postsRetry]);

  const creatorPosts = isPrivatePreview
    ? []
    : allPosts.filter((post) => {
        const postUsername = post.username?.trim().toLowerCase();
        const profileUsername = username.trim().toLowerCase();
        return postUsername === profileUsername;
      });

  if (!creator && isLoadingRegisteredProfile) {
    return (
      <main
        className="flex min-h-[50vh] items-center justify-center bg-[#faf8f5] text-sm text-[#827a89]"
        role="status"
      >
        Loading creator profile...
      </main>
    );
  }

  if (!creator && creatorLookup?.status === "error") {
    return (
      <main
        className="flex min-h-[50vh] items-center justify-center bg-[#faf8f5] px-5 text-center text-sm text-[#827a89]"
        role="alert"
      >
        We couldn&apos;t load this profile. Please refresh the page to try again.
        <button type="button" className="ml-2 underline" onClick={() => setProfileRetry((value) => value + 1)}>Retry</button>
      </main>
    );
  }

  if (!creator) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-24 text-center text-[#30283a]">
        <h1 className="font-serif text-4xl">Creator not found</h1>
        <p className="mt-4 text-[#827a89]">
          We couldn&apos;t find this creative corner.
        </p>
        <Link
          href="/commissions"
          className="mt-6 inline-block rounded-full bg-[#75558c] px-6 py-3 text-white"
        >
          Explore creators
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#faf8f5] text-[#30283a]">
      <div className="mx-auto max-w-7xl px-5 py-10">
        {/* Banner */}
        <section
          style={{
            backgroundColor: creator.color,
          }}
          className="relative h-64 overflow-hidden rounded-[2rem] md:h-80"
        >
          {creator.bannerUrl && (
            <SecureStorageImage
              src={creator.bannerUrl}
              alt={`${creator.name} banner`}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="absolute left-12 top-12 text-5xl text-[#a98ebc]">✳</div>
          <div className="absolute right-20 top-16 text-5xl text-[#b69ac8]">✿</div>
          <div className="absolute bottom-8 right-12 font-serif text-xl italic text-[#9277a8] md:text-3xl">
            {creator.banner}
          </div>
        </section>

        {/* Profile heading */}
        <section className="relative px-4 pb-8">
          <div
            role="img"
            aria-label={`${creator.name} profile picture`}
            style={{
              backgroundColor: creator.color,
            }}
            className="relative -mt-16 flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-8 border-[#faf8f5] font-serif text-5xl text-[#75558c] md:h-40 md:w-40"
          >
            {creator.avatarUrl && (
              <SecureStorageImage
                src={creator.avatarUrl}
                alt={`${creator.name} profile picture`}
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            {creator.avatarUrl ? null : creator.avatar}
          </div>

          <div className="mt-4 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm text-[#827a89]">@{creator.username}</p>
              <h1 className="font-serif text-4xl md:text-5xl">{creator.name}</h1>
            </div>

            <div className="flex flex-wrap gap-3">
              {!isOwnProfile && (
                <button
                  type="button"
                  onClick={() => void handleFollowAction()}
                  disabled={followBusy || (Boolean(creator.uid) && followStatus === "loading")}
                  title={isFollowing ? "Unfollow creator" : undefined}
                  className={`rounded-full px-7 py-3 text-sm transition disabled:cursor-wait disabled:opacity-60 ${
                    isFollowing || followStatus === "pending"
                      ? "border border-[#dcd2e2] bg-white text-[#75558c]"
                      : "bg-[#75558c] text-white hover:bg-[#59406f]"
                  }`}
                >
                  {followBusy
                    ? "Updating..."
                    : creator.uid && !user
                      ? "Sign in to follow"
                      : followStatus === "loading" && creator.uid
                        ? "Checking..."
                        : followStatus === "pending"
                          ? "Request pending · Cancel"
                          : isFollowing
                            ? "✓ Following · Unfollow"
                            : "+ Follow"}
                </button>
              )}

              <Link
                href={`/messages?to=${encodeURIComponent(creator.uid ?? creator.username)}`}
                className="rounded-full border border-[#dcd2e2] bg-white px-7 py-3 text-sm text-[#75558c] hover:bg-[#eee8f2]"
              >
                Message
              </Link>
            </div>
          </div>
          {followError && (
            <p role="alert" className="mt-4 text-sm text-red-700">{followError}</p>
          )}

          {/* Bio */}
          {isPrivatePreview ? (
            <p className="mt-7 max-w-3xl text-base leading-8 text-[#62596b]">
              This creator keeps their profile private. Follow to request access.
            </p>
          ) : (
            <>
              <p className="mt-7 max-w-3xl text-base leading-8 text-[#62596b]">
                {creator.bio}
              </p>

              {/* Interests */}
              <div className="mt-5 flex flex-wrap gap-2">
                {creator.interests.map((interest) => (
                  <span
                    key={interest}
                    className="rounded-full bg-[#eee8f2] px-4 py-2 text-sm text-[#75558c]"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            </>
          )}

          {/* Stats */}
   <div className="mt-8 flex flex-wrap gap-8 text-sm">
  <p><strong>{isPrivatePreview ? "Private" : creatorPosts.length}</strong> posts</p>
  <p><strong>{isPrivatePreview ? "Private" : followersCount ?? (user ? countsLoading ? "…" : "—" : "Sign in")}</strong> followers</p>
  <p><strong>{isPrivatePreview ? "Private" : followingCount ?? (user ? countsLoading ? "…" : "—" : "Sign in")}</strong> following</p>
  {countsError && !isPrivatePreview && <p className="basis-full text-red-700" role="alert">{countsError} <button type="button" className="underline" onClick={() => { setCountsLoading(true); if (creator.uid) void refreshFollowCounts(creator.uid); }}>Retry</button></p>}
</div>
        </section>

        {isPrivatePreview ? (
          <section className="mt-6 rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center">
            <h2 className="font-serif text-2xl">Private profile</h2>
            <p className="mt-2 text-sm text-[#827a89]">
Follow this creator to request access to their private profile.
            </p>
          </section>
        ) : (
          <>
        {/* Profile tabs */}
        <section className="mt-6 border-b border-[#e9e3eb]">
          <div className="flex gap-2 overflow-x-auto">
            {["Posts", "Portfolio", "Stories", "Projects", "Shop"].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`whitespace-nowrap px-6 py-4 text-sm transition ${
                  activeTab === tab
                    ? "border-b-2 border-[#75558c] text-[#75558c]"
                    : "text-[#827a89] hover:text-[#75558c]"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </section>

        {/* Tab content */}
        {activeTab === "Posts" && (
  <div>
    {postsLoading && creatorPosts.length === 0 ? (
      <p className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-[#827a89]" role="status">Loading posts…</p>
    ) : postsError && creatorPosts.length === 0 ? (
      <p className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-red-700" role="alert">{postsError} <button type="button" className="underline" onClick={() => setPostsRetry((value) => value + 1)}>Retry</button></p>
    ) : creatorPosts.length === 0 ? (
      <div className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center">
        <span className="text-4xl text-[#b69ac8]">✧</span>

        <h2 className="mt-3 font-serif text-2xl">
          A little corner of creativity
        </h2>

        <p className="mt-3 text-[#827a89]">
          {creator.name} hasn&apos;t shared any posts yet.
        </p>
      </div>
    ) : (
      <div className="grid gap-5 md:grid-cols-2">
        {creatorPosts.map((post) => (
          <article
            key={post.id}
            className="rounded-3xl border border-[#e9e3eb] bg-white p-6 transition hover:shadow-md"
          >
            <div className="flex items-center gap-3">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-full font-serif text-lg text-[#59406f]"
                style={{ backgroundColor: creator.color }}
              >
                {creator.avatar}
              </div>

              <div>
                <p className="font-medium text-[#75558c]">{creator.name}</p>
                <p className="text-xs text-[#827a89]">
                  @{creator.username} · {post.time}
                </p>
              </div>
            </div>

            {post.image && (
              <div className="mt-4 overflow-hidden rounded-2xl">
                <SecureStorageImage
                  src={post.image}
                  alt="Post attachment"
                  className="max-h-[500px] w-full object-contain"
                />
              </div>
            )}

            <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#63596b]">
              {post.content}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {post.tags.map((tag) => (
                <Link
                  key={tag}
                  href={`/tags/${encodeURIComponent(tag.toLowerCase().replace(/^#/, ""))}`}
                  className="rounded-full bg-[#f1edf4] px-3 py-1 text-xs text-[#75558c] hover:bg-[#e9e1ef]"
                >
                  #{tag.replace(/^#/, "")}
                </Link>
              ))}
            </div>

            <div className="mt-5 flex gap-5 border-t border-[#f0ebf2] pt-4 text-sm text-[#9277a8]">
              <span>♡ {post.likes}</span>
              <span>☁ {post.comments}</span>
            </div>
          </article>
        ))}
      </div>
    )}
  </div>
)}

          {activeTab === "Portfolio" && (
            <div>
              <h2 className="mb-6 font-serif text-3xl">Selected work</h2>
              {isOwnProfile && (
                <form
                  onSubmit={(event) => void handleAddPortfolioItem(event)}
                  className="mb-6 grid gap-3 rounded-3xl border border-[#e9e3eb] bg-white p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                >
                  <label className="text-sm text-[#62596b]">
                    Piece title
                    <input
                      value={portfolioTitle}
                      onChange={(event) => setPortfolioTitle(event.target.value)}
                      maxLength={80}
                      required
                      className="mt-2 w-full rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-3 py-2"
                      placeholder="Name your work"
                    />
                  </label>
                  <label className="text-sm text-[#62596b]">
                    Image
                    <input
                      ref={portfolioFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/gif,image/webp"
                      required
                      className="mt-2 block w-full text-xs"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={portfolioBusy}
                    className="rounded-full bg-[#75558c] px-5 py-2 text-sm text-white disabled:opacity-60"
                  >
                    {portfolioBusy ? "Saving…" : "Add piece"}
                  </button>
                </form>
              )}
              {portfolioError && <p role="alert" className="mb-4 text-sm text-red-700">{portfolioError} <button type="button" className="underline" onClick={() => { setPortfolioLoading(true); setPortfolioRetry((value) => value + 1); }}>Retry</button></p>}
              {creatorPortfolioLoading && portfolioItems.length === 0 ? (
                <p className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-[#827a89]" role="status">Loading portfolio…</p>
              ) : portfolioItems.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {portfolioItems.map((item) => (
                    <article key={item.id} className="overflow-hidden rounded-3xl border border-[#e9e3eb] bg-white">
                      <SecureStorageImage
                        src={item.imagePath}
                        alt={item.title}
                        className="h-56 w-full object-cover"
                      />
                      <div className="flex items-center justify-between gap-3 p-4">
                        <h3 className="font-serif text-lg">{item.title}</h3>
                        {isOwnProfile && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePortfolioItem(item)}
                            disabled={portfolioBusy}
                            className="text-xs text-[#827a89] underline disabled:opacity-60"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : creator.uid ? (
                <div className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-[#827a89]">
                  {isOwnProfile ? "Add a piece to start your portfolio." : "No portfolio pieces yet."}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {creator.portfolio.map((item, index) => (
                    <div
                      key={item}
                      style={{ backgroundColor: creator.color }}
                      className="flex min-h-56 items-center justify-center rounded-3xl p-6 text-center"
                    >
                      <div>
                        <span className="text-4xl text-[#9277a8]">✧</span>
                        <p className="mt-4 font-serif text-xl">{item}</p>
                        <p className="mt-2 text-sm text-[#827a89]">Portfolio piece {index + 1}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "Stories" && (
            <div className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center">
              <h2 className="font-serif text-2xl">Stories</h2>
              <p className="mt-3 text-[#827a89]">Published stories will appear here.</p>
            </div>
          )}

          {activeTab === "Projects" && (
            <div className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center">
              <h2 className="font-serif text-2xl">Creative projects</h2>
              <p className="mt-3 text-[#827a89]">Collaborations and projects will appear here.</p>
            </div>
          )}

          {activeTab === "Shop" && (
            <div>
              <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-serif text-3xl">Shop listings</h2>
                  <p className="mt-2 text-sm text-[#827a89]">
                    Browse products and custom work from {creator.name}.
                  </p>
                </div>
              </div>

              {shopProductsError && <p className="mb-4 text-sm text-red-700" role="alert">{shopProductsError} <button type="button" className="underline" onClick={() => { setShopProductsLoading(true); setShopProductsRetry((value) => value + 1); }}>Retry</button></p>}
              {creatorShopProductsLoading && shopProducts.length === 0 ? (
                <p className="mb-5 rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-[#827a89]" role="status">Loading Shop products…</p>
              ) : shopProducts.length > 0 ? (
                <div className="mb-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {shopProducts.map((product) => (
                    <article key={product.id} className="overflow-hidden rounded-3xl border border-[#e9e3eb] bg-white">
                      <div className="relative flex h-44 items-center justify-center bg-[#e9eee4] text-5xl text-[#82967b]">
                        {product.imagePath ? <SecureStorageImage src={product.imagePath} alt={product.title} className="absolute inset-0 h-full w-full object-cover" /> : "✦"}
                      </div>
                      <div className="p-5">
                        <span className="text-xs text-[#9277a8]">{product.type === "readyMade" ? "Ready-made" : "Made-to-order"} · {product.category}</span>
                        <h3 className="mt-2 font-serif text-xl">{product.title}</h3>
                        <p className="mt-2 line-clamp-3 text-sm text-[#827a89]">{product.description}</p>
                        <div className="mt-5 flex items-center justify-between"><span className="font-semibold text-[#59406f]">€{product.price.toFixed(2)}</span><span className="text-xs text-[#827a89]">{product.type === "readyMade" ? `${product.quantityAvailable} available` : product.turnaroundAmount ? `${product.turnaroundAmount} ${product.turnaroundUnit}` : "Made to order"}</span></div>
                        <Link href={`/shop/products/${product.id}`} className="mt-4 inline-block rounded-full bg-[#75558c] px-5 py-2.5 text-sm text-white hover:bg-[#59406f]">View product →</Link>
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}

              {commissionsError && <p className="mb-4 text-sm text-red-700" role="alert">{commissionsError} <button type="button" className="underline" onClick={() => { setCommissionsLoading(true); setCommissionsRetry((value) => value + 1); }}>Retry</button></p>}
              {creatorCommissionsLoading && commissionListings.length === 0 ? (
                <p className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-[#827a89]" role="status">Loading commissions…</p>
              ) : commissionListings.length === 0 ? (
                <div className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-[#827a89]">
                  No commission listings yet.
                </div>
              ) : (
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {commissionListings.map((commission) => (
                    <article
                      key={commission.id}
                      className="overflow-hidden rounded-3xl border border-[#e9e3eb] bg-white"
                    >
                      <div style={{ backgroundColor: creator.color }} className="relative flex h-44 items-center justify-center font-serif text-6xl text-[#9277a8]">
                        {"coverImagePath" in commission && commission.coverImagePath ? <SecureStorageImage src={commission.coverImagePath} alt={commission.title} className="absolute inset-0 h-full w-full object-cover" /> : "✿"}
                      </div>

                      <div className="p-5">
                        <span className="text-xs text-[#9277a8]">{commission.category}</span>
                        <h3 className="mt-2 font-serif text-xl">{commission.title}</h3>
                        <p className="mt-2 line-clamp-3 text-sm text-[#827a89]">{"description" in commission ? commission.description : ""}</p>
                        <div className="mt-5 flex items-center justify-between">
                          <span className="font-semibold text-[#59406f]">{"priceType" in commission ? commission.priceType === "customQuote" ? "Custom quote" : `${commission.priceType === "starting" ? "From " : ""}€${commission.startingPrice ?? 0}` : `From €${commission.price}`}</span>
                          <span className="text-xs text-[#827a89]">{"availability" in commission ? commission.availability === "open" ? "Open" : commission.availability === "paused" ? "Paused" : "Closed" : "Open"}</span>
                        </div>
                        <div className="mt-4">
                          <Link
                            href={`/commissions/${commission.id}`}
                            className="rounded-full bg-[#75558c] px-5 py-2.5 text-sm text-white hover:bg-[#59406f]"
                          >
                            View details →
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
          </>
        )}
      </div>
    </main>
  );
}

export default function CreatorProfilePage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#faf8f5]" />}>
      <CreatorProfileContent />
    </Suspense>
  );
}
