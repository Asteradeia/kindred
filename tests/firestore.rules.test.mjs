import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  collectionGroup,
  deleteField,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { deleteObject, getBytes, getDownloadURL, listAll, ref, uploadBytes } from "firebase/storage";

const projectId = "demo-kindred";
const firestorePort = Number(process.env.FIRESTORE_EMULATOR_PORT ?? 8080);
const storagePort = Number(process.env.STORAGE_EMULATOR_PORT ?? 9199);
const notificationPreferences = {
  likes: true,
  comments: false,
  follows: true,
  commissions: false,
};

let testEnv;

function profile(uid, displayName, username, profileVisibility = "public") {
  return {
    uid,
    displayName,
    username,
    usernameNormalized: username,
    about: "",
    interests: [],
    profileVisibility,
    profileComplete: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

async function seedData() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    const users = [
      profile("publicUser", "Public Artist", "public_artist"),
      profile("privateUser", "Private Artist", "private_artist", "private"),
      profile("attacker", "Other Artist", "other_artist"),
      {
        ...profile("legacyUser", "Legacy Artist", "legacy_artist"),
        notificationPreferences,
      },
    ];

    for (const user of users) {
      await setDoc(doc(database, "users", user.uid), user);
      await setDoc(doc(database, "usernames", user.usernameNormalized), {
        uid: user.uid,
        username: user.usernameNormalized,
        updatedAt: new Date(),
      });
    }

    await setDoc(doc(database, "users", "legacyUser", "private", "settings"), {
      notificationPreferences,
    });

    await setDoc(doc(database, "posts", "owned-post"), {
      authorUid: "publicUser",
      creator: "Public Artist",
      username: "public_artist",
      avatar: "P",
      avatarColor: "#e9e1f0",
      content: "An owned post",
      tags: [],
      time: "Just now",
      likes: 0,
      comments: 0,
      visibility: "public",
      createdAt: new Date(),
    });
    await setDoc(doc(database, "posts", "foreign-post"), {
      authorUid: "attacker",
      creator: "Other Artist",
      username: "other_artist",
      avatar: "O",
      avatarColor: "#e9e1f0",
      content: "Another user's post",
      tags: [],
      time: "Just now",
      likes: 0,
      comments: 0,
      visibility: "public",
      createdAt: new Date(),
    });
    await setDoc(doc(database, "posts", "private-post"), {
      authorUid: "privateUser",
      creator: "Private Artist",
      username: "private_artist",
      avatar: "P",
      avatarColor: "#e9e1f0",
      content: "Private post body",
      tags: [],
      time: "Just now",
      likes: 0,
      comments: 1,
      visibility: "private",
      createdAt: new Date(),
    });
    await setDoc(doc(database, "comments", "owned-comment"), {
      postId: "owned-post",
      postAuthorUid: "publicUser",
      visibility: "public",
      authorUid: "publicUser",
      username: "public_artist",
      displayName: "Public Artist",
      avatar: "P",
      content: "An owned comment",
      createdAt: new Date(),
    });
    await setDoc(doc(database, "comments", "foreign-comment"), {
      postId: "foreign-post",
      postAuthorUid: "attacker",
      visibility: "public",
      authorUid: "attacker",
      username: "other_artist",
      displayName: "Other Artist",
      avatar: "O",
      content: "Another user's comment",
      createdAt: new Date(),
    });
    await setDoc(doc(database, "comments", "private-comment"), {
      postId: "private-post",
      postAuthorUid: "privateUser",
      visibility: "private",
      authorUid: "attacker",
      username: "other_artist",
      displayName: "Other Artist",
      avatar: "O",
      content: "Private comment body",
      createdAt: new Date(),
    });
    await setDoc(doc(database, "users", "privateUser", "followers", "trustedFollower"), {
      followerUid: "trustedFollower",
      status: "following",
      createdAt: new Date(),
    });
  });
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: "127.0.0.1",
      port: firestorePort,
      rules: await readFile("firestore.rules", "utf8"),
    },
    storage: {
      host: "127.0.0.1",
      port: storagePort,
      rules: await readFile("storage.rules", "utf8"),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.clearStorage();
  await seedData();
});

after(async () => {
  await testEnv?.cleanup();
});

test("public profiles are readable but private profiles and settings are owner-only", async () => {
  const visitor = testEnv.unauthenticatedContext();
  const owner = testEnv.authenticatedContext("privateUser");
  const privateSettings = doc(
    visitor.firestore(),
    "users",
    "privateUser",
    "private",
    "settings",
  );

  await assertSucceeds(getDoc(doc(visitor.firestore(), "users", "publicUser")));
  await assertFails(getDoc(doc(visitor.firestore(), "users", "privateUser")));
  await assertFails(getDoc(privateSettings));
  await assertSucceeds(
    getDoc(
      doc(
        owner.firestore(),
        "users",
        "privateUser",
        "private",
        "settings",
      ),
    ),
  );
});

test("users can update only their own public profile without exposing private fields", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  const attacker = testEnv.authenticatedContext("attacker").firestore();

  await assertSucceeds(
    updateDoc(doc(owner, "users", "publicUser"), {
      about: "Updated biography",
      updatedAt: new Date(),
    }),
  );
  await assertFails(
    updateDoc(doc(attacker, "users", "publicUser"), {
      about: "Impersonated update",
    }),
  );
  await assertFails(
    updateDoc(doc(owner, "users", "publicUser"), {
      email: "private@example.test",
    }),
  );
  await assertFails(
    updateDoc(doc(owner, "users", "publicUser"), {
      username: "other_artist",
      usernameNormalized: "other_artist",
    }),
  );
});

test("private profile access requires an accepted follow and follow transitions are owner controlled", async () => {
  const requester = testEnv.authenticatedContext("attacker").firestore();
  const creator = testEnv.authenticatedContext("privateUser").firestore();
  const other = testEnv.authenticatedContext("publicUser").firestore();
  const privateProfile = doc(requester, "users", "privateUser");
  const followRef = doc(requester, "users", "privateUser", "followers", "attacker");
  const followRecord = {
    followerUid: "attacker",
    status: "pending",
    createdAt: new Date(),
  };

  await assertFails(getDoc(privateProfile));
  await assertSucceeds(setDoc(followRef, followRecord));
  await assertSucceeds(getDocs(collection(creator, "users", "privateUser", "followers")));
  await assertFails(getDocs(collection(requester, "users", "privateUser", "followers")));
  await assertFails(getDoc(privateProfile));
  await assertFails(updateDoc(followRef, { status: "following" }));
  await assertFails(setDoc(
    doc(other, "users", "privateUser", "followers", "publicUser"),
    { followerUid: "publicUser", status: "following", createdAt: new Date() },
  ));

  await assertSucceeds(updateDoc(
    doc(creator, "users", "privateUser", "followers", "attacker"),
    { status: "following", updatedAt: new Date() },
  ));
  await assertSucceeds(getDoc(privateProfile));
  await assertSucceeds(deleteDoc(
    doc(creator, "users", "privateUser", "followers", "attacker"),
  ));
  await assertFails(getDoc(privateProfile));
});

