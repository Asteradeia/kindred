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
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
} from "firebase/functions";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";

const projectId = "demo-kindred";
const authPort = Number(process.env.AUTH_EMULATOR_PORT ?? 9099);
const functionsPort = Number(process.env.FUNCTIONS_EMULATOR_PORT ?? 5001);
const app = initializeApp({
  apiKey: "demo-api-key",
  authDomain: `${projectId}.firebaseapp.com`,
  projectId,
  appId: "1:1234567890:web:kindred-profile-counts-test",
}, `profile-counts-${Date.now()}`);
const auth = getAuth(app);
connectAuthEmulator(auth, `http://127.0.0.1:${authPort}`, { disableWarnings: true });
const functions = getFunctions(app);
connectFunctionsEmulator(functions, "127.0.0.1", functionsPort);
const callCounts = httpsCallable(functions, "getProfileFollowCounts");

let testEnv;
const testUsers = [];

async function createTestUser(label) {
  const credentials = {
    email: `profile-counts-${label}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`,
    password: "Kindred-profile-counts-21!",
  };
  const result = await createUserWithEmailAndPassword(auth, credentials.email, credentials.password);
  const user = { ...credentials, uid: result.user.uid };
  testUsers.push(user);
  await signOut(auth);
  return user;
}

async function signInAs(user) {
  if (auth.currentUser) await signOut(auth);
  await signInWithEmailAndPassword(auth, user.email, user.password);
}

function profile(uid, visibility = "public") {
  return {
    uid,
    displayName: `Creator ${uid}`,
    username: `creator_${uid.slice(0, 10).toLowerCase()}`,
    usernameNormalized: `creator_${uid.slice(0, 10).toLowerCase()}`,
    about: "",
    interests: [],
    profileVisibility: visibility,
    profileComplete: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8"),
    },
  });
});

after(async () => {
  if (auth.currentUser) await signOut(auth);
  for (const user of testUsers) {
    try {
      await signInWithEmailAndPassword(auth, user.email, user.password);
      await deleteUser(auth.currentUser);
    } catch (error) {
      console.error("Could not clean up profile-count test user:", error);
    }
  }
  await testEnv?.cleanup();
  await deleteApp(app);
});

