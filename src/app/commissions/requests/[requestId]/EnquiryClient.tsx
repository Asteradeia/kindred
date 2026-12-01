"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "@/app/data/AuthContext";
import {
  acceptCommissionQuote,
  declineCommissionQuote,
  getCommissionOrder,
  getCommissionRequestForParticipant,
  listenToCommissionMessages,
  replyToCommissionClarification,
  requestCommissionClarification,
  sendCommissionMessage,
  sendCommissionQuote,
  type CommissionMessage,
  type CommissionOrder,
  type CommissionQuote,
  type CommissionRequest,
} from "@/app/data/commissionData";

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

function displayDate(value: unknown): string {
  if (!value) return "";
  const date = value instanceof Date
    ? value
    : typeof value === "object" && value !== null && "toDate" in value && typeof value.toDate === "function"
      ? value.toDate()
      : new Date(String(value));
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

export default function CommissionEnquiryPage({ requestId }: { requestId: string }) {
  const { user, profile } = useAuth();
  const [request, setRequest] = useState<CommissionRequest | null>(null);
  const [messages, setMessages] = useState<CommissionMessage[]>([]);
  const [order, setOrder] = useState<CommissionOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [messageText, setMessageText] = useState("");
  const [quoteForm, setQuoteForm] = useState<CommissionQuote>({
    price: 0,
    scope: "",
    estimatedStartDate: "",
    estimatedCompletionDate: "",
    revisionsIncluded: 0,
    notes: "",
  });
  const [sending, setSending] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);

  const loadRequest = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const loaded = await getCommissionRequestForParticipant(requestId);
      if (!loaded) {
        setRequest(null);
        setError("This enquiry could not be found.");
        return;
      }
      setRequest(loaded);
      setOrder(loaded.orderId ? await getCommissionOrder(loaded.orderId) : null);
    } catch (loadError) {
      console.error("Could not load commission enquiry", { requestId, error: loadError });
      setError("This enquiry could not load. Check that you are one of its participants and try again.");
    } finally {
      setLoading(false);
    }
  }, [requestId, user]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadRequest(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadRequest]);

  useEffect(() => {
    if (!user || !request?.id) return;
    return listenToCommissionMessages(request.id, setMessages, (messageError) => {
      console.error("Could not load enquiry messages", { requestId, error: messageError });
      setError("Messages could not load. Try refreshing the enquiry.");
    });
  }, [request?.id, requestId, user]);

  const isCreator = request?.creatorUid === user?.uid;
  const currentQuote = useMemo(
    () => messages.find((message) => message.id === request?.currentQuoteId && message.type === "quote"),
    [messages, request?.currentQuoteId],
  );
  const terminal = request?.status === "accepted" || request?.status === "declined" || request?.status === "cancelled";
  const statusLabel = request?.status === "awaitingCustomer"
    ? isCreator ? "Waiting for the customer to reply" : "Your response is needed"
    : statusLabels[request?.status ?? ""] ?? request?.status;

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request) return;
    setSending(true);
    setError("");
    try {
      if (!isCreator && request.status === "awaitingCustomer") {
        await replyToCommissionClarification(request.id, messageText);
      } else {
        await sendCommissionMessage(request.id, messageText);
      }
      setMessageText("");
      await loadRequest();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Your message could not be sent.");
    } finally {
      setSending(false);
    }
  }

  async function askForInformation() {
    if (!request) return;
    setSending(true);
    setError("");
    try {
      await requestCommissionClarification(request.id, messageText);
      setMessageText("");
      await loadRequest();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Your question could not be sent.");
    } finally {
      setSending(false);
    }
  }

  async function submitQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request) return;
    setSending(true);
    setError("");
    try {
      await sendCommissionQuote(request.id, quoteForm);
      setQuoteOpen(false);
      await loadRequest();
    } catch (quoteError) {
      setError(quoteError instanceof Error ? quoteError.message : "The quote could not be sent.");
    } finally {
      setSending(false);
    }
  }

  async function respondToQuote(accept: boolean) {
    if (!request || !currentQuote) return;
    setSending(true);
    setError("");
    try {
      if (accept) await acceptCommissionQuote(request.id, currentQuote.id);
      else await declineCommissionQuote(request.id, currentQuote.id);
      await loadRequest();
    } catch (responseError) {
      setError(responseError instanceof Error ? responseError.message : "Your quote response could not be saved.");
    } finally {
      setSending(false);
    }
  }

  if (loading) return <main className="min-h-[60vh] bg-[#faf8f5] px-5 py-20 text-center text-sm text-[#827a89]" role="status">Loading enquiry…</main>;
  if (!request) return <main className="min-h-[60vh] bg-[#faf8f5] px-5 py-20 text-center text-sm text-[#827a89]"><p role={error ? "alert" : undefined}>{error || "Enquiry unavailable."}</p><button type="button" onClick={() => void loadRequest()} className="mt-4 underline">Try again</button></main>;

  const listingSnapshot = request.listingSnapshot ?? {};
  const displayName = isCreator
    ? "Customer"
    : String(listingSnapshot.creatorName ?? profile?.displayName ?? "Creator");

  return (
    <main className="min-h-screen bg-[#faf8f5] px-5 py-10 text-[#30283a]">
      <div className="mx-auto max-w-4xl">
        <Link href="/messages" className="text-sm text-[#75558c] hover:underline">← All enquiries</Link>
        <header className="mt-5 flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <div><p className="text-xs font-medium uppercase tracking-[0.15em] text-[#9277a8]">{isCreator ? "Customer enquiry" : "Commission enquiry"}</p><h1 className="mt-2 font-serif text-3xl">{request.listingTitle}</h1><p className="mt-2 text-sm text-[#827a89]">{isCreator ? `Customer · ${request.requesterUid.slice(0, 8)}` : `Creator · ${String(listingSnapshot.creatorName ?? "")}`}</p></div>
          <span className="rounded-full bg-[#f7f3f8] px-4 py-2 text-sm font-medium text-[#75558c]">{statusLabel}</span>
        </header>

        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        <section className="mt-5 rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <h2 className="font-serif text-xl">Original enquiry</h2>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#62596b]">{request.initialMessage}</p>
          {request.selectedOptions && request.selectedOptions.length > 0 && <p className="mt-4 text-sm text-[#62596b]">Options: {request.selectedOptions.map((option) => `${option.groupName}: ${option.choiceName}`).join(" · ")}</p>}
          {request.selectedExtras && request.selectedExtras.length > 0 && <p className="mt-2 text-sm text-[#62596b]">Extras: {request.selectedExtras.map((extra) => `${extra.name} × ${extra.quantity}`).join(" · ")}</p>}
          {request.estimatedTotal !== undefined && <p className="mt-2 text-sm font-medium text-[#75558c]">{request.estimatedTotal === null ? "Custom quote requested" : `Customer estimate: €${request.estimatedTotal.toFixed(2)}`}</p>}
          {Object.keys(request.formAnswers).length > 0 && <details className="mt-4 rounded-2xl bg-[#faf8f5] p-4"><summary className="cursor-pointer text-sm font-medium text-[#75558c]">Customer request answers</summary><dl className="mt-3 space-y-3">{Object.entries(request.formAnswers).map(([key, value]) => <div key={key}><dt className="text-xs font-medium text-[#62596b]">{key}</dt><dd className="mt-1 whitespace-pre-wrap text-sm text-[#827a89]">{Array.isArray(value) ? value.join(", ") : String(value ?? "")}</dd></div>)}</dl></details>}
        </section>

        <section className="mt-5 rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <h2 className="font-serif text-2xl">Enquiry conversation</h2>
          <div className="mt-5 space-y-3" aria-live="polite">
            {messages.length === 0 ? <p className="text-sm text-[#827a89]">No messages yet. Send a message to continue the enquiry.</p> : messages.map((message) => <article key={message.id} className={`rounded-2xl p-4 ${message.senderUid === user?.uid ? "ml-5 bg-[#f2edf5]" : "mr-5 bg-[#faf8f5]"}`}>
              <p className="text-xs font-medium text-[#75558c]">{message.senderUid === user?.uid ? "You" : displayName}{message.kind === "clarificationRequest" ? " · Information requested" : message.kind === "clarificationResponse" ? " · Clarification" : ""}</p>
              {message.type === "quote" && message.quote ? <div className="mt-2 rounded-xl border border-[#dcd2e2] bg-white p-4"><p className="text-xs font-medium uppercase tracking-wide text-[#9277a8]">Proposed quote</p><p className="mt-1 text-2xl font-semibold text-[#59406f]">€{message.quote.price.toFixed(2)}</p><p className="mt-3 whitespace-pre-wrap text-sm text-[#62596b]">{message.quote.scope}</p><dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2"><div><dt className="text-xs text-[#827a89]">Estimated start</dt><dd>{message.quote.estimatedStartDate}</dd></div><div><dt className="text-xs text-[#827a89]">Estimated completion</dt><dd>{message.quote.estimatedCompletionDate}</dd></div><div><dt className="text-xs text-[#827a89]">Revisions included</dt><dd>{message.quote.revisionsIncluded}</dd></div></dl>{message.quote.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-[#62596b]">{message.quote.notes}</p>}{request.status === "quoteSent" && !isCreator && request.currentQuoteId === message.id && <div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={sending} onClick={() => void respondToQuote(true)} className="rounded-full bg-[#75558c] px-5 py-2.5 text-sm text-white disabled:opacity-50">{sending ? "Saving…" : "Accept quote"}</button><button type="button" disabled={sending} onClick={() => void respondToQuote(false)} className="rounded-full border border-[#dcd2e2] px-5 py-2.5 text-sm text-[#75558c] disabled:opacity-50">Decline quote</button></div>}</div> : <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#62596b]">{message.text}</p>}
              <p className="mt-2 text-[11px] text-[#a19aa8]">{displayDate(message.createdAt)}</p>
            </article>)}
          </div>
          {!terminal && <form onSubmit={submitMessage} className="mt-5 space-y-3 border-t border-[#f0ebf2] pt-5">
            <label htmlFor="commission-message" className="block text-sm font-medium">Message</label>
            <textarea id="commission-message" required maxLength={5000} rows={4} value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder="Write a message about this enquiry…" className="w-full rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-4 py-3 text-sm outline-none focus:border-[#b69ac8]" />
            <div className="flex flex-wrap gap-2"><button type="submit" disabled={sending} className="rounded-full bg-[#75558c] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50">{sending ? "Sending…" : !isCreator && request.status === "awaitingCustomer" ? "Send clarification response" : "Send message"}</button>{isCreator && request.status !== "awaitingCustomer" && <button type="button" disabled={sending} onClick={() => void askForInformation()} className="rounded-full border border-[#dcd2e2] px-5 py-2.5 text-sm text-[#75558c] disabled:opacity-50">Request clarification</button>}</div>
          </form>}
        </section>

        {isCreator && !terminal && request.status !== "awaitingCustomer" && <section className="mt-5 rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-serif text-2xl">Quote</h2><p className="mt-1 text-sm text-[#827a89]">Set the proposed price, scope and estimated dates. The buyer can accept or decline.</p></div><button type="button" onClick={() => setQuoteOpen((open) => !open)} className="rounded-full border border-[#dcd2e2] px-4 py-2 text-sm text-[#75558c]">{quoteOpen ? "Close quote form" : currentQuote ? "Update quote" : "Create quote"}</button></div>
          {quoteOpen && <form onSubmit={submitQuote} className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-sm">Proposed price (€)<input required type="number" min="0.01" step="0.01" value={quoteForm.price || ""} onChange={(event) => setQuoteForm((current) => ({ ...current, price: Number(event.target.value) || 0 }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
            <label className="text-sm">Revisions included<input required type="number" min="0" max="100" value={quoteForm.revisionsIncluded} onChange={(event) => setQuoteForm((current) => ({ ...current, revisionsIncluded: Number(event.target.value) || 0 }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
            <label className="text-sm">Estimated start date<input required type="date" value={quoteForm.estimatedStartDate} onChange={(event) => setQuoteForm((current) => ({ ...current, estimatedStartDate: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
            <label className="text-sm">Estimated completion date<input required type="date" min={quoteForm.estimatedStartDate || undefined} value={quoteForm.estimatedCompletionDate} onChange={(event) => setQuoteForm((current) => ({ ...current, estimatedCompletionDate: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
            <label className="sm:col-span-2 text-sm">Proposed scope<textarea required maxLength={5000} rows={4} value={quoteForm.scope} onChange={(event) => setQuoteForm((current) => ({ ...current, scope: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
            <label className="sm:col-span-2 text-sm">Additional notes (optional)<textarea maxLength={2000} rows={3} value={quoteForm.notes} onChange={(event) => setQuoteForm((current) => ({ ...current, notes: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
            <div className="sm:col-span-2"><button type="submit" disabled={sending} className="rounded-full bg-[#75558c] px-6 py-3 text-sm font-medium text-white disabled:opacity-50">{sending ? "Sending quote…" : currentQuote ? "Send updated quote" : "Send quote"}</button></div>
          </form>}
        </section>}

        {order && <section className="mt-5 rounded-3xl border border-green-200 bg-green-50 p-6"><h2 className="font-serif text-2xl text-[#355232]">Order accepted</h2><p className="mt-2 text-sm text-[#486344]">The quote was accepted and an order record has been created. Payment collection and final file delivery are not part of this phase.</p><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-xs text-[#587255]">Estimated start</dt><dd>{order.estimatedStartDate}</dd></div><div><dt className="text-xs text-[#587255]">Estimated completion</dt><dd>{order.estimatedCompletionDate}</dd></div></dl></section>}
      </div>
    </main>
  );
}
