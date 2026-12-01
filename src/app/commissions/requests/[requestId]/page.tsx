import CommissionEnquiryPage from "./EnquiryClient";

export default async function Page({
  params,
}: PageProps<"/commissions/requests/[requestId]">) {
  const { requestId } = await params;
  return <CommissionEnquiryPage requestId={requestId} />;
}
