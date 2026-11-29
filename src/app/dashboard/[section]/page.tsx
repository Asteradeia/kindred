"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { getDashboardNavItem } from "../dashboardNavigation";

export default function DashboardSectionPage() {
  const params = useParams<{ section: string }>();
  const item = getDashboardNavItem(params.section);

  if (!item) {
    return (
      <section role="alert" className="mx-auto max-w-3xl rounded-3xl border border-[#e9e3eb] bg-white p-8">
        <h1 className="font-serif text-2xl text-[#30283a]">Workspace section not found</h1>
        <p className="mt-2 text-sm text-[#827a89]">Choose a section from the workspace navigation.</p>
        <Link href="/dashboard" className="mt-5 inline-flex text-sm font-medium text-[#75558c] hover:underline">
          Return to overview
        </Link>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <p className="text-sm font-medium text-[#9277a8]">Creator workspace</p>
      <h1 className="mt-1 font-serif text-3xl text-[#30283a] sm:text-4xl">{item.label}</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#827a89]">{item.description}</p>

      {params.section === "commissions" ? (
        <>
          <div className="mt-7 grid gap-5 md:grid-cols-2">
          <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Services you offer</p>
            <h2 className="mt-2 font-serif text-xl text-[#30283a]">Commission listings</h2>
            <p className="mt-2 text-sm leading-6 text-[#827a89]">Manage your services, pricing, availability and enquiries.</p>
            <p className="mt-5 rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">Your creator listings will appear here.</p>
          </section>
          <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Requests from customers</p>
            <h2 className="mt-2 font-serif text-xl text-[#30283a]">Incoming orders</h2>
            <p className="mt-2 text-sm leading-6 text-[#827a89]">Review new requests, active work, decisions and deadlines.</p>
            <p className="mt-5 rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">Your incoming requests will appear here.</p>
          </section>
        </div>
        {item.shortcutHref && item.shortcutLabel && (
          <Link
            href={item.shortcutHref}
            className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[#dcd2e2] bg-white px-5 text-sm font-medium text-[#75558c] hover:bg-[#f7f3f8]"
          >
            {item.shortcutLabel}
          </Link>
        )}
        </>
      ) : (
        <section className="mt-7 rounded-3xl border border-[#e9e3eb] bg-white p-6 sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eee8f2] font-serif text-2xl text-[#75558c]" aria-hidden="true">
            {item.icon}
          </div>
          <p className="mt-5 max-w-2xl text-sm leading-6 text-[#827a89]">
            This is your {item.label.toLowerCase()} workspace. Your items and management tools will appear here.
          </p>
          {item.shortcutHref && item.shortcutLabel && (
            <Link
              href={item.shortcutHref}
              className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#75558c] px-5 text-sm font-medium text-white transition hover:bg-[#59406f]"
            >
              {item.shortcutLabel}
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
