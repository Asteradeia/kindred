import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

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
  packages: CommissionPackage[];
  turnaround: string;
  revisionPolicy: string;
  licensingTerms: string;
  additionalOptions: CommissionAdditionalOption[];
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
  };
}

function parseRequest(id: string, data: Record<string, unknown>): CommissionRequest {
  return {
    id,
    ...(data as Omit<CommissionRequest, "id">),
  };
}

export async function getPublishedCommissionListings(): Promise<CommissionListing[]> {
  const snapshot = await getDocs(
    query(collection(db, "commissionListings"), where("status", "==", "published")),
  );
  return snapshot.docs.map((item) => parseListing(item.id, item.data()));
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
  await updateDoc(listingRef, { ...input, updatedAt: serverTimestamp() });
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
}): Promise<string> {
  const requesterUid = auth.currentUser?.uid;
  if (!requesterUid) throw new Error("Sign in before requesting a commission.");
  const listing = await getCommissionListing(input.listingId);
  if (!listing || listing.status !== "published" || listing.availability !== "open") {
    throw new Error("This commission listing is not accepting requests.");
  }
  if (listing.creatorUid === requesterUid) {
    throw new Error("You cannot request your own commission listing.");
  }
  validateFormAnswers(listing.formFields, input.formAnswers);
  if ((input.attachmentPaths ?? []).length > 10) {
    throw new Error("A request can include up to 10 attachments.");
  }
  const message = input.initialMessage.trim();
  if (!message || message.length > 5000) {
    throw new Error("Your message must be between 1 and 5,000 characters.");
  }

  const requestRef = doc(collection(db, "commissionRequests"));
  await setDoc(requestRef, {
    listingId: listing.id,
    listingTitle: listing.title,
    requesterUid,
    creatorUid: listing.creatorUid,
    formAnswers: input.formAnswers,
    attachmentPaths: input.attachmentPaths ?? [],
    initialMessage: message,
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