test("public follows are immediate and private requests cannot impersonate another user", async () => {
  const follower = testEnv.authenticatedContext("attacker").firestore();
  const publicFollow = doc(follower, "users", "publicUser", "followers", "attacker");
  await assertSucceeds(setDoc(publicFollow, {
    followerUid: "attacker",
    status: "following",
    createdAt: new Date(),
  }));
  const outgoingFollows = await getDocs(query(
    collectionGroup(follower, "followers"),
    where("followerUid", "==", "attacker"),
  ));
  assert.equal(outgoingFollows.size, 1);
  await assertFails(getDocs(query(
    collectionGroup(testEnv.authenticatedContext("publicUser").firestore(), "followers"),
    where("followerUid", "==", "attacker"),
    where("status", "==", "following"),
  )));
  await assertFails(setDoc(
    doc(follower, "users", "publicUser", "followers", "privateUser"),
    { followerUid: "privateUser", status: "following", createdAt: new Date() },
  ));
  await assertFails(setDoc(
    doc(follower, "users", "publicUser", "followers", "attacker"),
    { followerUid: "attacker", status: "pending", createdAt: new Date() },
  ));
});

test("individual follow records remain private while relationship owners retain access", async () => {
  const publicCreator = testEnv.authenticatedContext("publicUser").firestore();
  const relationshipOwner = testEnv.authenticatedContext("attacker").firestore();
  const stranger = testEnv.authenticatedContext("legacyUser").firestore();

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, "users", "publicUser", "followers", "attacker"), {
      followerUid: "attacker", status: "following", createdAt: new Date(),
    });
    await setDoc(doc(database, "users", "publicUser", "followers", "privateUser"), {
      followerUid: "privateUser", status: "pending", createdAt: new Date(),
    });
  });

  const ownList = await assertSucceeds(getDocs(query(
    collection(publicCreator, "users", "publicUser", "followers"),
    where("status", "==", "following"),
  )));
  assert.equal(ownList.size, 1);
  await assertFails(getDocs(query(
    collection(stranger, "users", "publicUser", "followers"),
    where("status", "==", "following"),
  )));
  await assertSucceeds(getDoc(doc(
    relationshipOwner, "users", "publicUser", "followers", "attacker",
  )));
  await assertFails(getDoc(doc(
    stranger, "users", "publicUser", "followers", "attacker",
  )));
  const outgoingEdges = await assertSucceeds(getDocs(query(
    collectionGroup(relationshipOwner, "followers"),
    where("followerUid", "==", "attacker"),
  )));
  assert.equal(outgoingEdges.size, 1);
  await assertFails(getDocs(query(
    collectionGroup(stranger, "followers"),
    where("followerUid", "==", "attacker"),
  )));
});

test("dashboard preferences are private and limited to supported widgets", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  const otherUser = testEnv.authenticatedContext("attacker").firestore();
  const visitor = testEnv.unauthenticatedContext().firestore();
  const preferences = {
    version: 1,
    widgetIds: ["products", "drafts"],
    wideWidgetIds: ["drafts"],
    updatedAt: new Date(),
  };
  const ownerRef = doc(owner, "users", "publicUser", "private", "dashboard");
  const otherUserRef = doc(otherUser, "users", "publicUser", "private", "dashboard");
  const visitorRef = doc(visitor, "users", "publicUser", "private", "dashboard");

  await assertSucceeds(getDoc(ownerRef));
  assert.equal((await getDoc(ownerRef)).exists(), false);
  await assertSucceeds(setDoc(ownerRef, preferences));
  await assertSucceeds(getDoc(ownerRef));
  await assertFails(getDoc(otherUserRef));
  await assertFails(getDoc(visitorRef));
  await assertFails(setDoc(otherUserRef, preferences));
  await assertFails(setDoc(ownerRef, { ...preferences, widgetIds: ["unknown"] }));
  await assertFails(setDoc(ownerRef, { ...preferences, widgetIds: ["products", "products"] }));
  await assertFails(setDoc(ownerRef, { ...preferences, wideWidgetIds: ["orders"] }));
});

test("new profile images use owned Storage paths while unchanged legacy URLs remain readable", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  const userRef = doc(owner, "users", "publicUser");
  const legacyUrl = "https://firebasestorage.googleapis.com/v0/b/demo-kindred/o/avatar.png";

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "users", "publicUser"), {
      avatarUrl: legacyUrl,
    });
  });
  await assertSucceeds(updateDoc(userRef, { about: "Updated without replacing the legacy image." }));
  await assertFails(updateDoc(userRef, {
    avatarUrl: "https://firebasestorage.googleapis.com/v0/b/demo-kindred/o/new-avatar.png",
  }));
  await assertSucceeds(updateDoc(userRef, {
    avatarUrl: "users/publicUser/profile/avatar-1.png",
  }));
  await assertFails(updateDoc(userRef, {
    avatarUrl: "users/attacker/profile/avatar-1.png",
  }));
  await assertSucceeds(updateDoc(userRef, { bannerUrl: null }));
  await assertFails(updateDoc(userRef, { avatarUrl: "http://example.test/avatar.png" }));
  await assertFails(updateDoc(userRef, { avatarUrl: "https://" }));
  await assertFails(updateDoc(userRef, { bannerUrl: `https://${"a".repeat(2042)}` }));
});

test("profile creation and username claims must be atomic and unique", async () => {
  const newUserDb = testEnv.authenticatedContext("newUser").firestore();
  const newProfile = profile("newUser", "New Artist", "new_artist");

  await assertSucceeds(
    runTransaction(newUserDb, async (transaction) => {
      transaction.set(doc(newUserDb, "usernames", "new_artist"), {
        uid: "newUser",
        username: "new_artist",
        updatedAt: new Date(),
      });
      transaction.set(doc(newUserDb, "users", "newUser"), newProfile);
    }),
  );

  const attackerDb = testEnv.authenticatedContext("attacker").firestore();
  const forgedProfile = profile("attacker", "Other Artist", "public_artist");
  await assertFails(
    runTransaction(attackerDb, async (transaction) => {
      transaction.set(doc(attackerDb, "usernames", "public_artist"), {
        uid: "attacker",
        username: "public_artist",
        updatedAt: new Date(),
      });
      transaction.set(doc(attackerDb, "users", "attacker"), forgedProfile);
    }),
  );
});

