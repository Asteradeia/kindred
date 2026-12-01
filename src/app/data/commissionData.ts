import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
  updateDoc,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { deleteObject, ref, uploadBytes } from "firebase/storage";
import { auth, db, functions, storage } from "@/lib/firebase";
import { isSupportedImageFile } from "@/lib/storage";

export const COMMISSION_FORM_FIELD_TYPES = [
  "shortText",
  "longText",
  "dropdown",
  "singleChoice",
  "multipleChoice",
  "checkboxes",
  "number",
  "date",
  "fileAttachment",
  "url",
  "budgetRange",
  "yesNo",
] as const;

export type CommissionFormFieldType =
  (typeof COMMISSION_FORM_FIELD_TYPES)[number];
export type CommissionListingStatus =
  | "draft"
  | "published"
  | "paused"
  | "unpublished";
export type CommissionAvailability = "open" | "paused" | "closed";
export type CommissionRequestStatus =
  | "submitted"
  | "underDiscussion"
  | "awaitingCustomer"
  | "quoteSent"
  | "awaitingPayment"
  | "accepted"
  | "declined"
  | "cancelled";

export interface CommissionFormField {
  id: string;
  type: CommissionFormFieldType;
  label: string;
  description: string;
  required: boolean;
  options: string[];
}

export interface CommissionPackage {
  id: string;
  name: string;
  description: string;
  price: number;
  deliverables: string[];
}

export interface CommissionAdditionalOption {
  id: string;
  name: string;
  description: string;
  price: number;
}

export type CommissionTurnaroundUnit = "days" | "weeks" | "months";

export interface CommissionOptionChoice {
  id: string;
  name: string;
  priceAdjustment: number;
  available: boolean;
}

export interface CommissionOptionGroup {
  id: string;
  name: string;
  description: string;
  required: boolean;
  available: boolean;
  choices: CommissionOptionChoice[];
}

export interface CommissionExtra {
  id: string;
  name: string;
  description: string;
  price: number;
  maxQuantity: number;
  available: boolean;
}

export interface CommissionListing {
  id: string;
  creatorUid: string;
  creatorName: string;
  creatorUsername: string;
  title: string;
  description: string;
  coverImagePath: string | null;
  galleryImagePaths: string[];
  category: string;
  tags: string[];
  themes: string[];
  styles: string[];
  priceType: "starting" | "fixed" | "customQuote";
  startingPrice: number | null;
  /** Preferred base-price field. Older documents use startingPrice. */
  basePrice?: number | null;
  packages: CommissionPackage[];
  turnaround: string;
  turnaroundAmount?: number | null;
  turnaroundUnit?: CommissionTurnaroundUnit;
  revisionPolicy: string;
  licensingTerms: string;
  terms?: string;
  additionalOptions: CommissionAdditionalOption[];
  optionGroups?: CommissionOptionGroup[];
  extras?: CommissionExtra[];
  availability: CommissionAvailability;
  status: CommissionListingStatus;
  formFields: CommissionFormField[];
}

export type CommissionListingInput = Omit<CommissionListing, "id" | "creatorUid">;

