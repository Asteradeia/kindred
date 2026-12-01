
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/app/data/AuthContext";
import SecureStorageImage from "@/components/SecureStorageImage";
import {
  getCommissionListing,
  submitCommissionRequest,
  type CommissionFormField,
  type CommissionListing,
} from "@/app/data/commissionData";

const listings = [
  {
    id: "1",
    creator: "Moss & Moon",
    username: "@mossandmoon",
    avatar: "M",
    title: "Fantasy character illustration",
    description:
      "Detailed character art with soft colours, magical details and a whimsical atmosphere. I love drawing original characters, fantasy adventurers, witches, woodland creatures and characters with interesting little stories behind them.\n\nEach commission is created individually with care. You can provide references, character descriptions, colour palettes and personality details to help me bring your idea to life.",
    category: "Illustration",
    price: 45,
    turnaround: "7–14 days",
    slots: 3,
    color: "#e9e1f0",
    terms: [
      "Personal use included",
      "Commercial use must be discussed beforehand",
      "Payment is required before work begins",
      "Two minor revisions included",
      "Please provide references when possible",
    ],
  },
  {
    id: "2",
    creator: "PaperCrow",
    username: "@papercrow",
    avatar: "P",
    title: "Short story commission",
    description:
      "A custom short story written around your characters, ideas or prompts. Tell me about your world, characters, themes or the kind of story you want to read, and we can create something together.",
    category: "Writing",
    price: 25,
    turnaround: "5–10 days",
    slots: 5,
    color: "#f2e1e2",
    terms: [
      "Original characters and fictional worlds welcome",
      "Length agreed before work begins",
      "One revision included",
      "Payment before writing begins",
    ],
  },
  {
    id: "3",
    creator: "Little Fern Studio",
    username: "@littlefernstudio",
    avatar: "F",
    title: "Handmade crochet plushie",
    description:
      "A made-to-order little creature, lovingly crocheted in your choice of colours. I make woodland animals, tiny monsters, mushrooms and other cute little friends.",
    category: "Handmade",
    price: 35,
    turnaround: "2–3 weeks",
    slots: 2,
    color: "#e9eee4",
    terms: [
      "Made by hand",
      "Colour choices can be requested",
      "Shipping costs quoted separately",
      "Please allow extra time for handmade work",
    ],
  },
  {
    id: "4",
    creator: "PixelWitch",
    username: "@pixelwitch",
    avatar: "W",
    title: "Pixel art character",
    description:
      "A custom pixel character suitable for indie games, avatars or personal projects. Characters can be designed to match your game's style and palette.",
    category: "Games & Digital",
    price: 20,
    turnaround: "3–7 days",
    slots: 4,
    color: "#e2e7f1",
    terms: [
      "Personal projects included",
      "Game commercial usage must be discussed",
      "Sprite dimensions agreed in advance",
      "One revision included",
    ],
  },
  {
    id: "5",
    creator: "Ink & Ivy",
    username: "@inkandivy",
    avatar: "I",
    title: "Poetry written for you",
    description:
      "A personalised poem inspired by a memory, person, place or feeling. It can be romantic, melancholy, whimsical or whatever emotion you'd like to capture.",
    category: "Writing",
    price: 15,
    turnaround: "3–5 days",
    slots: 6,
    color: "#f1eadc",
    terms: [
      "Tell me the theme or feeling you have in mind",
      "Original writing only",
      "One small revision included",
      "Personal use included",
    ],
  },
  {
    id: "6",
    creator: "Starling Studio",
    username: "@starlingstudio",
    avatar: "S",
    title: "Custom illustrated portrait",
    description:
      "A soft, stylised portrait of you, a friend, a pet or an original character. I work with gentle colours, dreamy textures and expressive details.",
    category: "Illustration",
    price: 60,
    turnaround: "1–2 weeks",
    slots: 1,
    color: "#f0e2e9",
    terms: [
      "One subject included in starting price",
      "Additional subjects may cost extra",
      "Personal use included",
      "Two revisions included",
    ],
  },
];