test("legacy notification preferences cannot be publicly read and can be migrated by their owner", async () => {
  const visitor = testEnv.unauthenticatedContext().firestore();
  const owner = testEnv.authenticatedContext("legacyUser").firestore();
  const userRef = doc(owner, "users", "legacyUser");
  const settingsRef = doc(owner, "users", "legacyUser", "private", "settings");

  await assertFails(getDoc(doc(visitor, "users", "legacyUser")));
  await assertSucceeds(
    runTransaction(owner, async (transaction) => {
      const [userSnapshot, settingsSnapshot] = await Promise.all([
        transaction.get(userRef),
        transaction.get(settingsRef),
      ]);
      assert.equal(userSnapshot.exists(), true);
      assert.equal(settingsSnapshot.exists(), true);
      transaction.update(userRef, {
        notificationPreferences: deleteField(),
      });
    }),
  );
  await assertSucceeds(getDoc(doc(visitor, "users", "legacyUser")));
});

test("post writes require the authenticated author's profile identity", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  const attacker = testEnv.authenticatedContext("attacker").firestore();
  const post = {
    authorUid: "publicUser",
    creator: "Public Artist",
    username: "public_artist",
    avatar: "P",
    avatarColor: "#e9e1f0",
    content: "A new post",
    tags: [],
    time: "Just now",
    likes: 0,
    comments: 0,
    visibility: "public",
    createdAt: new Date(),
  };

  await assertSucceeds(setDoc(doc(owner, "posts", "new-post"), post));
  await assertFails(
    setDoc(doc(attacker, "posts", "forged-post"), post),
  );
  await assertSucceeds(
    updateDoc(doc(owner, "posts", "owned-post"), {
      content: "Edited post",
      tags: ["updated"],
      updatedAt: new Date(),
    }),
  );
  await assertFails(
    updateDoc(doc(attacker, "posts", "owned-post"), {
      content: "Edited by someone else",
    }),
  );
  await assertFails(
    updateDoc(doc(owner, "posts", "owned-post"), {
      creator: "A different creator",
    }),
  );
  await assertFails(deleteDoc(doc(attacker, "posts", "owned-post")));
  await assertSucceeds(deleteDoc(doc(owner, "posts", "owned-post")));
});

test("private posts and comments are limited to the creator and accepted followers", async () => {
  const visitor = testEnv.unauthenticatedContext().firestore();
  const stranger = testEnv.authenticatedContext("publicUser").firestore();
  const commentAuthor = testEnv.authenticatedContext("attacker").firestore();
  const follower = testEnv.authenticatedContext("trustedFollower").firestore();
  const creator = testEnv.authenticatedContext("privateUser").firestore();

  await assertFails(getDoc(doc(visitor, "posts", "private-post")));
  await assertFails(getDoc(doc(stranger, "posts", "private-post")));
  await assertFails(getDoc(doc(stranger, "comments", "private-comment")));
  await assertSucceeds(getDoc(doc(commentAuthor, "comments", "private-comment")));
  await assertSucceeds(getDoc(doc(follower, "posts", "private-post")));
  await assertSucceeds(getDoc(doc(follower, "comments", "private-comment")));
  await assertSucceeds(getDoc(doc(creator, "posts", "private-post")));
  await assertSucceeds(
    getDocs(query(collection(visitor, "posts"), where("visibility", "==", "public"))),
  );
  await assertFails(getDocs(collection(visitor, "posts")));
});

test("portfolio items follow creator profile visibility and owner write access", async () => {
  const privateCreator = testEnv.authenticatedContext("privateUser").firestore();
  const publicCreator = testEnv.authenticatedContext("publicUser").firestore();
  const stranger = testEnv.authenticatedContext("attacker").firestore();
  const follower = testEnv.authenticatedContext("trustedFollower").firestore();
  const privateItem = doc(privateCreator, "users", "privateUser", "portfolio", "piece-1");
  const publicItem = doc(publicCreator, "users", "publicUser", "portfolio", "piece-2");

  await assertSucceeds(setDoc(privateItem, {
    title: "Private illustration",
    imagePath: "users/privateUser/portfolio/piece-1",
    createdAt: new Date(),
  }));
  await assertFails(getDoc(doc(stranger, "users", "privateUser", "portfolio", "piece-1")));
  await assertSucceeds(getDoc(doc(follower, "users", "privateUser", "portfolio", "piece-1")));
  await assertFails(deleteDoc(doc(stranger, "users", "privateUser", "portfolio", "piece-1")));
  await assertSucceeds(setDoc(publicItem, {
    title: "Public painting",
    imagePath: "users/publicUser/portfolio/piece-2",
    createdAt: new Date(),
  }));
  await assertSucceeds(getDoc(doc(
    testEnv.unauthenticatedContext().firestore(),
    "users",
    "publicUser",
    "portfolio",
    "piece-2",
  )));
});

test("comment writes bind display name and username to the authenticated profile", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  const attacker = testEnv.authenticatedContext("attacker").firestore();
  const comment = {
    postId: "owned-post",
    postAuthorUid: "publicUser",
    visibility: "public",
    authorUid: "publicUser",
    username: "public_artist",
    displayName: "Public Artist",
    avatar: "P",
    content: "A comment",
    createdAt: new Date(),
  };

  await assertSucceeds(setDoc(doc(owner, "comments", "own-comment"), comment));
  await assertFails(
    setDoc(doc(owner, "comments", "forged-comment"), {
      ...comment,
      displayName: "Other Artist",
    }),
  );
  await assertFails(deleteDoc(doc(attacker, "comments", "own-comment")));
  await assertSucceeds(deleteDoc(doc(owner, "comments", "own-comment")));
});

