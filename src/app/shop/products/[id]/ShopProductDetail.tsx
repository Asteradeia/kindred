"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getShopProduct, type ShopProduct } from "@/app/data/shopProducts";
import type { MarketplaceProduct } from "@/app/data/marketplace";
import ProductConfiguration from "@/app/marketplace/[id]/ProductConfiguration";
import SecureStorageImage from "@/components/SecureStorageImage";

export default function ShopProductDetail({ productId }: { productId: string }) {
  const [product, setProduct] = useState<ShopProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void getShopProduct(productId).then((value) => {
      if (active) setProduct(value?.status === "published" ? value : null);
    }).catch((loadError: unknown) => {
      console.error("Could not load Shop product:", loadError);
      if (active) setError("This listing could not load. Please try again.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [productId]);

  const basketProduct = useMemo<MarketplaceProduct | null>(() => product ? {
    id: product.id,
    images: product.imagePath ? [product.imagePath] : [],
    title: product.title,
    creator: product.creatorName,
    username: product.creatorUsername,
    description: product.description,
    price: product.price,
    category: product.category,
    type: product.type === "madeToOrder" ? "Made to Order" : "In Stock",
    quantityAvailable: product.type === "madeToOrder" ? 99 : product.quantityAvailable,
    turnaround: product.turnaroundAmount ? `${product.turnaroundAmount} ${product.turnaroundUnit}` : undefined,
    variations: product.variations,
  } : null, [product]);

  if (loading) return <main className="min-h-screen bg-[#faf8f5] p-10"><p role="status">Loading listing…</p></main>;
  if (error || !product || !basketProduct) return <main className="min-h-screen bg-[#faf8f5] p-10 text-[#30283a]"><h1 className="font-serif text-3xl">{error ? "Listing unavailable" : "Shop listing not found"}</h1><p role={error ? "alert" : undefined} className="mt-3 text-sm text-[#827a89]">{error || "This listing may have been removed or paused."}</p><Link href="/shop" className="mt-5 inline-block text-[#75558c] underline">Back to Shop</Link></main>;

  return (
    <main className="min-h-screen bg-[#faf8f5] text-[#30283a]">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <Link href="/shop" className="text-sm text-[#9277a8] hover:underline">← Back to Shop</Link>
        <div className="mt-6 grid gap-8 lg:grid-cols-[1.25fr_0.75fr]">
          <div className="relative min-h-[22rem] overflow-hidden rounded-3xl bg-[#eee8f2]">{product.imagePath ? <SecureStorageImage src={product.imagePath} alt={product.title} className="absolute inset-0 h-full w-full object-cover" /> : <div className="flex h-full min-h-[22rem] items-center justify-center text-6xl text-[#9277a8]">✦</div>}</div>
          <aside className="h-fit rounded-3xl border border-[#e9e3eb] bg-white p-7">
            <span className="rounded-full bg-[#eee8f2] px-3 py-1 text-xs text-[#75558c]">{product.type === "readyMade" ? "Ready-made" : "Made-to-order"}</span>
            <h1 className="mt-5 font-serif text-4xl text-[#59406f]">{product.title}</h1>
            <Link href={`/u/${product.creatorUsername}`} className="mt-2 inline-block text-sm text-[#9277a8] hover:underline">Created by {product.creatorName}</Link>
            <p className="mt-5 whitespace-pre-line text-sm leading-6 text-[#63596b]">{product.description}</p>
            <p className="mt-6 border-t border-[#f0ebf2] pt-5 font-serif text-3xl text-[#59406f]">€{product.price.toFixed(2)}</p>
            <p className="mt-1 text-sm text-[#9277a8]">{product.category}</p>
            {product.type === "readyMade" ? <p className="mt-4 text-sm text-[#75558c]">{product.quantityAvailable > 0 ? `${product.quantityAvailable} available` : "Sold out"}</p> : <p className="mt-4 text-sm text-[#75558c]">Made to order{product.turnaroundAmount ? ` · estimated ${product.turnaroundAmount} ${product.turnaroundUnit}` : ""}</p>}
            <div className="mt-5 border-t border-[#f0ebf2] pt-5"><ProductConfiguration product={basketProduct} /></div>
            <p className="mt-4 text-xs leading-5 text-[#827a89]">Adding a product to your basket is not a payment or a confirmed order.</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
