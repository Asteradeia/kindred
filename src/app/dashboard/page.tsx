"use client";

import Link from "next/link";
import { useAuth } from "@/app/data/AuthContext";

const summaryCards = [
  {
    label: "Products",
    value: "—",
    detail: "Products you manage will appear here.",
  },
  {
    label: "Orders",
    value: "—",
    detail: "Your incoming orders will appear here.",
  },
];

export default function DashboardOverviewPage() {
  const { profile } = useAuth();
  const displayName = profile?.displayName.trim() || "creator";

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-7">
        <p className="text-sm font-medium text-[#9277a8]">Overview</p>
        <h1 className="mt-1 font-serif text-3xl text-[#30283a] sm:text-4xl">
          Welcome back, {displayName}!
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#827a89]">
          Here&apos;s a little space for your creative work and plans.
        </p>
      </div>

      <section aria-label="Workspace summary" className="grid gap-4 sm:grid-cols-2">
        {summaryCards.map((card) => (
          <article
            key={card.label}
            className="rounded-3xl border border-[#e9e3eb] bg-white p-5 shadow-sm shadow-[#30283a]/[0.02]"
          >
            <p className="text-sm font-medium text-[#827a89]">{card.label}</p>
            <p className="mt-3 font-serif text-4xl text-[#59406f]">{card.value}</p>
            <p className="mt-2 text-xs leading-5 text-[#a098a5]">{card.detail}</p>
          </article>
        ))}
      </section>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl text-[#30283a]">Upcoming deadlines</h2>
              <p className="mt-1 text-sm text-[#827a89]">
                Commission and project dates in one place.
              </p>
            </div>
            <span aria-hidden="true" className="text-2xl text-[#9277a8]">◷</span>
          </div>
          <div className="mt-5 rounded-2xl bg-[#faf8f5] px-4 py-5 text-sm leading-6 text-[#827a89]">
            Your upcoming dates will appear here.
          </div>
        </section>

        <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl text-[#30283a]">Recent drafts</h2>
              <p className="mt-1 text-sm text-[#827a89]">
                Pick up where you left off.
              </p>
            </div>
            <span aria-hidden="true" className="text-2xl text-[#9277a8]">✎</span>
          </div>
          <div className="mt-5 rounded-2xl bg-[#faf8f5] px-4 py-5 text-sm leading-6 text-[#827a89]">
            Drafts you save will appear here.
          </div>
          <Link
            href="/dashboard/drafts"
            className="mt-4 inline-flex text-sm font-medium text-[#75558c] hover:underline"
          >
            Go to drafts <span aria-hidden="true" className="ml-1">→</span>
          </Link>
        </section>
      </div>
    </div>
  );
}
