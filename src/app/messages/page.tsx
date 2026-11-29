"use client";

import Link from "next/link";
import ProtectedRoute from "@/components/ProtectedRoute";

export default function MessagesPage() {
  return (
    <ProtectedRoute>
      <main className="min-h-[60vh] bg-[#faf8f5] px-5 py-12 text-[#30283a]">
        <section className="mx-auto max-w-2xl rounded-3xl border border-[#e9e3eb] bg-white p-8 text-center">
          <span aria-hidden="true" className="text-4xl text-[#9277a8]">✉</span>
          <h1 className="mt-4 font-serif text-3xl">Messages</h1>
          <p className="mt-3 text-sm leading-6 text-[#827a89]">
            Messaging is not available yet. You can still discover creators and follow their work.
          </p>
          <Link
            href="/discover"
            className="mt-6 inline-flex rounded-full bg-[#75558c] px-6 py-3 text-sm font-medium text-white hover:bg-[#59406f]"
          >
            Explore creators
          </Link>
        </section>
      </main>
    </ProtectedRoute>
  );
}
