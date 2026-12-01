"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getPublishedCommissionListings, type CommissionListing } from "@/app/data/commissionData";
import { marketplaceProducts, type MarketplaceProduct } from "@/app/data/marketplace";
import { getPublishedShopProducts, type ShopProduct } from "@/app/data/shopProducts";
import { demoCustomWorkListings } from "@/app/data/demoShop";
import SecureStorageImage from "@/components/SecureStorageImage";

type ShopFilter = "All" | "Ready-made" | "Made-to-order" | "Custom work";
type ShopCard =
  | { kind: "legacyProduct"; id: string; title: string; description: string; price: string; category: string; creator: string; username: string; type: "Ready-made" | "Made-to-order"; href: string; image: string | null; available: string }
  | { kind: "product"; id: string; title: string; description: string; price: string; category: string; creator: string; username: string; type: "Ready-made" | "Made-to-order"; href: string; image: string | null; available: string }
  | { kind: "demoCommission"; id: string; title: string; description: string; price: string; category: string; creator: string; username: string; type: "Custom work"; href: string; image: null; available: string }
  | { kind: "commission"; id: string; title: string; description: string; price: string; category: string; creator: string; username: string; type: "Custom work"; href: string; image: string | null; available: string };

function legacyProductCard(product: MarketplaceProduct): ShopCard {
  return {
    kind: "legacyProduct",
    id: `legacy-${product.id}`,
    title: product.title,
    description: product.description,
    price: `€${product.price.toFixed(2)}`,
    category: product.category,
    creator: product.creator,
    username: product.username,
    type: product.type === "Made to Order" ? "Made-to-order" : "Ready-made",
    href: `/marketplace/${product.id}`,
    image: product.images[0] ?? null,
    available: product.quantityAvailable > 0 ? `${product.quantityAvailable} available` : "Unavailable",
  };
}

function productCard(product: ShopProduct): ShopCard {
  return {
    kind: "product",
    id: product.id,
    title: product.title,
    description: product.description,
    price: `€${product.price.toFixed(2)}`,
    category: product.category,
    creator: product.creatorName,
    username: product.creatorUsername,
    type: product.type === "madeToOrder" ? "Made-to-order" : "Ready-made",
    href: `/shop/products/${product.id}`,
    image: product.imagePath,
    available: product.type === "readyMade" ? `${product.quantityAvailable} in stock` : product.turnaroundAmount ? `Made in ${product.turnaroundAmount} ${product.turnaroundUnit}` : "Made to order",
  };
}

function commissionCard(listing: CommissionListing): ShopCard {
  return {
    kind: "commission",
    id: listing.id,
    title: listing.title,
    description: listing.description,
    price: listing.priceType === "customQuote" ? "Custom quote" : `${listing.priceType === "starting" ? "From " : ""}€${(listing.basePrice ?? listing.startingPrice ?? 0).toFixed(2)}`,
    category: listing.category,
    creator: listing.creatorName,
    username: listing.creatorUsername,
    type: "Custom work",
    href: `/commissions/${listing.id}`,
    image: listing.coverImagePath,
    available: listing.availability === "open" ? "Open for enquiries" : listing.availability === "paused" ? "Temporarily paused" : "Closed",
  };
}

function demoCommissionCard(listing: (typeof demoCustomWorkListings)[number]): ShopCard {
  return {
    kind: "demoCommission",
    id: listing.id,
    title: listing.title,
    description: listing.description,
    price: `From €${listing.price.toFixed(2)}`,
    category: listing.category,
    creator: listing.creator,
    username: listing.username,
    type: "Custom work",
    href: `/commissions/${listing.id}`,
    image: null,
    available: listing.slots > 0 ? `${listing.slots} example openings` : "Closed",
  };
}

