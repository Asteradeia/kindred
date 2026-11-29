"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/app/data/AuthContext";
import { auth } from "@/lib/firebase";
import {
  createCommissionListing,
  getCreatorCommissionListings,
  getCreatorCommissionRequests,
  setCommissionRequestReview,
  setCommissionListingStatus,
  COMMISSION_FORM_FIELD_TYPES,
  type CommissionFormField,
  type CommissionFormFieldType,
  type CommissionListing,
  type CommissionRequest,
} from "@/app/data/commissionData";
import { getDashboardNavItem } from "../dashboardNavigation";

interface BuilderField extends CommissionFormField {
  enabled: boolean;
}

const FIELD_TYPE_LABELS: Record<CommissionFormFieldType, string> = {
  shortText: "Short text", longText: "Long text", dropdown: "Dropdown",
  singleChoice: "Single choice", multipleChoice: "Multiple choice", checkboxes: "Checkboxes",
  number: "Number", date: "Date", fileAttachment: "File attachment",
  url: "URL", budgetRange: "Budget range", yesNo: "Yes / no",
};

const CHOICE_FIELD_TYPES: CommissionFormFieldType[] = [
  "dropdown", "singleChoice", "multipleChoice", "checkboxes",
];

type CommissionTab = "listings" | "requests" | "active" | "completed";

