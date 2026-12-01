import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { initializeApp, deleteApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";

const projectId = "demo-kindred";
const authPort = Number(process.env.AUTH_EMULATOR_PORT ?? 9099);
const functionsPort = Number(process.env.FUNCTIONS_EMULATOR_PORT ?? 5001);
const app = initializeApp({
  apiKey: "demo-api-key",
  authDomain: `${projectId}.firebaseapp.com`,
  projectId,
  appId: "1:1234567890:web:kindred-commission-workflow-test",
}, `commission-workflow-${Date.now()}`);
const auth = getAuth(app);
connectAuthEmulator(auth, `http://127.0.0.1:${authPort}`, { disableWarnings: true });
const functions = getFunctions(app);
connectFunctionsEmulator(functions, "127.0.0.1", functionsPort);
const sendQuote = httpsCallable(functions, "sendCommissionQuote");
const acceptQuote = httpsCallable(functions, "acceptCommissionQuote");
const declineQuote = httpsCallable(functions, "declineCommissionQuote");
let testEnv;
const users = [];

async function createUser(label) {
  const credentials = {
    email: `commission-flow-${label}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`,
    password: "Kindred-commission-flow-21!",
  };
  const result = await createUserWithEmailAndPassword(auth, credentials.email, credentials.password);
  const user = { ...credentials, uid: result.user.uid };
  users.push(user);
  await signOut(auth);
  return user;
}

async function signInAs(user) {
  if (auth.currentUser) await signOut(auth);
  await signInWithEmailAndPassword(auth, user.email, user.password);
}

function quote(price = 85) {
  return {
    price,
    scope: "One finished illustration with a transparent background.",
    estimatedStartDate: "2027-01-10",
    estimatedCompletionDate: "2027-01-24",
    revisionsIncluded: 2,
    notes: "Draft shared before final polish.",
  };
}

function request(requesterUid, creatorUid, status = "submitted") {
  return {
    listingId: "listing-1",
    listingTitle: "Forest illustration",
    requesterUid,
    creatorUid,
    formAnswers: { subject: "Fox" },
    attachmentPaths: [],
    initialMessage: "Could you draw a fox?",
    listingSnapshot: { title: "Forest illustration", status: "published" },
    selectedOptions: [{ groupName: "Palette", choiceName: "Autumn", priceAdjustment: 5 }],
    selectedExtras: [{ name: "Print file", quantity: 1, unitPrice: 10 }],
    estimatedTotal: 65,
    status,
    creatorNote: "",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8") },
  });
});

after(async () => {
  if (auth.currentUser) await signOut(auth);
  for (const user of users) {
    try {
      await signInWithEmailAndPassword(auth, user.email, user.password);
      await deleteUser(auth.currentUser);
    } catch (error) {
      console.error("Could not clean up commission workflow test user:", error);
    }
  }
  await testEnv?.cleanup();
  await deleteApp(app);
});

test("quote calls enforce roles and acceptance creates a private idempotent order snapshot", async () => {
  const creator = await createUser("creator");
  const customer = await createUser("customer");
  const outsider = await createUser("outsider");
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, "commissionRequests", "accepted-request"), request(customer.uid, creator.uid));
    await setDoc(doc(database, "commissionRequests", "declined-request"), request(customer.uid, creator.uid));
  });

  await signInAs(customer);
  await assert.rejects(sendQuote({ requestId: "accepted-request", quote: quote() }), { code: "functions/permission-denied" });
  await signInAs(creator);
  const { data: sent } = await sendQuote({ requestId: "accepted-request", quote: quote() });
  assert.equal(typeof sent.quoteId, "string");
  await assert.rejects(acceptQuote({ requestId: "accepted-request", quoteId: sent.quoteId }), { code: "functions/permission-denied" });

  await signInAs(outsider);
  await assert.rejects(acceptQuote({ requestId: "accepted-request", quoteId: sent.quoteId }), { code: "functions/permission-denied" });
  await signInAs(customer);
  const { data: accepted } = await acceptQuote({ requestId: "accepted-request", quoteId: sent.quoteId });
  assert.equal(accepted.orderId, "accepted-request");
  assert.equal(accepted.alreadyAccepted, false);
  const repeated = await acceptQuote({ requestId: "accepted-request", quoteId: sent.quoteId });
  assert.equal(repeated.data.alreadyAccepted, true);

  const requesterDatabase = testEnv.authenticatedContext(customer.uid).firestore();
  const orderSnapshot = await getDoc(doc(requesterDatabase, "commissionOrders", accepted.orderId));
  assert.equal(orderSnapshot.exists(), true);
  const order = orderSnapshot.data();
  assert.equal(order.status, "accepted");
  assert.equal(order.acceptedQuote.price, 85);
  assert.equal(order.estimatedStartDate, "2027-01-10");
  assert.equal(order.estimatedCompletionDate, "2027-01-24");
  assert.equal(order.estimatedStartDate, order.acceptedQuote.estimatedStartDate);
  assert.equal(order.estimatedCompletionDate, order.acceptedQuote.estimatedCompletionDate);
  assert.equal(order.initialMessage, "Could you draw a fox?");
  assert.deepEqual(order.listingSnapshot, { title: "Forest illustration", status: "published" });
  assert.deepEqual(order.selectedOptions[0], { groupName: "Palette", choiceName: "Autumn", priceAdjustment: 5 });
  assert.deepEqual(order.selectedExtras[0], { name: "Print file", quantity: 1, unitPrice: 10 });

  await signInAs(creator);
  const creatorRequest = await getDoc(doc(testEnv.authenticatedContext(creator.uid).firestore(), "commissionRequests", "accepted-request"));
  assert.equal(creatorRequest.data().status, "accepted");
});

test("declining a current quote records a declined status and stale quotes cannot be accepted", async () => {
  const creator = await createUser("decline-creator");
  const customer = await createUser("decline-customer");
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "commissionRequests", "declined-request"), request(customer.uid, creator.uid));
  });
  await signInAs(creator);
  const { data } = await sendQuote({ requestId: "declined-request", quote: quote(40) });
  await signInAs(customer);
  await assert.rejects(declineQuote({ requestId: "declined-request", quoteId: "old-quote" }), { code: "functions/failed-precondition" });
  await declineQuote({ requestId: "declined-request", quoteId: data.quoteId });
  await assert.rejects(acceptQuote({ requestId: "declined-request", quoteId: data.quoteId }), { code: "functions/failed-precondition" });
});

