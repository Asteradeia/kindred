"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from "@/app/data/AuthContext";
import { getParticipantCommissionRequests, type CommissionRequest } from "@/app/data/commissionData";

const statusLabels: Record<string, string> = {
  submitted: "New enquiry",
  underDiscussion: "Under discussion",
  awaitingCustomer: "Awaiting customer response",
  quoteSent: "Quote sent",
  awaitingPayment: "Awaiting payment",
  accepted: "Accepted · order created",
  declined: "Declined",
  cancelled: "Cancelled",
};

function MessagesInbox() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<CommissionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadRequests = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      setRequests(await getParticipantCommissionRequests(user.uid));
    } catch (loadError) {
      console.error("Could not load commission enquiries", loadError);
      setError("Your enquiries could not load. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadRequests(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadRequests]);

  return (
    <main className="min-h-[60vh] bg-[#faf8f5] px-5 py-12 text-[#30283a]">
      <section className="mx-auto max-w-3xl">
        <p className="text-sm font-medium uppercase tracking-[0.15em] text-[#9277a8]">Your conversations</p>
        <h1 className="mt-2 font-serif text-4xl">Commission enquiries</h1>
        <p className="mt-3 text-sm leading-6 text-[#827a89]">Messages, clarification requests and quotes stay with the enquiry they belong to.</p>
        {loading ? <p role="status" className="mt-8 rounded-2xl bg-white p-5 text-sm text-[#827a89]">Loading enquiries…</p> : error ? <div role="alert" className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"><p>{error}</p><button type="button" onClick={() => void loadRequests()} className="mt-3 underline">Try again</button></div> : requests.length === 0 ? <div className="mt-8 rounded-2xl border border-dashed border-[#dcd2e2] bg-white p-8 text-center"><p className="text-sm text-[#827a89]">You don’t have any commission enquiries yet.</p><Link href="/commissions" className="mt-4 inline-flex rounded-full bg-[#75558c] px-5 py-2.5 text-sm text-white">Browse commissions</Link></div> : <div className="mt-8 space-y-3">{requests.map((request) => {
          const creatorView = request.creatorUid === user?.uid;
          return <Link key={request.id} href={`/commissions/requests/${request.id}`} className="block rounded-2xl border border-[#e9e3eb] bg-white p-5 transition hover:border-[#cdbbd8]">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-medium text-[#59406f]">{request.listingTitle}</h2><p className="mt-1 text-xs text-[#827a89]">{creatorView ? "Customer enquiry" : "Creator conversation"}</p></div><span className="rounded-full bg-[#f7f3f8] px-3 py-1.5 text-xs text-[#75558c]">{statusLabels[request.status] ?? request.status}</span></div>
            <p className="mt-3 line-clamp-2 text-sm text-[#62596b]">{request.initialMessage}</p>
            {request.orderId && <p className="mt-2 text-xs font-medium text-[#587255]">Order created · estimated dates are shown in the enquiry</p>}
          </Link>;
        })}</div>}
      </section>
    </main>
  );
}

export default function MessagesPage() {
  return <ProtectedRoute><MessagesInbox /></ProtectedRoute>;
}
