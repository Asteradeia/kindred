
import { ref, uploadBytes } from "firebase/storage";
import { storage } from "@/lib/firebase";

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

const SUPPORTED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

export function isSupportedImageFile(
  file: Pick<File, "type" | "size">,
): boolean {
  return SUPPORTED_IMAGE_TYPES.has(file.type)
    && file.size <= MAX_IMAGE_SIZE_BYTES;
}

export async function uploadProfileImage(
  uid: string,
  file: File,
  kind: "avatar" | "banner" = "avatar",
): Promise<string> {
  if (!isSupportedImageFile(file)) {
    throw new Error("Choose a PNG, JPEG, GIF, or WebP image smaller than 5 MB.");
  }

  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");

  const imageRef = ref(
    storage,
    `users/${uid}/profile/${kind}-${Date.now()}-${safeFileName}`
  );

  await uploadBytes(imageRef, file);

  return imageRef.fullPath;
}