function ShopCardView({ item }: { item: ShopCard }) {
  return (
    <article className="overflow-hidden rounded-3xl border border-[#e9e3eb] bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-md">
      <Link href={item.href} className="relative flex h-52 items-center justify-center bg-[#eee8f2] text-5xl text-[#9277a8]">
        {item.image ? item.kind === "legacyProduct" ? <img src={item.image} alt={item.title} className="absolute inset-0 h-full w-full object-cover" /> : <SecureStorageImage src={item.image} alt={item.title} className="absolute inset-0 h-full w-full object-cover" /> : <span aria-hidden="true">{item.type === "Custom work" ? "✿" : "✦"}</span>}
      </Link>
      <div className="p-5">
        <div className="flex flex-wrap gap-2"><span className="rounded-full bg-[#eee8f2] px-3 py-1 text-xs text-[#75558c]">{item.type}</span><span className="rounded-full bg-[#faf8f5] px-3 py-1 text-xs text-[#827a89]">{item.category}</span></div>
        <h2 className="mt-3 font-serif text-xl text-[#59406f]"><Link href={item.href} className="hover:underline">{item.title}</Link></h2>
        <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-[#827a89]">{item.description}</p>
        <Link href={`/u/${item.username}`} className="mt-3 inline-block text-sm text-[#9277a8] hover:underline">by {item.creator}</Link>
        <div className="mt-4 flex items-end justify-between border-t border-[#f0ebf2] pt-4"><div><p className="text-xs text-[#827a89]">{item.type === "Custom work" ? "Estimate" : "Price"}</p><p className="font-semibold text-[#59406f]">{item.price}</p><p className="mt-1 text-xs text-[#827a89]">{item.available}</p></div><Link href={item.href} className="rounded-full bg-[#75558c] px-4 py-2 text-sm text-white">View listing</Link></div>
      </div>
    </article>
  );
}

export default function ShopPage() {
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [commissions, setCommissions] = useState<CommissionListing[]>([]);
  const [filter, setFilter] = useState<ShopFilter>("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([getPublishedShopProducts(), getPublishedCommissionListings()])
      .then(([productResult, commissionResult]) => {
        if (!active) return;
        const errors: string[] = [];
        if (productResult.status === "fulfilled") setProducts(productResult.value);
        else {
          console.error("Could not load Shop products:", productResult.reason);
          errors.push("Products could not load.");
        }
        if (commissionResult.status === "fulfilled") setCommissions(commissionResult.value);
        else {
          console.error("Could not load custom-work listings:", commissionResult.reason);
          errors.push("Custom-work listings could not load.");
        }
        setError(errors.join(" "));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retry]);

  const listings = useMemo(() => {
    const all: ShopCard[] = [
      ...marketplaceProducts.map(legacyProductCard),
      ...demoCustomWorkListings.map(demoCommissionCard),
      ...products.map(productCard),
      ...commissions.map(commissionCard),
    ];
    return filter === "All" ? all : all.filter((item) => item.type === filter);
  }, [commissions, filter, products]);
  const types: ShopFilter[] = ["All", "Ready-made", "Made-to-order", "Custom work"];

  return (
    <main className="min-h-screen bg-[#faf8f5] text-[#30283a]">
      <div className="mx-auto max-w-7xl px-5 py-10">
        <section className="rounded-[2rem] bg-[#eee8f2] px-8 py-12 md:px-14 md:py-16">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-[#9277a8]">The Kindred Shop</p>
          <h1 className="mt-4 max-w-3xl font-serif text-4xl leading-tight text-[#59406f] md:text-6xl">Made by creators.<span className="block italic">Made for you.</span></h1>
          <p className="mt-5 max-w-2xl leading-7 text-[#756780]">Browse finished products, made-to-order pieces and custom work from independent creators.</p>
          <div className="mt-7 flex flex-wrap gap-3"><a href="#browse" className="rounded-full bg-[#75558c] px-6 py-3 text-sm text-white">Browse the Shop</a><Link href="/dashboard/shop" className="rounded-full border border-[#cbb9d8] bg-white/70 px-6 py-3 text-sm text-[#75558c]">Open your Shop dashboard</Link></div>
        </section>
        <section id="browse" className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="font-serif text-3xl text-[#59406f]">Explore listings</h2><p className="mt-2 text-sm text-[#827a89]">Choose a finished product, customise a made-to-order piece, or send an enquiry about custom work.</p></div><span className="text-sm text-[#9277a8]">{listings.length} listings</span></div>
          <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter Shop listings">{types.map((type) => <button key={type} type="button" aria-pressed={filter === type} onClick={() => setFilter(type)} className={`rounded-full px-4 py-2 text-sm ${filter === type ? "bg-[#75558c] text-white" : "border border-[#e5dce9] bg-white text-[#75558c]"}`}>{type === "All" ? "All listings" : type}</button>)}</div>
          {error && <div role="alert" className="mt-5 rounded-2xl bg-red-50 p-4 text-sm text-red-800">{error}<button type="button" className="ml-2 underline" onClick={() => { setLoading(true); setRetry((value) => value + 1); }}>Retry</button></div>}
          {loading && listings.length === marketplaceProducts.length ? <p role="status" className="mt-6 text-sm text-[#827a89]">Loading creator listings…</p> : listings.length ? <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{listings.map((item) => <ShopCardView key={`${item.kind}-${item.id}`} item={item} />)}</div> : <div className="mt-6 rounded-3xl border border-dashed border-[#dcd2e2] bg-white p-12 text-center"><h3 className="font-serif text-xl text-[#59406f]">No listings yet</h3><p className="mt-2 text-sm text-[#827a89]">Try another listing type or check back later.</p></div>}
        </section>
      </div>
    </main>
  );
}