test("callable returns only authorized aggregate counts and blocks private-profile enumeration", async (t) => {
  const publicCreator = await createTestUser("public-creator");
  const privateCreator = await createTestUser("private-creator");
  const viewer = await createTestUser("viewer");
  const acceptedFollower = await createTestUser("accepted");
  const pendingFollower = await createTestUser("pending");
  const feedViewer = await createTestUser("feed-viewer");

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, "users", publicCreator.uid), profile(publicCreator.uid));
    await setDoc(doc(database, "users", privateCreator.uid), profile(privateCreator.uid, "private"));
    await setDoc(doc(database, "users", "target-a"), profile("target-a"));
    await setDoc(doc(database, "users", "target-b"), profile("target-b"));
    await setDoc(doc(database, "users", publicCreator.uid, "followers", acceptedFollower.uid), {
      followerUid: acceptedFollower.uid, status: "following", createdAt: new Date(),
    });
    await setDoc(doc(database, "users", publicCreator.uid, "followers", pendingFollower.uid), {
      followerUid: pendingFollower.uid, status: "pending", createdAt: new Date(),
    });
    await setDoc(doc(database, "users", "target-a", "followers", publicCreator.uid), {
      followerUid: publicCreator.uid, status: "following", createdAt: new Date(),
    });
    await setDoc(doc(database, "users", "target-b", "followers", publicCreator.uid), {
      followerUid: publicCreator.uid, status: "pending", createdAt: new Date(),
    });
    await setDoc(doc(database, "users", privateCreator.uid, "followers", acceptedFollower.uid), {
      followerUid: acceptedFollower.uid, status: "following", createdAt: new Date(),
    });
    await setDoc(doc(database, "users", privateCreator.uid, "followers", pendingFollower.uid), {
      followerUid: pendingFollower.uid, status: "pending", createdAt: new Date(),
    });
  });

  await t.test("public totals include active edges only and return no relationship details", async () => {
    await signInAs(viewer);
    const { data } = await callCounts({ targetUid: publicCreator.uid });
    assert.deepEqual(Object.keys(data).sort(), ["followersCount", "followingCount"]);
    assert.deepEqual(data, { followersCount: 1, followingCount: 1 });
  });

  await t.test("private profile counts require the owner or an accepted follower", async () => {
    await signInAs(viewer);
    await assert.rejects(callCounts({ targetUid: privateCreator.uid }), { code: "functions/not-found" });
    await signInAs(pendingFollower);
    await assert.rejects(callCounts({ targetUid: privateCreator.uid }), { code: "functions/not-found" });
    await signInAs(acceptedFollower);
    const { data } = await callCounts({ targetUid: privateCreator.uid });
    assert.deepEqual(data, { followersCount: 1, followingCount: 0 });
    await signInAs(privateCreator);
    const ownerCounts = await callCounts({ targetUid: privateCreator.uid });
    assert.deepEqual(ownerCounts.data, { followersCount: 1, followingCount: 0 });
  });

  await t.test("invalid and missing targets do not expose profile information", async () => {
    await signInAs(viewer);
    await assert.rejects(callCounts({ targetUid: "bad/uid" }), { code: "functions/invalid-argument" });
    await assert.rejects(callCounts({ targetUid: "missing-user" }), { code: "functions/not-found" });
    await assert.rejects(callCounts({ targetUid: publicCreator.uid, extra: true }), { code: "functions/invalid-argument" });
    await signOut(auth);
    await assert.rejects(callCounts({ targetUid: publicCreator.uid }), { code: "functions/unauthenticated" });
  });

  await t.test("caller rate limit returns resource-exhausted", async () => {
    await signInAs(viewer);
    // The viewer has made three calls above; fill the per-minute allowance.
    for (let call = 3; call < 30; call += 1) {
      await callCounts({ targetUid: publicCreator.uid });
    }
    await assert.rejects(callCounts({ targetUid: publicCreator.uid }), { code: "functions/resource-exhausted" });
  });

  await t.test("public listing feed excludes unpublished and private creator listings", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const database = context.firestore();
      await setDoc(doc(database, "commissionListings", "feed-public"), {
        creatorUid: publicCreator.uid, status: "published", title: "Public service",
      });
      await setDoc(doc(database, "commissionListings", "feed-private"), {
        creatorUid: privateCreator.uid, status: "published", title: "Private service",
      });
      await setDoc(doc(database, "commissionListings", "feed-draft"), {
        creatorUid: publicCreator.uid, status: "draft", title: "Draft service",
      });
    });
    await signInAs(feedViewer);
    const listPublicListings = httpsCallable(functions, "getPublicCommissionListings");
    const { data } = await listPublicListings();
    assert.deepEqual(data.listings.map((listing) => listing.id), ["feed-public"]);

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const database = context.firestore();
      const publicProduct = {
        creatorUid: publicCreator.uid,
        creatorName: "Public Artist",
        creatorUsername: profile(publicCreator.uid).usernameNormalized,
        title: "Ready-made bowl",
        description: "A glazed ceramic bowl",
        imagePath: null,
        category: "Ceramics",
        type: "readyMade",
        price: 28,
        quantityAvailable: 4,
        variations: [],
        turnaroundAmount: null,
        turnaroundUnit: null,
        status: "published",
      };
      await setDoc(doc(database, "shopProducts", "feed-product-public"), publicProduct);
      await setDoc(doc(database, "shopProducts", "feed-product-private"), {
        ...publicProduct,
        creatorUid: privateCreator.uid,
        creatorName: "Private Artist",
        creatorUsername: profile(privateCreator.uid).usernameNormalized,
      });
      await setDoc(doc(database, "shopProducts", "feed-product-draft"), {
        ...publicProduct,
        status: "draft",
      });
    });
    await signInAs(feedViewer);
    const listPublicShopProducts = httpsCallable(functions, "getPublicShopProducts");
    const { data: products } = await listPublicShopProducts();
    assert.deepEqual(products.products.map((product) => product.id), ["feed-product-public"]);
    assert.equal(products.products[0].title, "Ready-made bowl");
    assert.equal(products.products[0].type, "readyMade");
  });
});