test("account content cleanup can delete only the signed-in user's documents", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, "users", "publicUser", "portfolio", "portfolio-piece"), {
      title: "Portfolio piece",
      imagePath: "users/publicUser/portfolio/portfolio-piece",
      createdAt: new Date(),
    });
    await setDoc(doc(database, "users", "publicUser", "followers", "trustedFollower"), {
      followerUid: "trustedFollower",
      status: "following",
      createdAt: new Date(),
    });
    await setDoc(doc(database, "shopProducts", "owned-product"), {
      creatorUid: "publicUser",
      creatorName: "Public Artist",
      creatorUsername: "public_artist",
      title: "Owned product",
      description: "Product to clean up",
      imagePath: null,
      category: "Art",
      type: "readyMade",
      price: 10,
      quantityAvailable: 1,
      variations: [],
      turnaroundAmount: null,
      turnaroundUnit: null,
      status: "draft",
    });
  });
  const [ownedPosts, ownedComments, ownedPortfolio, ownedFollowers, ownedProducts] = await Promise.all([
    getDocs(query(collection(owner, "posts"), where("authorUid", "==", "publicUser"))),
    getDocs(query(collection(owner, "comments"), where("authorUid", "==", "publicUser"))),
    getDocs(collection(owner, "users", "publicUser", "portfolio")),
    getDocs(collection(owner, "users", "publicUser", "followers")),
    getDocs(query(collection(owner, "shopProducts"), where("creatorUid", "==", "publicUser"))),
  ]);
  await assertFails(deleteDoc(doc(
    testEnv.authenticatedContext("attacker").firestore(),
    "users",
    "publicUser",
    "portfolio",
    "portfolio-piece",
  )));
  const batch = writeBatch(owner);
  [
    ...ownedPosts.docs,
    ...ownedComments.docs,
    ...ownedPortfolio.docs,
    ...ownedFollowers.docs,
    ...ownedProducts.docs,
  ].forEach((document) => {
    batch.delete(document.ref);
  });

  await assertSucceeds(batch.commit());
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    assert.equal((await getDoc(doc(database, "posts", "foreign-post"))).exists(), true);
    assert.equal((await getDoc(doc(database, "comments", "foreign-comment"))).exists(), true);
    assert.equal((await getDoc(doc(database, "posts", "owned-post"))).exists(), false);
    assert.equal((await getDoc(doc(database, "comments", "owned-comment"))).exists(), false);
    assert.equal((await getDoc(doc(database, "users", "publicUser", "portfolio", "portfolio-piece"))).exists(), false);
    assert.equal((await getDoc(doc(database, "users", "publicUser", "followers", "trustedFollower"))).exists(), false);
    assert.equal((await getDoc(doc(database, "shopProducts", "owned-product"))).exists(), false);
  });
});

test("storage uploads are owner-only, allowlisted image formats, and limited to five megabytes", async () => {
  const owner = testEnv.authenticatedContext("publicUser").storage();
  const otherUser = testEnv.authenticatedContext("attacker").storage();
  const image = new Uint8Array([137, 80, 78, 71]);
  const ownerImage = ref(owner, "users/publicUser/posts/image.png");

  await assertSucceeds(
    uploadBytes(ownerImage, image, {
      contentType: "image/png",
    }),
  );
  await assertFails(
    uploadBytes(ref(otherUser, "users/publicUser/posts/forged.png"), image, {
      contentType: "image/png",
    }),
  );
  await assertFails(
    uploadBytes(ref(owner, "users/publicUser/posts/not-image.txt"), image, {
      contentType: "text/plain",
    }),
  );
  await assertFails(
    uploadBytes(ref(owner, "users/publicUser/posts/vector.svg"), image, {
      contentType: "image/svg+xml",
    }),
  );
  await assertFails(
    uploadBytes(
      ref(owner, "users/publicUser/posts/too-large.png"),
      new Uint8Array(5 * 1024 * 1024 + 1),
      { contentType: "image/png" },
    ),
  );
  const protectedFolders = [
    "users/publicUser/profile/avatar.png",
    "users/publicUser/portfolio/piece-1.png",
    "users/publicUser/products/product-1/image.png",
    "users/publicUser/requests/request-1/reference.png",
  ];
  for (const path of protectedFolders) {
    await uploadBytes(ref(owner, path), image, { contentType: "image/png" });
    await assertFails(deleteObject(ref(otherUser, path)));
    await assertSucceeds(deleteObject(ref(owner, path)));
  }
  await assertSucceeds(listAll(ref(owner, "users/publicUser")));
  await assertFails(listAll(ref(otherUser, "users/publicUser")));
  await assertFails(
    deleteObject(ref(otherUser, "users/publicUser/posts/image.png")),
  );
  await assertSucceeds(deleteObject(ownerImage));
});

test("legacy request reference images are readable only by their owner", async () => {
  const owner = testEnv.authenticatedContext("publicUser").storage();
  const stranger = testEnv.authenticatedContext("attacker").storage();
  const visitor = testEnv.unauthenticatedContext().storage();
  const imagePath = "users/publicUser/requests/request-1/reference.png";
  const imageRef = ref(owner, imagePath);

  await uploadBytes(imageRef, new Uint8Array([137, 80, 78, 71]), {
    contentType: "image/png",
  });
  await assertSucceeds(getBytes(imageRef));
  await assertFails(getBytes(ref(stranger, imagePath)));
  await assertFails(getBytes(ref(visitor, imagePath)));
});

test("private profile, portfolio, and post images require creator or accepted-follower access", async () => {
  const creator = testEnv.authenticatedContext("privateUser").storage();
  const creatorFirestore = testEnv.authenticatedContext("privateUser").firestore();
  const stranger = testEnv.unauthenticatedContext().storage();
  const follower = testEnv.authenticatedContext("trustedFollower").storage();
  const followerFirestore = testEnv.authenticatedContext("trustedFollower").firestore();
  const image = new Uint8Array([137, 80, 78, 71]);
  const profileImage = ref(creator, "users/privateUser/profile/avatar.png");
  const portfolioImage = ref(creator, "users/privateUser/portfolio/piece-1");
  const postImage = ref(creator, "users/privateUser/posts/private-post");
  const followerRecord = doc(
    followerFirestore,
    "users",
    "privateUser",
    "followers",
    "trustedFollower",
  );

  await uploadBytes(profileImage, image, { contentType: "image/png" });
  await uploadBytes(portfolioImage, image, { contentType: "image/png" });
  await uploadBytes(postImage, image, { contentType: "image/png" });
  await assertFails(getBytes(ref(stranger, "users/privateUser/profile/avatar.png")));
  await assertFails(getBytes(ref(stranger, "users/privateUser/portfolio/piece-1")));
  await assertFails(getBytes(ref(stranger, "users/privateUser/posts/private-post")));
  await assertSucceeds(getBytes(ref(follower, "users/privateUser/profile/avatar.png")));
  await assertSucceeds(getBytes(ref(follower, "users/privateUser/portfolio/piece-1")));
  await assertSucceeds(getBytes(ref(follower, "users/privateUser/posts/private-post")));

  await assertSucceeds(deleteDoc(followerRecord));
  await assertFails(getBytes(ref(follower, "users/privateUser/profile/avatar.png")));
  await assertFails(getBytes(ref(follower, "users/privateUser/portfolio/piece-1")));
  await assertFails(getBytes(ref(follower, "users/privateUser/posts/private-post")));

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "users", "privateUser", "followers", "trustedFollower"),
      { followerUid: "trustedFollower", status: "following", createdAt: new Date() },
    );
  });
  await assertSucceeds(getBytes(ref(follower, "users/privateUser/profile/avatar.png")));
  await assertSucceeds(deleteDoc(doc(creatorFirestore, "users", "privateUser")));
  await assertFails(getBytes(ref(follower, "users/privateUser/profile/avatar.png")));
  await assertFails(getBytes(ref(follower, "users/privateUser/portfolio/piece-1")));
  await assertFails(getBytes(ref(follower, "users/privateUser/posts/private-post")));
});

