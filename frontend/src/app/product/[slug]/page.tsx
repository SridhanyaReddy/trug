import { Suspense } from "react";
import Storefront from "@/app/storefront";
export const metadata = { title: "Product | Trug" };
type Props = { params: Promise<{ slug: string }> };
async function Content(props: Props) {
  const args = await props.params;
  return <Storefront route="product" slug={args.slug} />;
}
export default function Page(props: Props) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
