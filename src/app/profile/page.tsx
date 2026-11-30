"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/app/data/AuthContext";
import { getPostsForCreator } from "@/app/lib/sharedPosts";
import type { KindredPost } from "@/app/data/posts";
import { getCreatorPortfolio, type CreatorPortfolioItem } from "@/app/data/portfolio";
import {
  getPublishedCommissionListingsForCreator,
  type CommissionListing,
} from "@/app/data/commissionData";
import { getFollowCounts } from "@/app/data/follows";
import SecureStorageImage from "@/components/SecureStorageImage";

type SectionState<T> = {
  uid: string | null;
  value: T;
  loading: boolean;
  error: string;
};

const emptyPosts: KindredPost[] = [];
const emptyPortfolio: CreatorPortfolioItem[] = [];
const emptyCommissions: CommissionListing[] = [];
const tabs = ["Posts", "Portfolio", "Commissions"] as const;
type ProfileTab = (typeof tabs)[number];

export default function CreatorProfilePage() {
  const { user, loading: authLoading, profile, profileLoading, profileError } = useAuth();
  const [activeTab, setActiveTab] = useState<ProfileTab>("Portfolio");
  const [posts, setPosts] = useState<SectionState<KindredPost[]>>({ uid: null, value: emptyPosts, loading: true, error: "" });
  const [portfolio, setPortfolio] = useState<SectionState<CreatorPortfolioItem[]>>({ uid: null, value: emptyPortfolio, loading: true, error: "" });
  const [commissions, setCommissions] = useState<SectionState<CommissionListing[]>>({ uid: null, value: emptyCommissions, loading: true, error: "" });
  const [counts, setCounts] = useState<SectionState<{ followers: number; following: number }>>({ uid: null, value: { followers: 0, following: 0 }, loading: true, error: "" });
  const [retry, setRetry] = useState({ posts: 0, portfolio: 0, commissions: 0, counts: 0 });
  const profileUid = user?.uid;
  const isCompleteProfile = profile?.profileComplete;

  const reloadCounts = useCallback(async (uid: string) => {
    try {
      const value = await getFollowCounts(uid);
      setCounts({ uid, value, loading: false, error: "" });
    } catch (error: unknown) {
      console.error("Could not load profile follow counts:", error);
      setCounts((current) => ({ ...current, uid, loading: false, error: "We couldn't load follow counts." }));
    }
  }, []);

  useEffect(() => {
    if (!profileUid || !isCompleteProfile) return;
    let active = true;
    void getPostsForCreator(profileUid).then((value) => {
      if (active) setPosts({ uid: profileUid, value, loading: false, error: "" });
    }).catch((error: unknown) => {
      console.error("Could not load profile posts:", error);
      if (active) setPosts((current) => ({ ...current, uid: profileUid, loading: false, error: "We couldn't load your posts." }));
    });
    return () => { active = false; };
  }, [profileUid, isCompleteProfile, retry.posts]);

  useEffect(() => {
    if (!profileUid || !isCompleteProfile) return;
    let active = true;
    void getCreatorPortfolio(profileUid).then((value) => {
      if (active) setPortfolio({ uid: profileUid, value, loading: false, error: "" });
    }).catch((error: unknown) => {
      console.error("Could not load profile portfolio:", error);
      if (active) setPortfolio((current) => ({ ...current, uid: profileUid, loading: false, error: "We couldn't load your portfolio." }));
    });
    return () => { active = false; };
  }, [profileUid, isCompleteProfile, retry.portfolio]);

  useEffect(() => {
    if (!profileUid || !isCompleteProfile) return;
    let active = true;
    void getPublishedCommissionListingsForCreator(profileUid).then((value) => {
      if (active) setCommissions({ uid: profileUid, value, loading: false, error: "" });
    }).catch((error: unknown) => {
      console.error("Could not load profile commissions:", error);
      if (active) setCommissions((current) => ({ ...current, uid: profileUid, loading: false, error: "We couldn't load your commissions." }));
    });
    return () => { active = false; };
  }, [profileUid, isCompleteProfile, retry.commissions]);

  useEffect(() => {
    if (!profileUid || !isCompleteProfile) return;
    // This starts an async Firestore read; state changes only after the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reloadCounts(profileUid);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void reloadCounts(profileUid);
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [profileUid, isCompleteProfile, retry.counts, reloadCounts]);

  if (authLoading || (user && profileLoading)) {
    return <main className="flex min-h-[50vh] items-center justify-center bg-[#faf8f5] text-[#827a89]" role="status">Loading your profile…</main>;
  }

  if (!user) {
    return <main className="mx-auto max-w-2xl px-5 py-24 text-center text-[#30283a]"><h1 className="font-serif text-4xl">Sign in to view your creator profile</h1><p className="mt-3 text-[#827a89]">Your posts, portfolio and commissions will appear here.</p><Link href="/login?redirect=%2Fprofile" className="mt-6 inline-block rounded-full bg-[#75558c] px-6 py-3 text-white">Sign in</Link></main>;
  }

  if (profileError) {
    return <main className="mx-auto max-w-2xl px-5 py-24 text-center text-red-700" role="alert">{profileError}</main>;
  }

  if (!profile?.profileComplete) {
    return <main className="mx-auto max-w-2xl px-5 py-24 text-center text-[#30283a]"><h1 className="font-serif text-4xl">Finish setting up your creator profile</h1><p className="mt-3 text-[#827a89]">Add your name and username to publish your creative profile.</p><Link href="/account/setup" className="mt-6 inline-block rounded-full bg-[#75558c] px-6 py-3 text-white">Complete profile</Link></main>;
  }

  const postsView = posts.uid === user.uid ? posts : { ...posts, loading: true, error: "" };
  const portfolioView = portfolio.uid === user.uid ? portfolio : { ...portfolio, loading: true, error: "" };
  const commissionsView = commissions.uid === user.uid ? commissions : { ...commissions, loading: true, error: "" };
  const countsView = counts.uid === user.uid ? counts : { ...counts, loading: true, error: "" };
  const sectionState = activeTab === "Posts" ? postsView : activeTab === "Portfolio" ? portfolioView : commissionsView;
  const retrySection = () => {
    if (activeTab === "Posts") setPosts((current) => ({ ...current, loading: true, error: "" }));
    else if (activeTab === "Portfolio") setPortfolio((current) => ({ ...current, loading: true, error: "" }));
    else setCommissions((current) => ({ ...current, loading: true, error: "" }));
    setRetry((current) => ({ ...current, [activeTab.toLowerCase()]: current[activeTab.toLowerCase() as "posts" | "portfolio" | "commissions"] + 1 }));
  };

  return (
    <main className="min-h-screen bg-[#faf8f5] text-[#30283a]">
      <div className="mx-auto max-w-6xl px-5 py-8">
        <div className="relative h-48 overflow-hidden rounded-[2rem] bg-gradient-to-r from-[#e9e1f0] via-[#f2e1e2] to-[#e9eee4] md:h-64">
          {profile.bannerUrl && <SecureStorageImage src={profile.bannerUrl} alt={`${profile.displayName} profile banner`} className="absolute inset-0 h-full w-full object-cover" />}
          {!profile.bannerUrl && <span className="absolute bottom-7 right-8 font-serif text-2xl italic text-[#75558c]/60">a little space to create</span>}
        </div>

        <section className="relative px-5 pb-8">
          <div className="-mt-14 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              <div className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-[6px] border-[#faf8f5] bg-[#e9e1f0] font-serif text-4xl text-[#75558c] sm:h-32 sm:w-32">
                {profile.avatarUrl ? <SecureStorageImage src={profile.avatarUrl} alt={`${profile.displayName} profile picture`} className="absolute inset-0 h-full w-full object-cover" /> : profile.displayName.charAt(0).toUpperCase()}
              </div>
              <div className="pb-2"><p className="text-sm text-[#827a89]">@{profile.username}</p><h1 className="font-serif text-3xl sm:text-4xl">{profile.displayName}</h1></div>
            </div>
            <Link href="/settings" className="rounded-full bg-[#75558c] px-6 py-2.5 text-center text-sm font-medium text-white hover:bg-[#59406f]">Edit Profile</Link>
          </div>

          <p className="mt-5 max-w-2xl whitespace-pre-wrap leading-7 text-[#62596b]">{profile.about || "Add a little introduction about yourself in Settings."}</p>
          <div className="mt-4 flex flex-wrap gap-2">{profile.interests.map((interest) => <span key={interest} className="rounded-full bg-[#eee8f2] px-3.5 py-1.5 text-xs text-[#75558c]">{interest}</span>)}</div>
          <div className="mt-6 flex flex-wrap gap-6 text-sm text-[#827a89]">
            <p><strong className="text-[#30283a]">{postsView.value.length}</strong> posts</p>
            <p><strong className="text-[#30283a]">{countsView.loading ? "…" : countsView.value.followers}</strong> followers</p>
            <p><strong className="text-[#30283a]">{countsView.loading ? "…" : countsView.value.following}</strong> following</p>
            {countsView.error && <p role="alert" className="text-red-700">{countsView.error} <button type="button" className="underline" onClick={() => { setCounts((current) => ({ ...current, loading: true, error: "" })); setRetry((current) => ({ ...current, counts: current.counts + 1 })); }}>Retry</button></p>}
          </div>
        </section>

        <nav className="border-b border-[#e9e3eb]" aria-label="Creator profile sections"><div className="flex gap-2 overflow-x-auto">{tabs.map((tab) => <button key={tab} type="button" onClick={() => setActiveTab(tab)} aria-current={activeTab === tab ? "page" : undefined} className={`whitespace-nowrap px-5 py-4 text-sm transition ${activeTab === tab ? "border-b-2 border-[#75558c] font-medium text-[#75558c]" : "text-[#827a89] hover:text-[#75558c]"}`}>{tab}</button>)}</div></nav>

        <section className="py-8" aria-live="polite">
          {sectionState.loading && sectionState.value.length === 0 ? <p role="status" className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-[#827a89]">Loading {activeTab.toLowerCase()}…</p> : sectionState.error && sectionState.value.length === 0 ? <p role="alert" className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-red-700">{sectionState.error} <button type="button" className="underline" onClick={retrySection}>Retry</button></p> : activeTab === "Posts" ? (
            postsView.value.length ? <div className="grid gap-5 md:grid-cols-2">{postsView.value.map((post) => <article key={post.id} className="rounded-3xl border border-[#e9e3eb] bg-white p-6"><p className="text-xs text-[#827a89]">{post.time}</p>{post.image && <SecureStorageImage src={post.image} alt="Post attachment" className="mt-4 max-h-[500px] w-full rounded-2xl object-contain" />}<p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#63596b]">{post.content}</p><div className="mt-4 flex flex-wrap gap-2">{post.tags.map((tag) => <Link key={tag} href={`/tags/${encodeURIComponent(tag.toLowerCase().replace(/^#/, ""))}`} className="rounded-full bg-[#f1edf4] px-3 py-1 text-xs text-[#75558c]">#{tag.replace(/^#/, "")}</Link>)}</div></article>)}</div> : <EmptyState title="No posts yet" detail="Your published posts will appear here." />
          ) : activeTab === "Portfolio" ? (
            portfolioView.value.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{portfolioView.value.map((item) => <article key={item.id} className="overflow-hidden rounded-3xl border border-[#e9e3eb] bg-white"><SecureStorageImage src={item.imagePath} alt={item.title} className="h-56 w-full object-cover" /><h2 className="p-4 font-serif text-lg">{item.title}</h2></article>)}</div> : <EmptyState title="No portfolio pieces yet" detail="Add work to your portfolio from your creator page." />
          ) : (
            commissionsView.value.length ? <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{commissionsView.value.map((listing) => <article key={listing.id} className="overflow-hidden rounded-3xl border border-[#e9e3eb] bg-white"><div className="relative flex h-44 items-center justify-center bg-[#e9e1f0] text-5xl text-[#9277a8]">{listing.coverImagePath ? <SecureStorageImage src={listing.coverImagePath} alt={listing.title} className="absolute inset-0 h-full w-full object-cover" /> : "✿"}</div><div className="p-5"><p className="text-xs text-[#9277a8]">{listing.category}</p><h2 className="mt-2 font-serif text-xl">{listing.title}</h2><p className="mt-2 line-clamp-3 text-sm text-[#827a89]">{listing.description}</p><p className="mt-4 font-semibold text-[#59406f]">{listing.priceType === "customQuote" ? "Custom quote" : `${listing.priceType === "starting" ? "From " : ""}€${listing.startingPrice ?? 0}`}</p><p className="mt-1 text-xs text-[#827a89]">{listing.availability === "open" ? "Open" : listing.availability === "paused" ? "Paused" : "Closed"}</p><Link href={`/commissions/${listing.id}`} className="mt-4 inline-block rounded-full bg-[#75558c] px-5 py-2.5 text-sm text-white">View details →</Link></div></article>)}</div> : <EmptyState title="No published commissions" detail="Published listings will appear here." />
          )}
        </section>
      </div>
    </main>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center text-[#827a89]"><h2 className="font-serif text-2xl text-[#30283a]">{title}</h2><p className="mt-2">{detail}</p></div>;
}
