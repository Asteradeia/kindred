import {
  collection,
  collectionGroup,
  getDocs,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  deleteObject,
  listAll,
  ref,
  type StorageReference,
} from "firebase/storage";
import { auth, db, storage } from "@/lib/firebase";

async function getStorageFiles(folder: StorageReference): Promise<StorageReference[]> {
  const result = await listAll(folder);
  const nestedFiles = await Promise.all(
    result.prefixes.map((prefix) => getStorageFiles(prefix)),
  );

  return [...result.items, ...nestedFiles.flat()];
}

export async function deleteUserContent(uid: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error("You can only delete content owned by the signed-in account.");
  }

  const [posts, comments, portfolio, followers, following, listings, products] = await Promise.all([
    getDocs(query(collection(db, "posts"), where("authorUid", "==", uid))),
    getDocs(query(collection(db, "comments"), where("authorUid", "==", uid))),
    getDocs(collection(db, "users", uid, "portfolio")),
    getDocs(collection(db, "users", uid, "followers")),
    getDocs(query(collectionGroup(db, "followers"), where("followerUid", "==", uid))),
    getDocs(query(collection(db, "commissionListings"), where("creatorUid", "==", uid))),
    getDocs(query(collection(db, "shopProducts"), where("creatorUid", "==", uid))),
  ]);
  const ownedDocuments = [
    ...posts.docs,
    ...comments.docs,
    ...portfolio.docs,
    ...followers.docs,
    ...following.docs,
    ...listings.docs,
    ...products.docs,
  ];

  for (let offset = 0; offset < ownedDocuments.length; offset += 450) {
    const batch = writeBatch(db);
    ownedDocuments
      .slice(offset, offset + 450)
      .forEach((document) => batch.delete(document.ref));
    await batch.commit();
  }

  const userFiles = await getStorageFiles(ref(storage, `users/${uid}`));
  for (let offset = 0; offset < userFiles.length; offset += 20) {
    await Promise.all(
      userFiles
        .slice(offset, offset + 20)
        .map((file) => deleteObject(file)),
    );
  }
}