function CommissionDetailContent() {
  const params = useParams();
  const id = String(params.id);
  const { user, profile, profileLoading } = useAuth();
  const canRequestCommission = Boolean(user && profile?.profileComplete);
  const [listingResult, setListingResult] = useState<{ id: string; listing: CommissionListing | null } | null>(null);
  const isStaticListing = listings.some((item) => item.id === id);
  const listingLoading = !isStaticListing && listingResult?.id !== id;
  const savedListing = listingResult?.id === id ? listingResult.listing : null;
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [extraQuantities, setExtraQuantities] = useState<Record<string, number>>({});
  useEffect(() => {
    if (listings.some((item) => item.id === id)) return;
    let active = true;
    getCommissionListing(id)
      .then((listing) => {
        if (active) setListingResult({ id, listing: listing?.status === "published" ? listing : null });
      })
      .catch((error: unknown) => {
        console.error("Failed to load commission listing", { listingId: id, error });
        if (active) setListingResult({ id, listing: null });
      });
    return () => { active = false; };
  }, [id]);

  const staticListing = listings.find((item) => item.id === id);
  const commission = staticListing ?? (savedListing ? {
    id: savedListing.id,
    creator: savedListing.creatorName,
    username: `@${savedListing.creatorUsername}`,
    avatar: savedListing.creatorName.slice(0, 1).toUpperCase() || "C",
    title: savedListing.title,
    description: savedListing.description,
    category: savedListing.category,
    price: savedListing.basePrice ?? savedListing.startingPrice ?? 0,
    turnaround: savedListing.turnaroundAmount && savedListing.turnaroundUnit ? `${savedListing.turnaroundAmount} ${savedListing.turnaroundUnit}` : savedListing.turnaround,
    slots: savedListing.availability === "open" ? 1 : 0,
    color: "#eee8f2",
    terms: [savedListing.revisionPolicy, savedListing.licensingTerms, savedListing.terms].filter(Boolean),
  } : null);

  const selectedPrice = savedListing?.priceType === "customQuote" ? null : Math.max(0,
    (savedListing?.basePrice ?? savedListing?.startingPrice ?? 0)
    + (savedListing?.optionGroups ?? []).reduce((total, group) => {
      const choice = group.choices.find((candidate) => candidate.id === selectedOptions[group.id] && candidate.available);
      return total + (group.available ? choice?.priceAdjustment ?? 0 : 0);
    }, 0)
    + (savedListing?.extras ?? []).reduce((total, extra) => total + (extra.available ? extra.price * (extraQuantities[extra.id] ?? 0) : 0), 0));

  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [customAnswers, setCustomAnswers] = useState<Record<string, unknown>>({});
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    description: "",
    budget: "",
    deadline: "",
    references: "",
  });

  function updateAnswer(fieldId: string, value: unknown) {
    setCustomAnswers((current) => ({ ...current, [fieldId]: value }));
  }

  async function handleRequestSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequestSubmitting(true);
    setRequestError("");
    try {
      if (!savedListing) {
        throw new Error("This sample listing is not connected to request submission yet.");
      }
      if (savedListing.formFields.some((field) => field.type === "fileAttachment" && field.required)) {
        throw new Error("This listing requires a file attachment, which is not available yet.");
      }
      const formAnswers = {
        name: form.name,
        email: form.email,
        budget: form.budget,
        deadline: form.deadline,
        references: form.references,
        ...customAnswers,
      };
      await submitCommissionRequest({
        listingId: savedListing.id,
        formAnswers,
        initialMessage: form.description,
        selectedOptions,
        extraQuantities,
      });
      setRequestSent(true);
    } catch (error) {
      console.error("Failed to submit commission request", error);
      setRequestError(error instanceof Error ? error.message : "Your request could not be submitted.");
    } finally {
      setRequestSubmitting(false);
    }
  }

  if (!commission && listingLoading) {
    return <main className="min-h-screen bg-[#faf8f5] px-6 py-24 text-center text-[#827a89]">Loading commission listing…</main>;
  }

  if (!commission) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-24 text-center text-[#30283a]">
        <h1 className="font-serif text-4xl">Commission not found</h1>
        <p className="mt-4 text-[#827a89]">
          This listing may have been removed or may not exist.
        </p>
        <Link
          href="/commissions"
          className="mt-6 inline-block rounded-full bg-[#75558c] px-6 py-3 text-white"
        >
          Back to commissions
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#faf8f5] text-[#30283a]">
      <div className="mx-auto max-w-6xl px-5 py-10">
        {/* Breadcrumb */}
        <Link href="/commissions" className="text-sm text-[#9277a8] hover:underline">
          ← Back to marketplace
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-[1.5fr_1fr]">
          {/* Main listing */}
          <section>
            <div
              style={{ backgroundColor: commission.color }}
              className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[2rem]"
            >
              {savedListing?.coverImagePath ? <SecureStorageImage src={savedListing.coverImagePath} alt={commission.title} className="absolute inset-0 h-full w-full object-cover" /> : <span className="font-serif text-[10rem] text-[#75558c]/60">
                {commission.avatar === "M"
                  ? "✿"
                  : commission.avatar === "P"
                  ? "☾"
                  : commission.avatar === "F"
                  ? "♡"
                  : commission.avatar === "W"
                  ? "✧"
                  : commission.avatar === "I"
                  ? "❀"
                  : "✷"}
              </span>}
            </div>

            <div className="mt-8">
              <span className="rounded-full bg-[#eee8f2] px-3 py-1.5 text-xs text-[#75558c]">
                {commission.category}
              </span>

              <h1 className="mt-4 font-serif text-3xl leading-tight md:text-5xl">
                {commission.title}
              </h1>

              <div className="mt-5 flex items-center gap-3">
                <div
                  style={{ backgroundColor: commission.color }}
                  className="flex h-12 w-12 items-center justify-center rounded-full text-lg text-[#75558c]"
                >
                  {commission.avatar}
                </div>
                <div>
                  <p className="font-medium">{commission.creator}</p>
                  <p className="text-sm text-[#827a89]">{commission.username}</p>
                </div>
                <Link href={`/u/${encodeURIComponent(commission.username.replace(/^@/, "").toLowerCase())}`} className="ml-auto text-sm text-[#75558c] hover:underline">
                  View profile →
                </Link>
              </div>

              <div className="mt-8">
                <h2 className="font-serif text-2xl">About this commission</h2>
                <p className="mt-4 whitespace-pre-line text-base leading-8 text-[#62596b]">
                  {commission.description}
                </p>
              </div>

              <div className="mt-8 rounded-3xl border border-[#e9e3eb] bg-white p-6">
                <h2 className="font-serif text-2xl">Commission terms</h2>
                <ul className="mt-4 space-y-3">
                  {commission.terms.map((term, index) => (
                    <li key={index} className="flex gap-3 text-sm text-[#62596b]">
                      <span className="text-[#9277a8]">✧</span>
                      {term}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* Sidebar */}
          <aside>
            <div className="sticky top-6 rounded-3xl border border-[#e9e3eb] bg-white p-6">
              <p className="text-sm text-[#827a89]">{savedListing?.priceType === "fixed" ? "Fixed price" : savedListing?.priceType === "customQuote" ? "Custom quote" : "Estimated starting price"}</p>
              <h2 className="mt-1 text-4xl font-semibold text-[#59406f]">
                {selectedPrice === null ? "Set after enquiry" : `€${selectedPrice.toFixed(2)}`}
              </h2>
              {savedListing?.priceType === "customQuote" && <p className="mt-2 text-sm text-[#827a89]">The creator will set the final price after reviewing your enquiry.</p>}
              {savedListing?.optionGroups?.filter((group) => group.available).map((group) => <fieldset key={group.id} className="mt-5 space-y-2">
                <legend className="text-sm font-medium text-[#59406f]">{group.name}{group.required ? " *" : " (optional)"}</legend>
                {group.description && <p className="text-xs text-[#827a89]">{group.description}</p>}
                <select required={group.required} value={selectedOptions[group.id] ?? ""} onChange={(event) => setSelectedOptions((current) => ({ ...current, [group.id]: event.target.value }))} className="w-full rounded-xl border border-[#e9e3eb] bg-white px-3 py-2.5 text-sm">
                  <option value="">{group.required ? "Choose an option" : "No preference"}</option>
                  {group.choices.filter((choice) => choice.available).map((choice) => <option key={choice.id} value={choice.id}>{choice.name}{choice.priceAdjustment ? ` (${choice.priceAdjustment > 0 ? "+" : "−"}€${Math.abs(choice.priceAdjustment).toFixed(2)})` : ""}</option>)}
                </select>
              </fieldset>)}
              {savedListing?.extras?.filter((extra) => extra.available).map((extra) => <label key={extra.id} className="mt-4 flex items-center justify-between gap-3 text-sm">
                <span>{extra.name} · €{extra.price.toFixed(2)} each{extra.description && <span className="block text-xs text-[#827a89]">{extra.description}</span>}</span>
                <input aria-label={`${extra.name} quantity`} type="number" min="0" max={extra.maxQuantity} value={extraQuantities[extra.id] ?? 0} onChange={(event) => setExtraQuantities((current) => ({ ...current, [extra.id]: Math.max(0, Math.min(extra.maxQuantity, Number(event.target.value) || 0)) }))} className="w-20 rounded-lg border border-[#e9e3eb] px-2 py-1.5" />
              </label>)}
              {savedListing && selectedPrice !== null && <p className="mt-3 text-xs text-[#827a89]">Estimate updates as you choose options. This is an enquiry; the creator may confirm a final quote.</p>}

              <div className="mt-6 space-y-4 border-y border-[#f0ebf2] py-5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#827a89]">Availability</span>
                  <span className="font-medium text-[#587255]">
                    {commission.slots > 0 ? "Open" : "Closed"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#827a89]">Turnaround</span>
                  <span>{commission.turnaround}</span>
                </div>
              </div>

              {commission.slots > 0 && user && profileLoading ? (
                <button
                  type="button"
                  disabled
                  className="mt-6 w-full cursor-wait rounded-full bg-[#e9e3eb] px-6 py-3.5 text-sm text-[#827a89]"
                >
                  Checking account...
                </button>
              ) : commission.slots > 0 && canRequestCommission ? (
                <button
                  onClick={() => setShowRequestForm(!showRequestForm)}
                  className="mt-6 w-full rounded-full bg-[#75558c] px-6 py-3.5 text-sm font-medium text-white transition hover:bg-[#59406f]"
                >
                  {showRequestForm ? "Hide request form" : "Request a commission"}
                </button>
              ) : commission.slots > 0 && user ? (
                <Link
                  href="/account/setup"
                  className="mt-6 block w-full rounded-full bg-[#75558c] px-6 py-3.5 text-center text-sm font-medium text-white transition hover:bg-[#59406f]"
                >
                  Complete your profile to request
                </Link>
              ) : commission.slots > 0 ? (
                <Link
                  href={`/login?redirect=${encodeURIComponent(`/commissions/${id}`)}`}
                  className="mt-6 block w-full rounded-full bg-[#75558c] px-6 py-3.5 text-center text-sm font-medium text-white transition hover:bg-[#59406f]"
                >
                  Log in to request a commission
                </Link>
              ) : (
                <button
                  disabled
                  className="mt-6 w-full cursor-not-allowed rounded-full bg-[#e9e3eb] px-6 py-3.5 text-sm text-[#827a89]"
                >
                  Currently unavailable
                </button>
              )}

              <p className="mt-4 text-center text-xs leading-5 text-[#a19aa8]">
                Submitting a request does not guarantee acceptance. The creator will review your brief first.
              </p>
            </div>
          </aside>
        </div>

        {/* Request form */}
        {canRequestCommission && showRequestForm && (
          <section className="mt-12 rounded-[2rem] border border-[#e9e3eb] bg-white p-6 md:p-10">
            {requestSent ? (
              <div className="py-8 text-center">
                <span className="text-4xl text-[#75558c]">✧</span>
                <h2 className="mt-4 font-serif text-3xl">Request prepared!</h2>
                <p className="mt-3 text-[#827a89]">
                  Your request has been sent to the creator. It is not an order, and no payment has been taken.
                </p>
                <button
                  onClick={() => {
                    setRequestSent(false);
                    setShowRequestForm(false);
                  }}
                  className="mt-6 rounded-full border border-[#dcd2e2] px-6 py-3 text-sm text-[#75558c] hover:bg-[#eee8f2]"
                >
                  Return to listing
                </button>
              </div>
            ) : (
              <>
                <p className="text-sm font-medium uppercase tracking-[0.15em] text-[#9277a8]">
                  Let&apos;s make something together
                </p>
                <h2 className="mt-3 font-serif text-3xl">Commission request</h2>
                <p className="mt-3 text-sm leading-6 text-[#827a89]">
                  Tell the creator a little about what you have in mind.
                </p>

                <form
                  onSubmit={handleRequestSubmit}
                  className="mt-8 grid gap-5 md:grid-cols-2"
                >
                  <div>
                    <label className="mb-2 block text-sm">Your name</label>
                    <input
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Name or username"
                      className="w-full rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-4 py-3 text-sm outline-none focus:border-[#b69ac8]"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm">Email address</label>
                    <input
                      required
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-4 py-3 text-sm outline-none focus:border-[#b69ac8]"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="mb-2 block text-sm">Describe your idea</label>
                    <textarea
                      required
                      rows={5}
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="What would you like the creator to make? Include details, ideas, characters, colours or anything else useful..."
                      className="w-full resize-y rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-4 py-3 text-sm leading-6 outline-none focus:border-[#b69ac8]"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm">Your budget (optional)</label>
                    <input
                      value={form.budget}
                      onChange={(e) => setForm({ ...form, budget: e.target.value })}
                      placeholder="e.g. €50"
                      className="w-full rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-4 py-3 text-sm outline-none focus:border-[#b69ac8]"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm">Desired deadline (optional)</label>
                    <input
                      type="date"
                      value={form.deadline}
                      onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                      className="w-full rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-4 py-3 text-sm outline-none focus:border-[#b69ac8]"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="mb-2 block text-sm">References or links (optional)</label>
                    <textarea
                      rows={3}
                      value={form.references}
                      onChange={(e) => setForm({ ...form, references: e.target.value })}
                      placeholder="Links to references, inspiration or relevant material..."
                      className="w-full resize-y rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-4 py-3 text-sm outline-none focus:border-[#b69ac8]"
                    />
                  </div>

                  {savedListing?.formFields.map((field) => (
                    <CommissionRequestField
                      key={field.id}
                      field={field}
                      value={customAnswers[field.id]}
                      onChange={(value) => updateAnswer(field.id, value)}
                    />
                  ))}

                  {requestError && <p role="alert" className="md:col-span-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">{requestError}</p>}

                  <div className="md:col-span-2">
                    <button type="submit" disabled={requestSubmitting} className="rounded-full bg-[#75558c] px-8 py-3.5 text-sm font-medium text-white transition hover:bg-[#59406f] disabled:opacity-50">
                      {requestSubmitting ? "Sending request…" : "Submit commission request →"}
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        )}

        <footer className="mt-16 border-t border-[#e9e3eb] py-8 text-center text-sm text-[#a19aa8]">
          kindred. · A home for people who create.
        </footer>
      </div>
    </main>
  );
}

function CommissionRequestField({
  field,
  value,
  onChange,
}: {
  field: CommissionFormField;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const inputClass = "w-full rounded-xl border border-[#e9e3eb] bg-[#faf8f5] px-4 py-3 text-sm outline-none focus:border-[#b69ac8]";
  const label = <label className="mb-2 block text-sm">{field.label}{field.required && <span aria-hidden="true"> *</span>}</label>;
  const options = field.options ?? [];
  const selectedValues = Array.isArray(value) ? value as string[] : [];

  return (
    <div className={field.type === "longText" || field.type === "multipleChoice" || field.type === "checkboxes" ? "md:col-span-2" : ""}>
      {label}
      {field.description && <p className="mb-2 text-xs text-[#827a89]">{field.description}</p>}
      {field.type === "longText" ? (
        <textarea required={field.required} rows={4} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)} className={inputClass} />
      ) : field.type === "dropdown" ? (
        <select required={field.required} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)} className={inputClass}>
          <option value="">Select an option</option>{options.map((option) => <option key={option}>{option}</option>)}
        </select>
      ) : field.type === "singleChoice" ? (
        <div className="space-y-2">{options.map((option) => <label key={option} className="flex items-center gap-2 text-sm"><input required={field.required && !value} type="radio" name={field.id} checked={value === option} onChange={() => onChange(option)} />{option}</label>)}</div>
      ) : field.type === "multipleChoice" || field.type === "checkboxes" ? (
        <div className="space-y-2">{options.map((option) => <label key={option} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedValues.includes(option)} onChange={(event) => onChange(event.target.checked ? [...selectedValues, option] : selectedValues.filter((item) => item !== option))} />{option}</label>)}</div>
      ) : field.type === "yesNo" ? (
        <select required={field.required} value={typeof value === "boolean" ? String(value) : ""} onChange={(event) => onChange(event.target.value === "" ? undefined : event.target.value === "true")} className={inputClass}>
          <option value="">Choose yes or no</option><option value="true">Yes</option><option value="false">No</option>
        </select>
      ) : field.type === "fileAttachment" ? (
        <p className="rounded-xl bg-[#faf8f5] p-3 text-xs text-[#827a89]">File uploads for commission requests are not available yet.</p>
      ) : (
        <input required={field.required} type={field.type === "number" ? "number" : field.type === "date" ? "date" : field.type === "url" ? "url" : "text"} value={typeof value === "string" || typeof value === "number" ? value : ""} onChange={(event) => onChange(field.type === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value)} className={inputClass} />
      )}
    </div>
  );
}

export default function CommissionDetailPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#faf8f5]" />}>
      <CommissionDetailContent />
    </Suspense>
  );
}
