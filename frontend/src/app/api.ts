import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const client =
  typeof window !== "undefined" && url && key
    ? createClient(url, key, { auth: { detectSessionInUrl: false } })
    : null;
export async function rpc<T>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (!client) throw Error("Missing market configuration");
  const { data, error } = await client
    .schema("trug_api")
    .rpc(name, args)
    .abortSignal(AbortSignal.timeout(12000));
  if (error) throw error;
  return data as T;
}
export type Shop = {
  id: string;
  name: string;
  minimum_order_paise: number;
  delivery_fee_paise: number;
};
export type Product = {
  id: string;
  name: string;
  location_id: string;
  category_id: string;
  image_key: string;
  image_urls?: string[];
  price_paise: number;
  mrp_paise: number;
  unit: string;
  pack_size: number;
  available: boolean;
  description: string;
  allow_instant: boolean;
  allow_subscription?: boolean;
  allow_scheduled: boolean;
};
export async function market(pin: string) {
  const shops = await rpc<Shop[]>("discover_locations", {
    p_city:
      url === "http://127.0.0.1:60321"
        ? process.env.NEXT_PUBLIC_STAGE_CITY || "hyderabad"
        : "hyderabad",
    p_postcode: pin,
  });
  const discovery = rpc<{
    home_layout?: { shelves: string[]; lead_limit: number };
    campaigns: {
      id: string;
      title: string;
      detail: string;
      ends_at: string;
      category_key: string;
    }[];
    category_details: Record<string, { name: string }>;
  }>("market_discovery_v3", { p_postcode: pin }).catch(() => null);
  const times = Promise.all(
    shops.map(async (shop) => {
      const args = { p_location: shop.id, p_postcode: pin };
      const offer = await rpc<{
        eta_minutes: number;
        expires_at?: string;
      } | null>("delivery_offer", args).catch(() => null);
      if (
        offer?.eta_minutes &&
        (!offer.expires_at || Date.parse(offer.expires_at) > Date.now() + 30000)
      )
        return { id: shop.id, minutes: offer.eta_minutes };
      const calendar = await rpc<
        { starts_at: string; cutoff_at: string; state?: string }[]
      >("delivery_calendar", args).catch(() => []);
      const slot = calendar?.find(
        (x) =>
          (!x.state || x.state === "open") &&
          Date.parse(x.cutoff_at) > Date.now() + 30000,
      );
      return { id: shop.id, slot: slot?.starts_at };
    }),
  );
  const batches = await Promise.all(
    shops.map(async (s) => {
      const list: Product[] = [];
      for (;;) {
        const after = list.at(-1)?.id;
        const page = await rpc<Product[]>("catalogue_page", {
          p_location: s.id,
          p_after: after ?? null,
        });
        if (after && page.length && page[0].id <= after)
          throw Error("Invalid cursor");
        list.push(...page.map((p) => ({ ...p, location_id: s.id })));
        if (page.length < 100) return list;
      }
    }),
  );
  return {
    shops,
    discovery: await discovery,
    refreshedAt: Date.now(),
    times: await times,
    products: batches
      .flat()
      .sort((a, b) => Number(b.available) - Number(a.available)),
  };
}
export const money = (n: number) => "₹" + (n / 100).toLocaleString("en-IN");
export function pack(p: Product) {
  const n = p.pack_size;
  return p.unit === "piece"
    ? n + " pc" + (n === 1 ? "" : "s")
    : (n >= 1000 ? n / 1000 : n) +
        " " +
        (p.unit === "gram" ? (n >= 1000 ? "kg" : "g") : n >= 1000 ? "L" : "ml");
}

export type Order = {
  id: string;
  order_number: number;
  payment_status: string;
  payment_method: string;
  status: string;
  total_paise: number;
};
const localTest = url === "http://127.0.0.1:60321";
const gateway = localTest
  ? url + "/functions/v1/trug-razorpay/"
  : url === "https://nkqykmqyvyndikbpobkw.supabase.co"
    ? "https://unpbalwhranarpggvckh.supabase.co/functions/v1/trug-razorpay/"
    : null;
export async function paymentReady() {
  if (!gateway) return false;
  const response = await fetch(gateway + "availability", {
    signal: AbortSignal.timeout(7500),
    redirect: "error",
    cache: "no-store",
  });
  const result = response.ok && (await response.json());
  return (
    result.online === true && result.mode === (localTest ? "test" : "live")
  );
}
export async function pay(id: string) {
  const token = (await client?.auth.getSession())?.data.session?.access_token;
  if (!gateway || !token || !(await paymentReady())) throw Error();
  const response = await fetch(gateway + "checkout", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ order_id: id }),
  });
  const link = response.ok && (await response.json()).checkout_url;
  if (
    typeof link !== "string" ||
    !/^https:\/\/(rzp\.io|razorpay\.com)\/[^\s]{1,240}$/.test(link)
  )
    throw Error();
  if (!localTest) window.location.assign(link);
}
