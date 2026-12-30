import { Suspense } from "react";
import Storefront from "@/app/storefront";
export const metadata = { title: "Search | Trug" };
type Props = { searchParams: Promise<{ q?: string | string[] }> };
async function Content(props: Props) {
  const args = await props.searchParams;
  return (
    <Storefront
      route="search"
      term={typeof args.q === "string" ? args.q : ""}
    />
  );
}
export default function Page(props: Props) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