export interface CommissionRequest {
  id: string;
  listingId: string;
  listingTitle: string;
  requesterUid: string;
  creatorUid: string;
  formAnswers: Record<string, unknown>;
  attachmentPaths: string[];
  initialMessage: string;
  status: CommissionRequestStatus;
  creatorNote: string;
  listingSnapshot?: Record<string, unknown>;
  selectedOptions?: Array<{
    groupId: string;
    groupName: string;
    choiceId: string;
    choiceName: string;
    priceAdjustment: number;
  }>;
  selectedExtras?: Array<{
    extraId: string;
    name: string;
    quantity: number;
    unitPrice: number;
  }>;
  estimatedTotal?: number | null;
  currentQuoteId?: string;
  acceptedQuoteId?: string;
  orderId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommissionQuote {
  price: number;
  scope: string;
  estimatedStartDate: string;
  estimatedCompletionDate: string;
  revisionsIncluded: number;
  notes: string;
}

export interface CommissionMessage {
  id: string;
  senderUid: string;
  type: "text" | "quote";
  text?: string;
  kind?: "message" | "clarificationRequest" | "clarificationResponse";
  quote?: CommissionQuote;
  createdAt?: unknown;
}

export interface CommissionOrder {
  id: string;
  requestId: string;
  listingId: string;
  listingTitle: string;
  requesterUid: string;
  creatorUid: string;
  acceptedQuote: CommissionQuote;
  estimatedStartDate: string;
  estimatedCompletionDate: string;
  status: "accepted" | "inProgress" | "completed" | "cancelled";
  createdAt?: unknown;
}

function validateFormAnswers(
  fields: CommissionFormField[],
  answers: Record<string, unknown>,
): void {
  for (const field of fields) {
    const value = answers[field.id];
    if (field.required && (
      value === undefined
      || value === null
      || value === ""
      || (Array.isArray(value) && value.length === 0)
    )) {
      throw new Error(`Please complete “${field.label}”.`);
    }
    if (value === undefined || value === null || value === "") continue;
    if (field.type === "number" && (typeof value !== "number" || !Number.isFinite(value))) {
      throw new Error(`“${field.label}” must be a number.`);
    }
    if (["dropdown", "singleChoice", "multipleChoice", "checkboxes"].includes(field.type)) {
      const selected = Array.isArray(value) ? value : [value];
      if (selected.some((choice) => typeof choice !== "string" || !field.options.includes(choice))) {
        throw new Error(`Choose a valid option for “${field.label}”.`);
      }
    }
    if (field.type === "yesNo" && typeof value !== "boolean") {
      throw new Error(`“${field.label}” must be answered yes or no.`);
    }
    if (["shortText", "longText", "date", "fileAttachment", "url", "budgetRange"].includes(field.type)
      && typeof value !== "string" && !Array.isArray(value)) {
      throw new Error(`“${field.label}” has an invalid answer.`);
    }
  }
}

function requireOwner(uid: string): void {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error("You can only manage your own commission listings.");
  }
}

function parseListing(id: string, data: Record<string, unknown>): CommissionListing {
  return {
    id,
    ...(data as Omit<CommissionListing, "id">),
    packages: Array.isArray(data.packages) ? data.packages as CommissionPackage[] : [],
    additionalOptions: Array.isArray(data.additionalOptions) ? data.additionalOptions as CommissionAdditionalOption[] : [],
    formFields: Array.isArray(data.formFields) ? data.formFields as CommissionFormField[] : [],
    basePrice: typeof data.basePrice === "number"
      ? data.basePrice
      : typeof data.startingPrice === "number" ? data.startingPrice : null,
    optionGroups: Array.isArray(data.optionGroups) ? data.optionGroups as CommissionOptionGroup[] : [],
    extras: Array.isArray(data.extras) ? data.extras as CommissionExtra[] : [],
    turnaroundAmount: typeof data.turnaroundAmount === "number" ? data.turnaroundAmount : null,
    turnaroundUnit: data.turnaroundUnit === "days" || data.turnaroundUnit === "months"
      ? data.turnaroundUnit
      : "weeks",
    terms: typeof data.terms === "string" ? data.terms : "",
  };
}

function parseRequest(id: string, data: Record<string, unknown>): CommissionRequest {
  return {
    id,
    ...(data as Omit<CommissionRequest, "id">),
  };
}

export async function getPublishedCommissionListings(): Promise<CommissionListing[]> {
  const loadPublicListings = httpsCallable<void, { listings: Array<Record<string, unknown> & { id: string }> }>(
    functions,
    "getPublicCommissionListings",
  );
  const result = await loadPublicListings();
  return result.data.listings
    .filter((listing) => listing.status === "published")
    .map((listing) => parseListing(listing.id, listing));
}

export async function getCreatorCommissionListings(
  creatorUid: string,
): Promise<CommissionListing[]> {
  requireOwner(creatorUid);
  const snapshot = await getDocs(
    query(collection(db, "commissionListings"), where("creatorUid", "==", creatorUid)),
  );
  return snapshot.docs.map((item) => parseListing(item.id, item.data()));
}

/** Public creator pages only request records that are explicitly published. */
export async function getPublishedCommissionListingsForCreator(
  creatorUid: string,
): Promise<CommissionListing[]> {
  const snapshot = await getDocs(query(
    collection(db, "commissionListings"),
    where("creatorUid", "==", creatorUid),
    where("status", "==", "published"),
  ));
  return snapshot.docs.map((item) => parseListing(item.id, item.data()));
}

export async function getCommissionListing(
  listingId: string,
): Promise<CommissionListing | null> {
  const snapshot = await getDoc(doc(db, "commissionListings", listingId));
  return snapshot.exists() ? parseListing(snapshot.id, snapshot.data()) : null;
}