test("profile image access follows visibility changes and accepted-follower removal", async () => {
  const creatorDb = testEnv.authenticatedContext("publicUser").firestore();
  const creatorStorage = testEnv.authenticatedContext("publicUser").storage();
  const followerDb = testEnv.authenticatedContext("trustedFollower").firestore();
  const followerStorage = testEnv.authenticatedContext("trustedFollower").storage();
  const strangerStorage = testEnv.unauthenticatedContext().storage();
  const image = ref(creatorStorage, "users/publicUser/profile/avatar-privacy.png");

  await uploadBytes(image, new Uint8Array([137, 80, 78, 71]), { contentType: "image/png" });
  await assertSucceeds(getBytes(ref(strangerStorage, "users/publicUser/profile/avatar-privacy.png")));
  await assertSucceeds(updateDoc(doc(creatorDb, "users", "publicUser"), { profileVisibility: "private" }));
  await assertFails(getBytes(ref(strangerStorage, "users/publicUser/profile/avatar-privacy.png")));

  const followRef = doc(followerDb, "users", "publicUser", "followers", "trustedFollower");
  await assertSucceeds(setDoc(followRef, {
    followerUid: "trustedFollower", status: "pending", createdAt: new Date(),
  }));
  await assertSucceeds(updateDoc(
    doc(creatorDb, "users", "publicUser", "followers", "trustedFollower"),
    { status: "following", updatedAt: new Date() },
  ));
  await assertSucceeds(getBytes(ref(followerStorage, "users/publicUser/profile/avatar-privacy.png")));
  await assertSucceeds(deleteDoc(followRef));
  await assertFails(getBytes(ref(followerStorage, "users/publicUser/profile/avatar-privacy.png")));

  await assertSucceeds(updateDoc(doc(creatorDb, "users", "publicUser"), { profileVisibility: "public" }));
  await assertSucceeds(getBytes(ref(strangerStorage, "users/publicUser/profile/avatar-privacy.png")));
});

test("Shop product image access follows listing status and creator visibility", async () => {
  const creatorDb = testEnv.authenticatedContext("publicUser").firestore();
  const creatorStorage = testEnv.authenticatedContext("publicUser").storage();
  const followerDb = testEnv.authenticatedContext("trustedFollower").firestore();
  const followerStorage = testEnv.authenticatedContext("trustedFollower").storage();
  const strangerStorage = testEnv.unauthenticatedContext().storage();
  const imagePath = "users/publicUser/products/privacy-mug/cover";
  const imageRef = ref(creatorStorage, imagePath);
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "shopProducts", "privacy-mug"), {
      creatorUid: "publicUser",
      creatorName: "Public Artist",
      creatorUsername: "public_artist",
      title: "Privacy mug",
      description: "A product with a protected cover image",
      imagePath,
      category: "Ceramics",
      type: "readyMade",
      price: 20,
      quantityAvailable: 1,
      variations: [],
      turnaroundAmount: null,
      turnaroundUnit: null,
      status: "published",
    });
  });
  await uploadBytes(imageRef, new Uint8Array([137, 80, 78, 71]), { contentType: "image/png" });
  await assertSucceeds(getBytes(ref(strangerStorage, imagePath)));

  await assertSucceeds(updateDoc(doc(creatorDb, "users", "publicUser"), { profileVisibility: "private" }));
  await assertFails(getBytes(ref(strangerStorage, imagePath)));
  const followRef = doc(followerDb, "users", "publicUser", "followers", "trustedFollower");
  await assertSucceeds(setDoc(followRef, { followerUid: "trustedFollower", status: "pending", createdAt: new Date() }));
  await assertFails(getBytes(ref(followerStorage, imagePath)));
  await assertSucceeds(updateDoc(doc(creatorDb, "users", "publicUser", "followers", "trustedFollower"), { status: "following", updatedAt: new Date() }));
  await assertSucceeds(getBytes(ref(followerStorage, imagePath)));
  await assertSucceeds(deleteDoc(followRef));
  await assertFails(getBytes(ref(followerStorage, imagePath)));

  await assertSucceeds(updateDoc(doc(creatorDb, "users", "publicUser"), { profileVisibility: "public" }));
  await assertSucceeds(getBytes(ref(strangerStorage, imagePath)));
  await assertSucceeds(updateDoc(doc(creatorDb, "shopProducts", "privacy-mug"), { status: "paused" }));
  await assertFails(getBytes(ref(strangerStorage, imagePath)));
});

test("token download URLs bypass direct rules requests while SDK reads still enforce them", async () => {
  const creatorDb = testEnv.authenticatedContext("privateUser").firestore();
  const creatorStorage = testEnv.authenticatedContext("privateUser").storage();
  const followerDb = testEnv.authenticatedContext("attacker").firestore();
  const followerStorage = testEnv.authenticatedContext("attacker").storage();
  const strangerStorage = testEnv.unauthenticatedContext().storage();
  const imagePath = "users/privateUser/profile/tokenized-avatar.png";
  const imageRef = ref(creatorStorage, imagePath);

  await uploadBytes(imageRef, new Uint8Array([137, 80, 78, 71]), { contentType: "image/png" });
  const downloadUrl = await getDownloadURL(imageRef);
  assert.match(downloadUrl, /[?&]token=/);

  const directResponse = await fetch(downloadUrl, { method: "HEAD" });
  assert.equal(directResponse.status, 200);

  // The app uses Storage SDK reads; ref(url) resolves to the object path and
  // getBytes/getBlob requests remain subject to Storage Rules.
  await assertSucceeds(getBytes(ref(creatorStorage, downloadUrl)));
  await assertFails(getBytes(ref(strangerStorage, downloadUrl)));

  const followRef = doc(followerDb, "users", "privateUser", "followers", "attacker");
  await assertSucceeds(setDoc(followRef, {
    followerUid: "attacker", status: "pending", createdAt: new Date(),
  }));
  await assertFails(getBytes(ref(followerStorage, downloadUrl)));
  await assertSucceeds(updateDoc(
    doc(creatorDb, "users", "privateUser", "followers", "attacker"),
    { status: "following", updatedAt: new Date() },
  ));
  await assertSucceeds(getBytes(ref(followerStorage, downloadUrl)));
  await assertSucceeds(deleteDoc(followRef));
  await assertFails(getBytes(ref(followerStorage, downloadUrl)));

  await assertSucceeds(updateDoc(doc(creatorDb, "users", "privateUser"), { profileVisibility: "public" }));
  await assertSucceeds(getBytes(ref(strangerStorage, downloadUrl)));
  // A previously issued token URL remains independently usable until revoked.
  assert.equal((await fetch(downloadUrl, { method: "HEAD" })).status, 200);
});

