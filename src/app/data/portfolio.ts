import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { deleteObject, ref, uploadBytes } from "firebase/storage";
import { auth, db, storage } from "@/lib/firebase";
import { isSupportedImageFile } from "@/lib/storage";

export type CreatorPortfolioItem = {
  id: string;
  title: string;
  imagePath: string;
};

function getPortfolioCollection(uid: string) {
  return collection(db, "users", uid, "portfolio");
}

export async function getCreatorPortfolio(
  uid: string,
): Promise<CreatorPortfolioItem[]> {
  const snapshot = await getDocs(getPortfolioCollection(uid));
  return snapshot.docs
    .map((item) => ({
      id: item.id,
      title: typeof item.data().title === "string" ? item.data().title : "",
      imagePath:
        typeof item.data().imagePath === "string" ? item.data().imagePath : "",
      createdAt: item.data().createdAt,
    }))
    .filter((item) => item.title && item.imagePath)
    .sort((left, right) => {
      const toMillis = (value: unknown) =>
        typeof value === "object" && value !== null && "toMillis" in value &&
        typeof value.toMillis === "function"
          ? value.toMillis()
          : 0;
      return toMillis(right.createdAt) - toMillis(left.createdAt);
    })
    .map(({ id, title, imagePath }) => ({ id, title, imagePath }));
}

export async function addCreatorPortfolioItem(
  uid: string,
  title: string,
  file: File,
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error("You can only manage your own portfolio.");
  }
  const cleanTitle = title.trim();
  if (!cleanTitle || cleanTitle.length > 80) {
    throw new Error("Portfolio titles must be between 1 and 80 characters.");
  }
  if (!isSupportedImageFile(file)) {
    throw new Error("Choose a PNG, JPEG, GIF, or WebP image smaller than 5 MB.");
  }

  const itemRef = doc(getPortfolioCollection(uid));
  const imageRef = ref(storage, `users/${uid}/portfolio/${itemRef.id}`);
  await uploadBytes(imageRef, file, { contentType: file.type });

  try {
    await setDoc(itemRef, {
      title: cleanTitle,
      imagePath: imageRef.fullPath,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    await deleteObject(imageRef).catch((cleanupError: unknown) => {
      console.error("Could not clean up an unlinked portfolio image:", cleanupError);
    });
    throw error;
  }
}

export async function deleteCreatorPortfolioItem(
  uid: string,
  item: CreatorPortfolioItem,
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error("You can only manage your own portfolio.");
  }
  await deleteDoc(doc(db, "users", uid, "portfolio", item.id));
  await deleteObject(ref(storage, item.imagePath));
}
