import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { deleteObject, ref, uploadBytes } from "firebase/storage";
import { auth, db, functions, storage } from "@/lib/firebase";
import { isSupportedImageFile } from "@/lib/storage";

export type ShopProductType = "readyMade" | "madeToOrder";
export type ShopProductStatus = "draft" | "published" | "paused";
export type ShopTurnaroundUnit = "days" | "weeks" | "months";

export interface ShopProductVariation {
  name: string;
  options: string[];
}

export interface ShopProduct {
  id: string;
  creatorUid: string;
  creatorName: string;
  creatorUsername: string;
  title: string;
  description: string;
  imagePath: string | null;
  category: string;
  type: ShopProductType;
  price: number;
  quantityAvailable: number;
  variations: ShopProductVariation[];
  turnaroundAmount: number | null;
  turnaroundUnit: ShopTurnaroundUnit | null;
  status: ShopProductStatus;
}

export type ShopProductInput = Omit<ShopProduct, "id" | "creatorUid">;

function requireOwner(uid: string): void {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error("You can only manage your own shop listings.");
  }
}

function parseShopProduct(id: string, value: Record<string, unknown>): ShopProduct {
  return {
    id,
    creatorUid: String(value.creatorUid ?? ""),
    creatorName: String(value.creatorName ?? ""),
    creatorUsername: String(value.creatorUsername ?? ""),
    title: String(value.title ?? ""),
    description: String(value.description ?? ""),
    imagePath: typeof value.imagePath === "string" ? value.imagePath : null,
    category: String(value.category ?? ""),
    type: value.type === "madeToOrder" ? "madeToOrder" : "readyMade",
    price: typeof value.price === "number" ? value.price : 0,
    quantityAvailable: typeof value.quantityAvailable === "number" ? value.quantityAvailable : 0,
    variations: Array.isArray(value.variations) ? value.variations as ShopProductVariation[] : [],
    turnaroundAmount: typeof value.turnaroundAmount === "number" ? value.turnaroundAmount : null,
    turnaroundUnit: value.turnaroundUnit === "days" || value.turnaroundUnit === "months"
      ? value.turnaroundUnit
      : value.turnaroundUnit === "weeks" ? "weeks" : null,
    status: value.status === "published" || value.status === "paused" ? value.status : "draft",
  };
}

export async function getCreatorShopProducts(uid: string): Promise<ShopProduct[]> {
  const snapshot = await getDocs(query(collection(db, "shopProducts"), where("creatorUid", "==", uid)));
  return snapshot.docs.map((item) => parseShopProduct(item.id, item.data()));
}

export async function getPublishedShopProducts(): Promise<ShopProduct[]> {
  const callable = httpsCallable<Record<string, never>, { products: ShopProduct[] }>(functions, "getPublicShopProducts");
  const result = await callable({});
  return result.data.products.map((item) => ({ ...item, id: String(item.id) }));
}

export async function getShopProduct(productId: string): Promise<ShopProduct | null> {
  const snapshot = await getDoc(doc(db, "shopProducts", productId));
  return snapshot.exists() ? parseShopProduct(snapshot.id, snapshot.data()) : null;
}

export async function getPublishedShopProductsForCreator(uid: string): Promise<ShopProduct[]> {
  const snapshot = await getDocs(query(
    collection(db, "shopProducts"),
    where("creatorUid", "==", uid),
    where("status", "==", "published"),
  ));
  return snapshot.docs.map((item) => parseShopProduct(item.id, item.data()));
}

export async function createShopProduct(uid: string, input: ShopProductInput): Promise<string> {
  requireOwner(uid);
  const profile = await getDoc(doc(db, "users", uid));
  const creator = profile.exists() ? profile.data() : null;
  if (!creator || creator.profileComplete !== true) throw new Error("Complete your creator profile before creating a shop listing.");
  const listing = await addDoc(collection(db, "shopProducts"), {
    ...input,
    creatorUid: uid,
    creatorName: creator.displayName,
    creatorUsername: creator.usernameNormalized,
    imagePath: null,
    status: "draft",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return listing.id;
}

export async function updateShopProduct(uid: string, productId: string, input: ShopProductInput): Promise<void> {
  requireOwner(uid);
  await updateDoc(doc(db, "shopProducts", productId), { ...input, updatedAt: serverTimestamp() });
}

export async function setShopProductStatus(uid: string, productId: string, status: ShopProductStatus): Promise<void> {
  requireOwner(uid);
  await updateDoc(doc(db, "shopProducts", productId), { status, updatedAt: serverTimestamp() });
}

export async function uploadShopProductImage(uid: string, productId: string, file: File): Promise<string> {
  requireOwner(uid);
  if (!isSupportedImageFile(file)) throw new Error("Choose a PNG, JPEG, GIF, or WebP image smaller than 5 MB.");
  const imageRef = ref(storage, `users/${uid}/products/${productId}/cover`);
  await uploadBytes(imageRef, file, { contentType: file.type });
  return imageRef.fullPath;
}

export async function replaceShopProductImage(uid: string, productId: string, oldPath: string | null, file: File): Promise<string> {
  const path = await uploadShopProductImage(uid, productId, file);
  if (oldPath && oldPath !== path) await deleteObject(ref(storage, oldPath)).catch((error: unknown) => {
    console.error("Could not remove the replaced product image:", error);
  });
  return path;
}