test("commission cover images require a published listing and profile access", async () => {
  const owner = testEnv.authenticatedContext("publicUser").storage();
  const stranger = testEnv.authenticatedContext("attacker").storage();
  const privateCreator = testEnv.authenticatedContext("privateUser").storage();
  const follower = testEnv.authenticatedContext("trustedFollower").storage();
  const image = new Uint8Array([137, 80, 78, 71]);

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await setDoc(doc(database, "commissionListings", "public-listing"), {
      creatorUid: "publicUser", status: "published",
    });
    await setDoc(doc(database, "commissionListings", "draft-listing"), {
      creatorUid: "publicUser", status: "draft",
    });
    await setDoc(doc(database, "commissionListings", "private-listing"), {
      creatorUid: "privateUser", status: "published",
    });
    await setDoc(doc(database, "users", "privateUser", "followers", "trustedFollower"), {
      followerUid: "trustedFollower", status: "following", createdAt: new Date(),
    });
  });

  await assertSucceeds(uploadBytes(ref(owner, "users/publicUser/commission-listings/public-listing/cover.png"), image, { contentType: "image/png" }));
  await assertSucceeds(getBytes(ref(stranger, "users/publicUser/commission-listings/public-listing/cover.png")));
  await assertSucceeds(uploadBytes(ref(owner, "users/publicUser/commission-listings/draft-listing/draft.png"), image, { contentType: "image/png" }));
  await assertFails(getBytes(ref(stranger, "users/publicUser/commission-listings/draft-listing/draft.png")));
  await assertSucceeds(uploadBytes(ref(privateCreator, "users/privateUser/commission-listings/private-listing/cover.png"), image, { contentType: "image/png" }));
  await assertFails(getBytes(ref(stranger, "users/privateUser/commission-listings/private-listing/cover.png")));
  await assertSucceeds(getBytes(ref(follower, "users/privateUser/commission-listings/private-listing/cover.png")));
  await assertSucceeds(deleteDoc(doc(
    testEnv.authenticatedContext("trustedFollower").firestore(),
    "users", "privateUser", "followers", "trustedFollower",
  )));
  await assertFails(getBytes(ref(follower, "users/privateUser/commission-listings/private-listing/cover.png")));
});

test("making a creator and post private immediately protects their images", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  const visitor = testEnv.unauthenticatedContext().storage();
  const profileImage = ref(
    testEnv.authenticatedContext("publicUser").storage(),
    "users/publicUser/profile/avatar.png",
  );
  const postImage = ref(
    testEnv.authenticatedContext("publicUser").storage(),
    "users/publicUser/posts/owned-post",
  );

  await uploadBytes(profileImage, new Uint8Array([137, 80, 78, 71]), {
    contentType: "image/png",
  });
  await uploadBytes(postImage, new Uint8Array([137, 80, 78, 71]), {
    contentType: "image/png",
  });
  await assertSucceeds(getBytes(ref(visitor, "users/publicUser/profile/avatar.png")));
  await assertSucceeds(getBytes(ref(visitor, "users/publicUser/posts/owned-post")));

  await assertSucceeds(updateDoc(doc(owner, "posts", "owned-post"), {
    visibility: "private",
  }));
  await assertFails(getBytes(ref(visitor, "users/publicUser/posts/owned-post")));
  await assertSucceeds(updateDoc(doc(owner, "users", "publicUser"), {
    profileVisibility: "private",
  }));
  await assertFails(getBytes(ref(visitor, "users/publicUser/profile/avatar.png")));
});

test("commission listings are owner-managed and drafts stay private", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  const visitor = testEnv.unauthenticatedContext().firestore();
  const listing = {
    creatorUid: "publicUser",
    creatorName: "Public Artist",
    creatorUsername: "public_artist",
    title: "Custom illustration",
    description: "A custom piece",
    coverImagePath: null,
    galleryImagePaths: [],
    category: "Illustration",
    tags: [],
    themes: [],
    styles: [],
    priceType: "starting",
    startingPrice: 25,
    packages: [],
    turnaround: "Two weeks",
    revisionPolicy: "One revision",
    licensingTerms: "Personal use",
    additionalOptions: [],
    availability: "open",
    status: "draft",
    formFields: [],
    basePrice: 25,
    turnaroundAmount: 2,
    turnaroundUnit: "weeks",
    terms: "Digital delivery only",
    optionGroups: [{
      id: "size",
      name: "Size",
      description: "Choose a canvas size",
      required: true,
      available: true,
      choices: [{ id: "large", name: "Large", priceAdjustment: 10, available: true }],
    }],
    extras: [{ id: "revision", name: "Extra revision", description: "One more round", price: 5, maxQuantity: 2, available: true }],
  };

  await assertSucceeds(setDoc(doc(owner, "commissionListings", "draft-1"), listing));
  const creatorQuery = await assertSucceeds(getDocs(query(
    collection(owner, "commissionListings"),
    where("creatorUid", "==", "publicUser"),
  )));
  assert.deepEqual(creatorQuery.docs.map((item) => item.id), ["draft-1"]);
  await assertFails(setDoc(doc(owner, "commissionListings", "invalid-negative-base"), {
    ...listing,
    basePrice: -1,
  }));
  await assertFails(setDoc(doc(owner, "commissionListings", "invalid-turnaround"), {
    ...listing,
    turnaroundUnit: "fortnights",
  }));
  await assertFails(setDoc(doc(owner, "commissionListings", "invalid-option-size"), {
    ...listing,
    optionGroups: Array.from({ length: 21 }, (_, index) => ({ id: `group-${index}` })),
  }));
  await assertFails(getDoc(doc(visitor, "commissionListings", "draft-1")));
  await assertFails(updateDoc(doc(testEnv.authenticatedContext("attacker").firestore(), "commissionListings", "draft-1"), {
    status: "published",
  }));
  await assertSucceeds(updateDoc(doc(owner, "commissionListings", "draft-1"), {
    status: "published",
  }));
  await assertSucceeds(getDoc(doc(visitor, "commissionListings", "draft-1")));
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "commissionListings", "private-published"), {
      ...listing,
      creatorUid: "privateUser",
      creatorName: "Private Artist",
      creatorUsername: "private_artist",
      status: "published",
    });
    await setDoc(doc(context.firestore(), "users", "privateUser", "followers", "trustedFollower"), {
      followerUid: "trustedFollower", status: "following", createdAt: new Date(),
    });
  });
  await assertFails(getDoc(doc(visitor, "commissionListings", "private-published")));
  await assertSucceeds(getDoc(doc(testEnv.authenticatedContext("trustedFollower").firestore(), "commissionListings", "private-published")));
  await assertSucceeds(setDoc(doc(owner, "commissionListings", "draft-2"), {
    ...listing,
    title: "Unpublished option",
  }));
  const creatorListings = await assertSucceeds(getDocs(query(
    collection(visitor, "commissionListings"),
    where("creatorUid", "==", "publicUser"),
    where("status", "==", "published"),
  )));
  assert.deepEqual(creatorListings.docs.map((item) => item.id), ["draft-1"]);
});

