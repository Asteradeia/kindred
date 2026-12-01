import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const projectId = "demo-kindred";
const suffix = `${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
const creatorEmail = `creator-${suffix}@example.test`;
const buyerEmail = `buyer-${suffix}@example.test`;
const password = "Kindred-Manual-2026!";
const app = initializeApp({ projectId }, `manual-workflow-${suffix}`);
const auth = getAuth(app);
const db = getFirestore(app);
const creator = await auth.createUser({ email: creatorEmail, password, emailVerified: true });
const buyer = await auth.createUser({ email: buyerEmail, password, emailVerified: true });

await db.doc(`users/${creator.uid}`).set({
  uid: creator.uid,
  displayName: "Manual Workflow Creator",
  username: `manualcreator${suffix}`.slice(0, 20),
  usernameNormalized: `manualcreator${suffix}`.slice(0, 20),
  about: "Temporary profile for local enquiry workflow testing.",
  interests: ["Illustration"],
  profileVisibility: "public",
  profileComplete: true,
  createdAt: FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp(),
});

await db.doc("commissionListings/manual-open-listing").set({
  creatorUid: creator.uid,
  creatorName: "Manual Workflow Creator",
  creatorUsername: `manualcreator${suffix}`.slice(0, 20),
  title: "Manual Workflow Illustration",
  description: "A temporary published listing for buyer and creator browser testing.",
  coverImagePath: null,
  galleryImagePaths: [],
  category: "Illustration",
  tags: ["test"],
  themes: [],
  styles: [],
  priceType: "starting",
  startingPrice: 50,
  basePrice: 50,
  packages: [],
  turnaround: "14 days",
  turnaroundAmount: 14,
  turnaroundUnit: "days",
  terms: "This is a local emulator test; no payment or delivery will occur.",
  optionGroups: [{
    id: "size",
    name: "Size",
    description: "Choose a canvas size.",
    required: true,
    available: true,
    choices: [
      { id: "small", name: "Small", priceAdjustment: 0, available: true },
      { id: "large", name: "Large", priceAdjustment: 20, available: true },
    ],
  }],
  extras: [{ id: "rush", name: "Rush turnaround", description: "Prioritized schedule", price: 15, maxQuantity: 1, available: true }],
  revisionPolicy: "Two revisions.",
  licensingTerms: "Personal use.",
  additionalOptions: [],
  availability: "open",
  status: "published",
  formFields: [{ id: "idea", type: "shortText", label: "What should I create?", description: "Share a subject.", required: true, options: [] }],
  createdAt: FieldValue.serverTimestamp(),
  updatedAt: FieldValue.serverTimestamp(),
});

console.log(JSON.stringify({ creatorEmail, buyerEmail, password, creatorUid: creator.uid, buyerUid: buyer.uid, listingId: "manual-open-listing" }));
