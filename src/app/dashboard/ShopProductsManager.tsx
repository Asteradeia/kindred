"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/app/data/AuthContext";
import {
  createShopProduct,
  getCreatorShopProducts,
  setShopProductStatus,
  updateShopProduct,
  uploadShopProductImage,
  type ShopProduct,
  type ShopProductInput,
  type ShopProductType,
} from "@/app/data/shopProducts";
import SecureStorageImage from "@/components/SecureStorageImage";

type ShopProductForm = {
  title: string;
  description: string;
  category: string;
  price: string;
  quantityAvailable: string;
  optionGroupName: string;
  optionValues: string;
  turnaroundAmount: string;
  turnaroundUnit: "days" | "weeks" | "months";
  status: "draft" | "published" | "paused";
};

const EMPTY_FORM: ShopProductForm = {
  title: "",
  description: "",
  category: "",
  price: "",
  quantityAvailable: "1",
  optionGroupName: "",
  optionValues: "",
  turnaroundAmount: "",
  turnaroundUnit: "weeks",
  status: "draft",
};

export default function ShopProductsManager({ type }: { type: ShopProductType }) {
  const { user, profile } = useAuth();
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<ShopProduct | null>(null);
  const [form, setForm] = useState<ShopProductForm>(EMPTY_FORM);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);

  async function loadProducts() {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      setProducts((await getCreatorShopProducts(user.uid)).filter((item) => item.type === type));
    } catch (loadError: unknown) {
      console.error("Could not load creator shop products:", loadError);
      setError("Your Shop listings could not load. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const uid = user?.uid;
    if (!uid) {
      return () => { active = false; };
    }
    getCreatorShopProducts(uid)
      .then((items) => { if (active) setProducts(items.filter((item) => item.type === type)); })
      .catch((loadError: unknown) => {
        console.error("Could not load creator shop products:", loadError);
        if (active) setError("Your Shop listings could not load. Please try again.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.uid, type]);

  function editProduct(product: ShopProduct) {
    setEditing(product);
    setImagePath(product.imagePath);
    setForm({
      title: product.title,
      description: product.description,
      category: product.category,
      price: String(product.price),
      quantityAvailable: String(product.quantityAvailable),
      optionGroupName: product.variations[0]?.name ?? "",
      optionValues: product.variations[0]?.options.join("\n") ?? "",
      turnaroundAmount: product.turnaroundAmount === null ? "" : String(product.turnaroundAmount),
      turnaroundUnit: product.turnaroundUnit ?? "weeks",
      status: product.status,
    });
    setMessage("");
    setError("");
    document.getElementById("shop-product-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetEditor() {
    setEditing(null);
    setImagePath(null);
    setForm(EMPTY_FORM);
    if (imageInput.current) imageInput.current.value = "";
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !profile?.profileComplete) {
      setError("Complete your creator profile before saving a Shop listing.");
      return;
    }
    const formData = new FormData(event.currentTarget);
    const status = formData.get("productStatus") === "published" ? "published" : "draft";
    const file = imageInput.current?.files?.[0] ?? null;
    const variations = form.optionValues.split("\n").map((value) => value.trim()).filter(Boolean);
    const input: ShopProductInput = {
      creatorName: profile.displayName,
      creatorUsername: profile.usernameNormalized,
      title: form.title.trim(),
      description: form.description.trim(),
      imagePath,
      category: form.category.trim(),
      type,
      price: Number(form.price),
      quantityAvailable: type === "readyMade" ? Number(form.quantityAvailable) : 0,
      variations: form.optionGroupName.trim() && variations.length
        ? [{ name: form.optionGroupName.trim(), options: variations }]
        : [],
      turnaroundAmount: type === "madeToOrder" && form.turnaroundAmount ? Number(form.turnaroundAmount) : null,
      turnaroundUnit: type === "madeToOrder" && form.turnaroundAmount ? form.turnaroundUnit : null,
      status,
    };

    setSaving(true);
    setError("");
    setMessage("");
    try {
      let productId = editing?.id;
      if (editing) {
        if (file) input.imagePath = await uploadShopProductImage(user.uid, editing.id, file);
        await updateShopProduct(user.uid, editing.id, input);
      } else {
        productId = await createShopProduct(user.uid, { ...input, status: "draft" });
        if (file && productId) {
          input.imagePath = await uploadShopProductImage(user.uid, productId, file);
          await updateShopProduct(user.uid, productId, { ...input, status: "draft" });
        }
        if (status === "published" && productId) await setShopProductStatus(user.uid, productId, "published");
      }
      setMessage(status === "published" ? "Your Shop listing is published." : "Your listing has been saved as a draft.");
      resetEditor();
      await loadProducts();
    } catch (saveError: unknown) {
      console.error("Could not save Shop listing:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Your listing could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(product: ShopProduct) {
    if (!user) return;
    setError("");
    try {
      await setShopProductStatus(user.uid, product.id, product.status === "published" ? "paused" : "published");
      await loadProducts();
    } catch (statusError: unknown) {
      console.error("Could not update Shop listing status:", statusError);
      setError("The listing status could not be changed.");
    }
  }

  const typeLabel = type === "readyMade" ? "Ready-made" : "Made-to-order";

  return (
    <div className="space-y-6">
      <section id="shop-product-editor" className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#a098a5]">{typeLabel} products</p>
        <h2 className="mt-2 font-serif text-xl text-[#30283a]">{editing ? "Edit product listing" : `Create ${typeLabel.toLowerCase()} listing`}</h2>
        <p className="mt-2 text-sm text-[#827a89]">{type === "readyMade" ? "Finished products with stock ready to send." : "Products made to order with your listed choices and an estimated turnaround."}</p>
        {message && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}
        {error && <div role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}<button type="button" className="ml-2 underline" onClick={() => void loadProducts()}>Try again</button></div>}
        <form onSubmit={saveProduct} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm text-[#62596b]">Title<input required maxLength={100} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
          <label className="text-sm text-[#62596b]">Category<input required maxLength={60} value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
          <label className="text-sm text-[#62596b] sm:col-span-2">Description<textarea maxLength={5000} rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
          <label className="text-sm text-[#62596b]">Price (€)<input required type="number" min="0" max="1000000" step="0.01" value={form.price} onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
          {type === "readyMade" ? <label className="text-sm text-[#62596b]">Available stock<input required type="number" min="0" max="100000" step="1" value={form.quantityAvailable} onChange={(event) => setForm((current) => ({ ...current, quantityAvailable: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label> : <>
            <label className="text-sm text-[#62596b]">Estimated turnaround<input type="number" min="1" max="365" step="1" value={form.turnaroundAmount} onChange={(event) => setForm((current) => ({ ...current, turnaroundAmount: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
            <label className="text-sm text-[#62596b]">Turnaround unit<select value={form.turnaroundUnit} onChange={(event) => setForm((current) => ({ ...current, turnaroundUnit: event.target.value as typeof current.turnaroundUnit }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] bg-white px-3 py-2.5"><option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option></select></label>
            <label className="text-sm text-[#62596b]">Option group<input maxLength={60} placeholder="e.g. Colour" value={form.optionGroupName} onChange={(event) => setForm((current) => ({ ...current, optionGroupName: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
            <label className="text-sm text-[#62596b]">Choices, one per line<textarea maxLength={1000} rows={3} value={form.optionValues} onChange={(event) => setForm((current) => ({ ...current, optionValues: event.target.value }))} className="mt-1 w-full rounded-xl border border-[#e9e3eb] px-3 py-2.5" /></label>
          </>}
          <label className="text-sm text-[#62596b] sm:col-span-2">Cover image<input ref={imageInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="mt-1 block w-full text-sm" />{imagePath && <SecureStorageImage src={imagePath} alt="Current product cover" className="mt-3 h-40 rounded-xl object-cover" />}</label>
          <div className="flex flex-wrap gap-3 sm:col-span-2"><button type="submit" name="productStatus" value="draft" disabled={saving || !profile?.profileComplete} className="min-h-11 rounded-full border border-[#dcd2e2] px-5 text-sm text-[#75558c] disabled:opacity-50">Save draft</button><button type="submit" name="productStatus" value="published" disabled={saving || !profile?.profileComplete} className="min-h-11 rounded-full bg-[#75558c] px-5 text-sm text-white disabled:opacity-50">{saving ? "Saving…" : "Publish listing"}</button>{editing && <button type="button" onClick={resetEditor} className="min-h-11 px-4 text-sm text-[#827a89] underline">Cancel edit</button>}</div>
          {!profile?.profileComplete && <p className="text-xs text-[#827a89] sm:col-span-2">Complete your creator profile before publishing a listing.</p>}
        </form>
      </section>

      <section className="rounded-3xl border border-[#e9e3eb] bg-white p-6">
        <h2 className="font-serif text-xl text-[#30283a]">Your {typeLabel.toLowerCase()} listings</h2>
        {loading ? <p role="status" className="mt-4 text-sm text-[#827a89]">Loading listings…</p> : products.length === 0 ? <p className="mt-4 rounded-xl bg-[#faf8f5] p-4 text-sm text-[#827a89]">You have no {typeLabel.toLowerCase()} listings yet.</p> : <div className="mt-4 space-y-3">{products.map((product) => <article key={product.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#faf8f5] p-4"><div className="flex min-w-0 items-center gap-3">{product.imagePath && <SecureStorageImage src={product.imagePath} alt="" className="h-14 w-14 rounded-lg object-cover" />}<div><h3 className="font-medium text-[#59406f]">{product.title}</h3><p className="text-xs text-[#827a89]">{product.status} · €{product.price.toFixed(2)}{type === "readyMade" ? ` · ${product.quantityAvailable} in stock` : ""}</p></div></div><div className="flex gap-3 text-sm"><button type="button" onClick={() => editProduct(product)} className="text-[#75558c] underline">Edit</button><button type="button" onClick={() => void toggleStatus(product)} className="text-[#75558c] underline">{product.status === "published" ? "Pause" : "Publish"}</button>{product.status === "published" && <Link href={`/shop/products/${product.id}`} className="text-[#75558c] underline">View</Link>}</div></article>)}</div>}
      </section>
    </div>
  );
}
