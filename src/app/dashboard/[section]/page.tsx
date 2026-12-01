"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/app/data/AuthContext";
import { auth } from "@/lib/firebase";
import {
  createCommissionListing,
  getCreatorCommissionOrders,
  getCreatorCommissionListings,
  getCreatorCommissionRequests,
  setCommissionRequestReview,
  setCommissionListingStatus,
  updateCommissionListing,
  uploadCommissionCoverImage,
  COMMISSION_FORM_FIELD_TYPES,
  type CommissionFormField,
  type CommissionFormFieldType,
  type CommissionExtra,
  type CommissionListing,
  type CommissionOptionGroup,
  type CommissionListingInput,
  type CommissionOrder,
  type CommissionTurnaroundUnit,
  type CommissionRequest,
} from "@/app/data/commissionData";
import SecureStorageImage from "@/components/SecureStorageImage";
import ShopProductsManager from "../ShopProductsManager";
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
  const [orders, setOrders] = useState<CommissionOrder[]>([]);
  const [activeTab, setActiveTab] = useState<CommissionTab>("listings");
  const tabListRef = useRef<HTMLDivElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Illustration");
  const [priceType, setPriceType] = useState<CommissionListing["priceType"]>("starting");
  const [startingPrice, setStartingPrice] = useState("");
  const [coverImagePath, setCoverImagePath] = useState<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [turnaroundAmount, setTurnaroundAmount] = useState("14");
  const [turnaroundUnit, setTurnaroundUnit] = useState<CommissionTurnaroundUnit>("days");
  const [revisionPolicy, setRevisionPolicy] = useState("");
  const [licensingTerms, setLicensingTerms] = useState("");
  const [terms, setTerms] = useState("");
  const [availability, setAvailability] = useState<CommissionListing["availability"]>("open");
  const [optionGroups, setOptionGroups] = useState<CommissionOptionGroup[]>([]);
  const [extras, setExtras] = useState<CommissionExtra[]>([]);
  const [formFields, setFormFields] = useState<BuilderField[]>([]);
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState("");
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");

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

  function loadListingIntoForm(listing: CommissionListing, duplicate = false) {
    setEditingListingId(duplicate ? null : listing.id);
    setTitle(duplicate ? `${listing.title} (copy)` : listing.title);
    setDescription(listing.description);
    setCategory(listing.category);
    setPriceType(listing.priceType);
    setStartingPrice(String(listing.basePrice ?? listing.startingPrice ?? ""));
    setCoverImagePath(duplicate ? null : listing.coverImagePath ?? null);
    setCoverFile(null);
    setTurnaroundAmount(listing.turnaroundAmount ? String(listing.turnaroundAmount) : "");
    setTurnaroundUnit(listing.turnaroundAmount ? listing.turnaroundUnit ?? "days" : "days");
    setRevisionPolicy(listing.revisionPolicy ?? "");
    setLicensingTerms(listing.licensingTerms ?? "");
    setTerms(listing.terms ?? "");
    setAvailability(listing.availability ?? "open");
    setOptionGroups(listing.optionGroups ?? []);
    setExtras(listing.extras ?? []);
    setFormFields((listing.formFields ?? []).map((field) => ({ ...field, enabled: true })));
    if (duplicate) setMessage("Copy ready to edit. Save it as a draft or publish when ready.");
    else setMessage(`Editing “${listing.title}”.`);
    document.getElementById("commission-listing-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetEditor() {
    setEditingListingId(null);
    setTitle("");
    setDescription("");
    setCategory("Illustration");
    setPriceType("starting");
    setStartingPrice("");
    setCoverImagePath(null);
    setCoverFile(null);
    if (coverInputRef.current) coverInputRef.current.value = "";
    setTurnaroundAmount("14");
    setTurnaroundUnit("days");
    setRevisionPolicy("");
    setLicensingTerms("");
    setTerms("");
    setAvailability("open");
    setOptionGroups([]);
    setExtras([]);
    setFormFields([]);
  }

  function moveOptionGroup(index: number, direction: -1 | 1) {
    setOptionGroups((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function moveExtra(index: number, direction: -1 | 1) {
    setExtras((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function addOptionGroup() {
    setOptionGroups((current) => [...current, {
      id: `option-group-${crypto.randomUUID()}`,
      name: "",
      description: "",
      required: false,
      available: true,
      choices: [{ id: `choice-${crypto.randomUUID()}`, name: "", priceAdjustment: 0, available: true }],
    }]);
  }

  function addOptionChoice(groupId: string) {
    setOptionGroups((current) => current.map((group) => group.id === groupId
      ? { ...group, choices: [...group.choices, { id: `choice-${crypto.randomUUID()}`, name: "", priceAdjustment: 0, available: true }] }
      : group));
  }

  function updateOptionGroup(groupId: string, updates: Partial<CommissionOptionGroup>) {
    setOptionGroups((current) => current.map((group) => group.id === groupId ? { ...group, ...updates } : group));
  }

  function updateOptionChoice(groupId: string, choiceId: string, updates: Partial<CommissionOptionGroup["choices"][number]>) {
    setOptionGroups((current) => current.map((group) => group.id === groupId
      ? { ...group, choices: group.choices.map((choice) => choice.id === choiceId ? { ...choice, ...updates } : choice) }
      : group));
  }

  function addExtra() {
    setExtras((current) => [...current, {
      id: `extra-${crypto.randomUUID()}`,
      name: "",
      description: "",
      price: 0,
      maxQuantity: 1,
      available: true,
    }]);
  }

  function updateExtra(extraId: string, updates: Partial<CommissionExtra>) {
    setExtras((current) => current.map((extra) => extra.id === extraId ? { ...extra, ...updates } : extra));
  }

  const loadListings = useCallback(async () => {
    if (!user) return;
    try {
      setListings(await getCreatorCommissionListings(user.uid));
    } catch (loadError) {
      const details = loadError instanceof Error ? loadError : new Error(String(loadError));
      console.error("Failed to load creator commission listings", {
        requestedUid: user.uid,
        authenticatedUid: auth.currentUser?.uid ?? null,
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        code: "code" in details ? details.code : undefined,
        message: details.message,
        error: loadError,
      });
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
        const details = loadError instanceof Error ? loadError : new Error(String(loadError));
        console.error("Failed to load creator commission listings", {
          requestedUid: user.uid,
          authenticatedUid: auth.currentUser?.uid ?? null,
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          code: "code" in details ? details.code : undefined,
          message: details.message,
          error: loadError,
        });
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
    getCreatorCommissionOrders(user.uid)
      .then((items) => {
        if (active) {
          setOrders(items);
          setOrdersError("");
        }
      })
      .catch((loadError: unknown) => {
        console.error("Failed to load creator commission orders", {
          requestedUid: user.uid,
          authenticatedUid: auth.currentUser?.uid ?? null,
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          error: loadError,
        });
        if (active) setOrdersError("Commission orders could not load. Check your connection and try again.");
      })
      .finally(() => { if (active) setOrdersLoading(false); });
    return () => { active = false; };
  }, [user]);

  const incomingRequests = requests.filter((request) =>
    !["accepted", "declined", "cancelled"].includes(request.status),
  );
  const activeOrders = orders.filter((order) => ["accepted", "inProgress"].includes(order.status));
  const completedOrders = orders.filter((order) => order.status === "completed");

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

  async function retryOrders() {
    if (!user) return;
    setOrdersLoading(true);
    setOrdersError("");
    try {
      setOrders(await getCreatorCommissionOrders(user.uid));
    } catch (loadError) {
      console.error("Retry failed to load creator commission orders", {
        requestedUid: user.uid,
        authenticatedUid: auth.currentUser?.uid ?? null,
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        error: loadError,
      });
      setOrdersError("Commission orders could not load. Check your connection and try again.");
    } finally {
      setOrdersLoading(false);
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
      if (optionGroups.some((group) => !group.name.trim() || group.choices.length === 0 || group.choices.some((choice) => !choice.name.trim()))) {
        throw new Error("Each option group needs a name and at least one named choice.");
      }
      if (optionGroups.some((group) => group.choices.some((choice) => !Number.isFinite(choice.priceAdjustment)))) {
        throw new Error("Option price adjustments must be valid amounts.");
      }
      if (extras.some((extra) => !extra.name.trim() || !Number.isInteger(extra.maxQuantity) || extra.maxQuantity < 1 || !Number.isFinite(extra.price) || extra.price < 0)) {
        throw new Error("Each extra needs a name, a valid price and a positive quantity limit.");
      }
      const amount = Number(turnaroundAmount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 365) {
        throw new Error("Turnaround must be between 1 and 365 units.");
      }
      const basePrice = priceType === "customQuote" ? null : Number(startingPrice);
      if (priceType !== "customQuote" && (!Number.isFinite(basePrice) || basePrice! < 0)) {
        throw new Error("Enter a valid base price.");
      }
      const input: CommissionListingInput = {
        creatorName: profile?.displayName ?? "",
        creatorUsername: profile?.usernameNormalized ?? "",
        title: title.trim(),
        description: description.trim(),
        coverImagePath,
        galleryImagePaths: [],
        category,
        tags: [],
        themes: [],
        styles: [],
        priceType,
        startingPrice: basePrice,
        basePrice,
        packages: [],
        turnaround: `${amount} ${turnaroundUnit}`,
        turnaroundAmount: amount,
        turnaroundUnit,
        revisionPolicy: revisionPolicy.trim(),
        licensingTerms: licensingTerms.trim(),
        terms: terms.trim(),
        additionalOptions: [],
        optionGroups: optionGroups.map((group) => ({
          ...group,
          name: group.name.trim(),
          description: group.description.trim(),
          choices: group.choices.map((choice) => ({ ...choice, name: choice.name.trim() })),
        })),
        extras: extras.map((extra) => ({ ...extra, name: extra.name.trim(), description: extra.description.trim() })),
        availability,
        status: listingStatus,
        formFields: activeFields,
      };

      if (editingListingId) {
        const nextCover = coverFile
          ? await uploadCommissionCoverImage(user.uid, editingListingId, coverFile)
          : coverImagePath;
        await updateCommissionListing(user.uid, editingListingId, { ...input, coverImagePath: nextCover });
      } else {
        const createStatus = coverFile && listingStatus === "published" ? "draft" : listingStatus;
        const listingId = await createCommissionListing(user.uid, { ...input, status: createStatus });
        if (coverFile) {
          const nextCover = await uploadCommissionCoverImage(user.uid, listingId, coverFile);
          await updateCommissionListing(user.uid, listingId, { ...input, status: createStatus, coverImagePath: nextCover });
          if (listingStatus !== createStatus) await setCommissionListingStatus(user.uid, listingId, listingStatus);
        }
      }
      resetEditor();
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

  const previewBase = priceType === "customQuote" ? null : Number(startingPrice || 0);
  const previewEstimate = previewBase === null ? null : Math.max(0, previewBase);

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
          ["requests", `Incoming requests (${incomingRequests.length})`],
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
          <form id="commission-listing-editor" onSubmit={handleCreate} className="mt-5 space-y-5 border-t border-[#f0ebf2] pt-5">
            <h3 className="font-medium text-[#59406f]">{editingListingId ? "Edit listing" : "Create a listing"}</h3>
            <section className="space-y-3">
              <h4 className="text-sm font-semibold text-[#75558c]">01 — Basic information</h4>
              <input required maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Service title" className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
              <textarea required maxLength={5000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe your style, what you create and what customers receive" rows={4} className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
              <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Category" className="w-full rounded-xl border border-[#e9e3eb] bg-white px-4 py-3 text-sm">
                {["Illustration", "Writing", "Handmade", "Design", "Games & Digital", "Other"].map((option) => <option key={option}>{option}</option>)}
              </select>
              <label className="block text-sm text-[#62596b]">Cover image (PNG, JPEG, GIF or WebP; up to 5 MB)
                <input ref={coverInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)} className="mt-2 block w-full rounded-xl border border-[#e9e3eb] bg-white px-3 py-2 text-sm" />
              </label>
              {!coverFile && coverImagePath && <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#eee8f2]"><SecureStorageImage src={coverImagePath} alt="Current commission cover preview" className="h-full w-full object-cover" /></div>}
              {coverFile && <p className="text-xs text-[#827a89]">Selected: {coverFile.name}</p>}
              {!coverFile && coverImagePath && <p className="text-xs text-[#827a89]">A saved cover image is attached. Choose a file to replace it.</p>}
            </section>
            <section className="space-y-3 border-t border-[#f0ebf2] pt-5">
              <h4 className="text-sm font-semibold text-[#75558c]">02 — Pricing</h4>
              <select value={priceType} onChange={(event) => setPriceType(event.target.value as CommissionListing["priceType"])} aria-label="Pricing type" className="w-full rounded-xl border border-[#e9e3eb] bg-white px-4 py-3 text-sm">
                <option value="starting">Starting price — final quote depends on requirements</option>
                <option value="fixed">Fixed price</option>
                <option value="customQuote">Custom quote only</option>
              </select>
              {priceType !== "customQuote" && <input required min="0" step="0.01" type="number" value={startingPrice} onChange={(event) => setStartingPrice(event.target.value)} placeholder="Price (€)" aria-label="Price in euros" className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />}
            </section>
            <section className="space-y-3 border-t border-[#f0ebf2] pt-5">
              <h4 className="text-sm font-semibold text-[#75558c]">03 — Options &amp; Variations</h4>
              <p className="text-xs leading-5 text-[#827a89]">Add choices such as size or style. Price adjustments are added to the estimate shown to customers.</p>
              {optionGroups.map((group, groupIndex) => <fieldset key={group.id} className="space-y-3 rounded-2xl border border-[#e9e3eb] bg-[#fcfbfd] p-4">
                <div className="flex items-center justify-between gap-2"><legend className="text-sm font-medium text-[#59406f]">Option group {groupIndex + 1}</legend><div className="flex items-center gap-2"><button type="button" aria-label={`Move option group ${groupIndex + 1} up`} disabled={groupIndex === 0} onClick={() => moveOptionGroup(groupIndex, -1)} className="text-xs text-[#75558c] disabled:opacity-40">↑</button><button type="button" aria-label={`Move option group ${groupIndex + 1} down`} disabled={groupIndex === optionGroups.length - 1} onClick={() => moveOptionGroup(groupIndex, 1)} className="text-xs text-[#75558c] disabled:opacity-40">↓</button><button type="button" onClick={() => setOptionGroups((current) => current.filter((item) => item.id !== group.id))} className="text-xs text-red-700 underline">Remove</button></div></div>
                <input required aria-label={`Option group ${groupIndex + 1} name`} value={group.name} onChange={(event) => updateOptionGroup(group.id, { name: event.target.value })} placeholder="e.g. Artwork size" className="w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm" />
                <input aria-label={`Option group ${groupIndex + 1} description`} value={group.description} onChange={(event) => updateOptionGroup(group.id, { description: event.target.value })} placeholder="Description (optional)" className="w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm" />
                <div className="flex flex-wrap gap-4 text-xs text-[#62596b]"><label className="flex items-center gap-2"><input type="checkbox" checked={group.required} onChange={(event) => updateOptionGroup(group.id, { required: event.target.checked })} />Required selection</label><label className="flex items-center gap-2"><input type="checkbox" checked={group.available} onChange={(event) => updateOptionGroup(group.id, { available: event.target.checked })} />Available to customers</label></div>
                {group.choices.map((choice, choiceIndex) => <div key={choice.id} className="grid gap-2 sm:grid-cols-[1fr_130px_auto]">
                  <input required aria-label={`${group.name || `Option group ${groupIndex + 1}`} choice ${choiceIndex + 1}`} value={choice.name} onChange={(event) => updateOptionChoice(group.id, choice.id, { name: event.target.value })} placeholder="Choice name" className="rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm" />
                  <label className="flex items-center rounded-xl border border-[#e9e3eb] px-2 text-xs text-[#827a89]">+ € <input type="number" step="0.01" value={choice.priceAdjustment} onChange={(event) => updateOptionChoice(group.id, choice.id, { priceAdjustment: Number(event.target.value) || 0 })} aria-label={`Price adjustment for ${choice.name || `choice ${choiceIndex + 1}`}`} className="min-w-0 w-full border-0 px-1 py-2 text-sm text-[#30283a] outline-none" /></label>
                  <div className="flex items-center gap-2"><label className="text-xs"><input type="checkbox" checked={choice.available} onChange={(event) => updateOptionChoice(group.id, choice.id, { available: event.target.checked })} /> Available</label><button type="button" onClick={() => updateOptionGroup(group.id, { choices: group.choices.filter((item) => item.id !== choice.id) })} className="text-xs text-red-700 underline">Remove</button></div>
                </div>)}
                <button type="button" onClick={() => addOptionChoice(group.id)} className="text-xs font-medium text-[#75558c] underline">+ Add choice</button>
              </fieldset>)}
              <button type="button" onClick={addOptionGroup} className="rounded-full border border-[#dcd2e2] px-4 py-2 text-sm font-medium text-[#75558c]">+ Add option group</button>
            </section>
            <section className="space-y-3 border-t border-[#f0ebf2] pt-5">
              <h4 className="text-sm font-semibold text-[#75558c]">04 — Extras</h4>
              {extras.map((extra, index) => <fieldset key={extra.id} className="space-y-3 rounded-2xl border border-[#e9e3eb] bg-[#fcfbfd] p-4">
                <div className="flex items-center justify-between"><legend className="text-sm font-medium text-[#59406f]">Extra {index + 1}</legend><div className="flex gap-2"><button type="button" aria-label={`Move extra ${index + 1} up`} disabled={index === 0} onClick={() => moveExtra(index, -1)} className="text-xs text-[#75558c] disabled:opacity-40">↑</button><button type="button" aria-label={`Move extra ${index + 1} down`} disabled={index === extras.length - 1} onClick={() => moveExtra(index, 1)} className="text-xs text-[#75558c] disabled:opacity-40">↓</button><button type="button" onClick={() => setExtras((current) => current.filter((item) => item.id !== extra.id))} className="text-xs text-red-700 underline">Remove</button></div></div>
                <input required aria-label={`Extra ${index + 1} name`} value={extra.name} onChange={(event) => updateExtra(extra.id, { name: event.target.value })} placeholder="e.g. Additional revision" className="w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm" />
                <input aria-label={`Extra ${index + 1} description`} value={extra.description} onChange={(event) => updateExtra(extra.id, { description: event.target.value })} placeholder="Description (optional)" className="w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm" />
                <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-[#827a89]">Price (€)<input required type="number" min="0" step="0.01" value={extra.price} onChange={(event) => updateExtra(extra.id, { price: Number(event.target.value) || 0 })} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm text-[#30283a]" /></label><label className="text-xs text-[#827a89]">Maximum quantity<input required type="number" min="1" max="20" value={extra.maxQuantity} onChange={(event) => updateExtra(extra.id, { maxQuantity: Number(event.target.value) || 1 })} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm text-[#30283a]" /></label></div>
                <label className="flex items-center gap-2 text-xs text-[#62596b]"><input type="checkbox" checked={extra.available} onChange={(event) => updateExtra(extra.id, { available: event.target.checked })} />Available to customers</label>
              </fieldset>)}
              <button type="button" onClick={addExtra} className="rounded-full border border-[#dcd2e2] px-4 py-2 text-sm font-medium text-[#75558c]">+ Add extra</button>
            </section>
            <section className="space-y-3 border-t border-[#f0ebf2] pt-5">
              <h4 className="text-sm font-semibold text-[#75558c]">05 — Availability and turnaround</h4>
              <select aria-label="Availability" value={availability} onChange={(event) => setAvailability(event.target.value as CommissionListing["availability"])} className="w-full rounded-xl border border-[#e9e3eb] bg-white px-4 py-3 text-sm"><option value="open">Open for enquiries</option><option value="paused">Paused</option><option value="closed">Closed</option></select>
              <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-[#827a89]">Estimated turnaround amount<input required type="number" min="1" max="365" value={turnaroundAmount} onChange={(event) => setTurnaroundAmount(event.target.value)} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5 text-sm text-[#30283a]" /></label><label className="text-xs text-[#827a89]">Unit<select aria-label="Turnaround unit" value={turnaroundUnit} onChange={(event) => setTurnaroundUnit(event.target.value as CommissionTurnaroundUnit)} className="mt-1 w-full rounded-xl border border-[#e9e3eb] bg-white px-3 py-2.5 text-sm text-[#30283a]"><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option></select></label></div>
              {!editingListingId || listings.find((listing) => listing.id === editingListingId)?.turnaroundAmount ? null : <p className="text-xs text-[#827a89]">This older listing has a text-only turnaround estimate. Enter an amount and unit to convert it to the structured format when saving.</p>}
            </section>
            <section className="space-y-3 border-t border-[#f0ebf2] pt-5">
              <h4 className="text-sm font-semibold text-[#75558c]">06 — Commission terms</h4>
              <textarea maxLength={1000} value={revisionPolicy} onChange={(event) => setRevisionPolicy(event.target.value)} placeholder="Included revisions and what is included in the service" rows={3} className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
              <textarea maxLength={2000} value={licensingTerms} onChange={(event) => setLicensingTerms(event.target.value)} placeholder="Personal or commercial usage rights and other terms" rows={3} className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
              <textarea maxLength={3000} value={terms} onChange={(event) => setTerms(event.target.value)} placeholder="Additional terms, boundaries or delivery notes (optional)" rows={3} className="w-full rounded-xl border border-[#e9e3eb] px-4 py-3 text-sm" />
            </section>
            <section className="space-y-4 rounded-2xl border border-[#eee8f2] bg-[#fcfbfd] p-4">
              <div>
                <h4 className="text-sm font-semibold text-[#75558c]">07 — Customer request form</h4>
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
            <section aria-live="polite" className="space-y-2 rounded-2xl border border-[#dcd2e2] bg-[#f7f3f8] p-4">
              <h4 className="text-sm font-semibold text-[#59406f]">Live buyer preview</h4>
              <p className="font-serif text-lg text-[#30283a]">{title.trim() || "Your service title"}</p>
              <p className="whitespace-pre-line text-sm text-[#62596b]">{description.trim() || "Your service description will appear here."}</p>
              <p className="text-sm font-medium text-[#75558c]">{previewEstimate === null ? "Custom quote — the creator will set the final price after reviewing the enquiry." : `${priceType === "fixed" ? "Base price" : "Starting price"} €${previewEstimate.toFixed(2)}; selections adjust the estimate.`}</p>
              {optionGroups.filter((group) => group.available).map((group) => <p key={group.id} className="text-xs text-[#62596b]">{group.name || "Option group"}{group.required ? " · required" : " · optional"}: {group.choices.filter((choice) => choice.available).map((choice) => `${choice.name || "Choice"}${choice.priceAdjustment ? ` (+€${choice.priceAdjustment})` : ""}`).join(", ")}</p>)}
              {extras.filter((extra) => extra.available).map((extra) => <p key={extra.id} className="text-xs text-[#62596b]">Extra: {extra.name || "Extra"} · €{extra.price} each · up to {extra.maxQuantity}</p>)}
              <p className="text-xs text-[#827a89]">Availability: {availability} · Estimated turnaround: {turnaroundAmount || "—"} {turnaroundUnit}</p>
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
              <article key={listing.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-[#faf8f5] p-4">
                <div className="min-w-0"><Link href={`/commissions/${listing.id}`} className="font-medium text-[#59406f] hover:underline">{listing.title}</Link><p className="mt-1 text-xs text-[#827a89]">{listing.status} · {listing.priceType === "customQuote" ? "Custom quote" : `€${listing.basePrice ?? listing.startingPrice ?? 0}`}</p></div>
                <div className="flex flex-wrap gap-3 text-sm"><button type="button" onClick={() => loadListingIntoForm(listing)} className="text-[#75558c] underline">Edit</button><button type="button" onClick={() => loadListingIntoForm(listing, true)} className="text-[#75558c] underline">Duplicate</button><button type="button" onClick={() => void toggleListing(listing)} className="text-[#75558c] underline">{listing.status === "published" ? "Pause" : "Publish"}</button></div>
              </article>
            ))}
          </div>
        </section>
        <section hidden={activeTab !== "requests"} className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Requests from customers</p>
          <h2 className="mt-2 font-serif text-xl text-[#30283a]">Incoming requests ({incomingRequests.length})</h2>
          <p className="mt-2 text-sm leading-6 text-[#827a89]">Review a request and decide how to respond.</p>
          {requestsError && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 p-4 text-sm text-red-800"><span>{requestsError}</span><button type="button" disabled={requestsLoading} onClick={() => void retryRequests()} className="rounded-full border border-red-200 bg-white px-4 py-2 text-xs font-medium text-red-800 disabled:opacity-50">{requestsLoading ? "Retrying…" : "Try again"}</button></div>}
          <div className="mt-5 space-y-3">
            {requestsLoading ? <p className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">Loading incoming requests…</p> : requestsError ? null : incomingRequests.length === 0 ? <p className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">You have no open commission requests.</p> : incomingRequests.map((request) => (
              <article key={request.id} className="rounded-2xl bg-[#faf8f5] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium text-[#59406f]">{request.listingTitle}</h3><span className="rounded-full bg-white px-3 py-1 text-xs capitalize text-[#827a89]">{request.status.replace(/([A-Z])/g, " $1")}</span></div>
                <p className="mt-2 text-xs text-[#827a89]">Customer · {request.requesterUid.slice(0, 8)}</p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#62596b]">{request.initialMessage}</p>
                {request.selectedOptions && request.selectedOptions.length > 0 && <p className="mt-3 text-xs text-[#62596b]">Options: {request.selectedOptions.map((option) => `${option.groupName}: ${option.choiceName}`).join(" · ")}</p>}
                {request.selectedExtras && request.selectedExtras.length > 0 && <p className="mt-1 text-xs text-[#62596b]">Extras: {request.selectedExtras.map((extra) => `${extra.name} × ${extra.quantity}`).join(" · ")}</p>}
                {request.estimatedTotal !== undefined && <p className="mt-1 text-xs font-medium text-[#75558c]">{request.estimatedTotal === null ? "Custom quote requested; final price to be set by you." : `Customer estimate at enquiry: €${request.estimatedTotal.toFixed(2)}`}</p>}
                {Object.keys(request.formAnswers).length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm text-[#75558c]">View form answers</summary><dl className="mt-2 space-y-2 text-sm">{Object.entries(request.formAnswers).map(([key, value]) => <div key={key}><dt className="font-medium text-[#62596b]">{key}</dt><dd className="text-[#827a89]">{Array.isArray(value) ? value.join(", ") : String(value ?? "")}</dd></div>)}</dl></details>}
                <div className="mt-4 flex flex-wrap gap-2"><Link href={`/commissions/requests/${request.id}`} className="rounded-full bg-[#75558c] px-4 py-2 text-xs font-medium text-white">Open enquiry</Link>{request.status !== "declined" && request.status !== "cancelled" && request.status !== "accepted" && <button type="button" onClick={() => void reviewRequest(request.id, "declined")} className="rounded-full border border-red-200 bg-white px-4 py-2 text-xs text-red-700">Decline request</button>}</div>
              </article>
            ))}
          </div>
        </section>
        {activeTab === "active" && <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6"><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Commission work</p><h2 className="mt-2 font-serif text-xl text-[#30283a]">Active orders ({activeOrders.length})</h2><p className="mt-2 text-sm text-[#827a89]">Accepted quotes become active orders. Payment and delivery are not handled here.</p>{ordersError && <div role="alert" className="mt-4 rounded-2xl bg-red-50 p-4 text-sm text-red-800"><p>{ordersError}</p><button type="button" disabled={ordersLoading} onClick={() => void retryOrders()} className="mt-2 underline disabled:opacity-50">{ordersLoading ? "Retrying…" : "Try again"}</button></div>}<div className="mt-5 space-y-3">{ordersLoading ? <p role="status" className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">Loading active orders…</p> : ordersError ? null : activeOrders.length === 0 ? <p className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">No accepted commission orders yet.</p> : activeOrders.map((order) => <article key={order.id} className="rounded-2xl bg-[#faf8f5] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-medium text-[#59406f]">{order.listingTitle}</h3><p className="mt-1 text-xs text-[#827a89]">Customer · {order.requesterUid.slice(0, 8)}</p></div><span className="rounded-full bg-white px-3 py-1 text-xs text-[#75558c]">{order.status === "accepted" ? "Accepted" : "In progress"}</span></div><p className="mt-3 text-sm font-medium text-[#75558c]">Agreed price · €{order.acceptedQuote.price.toFixed(2)}</p><p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm text-[#62596b]">{order.acceptedQuote.scope}</p><dl className="mt-3 grid gap-2 text-xs text-[#62596b] sm:grid-cols-2"><div><dt className="text-[#827a89]">Estimated start</dt><dd>{order.estimatedStartDate}</dd></div><div><dt className="text-[#827a89]">Estimated completion</dt><dd>{order.estimatedCompletionDate}</dd></div></dl><Link href={`/commissions/requests/${order.requestId}`} className="mt-4 inline-flex text-xs font-medium text-[#75558c] underline">Open enquiry and messages</Link></article>)}</div></section>}
        {activeTab === "completed" && <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6"><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Commission history</p><h2 className="mt-2 font-serif text-xl text-[#30283a]">Completed orders ({completedOrders.length})</h2><p className="mt-2 text-sm text-[#827a89]">Orders move here after a trusted completion workflow is added.</p>{ordersError && <div role="alert" className="mt-4 rounded-2xl bg-red-50 p-4 text-sm text-red-800"><p>{ordersError}</p><button type="button" disabled={ordersLoading} onClick={() => void retryOrders()} className="mt-2 underline disabled:opacity-50">{ordersLoading ? "Retrying…" : "Try again"}</button></div>}<div className="mt-5 space-y-3">{ordersLoading ? <p role="status" className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">Loading completed orders…</p> : ordersError ? null : completedOrders.length === 0 ? <p className="rounded-2xl bg-[#faf8f5] px-4 py-3 text-sm text-[#827a89]">There are no completed commission orders yet.</p> : completedOrders.map((order) => <article key={order.id} className="rounded-2xl bg-[#faf8f5] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-medium text-[#59406f]">{order.listingTitle}</h3><p className="mt-1 text-xs text-[#827a89]">Customer · {order.requesterUid.slice(0, 8)}</p></div><span className="rounded-full bg-white px-3 py-1 text-xs text-[#75558c]">Completed</span></div><p className="mt-3 text-sm font-medium text-[#75558c]">Agreed price · €{order.acceptedQuote.price.toFixed(2)}</p><p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm text-[#62596b]">{order.acceptedQuote.scope}</p><dl className="mt-3 grid gap-2 text-xs text-[#62596b] sm:grid-cols-2"><div><dt className="text-[#827a89]">Estimated start</dt><dd>{order.estimatedStartDate}</dd></div><div><dt className="text-[#827a89]">Estimated completion</dt><dd>{order.estimatedCompletionDate}</dd></div></dl><Link href={`/commissions/requests/${order.requestId}`} className="mt-4 inline-flex text-xs font-medium text-[#75558c] underline">Open enquiry and messages</Link></article>)}</div></section>}
      </div>
      {activeTab === "listings" && <Link href="/commissions" className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[#dcd2e2] bg-white px-5 text-sm font-medium text-[#75558c] hover:bg-[#f7f3f8]">Browse commission listings</Link>}
    </>
  );
}

type ShopListingMode = "readyMade" | "madeToOrder" | "customWork";

function ShopManager() {
  const [listingMode, setListingMode] = useState<ShopListingMode>("readyMade");
  const choices: Array<{ value: ShopListingMode; label: string; detail: string }> = [
    { value: "readyMade", label: "Ready-made", detail: "Finished product with available stock" },
    { value: "madeToOrder", label: "Made-to-order", detail: "Product made to agreed options" },
    { value: "customWork", label: "Custom work", detail: "Open enquiries and creator-set quotes" },
  ];

  return (
    <div className="mt-7 space-y-6">
      <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">Create or manage</p>
        <h2 className="mt-2 font-serif text-2xl text-[#30283a]">Choose a listing type</h2>
        <p className="mt-2 text-sm leading-6 text-[#827a89]">Products use the Shop listing editor. Custom work continues to use the existing enquiry, messaging, quote and order workflow.</p>
        <div className="mt-5 grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Shop listing type">
          {choices.map((choice) => (
            <button key={choice.value} type="button" role="radio" aria-checked={listingMode === choice.value} onClick={() => setListingMode(choice.value)} className={`rounded-2xl border p-4 text-left transition ${listingMode === choice.value ? "border-[#75558c] bg-[#f7f3f8]" : "border-[#e9e3eb] hover:border-[#cbb9d8]"}`}>
              <span className="block font-medium text-[#59406f]">{choice.label}</span>
              <span className="mt-1 block text-xs text-[#827a89]">{choice.detail}</span>
            </button>
          ))}
        </div>
      </section>
      {listingMode === "readyMade" ? <ShopProductsManager type="readyMade" />
        : listingMode === "madeToOrder" ? <ShopProductsManager type="madeToOrder" />
          : <CommissionManager />}
    </div>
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

      {params.section === "shop" || params.section === "products" || params.section === "commissions" ? (
        <ShopManager />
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