test("commission requests are private to their participants and creator-reviewed", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "commissionListings", "open-1"), {
      creatorUid: "publicUser",
      title: "Custom illustration",
      status: "published",
      availability: "open",
      formFields: [],
    });
    await setDoc(doc(context.firestore(), "commissionRequests", "foreign-request"), {
      listingId: "elsewhere",
      listingTitle: "A different commission",
      requesterUid: "otherCustomer",
      creatorUid: "privateUser",
      formAnswers: {},
      attachmentPaths: [],
      initialMessage: "Private to a different creator and customer.",
      status: "submitted",
      creatorNote: "",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
  const requester = testEnv.authenticatedContext("attacker").firestore();
  const creator = testEnv.authenticatedContext("publicUser").firestore();
  const stranger = testEnv.authenticatedContext("privateUser").firestore();
  const request = {
    listingId: "open-1",
    listingTitle: "Custom illustration",
    requesterUid: "attacker",
    creatorUid: "publicUser",
    formAnswers: { idea: "A garden fox" },
    attachmentPaths: [],
    initialMessage: "Could you make this?",
    status: "submitted",
    creatorNote: "",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await assertSucceeds(setDoc(doc(requester, "commissionRequests", "request-1"), request));
  const listingSnapshotRequest = {
    ...request,
    listingSnapshot: {
      creatorUid: "publicUser",
      title: "Custom illustration",
      status: "published",
      availability: "open",
      formFields: [],
    },
    selectedOptions: [],
    selectedExtras: [],
    estimatedTotal: 25,
  };
  await assertSucceeds(setDoc(doc(requester, "commissionRequests", "request-snapshot"), listingSnapshotRequest));
  await assertFails(setDoc(doc(requester, "commissionRequests", "tampered-snapshot"), {
    ...listingSnapshotRequest,
    listingSnapshot: { ...listingSnapshotRequest.listingSnapshot, title: "Forged listing" },
  }));
  await assertFails(setDoc(doc(requester, "commissionRequests", "invalid-estimate"), {
    ...listingSnapshotRequest,
    estimatedTotal: -2,
  }));
  await assertSucceeds(getDoc(doc(requester, "commissionRequests", "request-1")));
  await assertSucceeds(getDoc(doc(creator, "commissionRequests", "request-1")));
  await assertFails(getDoc(doc(stranger, "commissionRequests", "request-1")));
  await assertFails(getDoc(doc(creator, "commissionRequests", "foreign-request")));
  await assertSucceeds(getDocs(query(
    collection(creator, "commissionRequests"),
    where("creatorUid", "==", "publicUser"),
  )));
  await assertSucceeds(getDocs(query(
    collection(requester, "commissionRequests"),
    where("requesterUid", "==", "attacker"),
  )));
  await assertFails(getDocs(collection(stranger, "commissionRequests")));
  await assertFails(updateDoc(doc(requester, "commissionRequests", "request-1"), {
    status: "declined",
  }));
  await assertFails(updateDoc(doc(requester, "commissionRequests", "request-1"), {
    quotedPrice: 1,
  }));
  await assertFails(updateDoc(doc(requester, "commissionRequests", "request-1"), {
    acceptanceStatus: "accepted",
  }));
  await assertFails(updateDoc(doc(creator, "commissionRequests", "request-1"), {
    acceptanceStatus: "accepted",
  }));
  await assertFails(updateDoc(doc(creator, "commissionRequests", "request-1"), {
    formAnswers: { idea: "Changed after submission" },
  }));
  await assertSucceeds(updateDoc(doc(creator, "commissionRequests", "request-1"), {
    status: "underDiscussion",
    creatorNote: "Please share a reference.",
    updatedAt: new Date(),
  }));
  await assertSucceeds(setDoc(doc(creator, "commissionRequests", "request-1", "messages", "clarification-question"), {
    senderUid: "publicUser",
    type: "text",
    kind: "clarificationRequest",
    text: "Could you share a reference?",
    createdAt: new Date(),
  }));
  await assertSucceeds(updateDoc(doc(creator, "commissionRequests", "request-1"), {
    status: "awaitingCustomer",
    creatorNote: "Could you share a reference?",
    updatedAt: new Date(),
  }));
  await assertSucceeds(setDoc(doc(requester, "commissionRequests", "request-1", "messages", "clarification-reply"), {
    senderUid: "attacker",
    type: "text",
    kind: "clarificationResponse",
    text: "Here is a reference.",
    createdAt: new Date(),
  }));
  await assertSucceeds(updateDoc(doc(requester, "commissionRequests", "request-1"), {
    status: "underDiscussion",
    updatedAt: new Date(),
  }));
  await assertSucceeds(updateDoc(doc(requester, "commissionRequests", "request-1"), {
    status: "cancelled",
    updatedAt: new Date(),
  }));
  await assertFails(updateDoc(doc(creator, "commissionRequests", "request-1"), {
    status: "underDiscussion",
    updatedAt: new Date(),
  }));
  await assertFails(deleteDoc(doc(requester, "commissionRequests", "request-1")));
});

test("Shop product listings validate creator ownership, visibility, and listing fields", async () => {
  const owner = testEnv.authenticatedContext("publicUser").firestore();
  const visitor = testEnv.unauthenticatedContext().firestore();
  const stranger = testEnv.authenticatedContext("attacker").firestore();
  const product = {
    creatorUid: "publicUser",
    creatorName: "Public Artist",
    creatorUsername: "public_artist",
    title: "Ceramic mug",
    description: "Handmade to order",
    imagePath: null,
    category: "Ceramics",
    type: "madeToOrder",
    price: 42,
    quantityAvailable: 0,
    variations: [{ name: "Glaze", options: ["Moss", "Clay"] }],
    turnaroundAmount: 3,
    turnaroundUnit: "weeks",
    status: "draft",
  };

  await assertSucceeds(setDoc(doc(owner, "shopProducts", "mug-1"), product));
  await assertSucceeds(getDoc(doc(owner, "shopProducts", "mug-1")));
  await assertFails(getDoc(doc(visitor, "shopProducts", "mug-1")));
  await assertFails(setDoc(doc(stranger, "shopProducts", "forged-product"), {
    ...product,
    creatorUid: "publicUser",
  }));
  await assertFails(setDoc(doc(owner, "shopProducts", "wrong-image-path"), {
    ...product,
    imagePath: "users/attacker/products/wrong-image-path/cover",
  }));
  await assertFails(setDoc(doc(owner, "shopProducts", "bad-type"), {
    ...product,
    type: "preOrder",
  }));
  await assertFails(setDoc(doc(owner, "shopProducts", "bad-price"), {
    ...product,
    price: -1,
  }));
  await assertFails(updateDoc(doc(stranger, "shopProducts", "mug-1"), { status: "published" }));
  await assertSucceeds(updateDoc(doc(owner, "shopProducts", "mug-1"), { status: "published" }));
  await assertSucceeds(getDoc(doc(visitor, "shopProducts", "mug-1")));

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "shopProducts", "private-mug"), {
      ...product,
      creatorUid: "privateUser",
      creatorName: "Private Artist",
      creatorUsername: "private_artist",
      status: "published",
    });
    await setDoc(doc(context.firestore(), "users", "privateUser", "followers", "trustedFollower"), {
      followerUid: "trustedFollower",
      status: "following",
      createdAt: new Date(),
    });
  });
  await assertFails(getDoc(doc(visitor, "shopProducts", "private-mug")));
  await assertSucceeds(getDoc(doc(testEnv.authenticatedContext("trustedFollower").firestore(), "shopProducts", "private-mug")));
});

