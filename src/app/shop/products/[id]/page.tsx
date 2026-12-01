import ShopProductDetail from "./ShopProductDetail";

export default async function ShopProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ShopProductDetail productId={id} />;
}
