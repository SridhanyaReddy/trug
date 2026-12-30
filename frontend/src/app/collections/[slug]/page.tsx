import { Suspense } from "react";
import Storefront from "@/app/storefront";
export const metadata = { title: "Collection | Trug" };
type Props = { params: Promise<{ slug: string }> };
async function Content(props: Props) {
  const args = await props.params;
  return <Storefront route="collection" slug={args.slug} />;
}
export default function Page(props: Props) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