function CommissionManager() {
  const { user, profile } = useAuth();
  const [listings, setListings] = useState<CommissionListing[]>([]);
  const [requests, setRequests] = useState<CommissionRequest[]>([]);
  const [activeTab, setActiveTab] = useState<CommissionTab>("listings");
  const tabListRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Illustration");
  const [priceType, setPriceType] = useState<CommissionListing["priceType"]>("starting");
  const [startingPrice, setStartingPrice] = useState("");
  const [turnaround, setTurnaround] = useState("");
  const [revisionPolicy, setRevisionPolicy] = useState("");
  const [licensingTerms, setLicensingTerms] = useState("");
  const [formFields, setFormFields] = useState<BuilderField[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState("");

  function updateFormField(fieldId: string, updates: Partial<BuilderField>) {
    setFormFields((current) => current.map((field) => field.id === fieldId ? { ...field, ...updates } : field));
  }

  function addFormField() {
    setFormFields((current) => [...current, {
      id: `field-${crypto.randomUUID()}`,
      type: "shortText",
      label: "",
      description: "",
      required: false,
      options: [],
      enabled: false,
    }]);
  }

  const loadListings = useCallback(async () => {
    if (!user) return;
    try {
      setListings(await getCreatorCommissionListings(user.uid));
    } catch (loadError) {
      console.error("Failed to load creator commission listings", loadError);
      setError("Your commission listings could not load. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    getCreatorCommissionListings(user.uid)
      .then((items) => { if (active) setListings(items); })
      .catch((loadError: unknown) => {
        console.error("Failed to load creator commission listings", loadError);
        if (active) setError("Your commission listings could not load. Please try again.");
      })
      .finally(() => { if (active) setLoading(false); });
    getCreatorCommissionRequests(user.uid)
      .then((items) => {
        if (active) {
          setRequests(items);
          setRequestsError("");
        }
      })
      .catch((loadError: unknown) => {
        const details = loadError instanceof Error ? loadError : new Error(String(loadError));
        console.error("Failed to load creator commission requests", {
          requestedUid: user.uid,
          authenticatedUid: auth.currentUser?.uid ?? null,
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          code: "code" in details ? details.code : undefined,
          message: details.message,
          error: loadError,
        });
        if (active) setRequestsError("Incoming commission requests could not load. Check your connection and try again.");
      })
      .finally(() => { if (active) setRequestsLoading(false); });
    return () => { active = false; };
  }, [user]);

  async function retryRequests() {
    if (!user) return;
    setRequestsLoading(true);
    setRequestsError("");
    try {
      setRequests(await getCreatorCommissionRequests(user.uid));
    } catch (loadError) {
      const details = loadError instanceof Error ? loadError : new Error(String(loadError));
      console.error("Retry failed to load creator commission requests", {
        requestedUid: user.uid,
        authenticatedUid: auth.currentUser?.uid ?? null,
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        code: "code" in details ? details.code : undefined,
        message: details.message,
        error: loadError,
      });
      setRequestsError("Incoming commission requests could not load. Check your connection and try again.");
    } finally {
      setRequestsLoading(false);
    }
  }

  async function reviewRequest(requestId: string, status: "underDiscussion" | "awaitingCustomer" | "declined") {
    if (!user) return;
    try {
      await setCommissionRequestReview(user.uid, requestId, status);
      setRequests(await getCreatorCommissionRequests(user.uid));
    } catch (reviewError) {
      console.error("Failed to update commission request", reviewError);
      setError("The request could not be updated. Please try again.");
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const listingStatus: CommissionListing["status"] = submitter?.value === "draft" ? "draft" : "published";
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const activeFields = formFields.filter((field) => field.enabled).map((field) => ({
        id: field.id,
        type: field.type,
        label: field.label.trim(),
        description: field.description.trim(),
        required: field.required,
        options: field.options.map((option) => option.trim()).filter(Boolean),
      }));
      if (activeFields.some((field) => !field.label)) {
        throw new Error("Add a label to each active form field.");
      }
      if (activeFields.some((field) => CHOICE_FIELD_TYPES.includes(field.type) && field.options.length === 0)) {
        throw new Error("Choice fields need at least one option.");
      }
      await createCommissionListing(user.uid, {
        creatorName: profile?.displayName ?? "",
        creatorUsername: profile?.usernameNormalized ?? "",
        title: title.trim(),
        description: description.trim(),
        coverImagePath: null,
        galleryImagePaths: [],
        category,
        tags: [],
        themes: [],
        styles: [],
        priceType,
        startingPrice: priceType === "customQuote" ? null : Number(startingPrice),
        packages: [],
        turnaround: turnaround.trim(),
        revisionPolicy: revisionPolicy.trim(),
        licensingTerms: licensingTerms.trim(),
        additionalOptions: [],
        availability: "open",
        status: listingStatus,
        formFields: activeFields,
      });
      setTitle("");
      setDescription("");
      setStartingPrice("");
      setTurnaround("");
      setRevisionPolicy("");
      setLicensingTerms("");
      setFormFields([]);
      setMessage(listingStatus === "draft" ? "Your listing has been saved as a draft." : "Your commission listing is now published.");
      await loadListings();
    } catch (saveError) {
      console.error("Failed to create commission listing", saveError);
      setError(saveError instanceof Error ? saveError.message : "Your listing could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleListing(listing: CommissionListing) {
    if (!user) return;
    const status = listing.status === "published" ? "paused" : "published";
    try {
      await setCommissionListingStatus(user.uid, listing.id, status);
      await loadListings();
    } catch (statusError) {
      console.error("Failed to change commission listing status", statusError);
      setError("The listing status could not be updated.");
    }
  }

  return (
    <>
      <div role="tablist" aria-label="Commission workspace" className="mt-7 flex gap-2 overflow-x-auto border-b border-[#e9e3eb] pb-3" ref={tabListRef} onKeyDown={(event) => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const tabs: CommissionTab[] = ["listings", "requests", "active", "completed"];
        const currentIndex = tabs.indexOf(activeTab);
        const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        const nextTab = tabs[nextIndex];
        setActiveTab(nextTab);
        tabListRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
      }}>
        {([
          ["listings", `My listings (${listings.length})`],
          ["requests", `Incoming requests (${requests.length})`],
          ["active", "Active orders"],
          ["completed", "Completed"],
        ] as const).map(([tab, label]) => <button key={tab} id={`commission-tab-${tab}`} type="button" role="tab" aria-controls="commission-tabpanel" aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1} onClick={() => setActiveTab(tab)} className={`whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-medium transition ${activeTab === tab ? "bg-[#75558c] text-white" : "bg-white text-[#75558c] hover:bg-[#eee8f2]"}`}>{label}</button>)}
      </div>
      <div id="commission-tabpanel" role="tabpanel" aria-labelledby={`commission-tab-${activeTab}`} tabIndex={0} className={`mt-7 ${activeTab === "listings" ? "grid gap-5 md:grid-cols-2" : ""}`}>
        <section hidden={activeTab !== "listings"} className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Services you offer</p>
          <h2 className="mt-2 font-serif text-xl text-[#30283a]">Commission listings</h2>
          <p className="mt-2 text-sm leading-6 text-[#827a89]">Manage your services, pricing, availability and enquiries.</p>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-700">{message}</p>}
          <form onSubmit={handleCreate} className="mt-5 space-y-5 border-t border-[#f0ebf2] pt-5">
            <h3 className="font-medium text-[#59406f]">Create a listing</h3>
            <section className="space-y-3">
              <h4 className="text-sm font-semibold text-[#75558c]">01 — Basic information</h4>
              <input required maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Service title" className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
              <textarea required maxLength={5000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe your style, what you create and what customers receive" rows={4} className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
              <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category" className="w-full rounded-xl border border-[#e9e3eb] bg-white px-4 py-3 text-sm">
                {["Illustration", "Writing", "Handmade", "Design", "Games & Digital", "Other"].map((option) => <option key={option}>{option}</option>)}
              </select>
            </section>
            <section className="space-y-3 border-t border-[#f0ebf2] pt-5">
              <h4 className="text-sm font-semibold text-[#75558c]">02 — Pricing and availability</h4>
              <select value={priceType} onChange={(event) => setPriceType(event.target.value as CommissionListing["priceType"])} aria-label="Pricing type" className="w-full rounded-xl border border-[#e9e3eb] bg-white px-4 py-3 text-sm">
                <option value="starting">Starting price — final quote depends on requirements</option>
                <option value="fixed">Fixed price</option>
                <option value="customQuote">Custom quote only</option>
              </select>
              {priceType !== "customQuote" && <input required min="0" step="0.01" type="number" value={startingPrice} onChange={(event) => setStartingPrice(event.target.value)} placeholder="Price (€)" aria-label="Price in euros" className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />}
              <input required maxLength={100} value={turnaround} onChange={(event) => setTurnaround(event.target.value)} placeholder="Estimated turnaround" className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
            </section>
            <section className="space-y-3 border-t border-[#f0ebf2] pt-5">
              <h4 className="text-sm font-semibold text-[#75558c]">03 — Commission terms</h4>
              <textarea maxLength={1000} value={revisionPolicy} onChange={(event) => setRevisionPolicy(event.target.value)} placeholder="Included revisions and what is included in the service" rows={3} className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
              <textarea maxLength={2000} value={licensingTerms} onChange={(event) => setLicensingTerms(event.target.value)} placeholder="Personal or commercial usage rights and other terms" rows={3} className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
            </section>
            <section className="space-y-4 rounded-2xl border border-[#eee8f2] bg-[#fcfbfd] p-4">
              <div>
                <h4 className="text-sm font-semibold text-[#75558c]">04 — Customer request form</h4>
                <p className="mt-1 text-xs leading-5 text-[#827a89]">Add the questions customers should answer. Switch a question on to configure it; inactive questions won’t appear on your listing.</p>
              </div>
              {formFields.map((field) => (
                <fieldset key={field.id} className="space-y-3 rounded-2xl border border-[#e9e3eb] bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" role="switch" aria-checked={field.enabled} onClick={() => updateFormField(field.id, { enabled: !field.enabled })} className="flex items-center gap-2 text-sm font-medium text-[#59406f]">
                      <span className={`relative h-6 w-11 rounded-full transition ${field.enabled ? "bg-[#75558c]" : "bg-[#d6d0da]"}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition ${field.enabled ? "left-6" : "left-1"}`} /></span>
                      {field.enabled ? "Active" : "Inactive"}
                    </button>
                    <button type="button" onClick={() => setFormFields((current) => current.filter((item) => item.id !== field.id))} className="text-xs font-medium text-red-700 underline">Remove field</button>
                  </div>
                  {field.enabled && <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input required maxLength={80} value={field.label} onChange={(event) => updateFormField(field.id, { label: event.target.value })} placeholder="Question or field label" className="rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm" />
                      <select value={field.type} onChange={(event) => {
                        const type = event.target.value as CommissionFormFieldType;
                        updateFormField(field.id, { type, options: CHOICE_FIELD_TYPES.includes(type) ? (field.options.length ? field.options : ["Option 1", "Option 2"]) : [] });
                      }} className="rounded-xl border border-[#e9e3eb] bg-white px-3 py-2.5 text-sm">
                        {COMMISSION_FORM_FIELD_TYPES.filter((type) => type !== "fileAttachment").map((type) => <option key={type} value={type}>{FIELD_TYPE_LABELS[type]}</option>)}
                      </select>
                    </div>
                    <input maxLength={300} value={field.description} onChange={(event) => updateFormField(field.id, { description: event.target.value })} placeholder="Instructions for the customer (optional)" className="w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm" />
                    <label className="flex items-center gap-2 text-sm text-[#62596b]"><input type="checkbox" checked={field.required} onChange={(event) => updateFormField(field.id, { required: event.target.checked })} className="accent-[#75558c]" />Customer must answer this</label>
                    {CHOICE_FIELD_TYPES.includes(field.type) && <div className="space-y-2 rounded-xl bg-[#faf8f5] p-3">
                      <p className="text-xs font-medium text-[#62596b]">Choices</p>
                      {field.options.map((option, index) => <div key={`${field.id}-option-${index}`} className="flex gap-2"><input aria-label={`Choice ${index + 1}`} value={option} onChange={(event) => updateFormField(field.id, { options: field.options.map((current, optionIndex) => optionIndex === index ? event.target.value : current) })} className="min-w-0 flex-1 rounded-lg border border-[#e9e3eb] px-3 py-2 text-sm" /><button type="button" aria-label={`Remove choice ${index + 1}`} onClick={() => updateFormField(field.id, { options: field.options.filter((_, optionIndex) => optionIndex !== index) })} className="px-2 text-sm text-red-700">Remove</button></div>)}
                      <button type="button" onClick={() => updateFormField(field.id, { options: [...field.options, `Option ${field.options.length + 1}`] })} className="text-xs font-medium text-[#75558c] underline">Add choice</button>
                    </div>}
                  </>}
                </fieldset>
              ))}
              <button type="button" onClick={addFormField} className="rounded-full border border-[#dcd2e2] px-4 py-2 text-sm font-medium text-[#75558c] hover:bg-white">+ Add question</button>
              <p className="text-xs text-[#827a89]">File attachments will be available after private upload support is added.</p>
            </section>
            <div className="flex flex-wrap gap-3">
              <button type="submit" name="listingStatus" value="draft" disabled={saving || !user || !profile?.profileComplete} className="min-h-11 rounded-full border border-[#dcd2e2] bg-white px-5 text-sm font-medium text-[#75558c] disabled:opacity-50">Save as draft</button>
              <button type="submit" name="listingStatus" value="published" disabled={saving || !user || !profile?.profileComplete} className="min-h-11 rounded-full bg-[#75558c] px-5 text-sm font-medium text-white disabled:opacity-50">{saving ? "Saving…" : "Publish listing"}</button>
            </div>
            {!profile?.profileComplete && <p className="text-xs text-[#827a89]">Complete your creator profile before publishing a listing.</p>}
          </form>
          <div className="mt-6 space-y-3 border-t border-[#f0ebf2] pt-5">
            <h3 className="font-medium text-[#59406f]">Your listings</h3>
            {loading ? <p className="text-sm text-[#827a89]">Loading listings…</p> : listings.length === 0 ? <p className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">You haven’t created a listing yet.</p> : listings.map((listing) => (
              <article key={listing.id} className="flex items-start justify-between gap-3 rounded-2xl bg-[#faf8f5] p-4">
                <div className="min-w-0"><Link href={`/commissions/${listing.id}`} className="font-medium text-[#59406f] hover:underline">{listing.title}</Link><p className="mt-1 text-xs text-[#827a89]">{listing.status} · €{listing.startingPrice ?? "Custom quote"}</p></div>
                <button type="button" onClick={() => void toggleListing(listing)} className="shrink-0 text-sm text-[#75558c] underline">{listing.status === "published" ? "Pause" : "Publish"}</button>
              </article>
            ))}
          </div>
        </section>
        <section hidden={activeTab !== "requests"} className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Requests from customers</p>
          <h2 className="mt-2 font-serif text-xl text-[#30283a]">Incoming requests ({requests.length})</h2>
          <p className="mt-2 text-sm leading-6 text-[#827a89]">Review a request and decide how to respond.</p>
          {requestsError && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 p-4 text-sm text-red-800"><span>{requestsError}</span><button type="button" disabled={requestsLoading} onClick={() => void retryRequests()} className="rounded-full border border-red-200 bg-white px-4 py-2 text-xs font-medium text-red-800 disabled:opacity-50">{requestsLoading ? "Retrying…" : "Try again"}</button></div>}
          <div className="mt-5 space-y-3">
            {requestsLoading ? <p className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">Loading incoming requests…</p> : requestsError ? null : requests.length === 0 ? <p className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">You have no commission requests yet.</p> : requests.map((request) => (
              <article key={request.id} className="rounded-2xl bg-[#faf8f5] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium text-[#59406f]">{request.listingTitle}</h3><span className="rounded-full bg-white px-3 py-1 text-xs capitalize text-[#827a89]">{request.status.replace(/([A-Z])/g, " $1")}</span></div>
                <p className="mt-2 text-xs text-[#827a89]">Customer · {request.requesterUid.slice(0, 8)}</p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#62596b]">{request.initialMessage}</p>
                {Object.keys(request.formAnswers).length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm text-[#75558c]">View form answers</summary><dl className="mt-2 space-y-2 text-sm">{Object.entries(request.formAnswers).map(([key, value]) => <div key={key}><dt className="font-medium text-[#62596b]">{key}</dt><dd className="text-[#827a89]">{Array.isArray(value) ? value.join(", ") : String(value ?? "")}</dd></div>)}</dl></details>}
                {request.status !== "declined" && request.status !== "cancelled" && request.status !== "awaitingPayment" && <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => void reviewRequest(request.id, "underDiscussion")} className="rounded-full border border-[#dcd2e2] bg-white px-4 py-2 text-xs text-[#75558c]">Discuss</button><button type="button" onClick={() => void reviewRequest(request.id, "awaitingCustomer")} className="rounded-full border border-[#dcd2e2] bg-white px-4 py-2 text-xs text-[#75558c]">Ask customer</button><button type="button" onClick={() => void reviewRequest(request.id, "declined")} className="rounded-full border border-red-200 bg-white px-4 py-2 text-xs text-red-700">Decline</button></div>}
              </article>
            ))}
          </div>
        </section>
        {activeTab === "active" && <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6"><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Commission work</p><h2 className="mt-2 font-serif text-xl text-[#30283a]">Active orders</h2><p className="mt-3 rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">Accepted quotes and paid orders will appear here once order conversion and payments are implemented.</p></section>}
        {activeTab === "completed" && <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6"><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Commission history</p><h2 className="mt-2 font-serif text-xl text-[#30283a]">Completed orders</h2><p className="mt-3 rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">Completed commission orders will appear here when delivery and completion are available.</p></section>}
      </div>
      {activeTab === "listings" && <Link href="/commissions" className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[#dcd2e2] bg-white px-5 text-sm font-medium text-[#75558c] hover:bg-[#f7f3f8]">Browse commission listings</Link>}
    </>
  );
}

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
        <CommissionManager />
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