test("commission messages are participant-only and quote messages are backend-only", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "commissionRequests", "message-request"), {
      requesterUid: "attacker",
      creatorUid: "publicUser",
      status: "underDiscussion",
    });
  });
  const requester = testEnv.authenticatedContext("attacker").firestore();
  const creator = testEnv.authenticatedContext("publicUser").firestore();
  const stranger = testEnv.authenticatedContext("privateUser").firestore();
  const messagePath = (database, messageId) => doc(
    database,
    "commissionRequests",
    "message-request",
    "messages",
    messageId,
  );
  const textMessage = {
    senderUid: "attacker",
    type: "text",
    text: "I have a reference for the project.",
    createdAt: new Date(),
  };

  await assertSucceeds(setDoc(messagePath(requester, "customer-message"), textMessage));
  await assertSucceeds(getDoc(messagePath(creator, "customer-message")));
  await assertFails(getDoc(messagePath(stranger, "customer-message")));
  await assertFails(setDoc(messagePath(stranger, "forged-message"), {
    ...textMessage,
    senderUid: "privateUser",
  }));
  await assertFails(updateDoc(messagePath(requester, "customer-message"), {
    text: "Edited after sending",
  }));
  await assertFails(deleteDoc(messagePath(creator, "customer-message")));

  const quote = {
    senderUid: "publicUser",
    type: "quote",
    quote: {
      price: 85,
      deliverables: "Full-colour illustration and high-resolution file.",
      deadline: "14 days",
      revisionsIncluded: 2,
      notes: "Final delivery is a PNG.",
    },
    createdAt: new Date(),
  };
  await assertFails(setDoc(messagePath(creator, "creator-quote"), quote));
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "commissionRequests", "message-request", "messages", "creator-quote"), quote);
  });
  await assertSucceeds(getDoc(messagePath(requester, "creator-quote")));
  await assertFails(updateDoc(messagePath(requester, "creator-quote"), {
    quote: { ...quote.quote, price: 1 },
  }));
  await assertFails(updateDoc(messagePath(creator, "creator-quote"), {
    quote: { ...quote.quote, price: 1 },
  }));
  await assertFails(setDoc(messagePath(requester, "forged-quote"), {
    ...quote,
    senderUid: "attacker",
  }));
  await assertFails(setDoc(messagePath(creator, "invalid-quote"), {
    ...quote,
    quote: { ...quote.quote, price: -1 },
  }));
  await assertFails(setDoc(messagePath(creator, "system-message"), {
    senderUid: "publicUser",
    type: "system",
    text: "Status changed",
    createdAt: new Date(),
  }));
});

test("commission orders are participant-readable and never client-writable", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "commissionOrders", "order-private"), {
      requestId: "message-request",
      requesterUid: "attacker",
      creatorUid: "publicUser",
      status: "accepted",
    });
  });
  const requester = testEnv.authenticatedContext("attacker").firestore();
  const creator = testEnv.authenticatedContext("publicUser").firestore();
  const stranger = testEnv.authenticatedContext("privateUser").firestore();
  const order = { requesterUid: "attacker", creatorUid: "publicUser", status: "accepted" };

  await assertSucceeds(getDoc(doc(requester, "commissionOrders", "order-private")));
  await assertSucceeds(getDoc(doc(creator, "commissionOrders", "order-private")));
  await assertFails(getDoc(doc(stranger, "commissionOrders", "order-private")));
  await assertFails(setDoc(doc(requester, "commissionOrders", "forged-order"), order));
  await assertFails(updateDoc(doc(creator, "commissionOrders", "order-private"), { status: "complete" }));
  await assertFails(deleteDoc(doc(creator, "commissionOrders", "order-private")));
});

test("commission request attachments are readable only by participants", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "commissionRequests", "attachment-request"), {
      requesterUid: "attacker",
      creatorUid: "publicUser",
    });
  });
  const requester = testEnv.authenticatedContext("attacker").storage();
  const creator = testEnv.authenticatedContext("publicUser").storage();
  const stranger = testEnv.authenticatedContext("privateUser").storage();
  const attachmentPath = "commission-requests/attachment-request/reference.png";
  const attachment = ref(requester, attachmentPath);

  await assertSucceeds(uploadBytes(attachment, new Uint8Array([137, 80, 78, 71]), {
    contentType: "image/png",
  }));
  await assertSucceeds(getBytes(ref(creator, attachmentPath)));
  await assertFails(getBytes(ref(stranger, attachmentPath)));
  await assertFails(getBytes(ref(testEnv.unauthenticatedContext().storage(), attachmentPath)));
});
