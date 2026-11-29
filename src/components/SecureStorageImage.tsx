"use client";

import { useEffect, useState } from "react";
import { getBlob, ref } from "firebase/storage";
import { storage } from "@/lib/firebase";

type SecureStorageImageProps = {
  src: string;
  alt: string;
  className?: string;
};

/** Reads Firebase Storage media through the authenticated Storage SDK/rules. */
export default function SecureStorageImage({
  src,
  alt,
  className,
}: SecureStorageImageProps) {
  const [loadedImage, setLoadedImage] = useState<{
    src: string;
    url: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    let loadedUrl: string | null = null;
    void getBlob(ref(storage, src), 5 * 1024 * 1024)
      .then((blob) => {
        if (!active) return;
        loadedUrl = URL.createObjectURL(blob);
        setLoadedImage({ src, url: loadedUrl });
      })
      .catch((error: unknown) => {
        console.error("Could not load protected Storage image:", error);
      });

    return () => {
      active = false;
      if (loadedUrl) URL.revokeObjectURL(loadedUrl);
    };
  }, [src]);

  const objectUrl = loadedImage?.src === src ? loadedImage.url : null;
  if (!objectUrl) {
    return <span aria-hidden="true" className={className} />;
  }

  // The URL is a short-lived in-memory blob created after Storage authorization.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={objectUrl} alt={alt} className={className} />;
}