export async function createCommissionListing(
  creatorUid: string,
  input: CommissionListingInput,
): Promise<string> {
  requireOwner(creatorUid);
  const profile = await getDoc(doc(db, "users", creatorUid));
  if (!profile.exists() || profile.data().profileComplete !== true) {
    throw new Error("Complete your creator profile before publishing a listing.");
  }
  const listingRef = doc(collection(db, "commissionListings"));
  await setDoc(listingRef, {
    ...input,
    creatorUid,
    creatorName: profile.data().displayName,
    creatorUsername: profile.data().usernameNormalized,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return listingRef.id;
}

export async function updateCommissionListing(
  creatorUid: string,
  listingId: string,
  input: CommissionListingInput,
): Promise<void> {
  requireOwner(creatorUid);
  const listingRef = doc(db, "commissionListings", listingId);
  const current = await getDoc(listingRef);
  if (!current.exists() || current.data().creatorUid !== creatorUid) {
    throw new Error("You can only edit your own commission listings.");
  }
  const previousCover = current.data().coverImagePath;
  await updateDoc(listingRef, { ...input, updatedAt: serverTimestamp() });
  if (
    typeof previousCover === "string"
    && previousCover !== input.coverImagePath
    && previousCover.startsWith(`users/${creatorUid}/commission-listings/${listingId}/`)
  ) {
    await deleteObject(ref(storage, previousCover)).catch((error: unknown) => {
      console.error("Could not remove the replaced commission cover image:", error);
    });
  }
}

export async function uploadCommissionCoverImage(
  creatorUid: string,
  listingId: string,
  file: File,
): Promise<string> {
  requireOwner(creatorUid);
  if (!isSupportedImageFile(file)) {
    throw new Error("Choose a PNG, JPEG, GIF, or WebP image smaller than 5 MB.");
  }
  const fileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const imageRef = ref(
    storage,
    `users/${creatorUid}/commission-listings/${listingId}/cover-${Date.now()}-${fileName}`,
  );
  await uploadBytes(imageRef, file, { contentType: file.type });
  return imageRef.fullPath;
}

export async function setCommissionListingStatus(
  creatorUid: string,
  listingId: string,
  status: CommissionListingStatus,
): Promise<void> {
  requireOwner(creatorUid);
  await updateDoc(doc(db, "commissionListings", listingId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function submitCommissionRequest(input: {
  listingId: string;
  formAnswers: Record<string, unknown>;
  attachmentPaths?: string[];
  initialMessage: string;
  selectedOptions?: Record<string, string>;
  extraQuantities?: Record<string, number>;
}): Promise<string> {
  const requesterUid = auth.currentUser?.uid;
  if (!requesterUid) throw new Error("Sign in before requesting a commission.");
  const listingRef = doc(db, "commissionListings", input.listingId);
  const listingDocument = await getDoc(listingRef);
  const listing = listingDocument.exists()
    ? parseListing(listingDocument.id, listingDocument.data())
    : null;
  if (!listing || listing.status !== "published" || listing.availability !== "open") {
    throw new Error("This commission listing is not accepting requests.");
  }
  if (listing.creatorUid === requesterUid) {
    throw new Error("You cannot request your own commission listing.");
  }
  validateFormAnswers(listing.formFields ?? [], input.formAnswers);
  if ((input.attachmentPaths ?? []).length > 10) {
    throw new Error("A request can include up to 10 attachments.");
  }
  const message = input.initialMessage.trim();
  if (!message || message.length > 5000) {
    throw new Error("Your message must be between 1 and 5,000 characters.");
  }

  const optionGroups = listing.optionGroups ?? [];
  const extras = listing.extras ?? [];
  const selectedOptions = input.selectedOptions ?? {};
  const extraQuantities = input.extraQuantities ?? {};
  const configuredOptionIds = new Set(optionGroups.map((group) => group.id));
  const configuredExtraIds = new Set(extras.map((extra) => extra.id));
  if (Object.keys(selectedOptions).some((id) => !configuredOptionIds.has(id))) {
    throw new Error("One of the selected options is no longer available.");
  }
  if (Object.keys(extraQuantities).some((id) => !configuredExtraIds.has(id))) {
    throw new Error("One of the selected extras is no longer available.");
  }

  const selectedOptionSnapshot = optionGroups.flatMap((group) => {
    const choiceId = selectedOptions[group.id];
    if (!group.available) {
      if (choiceId) throw new Error(`“${group.name}” is not currently available.`);
      return [];
    }
    if (group.required && !choiceId) throw new Error(`Choose an option for “${group.name}”.`);
    if (!choiceId) return [];
    const choice = group.choices.find((candidate) => candidate.id === choiceId && candidate.available);
    if (!choice) throw new Error(`Choose an available option for “${group.name}”.`);
    return [{
      groupId: group.id,
      groupName: group.name,
      choiceId: choice.id,
      choiceName: choice.name,
      priceAdjustment: choice.priceAdjustment,
    }];
  });
  const selectedExtraSnapshot = extras.flatMap((extra) => {
    const quantity = extraQuantities[extra.id] ?? 0;
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > extra.maxQuantity) {
      throw new Error(`Choose a valid quantity for “${extra.name}”.`);
    }
    if (!extra.available && quantity > 0) throw new Error(`“${extra.name}” is not currently available.`);
    return quantity > 0 ? [{
      extraId: extra.id,
      name: extra.name,
      quantity,
      unitPrice: extra.price,
    }] : [];
  });
  const basePrice = listing.basePrice ?? listing.startingPrice;
  const estimatedTotal = listing.priceType === "customQuote"
    ? null
    : Math.max(0, (basePrice ?? 0)
      + selectedOptionSnapshot.reduce((sum, option) => sum + option.priceAdjustment, 0)
      + selectedExtraSnapshot.reduce((sum, extra) => sum + extra.unitPrice * extra.quantity, 0));

  const requestRef = doc(collection(db, "commissionRequests"));
  await setDoc(requestRef, {
    listingId: listing.id,
    listingTitle: listing.title,
    requesterUid,
    creatorUid: listing.creatorUid,
    formAnswers: input.formAnswers,
    attachmentPaths: input.attachmentPaths ?? [],
    initialMessage: message,
    listingSnapshot: listingDocument.data(),
    selectedOptions: selectedOptionSnapshot,
    selectedExtras: selectedExtraSnapshot,
    estimatedTotal,
    status: "submitted",
    creatorNote: "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return requestRef.id;
}

export async function getCustomerCommissionRequests(
  requesterUid: string,
): Promise<CommissionRequest[]> {
  requireOwner(requesterUid);
  const snapshot = await getDocs(
    query(collection(db, "commissionRequests"), where("requesterUid", "==", requesterUid)),
  );
  return snapshot.docs.map((item) => parseRequest(item.id, item.data()));
}

export async function getParticipantCommissionRequests(uid: string): Promise<CommissionRequest[]> {
  requireOwner(uid);
  const [asCustomer, asCreator] = await Promise.all([
    getCustomerCommissionRequests(uid),
    getCreatorCommissionRequests(uid),
  ]);
  return [...new Map([...asCustomer, ...asCreator].map((request) => [request.id, request])).values()]
    .sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
}

export async function getCommissionRequestForParticipant(requestId: string): Promise<CommissionRequest | null> {
  if (!auth.currentUser) throw new Error("Sign in to view this enquiry.");
  const snapshot = await getDoc(doc(db, "commissionRequests", requestId));
  return snapshot.exists() ? parseRequest(snapshot.id, snapshot.data()) : null;
}

export function listenToCommissionMessages(
  requestId: string,
  onMessages: (messages: CommissionMessage[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  if (!auth.currentUser) throw new Error("Sign in to view enquiry messages.");
  return onSnapshot(
    query(collection(db, "commissionRequests", requestId, "messages"), orderBy("createdAt", "asc")),
    (snapshot) => onMessages(snapshot.docs.map((message) => ({
      id: message.id,
      ...(message.data() as Omit<CommissionMessage, "id">),
    }))),
    (error) => onError(error),
  );
}

export async function sendCommissionMessage(
  requestId: string,
  text: string,
): Promise<void> {
  const senderUid = auth.currentUser?.uid;
  if (!senderUid) throw new Error("Sign in to send a message.");
  const message = text.trim();
  if (!message || message.length > 5000) throw new Error("Messages must be between 1 and 5,000 characters.");
  await addDoc(collection(db, "commissionRequests", requestId, "messages"), {
    senderUid,
    type: "text",
    kind: "message",
    text: message,
    createdAt: serverTimestamp(),
  });
}

export async function requestCommissionClarification(
  requestId: string,
  text: string,
): Promise<void> {
  const creatorUid = auth.currentUser?.uid;
  if (!creatorUid) throw new Error("Sign in to request more information.");
  const message = text.trim();
  if (!message || message.length > 5000) throw new Error("Add a question between 1 and 5,000 characters.");
  const requestRef = doc(db, "commissionRequests", requestId);
  const messageRef = doc(collection(db, "commissionRequests", requestId, "messages"));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists() || snapshot.data().creatorUid !== creatorUid) {
      throw new Error("Only the creator can request information for this enquiry.");
    }
    if (!["submitted", "underDiscussion", "quoteSent"].includes(snapshot.data().status)) {
      throw new Error("This enquiry cannot receive a clarification request in its current state.");
    }
    transaction.set(messageRef, {
      senderUid: creatorUid,
      type: "text",
      kind: "clarificationRequest",
      text: message,
      createdAt: serverTimestamp(),
    });
    transaction.update(requestRef, {
      status: "awaitingCustomer",
      creatorNote: message.slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
  });
}

export async function replyToCommissionClarification(
  requestId: string,
  text: string,
): Promise<void> {
  const requesterUid = auth.currentUser?.uid;
  if (!requesterUid) throw new Error("Sign in to respond to this enquiry.");
  const message = text.trim();
  if (!message || message.length > 5000) throw new Error("Add a reply between 1 and 5,000 characters.");
  const requestRef = doc(db, "commissionRequests", requestId);
  const messageRef = doc(collection(db, "commissionRequests", requestId, "messages"));
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists() || snapshot.data().requesterUid !== requesterUid) {
      throw new Error("Only the customer can respond to this enquiry.");
    }
    if (snapshot.data().status !== "awaitingCustomer") {
      throw new Error("This enquiry is not waiting for your response.");
    }
    transaction.set(messageRef, {
      senderUid: requesterUid,
      type: "text",
      kind: "clarificationResponse",
      text: message,
      createdAt: serverTimestamp(),
    });
    transaction.update(requestRef, {
      status: "underDiscussion",
      updatedAt: serverTimestamp(),
    });
  });
}

export async function sendCommissionQuote(requestId: string, quote: CommissionQuote): Promise<string> {
  if (!auth.currentUser) throw new Error("Sign in to send a quote.");
  const callable = httpsCallable<{ requestId: string; quote: CommissionQuote }, { quoteId: string }>(
    functions,
    "sendCommissionQuote",
  );
  return (await callable({ requestId, quote })).data.quoteId;
}

export async function acceptCommissionQuote(requestId: string, quoteId: string): Promise<string> {
  if (!auth.currentUser) throw new Error("Sign in to accept a quote.");
  const callable = httpsCallable<
    { requestId: string; quoteId: string },
    { orderId: string; alreadyAccepted: boolean }
  >(functions, "acceptCommissionQuote");
  return (await callable({ requestId, quoteId })).data.orderId;
}

export async function declineCommissionQuote(requestId: string, quoteId: string): Promise<void> {
  if (!auth.currentUser) throw new Error("Sign in to decline a quote.");
  const callable = httpsCallable<{ requestId: string; quoteId: string }, { status: "declined" }>(
    functions,
    "declineCommissionQuote",
  );
  await callable({ requestId, quoteId });
}

export async function getCommissionOrder(orderId: string): Promise<CommissionOrder | null> {
  if (!auth.currentUser) throw new Error("Sign in to view this order.");
  const snapshot = await getDoc(doc(db, "commissionOrders", orderId));
  return snapshot.exists()
    ? ({ id: snapshot.id, ...snapshot.data() } as CommissionOrder)
    : null;
}

export async function getCreatorCommissionOrders(uid: string): Promise<CommissionOrder[]> {
  requireOwner(uid);
  const snapshot = await getDocs(query(collection(db, "commissionOrders"), where("creatorUid", "==", uid)));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as CommissionOrder));
}

export async function getCreatorCommissionRequests(
  creatorUid: string,
): Promise<CommissionRequest[]> {
  requireOwner(creatorUid);
  const snapshot = await getDocs(
    query(collection(db, "commissionRequests"), where("creatorUid", "==", creatorUid)),
  );
  return snapshot.docs.map((item) => parseRequest(item.id, item.data()));
}

export async function setCommissionRequestReview(
  creatorUid: string,
  requestId: string,
  status: "underDiscussion" | "awaitingCustomer" | "declined",
  creatorNote = "",
): Promise<void> {
  requireOwner(creatorUid);
  await updateDoc(doc(db, "commissionRequests", requestId), {
    status,
    creatorNote: creatorNote.trim().slice(0, 2000),
    updatedAt: serverTimestamp(),
  });
}
