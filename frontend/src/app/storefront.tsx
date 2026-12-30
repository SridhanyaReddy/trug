"use client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  ArrowRight,
  ChevronDown,
  MapPin,
  Search,
  ShoppingBag,
  UserRound,
  Plus,
  Minus,
  X,
  Leaf,
  Heart,
  Store,
} from "lucide-react";
import { client, market, money, pack, rpc, type Product } from "./api";

import { Login, Customer, Repeat, titles, type Screen } from "./customer";
import Checkout from "./checkout";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  House,
  Shapes,
  Tags,
  ShoppingBasket,
  Package,
  Repeat2,
  ChevronRight,
  ArrowUpRight,
} from "lucide-react";
import Image from "next/image";
const names: Record<string, string> = {
  produce: "Vegetables",
  fruit: "Fruits",
  dairy: "Dairy & eggs",
  pantry: "Pantry",
  bakery: "Bakery",
  snacks: "Snacks",
  eggs: "Eggs",
};
const label = (s: string) =>
  names[s] || s.replace(/^custom-/, "").replaceAll("-", " ");
const photo = (p: Product) =>
  p.image_urls?.find((x) => x.startsWith("https://")) ||
  (/^(avocado|banana|bread|eggs|makhana|milk|rice|tomato|butter|paneer|dal|carrots|brinjal|lettuce|chillies)$/.test(
    p.image_key,
  )
    ? "/market/" + p.image_key + ".webp"
    : "");
function Picture({ p }: { p: Product }) {
  return photo(p) ? (
    <Image unoptimized src={photo(p)} alt={p.name} width={240} height={200} />
  ) : (
    <ShoppingBag size={44} />
  );
}
type Bag = Record<string, number>;
type Shopping = {
  owner?: string | null;
  address?: { postcode: string };
  bags?: {
    locationId: string;
    mode: string;
    lines: { skuId: string; packs: number }[];
  }[];
};
const storageKey = "@trug/shopping-v1";
function readShopping(id?: string): Shopping {
  const old = JSON.parse(localStorage.getItem(storageKey) || "{}");
  return !old.owner || old.owner === id ? old : {};
}
type Panel = Screen | "location" | "bag" | "product" | "";
export type Route =
  | Exclude<Panel, "">
  | "home"
  | "shop"
  | "categories"
  | "category"
  | "shops"
  | "store"
  | "saved"
  | "deals"
  | "collections"
  | "collection"
  | "search";
const nav = [
  ["/", "Home", House],
  ["/shop", "Shop all", ShoppingBasket],
  ["/categories", "Categories", Shapes],
  ["/deals", "Deals", Tags],
  ["/shops", "Local stores", Store],
  ["/saved", "Saved", Heart],
  ["/orders", "Orders", Package],
  ["/subscriptions", "Subscriptions", Repeat2],
] as const;
export default function Storefront({
  route,
  slug = "",
  term = "",
}: {
  route: Route;
  slug?: string;
  term?: string;
}) {
  const router = useRouter();
  const panel: Panel =
    route in titles || ["location", "bag", "product"].includes(route)
      ? (route as Panel)
      : "";
  const selected = route === "product" ? slug : "";
  const category = route === "category" ? slug : "";
  const onlySaved = route === "saved";
  const home = route === "home";
  const [sort, order] = useState("default"),
    [available, stock] = useState(false);
  const [ready, markReady] = useState(false);
  const [query, search] = useState(term);
  const [saved, save] = useState<string[]>([]);

  const [pin, setPin] = useState("500050"),
    [data, setData] = useState<Awaited<ReturnType<typeof market>>>(),
    [failed, setFailed] = useState(false),
    [version, reload] = useState(0);
  const [bag, setBag] = useState<Bag>({}),
    [user, setUser] = useState<User | null>(null),
    [error, message] = useState("");

  useEffect(() => {
    function restore(id?: string) {
      try {
        const state = readShopping(id);
        const code =
          state.address?.postcode || localStorage.getItem("trug-pin");
        if (code && /^\d{6}$/.test(code)) setPin(code);
        const current = state.bags?.find(
          (b) => b.mode === "flexible" && b.lines.length,
        );
        setBag(
          current
            ? Object.fromEntries(current.lines.map((x) => [x.skuId, x.packs]))
            : JSON.parse(localStorage.getItem("trug-bag") || "{}"),
        );
        save(id ? [] : JSON.parse(localStorage.getItem("trug-saved") || "[]"));
      } catch {
        setBag({});
      }
    }
    const sub = client?.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      markReady(true);
      if (event === "INITIAL_SESSION" || event === "SIGNED_OUT")
        restore(session?.user.id);
    });
    const resume = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    const retry = () =>
      message("Payment could not open. Select the order to resume payment.");
    window.addEventListener("trug-payment-retry", retry);
    window.addEventListener("pageshow", resume);
    return () => {
      sub?.data.subscription.unsubscribe();
      window.removeEventListener("trug-payment-retry", retry);
      window.removeEventListener("pageshow", resume);
    };
  }, []);
  useEffect(() => {
    let active = true,
      running = false,
      pending = false;
    async function refresh() {
      if (!active || document.hidden) return;
      if (running) {
        pending = true;
        return;
      }
      running = true;
      try {
        const next = await market(pin);
        if (active) {
          setData(next);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        running = false;
        if (pending) {
          pending = false;
          void refresh();
        }
      }
    }
    void refresh();
    const channel = client
      ?.channel("trug:market:" + pin, { config: { private: true } })
      .on("broadcast", { event: "*" }, refresh)
      .subscribe();
    const globalChannel = client
      ?.channel("trug:discovery", { config: { private: true } })
      .on("broadcast", { event: "*" }, refresh)
      .subscribe();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
      if (globalChannel) void client?.removeChannel(globalChannel);
      if (channel) void client?.removeChannel(channel);
    };
  }, [pin, version, user?.id]);
  const actor = user?.id;
  useEffect(() => {
    if (!actor) return;
    let active = true;
    const refresh = () =>
      rpc<{ product?: Product }[]>("customer_wishlist_products", {
        p_postcode: pin,
      })
        .then((rows) => {
          if (active)
            save(rows.flatMap((row) => (row.product ? [row.product.id] : [])));
        })
        .catch(() => {});
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [actor, pin]);

  function open(next: Panel) {
    router.push("/" + next);
  }
  function continueShopping() {
    if (!shop || failed || !items.length || items.some((p) => !p.available))
      return;
    if (changeBag(bag)) open("checkout");
  }
  function changeBag(next: Bag, code = pin) {
    try {
      const old = readShopping(actor);
      const bags = old.bags ?? [];
      const current = bags.findIndex(
        (b) => b.mode === "flexible" && b.lines.length,
      );
      const lines = Object.entries(next).map(([skuId, packs]) => ({
        skuId,
        packs,
      }));
      const locationId = products.find(
        (p) => p.id === lines[0]?.skuId,
      )?.location_id;
      if (lines.length > 30 || (!locationId && lines.length)) throw Error();
      if (current >= 0) bags.splice(current, 1);
      if (locationId) bags.unshift({ locationId, mode: "flexible", lines });
      if (bags.length > 36) throw Error();
      const address =
        old.address?.postcode === code
          ? old.address
          : {
              id: "web-pin",
              postcode: code,
              label: "Hyderabad",
              line: "",
              locality: "Hyderabad",
            };
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          ...old,
          address,
          bags,
          owner: actor ?? null,
          followDeviceLocation: false,
        }),
      );
      localStorage.removeItem("trug-bag");
      setBag(next);
      return true;
    } catch {
      message(
        "Unable to save this bag. Check browser storage and the 30 item limit.",
      );

      return false;
    }
  }
  const products = data?.products ?? [],
    cats = Array.from(new Set(products.map((p) => p.category_id)));
  const items = products.filter((p) => bag[p.id] > 0),
    count = items.reduce((n, p) => n + bag[p.id], 0),
    total = items.reduce((n, p) => n + p.price_paise * bag[p.id], 0);
  const shop = data?.shops.find((s) => s.id === items[0]?.location_id);
  const product = products.find((p) => p.id === selected);
  const discovery = data?.discovery;
  const groups: Record<string, [string, string[]]> = {
    "fresh-today": ["Fresh today", ["produce", "fruit"]],
    "breakfast-staples": ["Breakfast staples", ["dairy", "eggs", "bakery"]],
    "pantry-shelf": ["The pantry shelf", ["pantry", "snacks"]],
    "everyday-essentials": [
      "Everyday essentials",
      ["meat", "pharmacy", "stationery", "other"],
    ],
  };
  const tally = (n: number) => (n === 1 ? "1 item" : n + " items");
  const pretty = (key: string) =>
    discovery?.category_details?.[key]?.name || label(key);
  const collections = Object.entries(groups).filter(([, g]) =>
    products.some((p) => g[1].includes(p.category_id)),
  );
  const store = data?.shops.find((x) => x.id === slug);
  const deals = products.filter(
    (p) => p.available && p.mrp_paise > p.price_paise,
  );
  const budget = products
    .filter((p) => p.available && p.price_paise < 10000 && !deals.includes(p))
    .sort((a, b) => a.price_paise - b.price_paise);
  const visible = products.filter(
    (p) =>
      (!available || p.available) &&
      (route !== "store" || p.location_id === slug) &&
      (route !== "deals" || deals.includes(p) || budget.includes(p)) &&
      (route !== "collection" || groups[slug]?.[1]?.includes(p.category_id)) &&
      (!category || category === p.category_id) &&
      (!onlySaved || saved.includes(p.id)) &&
      (p.name + " " + pretty(p.category_id))
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  );
  if (sort === "low") visible.sort((a, b) => a.price_paise - b.price_paise);
  if (sort === "high") visible.sort((a, b) => b.price_paise - a.price_paise);
  if (sort === "saving")
    visible.sort(
      (a, b) => b.mrp_paise - b.price_paise - (a.mrp_paise - a.price_paise),
    );
  const sections: { title: string; detail: string; products: Product[] }[] = [];
  const used = new Set<string>();
  function shelf(title: string, detail: string, ids: string[]) {
    const rows = visible.filter(
      (p) => ids.includes(p.category_id) && !used.has(p.id),
    );
    if (rows.length) sections.push({ title, detail, products: rows });
    rows.forEach((p) => used.add(p.id));
  }
  if (home) {
    for (const campaign of discovery?.campaigns ?? [])
      if (Date.parse(campaign.ends_at) > (data?.refreshedAt ?? 0))
        shelf(campaign.title, campaign.detail, [campaign.category_key]);
    for (const key of discovery?.home_layout?.shelves ?? Object.keys(groups))
      if (groups[key]) shelf(groups[key][0], "", groups[key][1]);
  }
  shelf(
    category
      ? discovery?.category_details?.[category]?.name || label(category)
      : "Products",
    "",
    cats,
  );
  function promiseFor(id?: string) {
    if (failed || !data) return "";
    const times = data.times.filter((t) => !id || t.id === id);
    const eta = Math.min(...times.map((t) => t.minutes || Infinity));
    if (isFinite(eta)) return "Delivery in ~" + eta + " min";
    const slot = times.flatMap((t) => (t.slot ? [t.slot] : [])).sort()[0];
    return slot
      ? "Next slot · " +
          new Date(slot).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            weekday: "short",
            hour: "numeric",
            minute: "2-digit",
          })
      : "";
  }
  function browse() {
    router.push("/shop");
  }
  function quantity(p: Product) {
    const n = bag[p.id] || 0;
    function adjust(delta: number) {
      if (shop && shop.id !== p.location_id) {
        if (
          !confirm(
            "Start a new bag for this shop? This will clear your current bag.",
          )
        )
          return;
        changeBag({ [p.id]: 1 });
        return;
      }
      const next = { ...bag, [p.id]: n + delta };
      if (!next[p.id]) delete next[p.id];
      changeBag(next);
    }
    return n ? (
      <div className="counter">
        <button aria-label={"Remove " + p.name} onClick={() => adjust(-1)}>
          <Minus />
        </button>
        {n}
        <button
          aria-label={"Add another " + p.name}
          disabled={!p.available || n >= 99}
          onClick={() => adjust(1)}
        >
          <Plus />
        </button>
      </div>
    ) : (
      <button className="add" disabled={!p.available} onClick={() => adjust(1)}>
        {p.available ? (
          <>
            Add <Plus />
          </>
        ) : (
          "Sold out"
        )}
      </button>
    );
  }
  function grid(rows: Product[]) {
    return (
      <div className="grid">
        {rows.map((p) => (
          <article key={p.id}>
            <Link className="photo" href={"/product/" + p.id}>
              <Picture p={p} />
            </Link>
            {p.mrp_paise > p.price_paise && (
              <strong>
                {Math.round(100 * (1 - p.price_paise / p.mrp_paise))}% OFF
              </strong>
            )}
            <button
              className="heart"
              aria-label={"Save " + p.name}
              aria-pressed={saved.includes(p.id)}
              onClick={() => {
                const next = saved.includes(p.id)
                  ? saved.filter((x) => x !== p.id)
                  : [...saved, p.id];
                if (actor) {
                  void rpc("set_wishlist_product", {
                    p_location: p.location_id,
                    p_sku: p.id,
                    p_saved: next.includes(p.id),
                  })
                    .then(() => save(next))
                    .catch(() => {
                      message("Unable to update saved items.");
                    });
                  return;
                }
                save(next);
                localStorage.setItem("trug-saved", JSON.stringify(next));
              }}
            >
              <Heart fill={saved.includes(p.id) ? "currentColor" : "none"} />
            </button>
            <Link className="name" href={"/product/" + p.id}>
              {p.name}
            </Link>
            <small>
              {pack(p)}
              {data &&
                data.shops.length > 1 &&
                " · " + data.shops.find((s) => s.id === p.location_id)?.name}
            </small>
            <div className="row">
              <div>
                {money(p.price_paise)}{" "}
                {p.mrp_paise > p.price_paise && <del>{money(p.mrp_paise)}</del>}
              </div>
              {quantity(p)}
            </div>
          </article>
        ))}
      </div>
    );
  }
  const heading = {
    home: "Home",
    shop: "All groceries",
    categories: "Shop by category",
    category: pretty(slug),
    store: store?.name || "Store",
    shops: "Local stores",
    deals: "Deals & budget picks",
    saved: "Saved items",
    collection: groups[slug]?.[0] || "Collection",
    collections: "Collections",
    search: term ? "Results for “" + term + "”" : "Search groceries",
    bag: "My bag",
    location: "Delivery area",
    product: product?.name || "Product",
    ...titles,
  }[route];
  const status = failed ? (
    <p role="alert">
      Couldn’t refresh availability.{" "}
      <button onClick={() => reload((v) => v + 1)}>Retry</button>
    </p>
  ) : !data ? (
    <p role="status">Finding nearby shops…</p>
  ) : null;
  const tiles = (
    <div className="categoryTiles">
      {cats.map((c) => (
        <Link key={c} href={"/categories/" + c}>
          <Picture p={products.find((p) => p.category_id === c)!} />
          <span>
            {pretty(c)}
            <small>
              {tally(products.filter((p) => p.category_id === c).length)}
            </small>
          </span>
          <ChevronRight size={16} />
        </Link>
      ))}
    </div>
  );
  const edits = (
    <div className="edits">
      {collections.map(([key, [title, ids]]) => (
        <Link key={key} href={"/collections/" + key}>
          <Image
            unoptimized
            src={
              "/market/" +
              (key === "fresh-today"
                ? "edit-mango"
                : key === "breakfast-staples"
                  ? "edit-breakfast"
                  : "edit-savings") +
              ".webp"
            }
            alt=""
            width={190}
            height={190}
          />
          <div>
            <small>
              {tally(
                products.filter((p) => ids.includes(p.category_id)).length,
              )}
            </small>
            <h3>{title}</h3>
            <span>
              Explore <ArrowRight size={16} />
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
  const stores = (
    <div className="storeList">
      {data?.shops.map((x) => (
        <Link key={x.id} href={"/shops/" + x.id}>
          <Image
            unoptimized
            src="/market/edit-delivery.webp"
            alt=""
            width={105}
            height={105}
          />
          <div>
            <h3>{x.name}</h3>
            <small>Hyderabad · {pin}</small>
            <p>{promiseFor(x.id) || "Check delivery at checkout"}</p>
          </div>
          <ArrowUpRight />
        </Link>
      ))}
    </div>
  );
  const account = panel in titles && panel !== "checkout";
  return (
    <>
      {" "}
      <header>
        <div className="wrap bar">
          <Link href="/">
            {" "}
            <Image
              src="/market/trug.png"
              alt="Trug home"
              width={104}
              height={44}
              unoptimized
            />
          </Link>
          <button className="location" onClick={() => open("location")}>
            <MapPin />
            <span>
              <small>{promiseFor() || "Deliver to"}</small>Hyderabad, {pin}
            </span>
            <ChevronDown size={16} />
          </button>
          <form
            className="search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              router.push("/search?q=" + encodeURIComponent(query.trim()));
            }}
          >
            <button aria-label="Submit search">
              <Search />
            </button>
            <input
              aria-label="Search groceries"
              placeholder="Search for groceries"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  search("");
                  if (route === "search") browse();
                }}
              >
                <X />
              </button>
            )}
            {query.trim() && query !== term && (
              <div className="suggestions">
                {products
                  .filter((p) =>
                    (p.name + " " + pretty(p.category_id))
                      .toLowerCase()
                      .includes(query.trim().toLowerCase()),
                  )
                  .slice(0, 5)
                  .map((p) => (
                    <Link href={"/product/" + p.id} key={p.id}>
                      <Picture p={p} />
                      {p.name}
                      <small>{money(p.price_paise)}</small>
                    </Link>
                  ))}
                <button type="submit">
                  Search for “{query}” <ArrowRight size={16} />
                </button>
              </div>
            )}
          </form>
          <button
            className="account"
            aria-label="Account"
            onClick={() => open("account")}
          >
            <UserRound />
            <span>{user ? "Account" : "Sign in"}</span>
          </button>
          <button
            className="solid"
            aria-label={"Bag, " + count + " items"}
            onClick={() => open("bag")}
          >
            <ShoppingBag />
            <span>My bag</span>
            <b>{count}</b>
          </button>
        </div>
        <div className="wrap topnav">
          {nav.map(([path, title, Icon]) => (
            <Link
              key={path}
              href={path}
              aria-current={
                (
                  home
                    ? path === "/"
                    : path === "/" + route ||
                      (route === "category" && path === "/categories") ||
                      (route === "store" && path === "/shops")
                )
                  ? "page"
                  : undefined
              }
            >
              <Icon size={17} />
              {title}
            </Link>
          ))}
        </div>
      </header>
      <main className="wrap">
        {error && <p role="alert">{error}</p>}
        {!home && (
          <div className="crumb">
            <Link href="/">Home</Link>
            <ChevronRight size={14} />
            {route === "product" && (
              <>
                <Link href="/shop">Shop</Link>
                <ChevronRight size={14} />
              </>
            )}
            {heading}
          </div>
        )}
        {home ? (
          <>
            {" "}
            <section className="hero">
              <div className="eyebrow">
                <Leaf size={17} /> {promiseFor() || "LOCAL MARKET"}
              </div>
              <h1>
                Fresh groceries,
                <br />
                <em>right to your door.</em>
              </h1>
              <button className="solid" onClick={() => browse()}>
                Shop now <ArrowRight />
              </button>
            </section>
            <div className="heading">
              <h2>Shop by category</h2>
              <Link href="/categories">
                See all <ArrowRight />
              </Link>
            </div>
            {status}
            {tiles}
            {data && !products.length && (
              <Link href="/location">
                No products here · Change delivery area
              </Link>
            )}
            {collections.length > 0 && (
              <>
                <div className="heading">
                  <h2>Market collections</h2>
                  <Link href="/collections">
                    View all <ArrowRight />
                  </Link>
                </div>
                {edits}
              </>
            )}
            {deals.length > 0 && (
              <>
                <div className="heading">
                  <h2>Today’s deals</h2>
                  <Link href="/deals">
                    All deals <ArrowRight />
                  </Link>
                </div>
                {grid(deals.slice(0, 5))}
              </>
            )}
            {sections.map((section, index) => (
              <section className="shelf" key={index}>
                <div className="heading">
                  <h2>{section.title}</h2>
                  <Link
                    href={
                      Object.entries(groups).find(
                        ([, v]) => v[0] === section.title,
                      )
                        ? "/collections/" +
                          Object.keys(groups).find(
                            (k) => groups[k][0] === section.title,
                          )
                        : "/shop"
                    }
                  >
                    Shop more <ArrowRight />
                  </Link>
                </div>
                {section.detail && <p>{section.detail}</p>}
                {grid(section.products.slice(0, 5))}
              </section>
            ))}
            <div className="heading">
              <h2>Near you</h2>
              <Link href="/shops">
                Local stores <ArrowRight />
              </Link>
            </div>
            {stores}
            {budget.length > 0 && (
              <>
                <div className="heading">
                  <h2>Under ₹100</h2>
                  <Link href="/deals">
                    Budget picks <ArrowRight />
                  </Link>
                </div>
                {grid(budget.slice(0, 5))}
              </>
            )}
            <div className="repeatBanner">
              <Repeat2 size={36} />
              <div>
                <h2>Make it a regular delivery</h2>
                <p>Manage repeat orders and upcoming deliveries.</p>
              </div>
              <Link href="/subscriptions">
                Subscriptions <ArrowRight size={18} />
              </Link>
            </div>
          </>
        ) : panel ? (
          <>
            <div
              className={
                "workspace " +
                (route === "product"
                  ? "detail"
                  : account
                    ? "member"
                    : "purchase")
              }
            >
              {account ? (
                <aside>
                  <h3>My Trug</h3>
                  {(Object.keys(titles) as Screen[])
                    .filter((s) => s !== "checkout")
                    .map((s) => (
                      <Link
                        key={s}
                        aria-current={s === panel ? "page" : undefined}
                        href={"/" + s}
                      >
                        {titles[s]}
                        <ChevronRight size={15} />
                      </Link>
                    ))}
                </aside>
              ) : (
                route !== "product" && (
                  <aside>
                    <Image
                      src={
                        "/market/" +
                        (panel === "location"
                          ? "edit-delivery"
                          : "edit-savings") +
                        ".webp"
                      }
                      width={130}
                      height={130}
                      unoptimized
                      alt=""
                    />
                    <h3>Hyderabad · {pin}</h3>
                    <small>
                      {promiseFor(shop?.id) || "Choose delivery at checkout"}
                    </small>
                    <Link href={panel === "checkout" ? "/bag" : "/shop"}>
                      {panel === "checkout"
                        ? "Review bag"
                        : "Continue shopping"}{" "}
                      <ArrowRight size={16} />
                    </Link>
                  </aside>
                )
              )}
              <section className="drawer">
                {route !== "product" && <h1>{heading}</h1>}
                {!ready ||
                (!data && ["product", "bag", "checkout"].includes(panel)) ? (
                  status || <p>Loading…</p>
                ) : panel === "product" && !product ? (
                  <Link href="/shop">
                    Product unavailable here · Browse groceries
                  </Link>
                ) : (
                  <>
                    {" "}
                    {panel !== "location" &&
                      panel !== "product" &&
                      panel !== "bag" &&
                      (!user ? (
                        <Login />
                      ) : panel === "checkout" ? (
                        shop &&
                        !failed &&
                        items.length > 0 &&
                        items.every((p) => p.available) ? (
                          <Checkout
                            key={user.id + shop.id}
                            {...{ user, shop, items, total, pin, bag }}
                            done={() => {
                              changeBag({});
                              open("orders");
                            }}
                          />
                        ) : (
                          <p>Please check the items in your bag.</p>
                        )
                      ) : (
                        <Customer
                          key={user.id + panel}
                          screen={panel}
                          user={user}
                          pin={pin}
                          go={open}
                          orderId={route === "orders" ? slug : ""}
                        />
                      ))}
                    {panel === "location" && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const code = String(
                            new FormData(e.currentTarget).get("pin"),
                          );
                          if (code !== pin) {
                            if (
                              count &&
                              !confirm(
                                "Changing delivery area clears your bag. Continue?",
                              )
                            )
                              return;
                            if (!changeBag({}, code)) return;
                            setData(undefined);
                            setFailed(false);
                            setPin(code);
                            localStorage.setItem("trug-pin", code);
                          }
                          router.push("/");
                        }}
                      >
                        <p>
                          Enter your Hyderabad PIN to see nearby stores and
                          current stock.
                        </p>
                        <input
                          required
                          name="pin"
                          pattern="[1-9][0-9]{5}"
                          inputMode="numeric"
                          defaultValue={pin}
                        />
                        <button className="solid">Check availability</button>
                      </form>
                    )}
                    {panel === "product" && product && (
                      <>
                        <div className="mainPhoto">
                          <Picture p={product} />
                        </div>
                        <div className="productInfo">
                          <Link href={"/categories/" + product.category_id}>
                            {pretty(product.category_id)}{" "}
                            <ChevronRight size={14} />
                          </Link>
                          <h1>{product.name}</h1>
                          <p>{product.description}</p>
                          {product.allow_subscription && user && (
                            <details>
                              <summary>Set up recurring deliveries</summary>
                              <Repeat
                                sku={product.id}
                                shop={product.location_id}
                                pin={pin}
                                done={() => open("subscriptions")}
                              />
                            </details>
                          )}
                          <small>{promiseFor(product.location_id)}</small>{" "}
                          <small>
                            {pack(product)} ·{" "}
                            {
                              data?.shops.find(
                                (s) => s.id === product.location_id,
                              )?.name
                            }
                          </small>
                          <div className="row">
                            {money(product.price_paise)}
                            {quantity(product)}
                          </div>
                          {bag[product.id] > 0 && (
                            <button
                              className="solid"
                              onClick={() => open("bag")}
                            >
                              View bag
                            </button>
                          )}
                        </div>
                      </>
                    )}{" "}
                    {panel === "bag" &&
                      (!count ? (
                        <>
                          <p>Your bag is empty.</p>

                          <button
                            className="solid"
                            onClick={() => {
                              router.push("/shop");
                            }}
                          >
                            Shop groceries
                          </button>
                        </>
                      ) : (
                        <>
                          <p>
                            {promiseFor(shop?.id)} {shop?.name} · Hyderabad,{" "}
                            {pin}
                          </p>
                          {items.map((p) => (
                            <div className="line" key={p.id}>
                              <Picture p={p} />
                              <div>
                                {p.name}
                                <small>
                                  {pack(p)} ·{" "}
                                  {p.available
                                    ? money(p.price_paise * bag[p.id])
                                    : "Sold out"}
                                </small>
                              </div>
                              {quantity(p)}
                            </div>
                          ))}
                          <div className="row">
                            Subtotal <b>{money(total)}</b>
                          </div>
                          <button
                            className="solid"
                            disabled={failed || items.some((p) => !p.available)}
                            onClick={continueShopping}
                          >
                            {failed
                              ? "Waiting for stock update"
                              : user
                                ? "Continue to checkout"
                                : "Sign in to checkout"}{" "}
                            <ArrowRight />
                          </button>
                        </>
                      ))}
                  </>
                )}
              </section>
            </div>
            {product && (
              <>
                <div className="heading">
                  <h2>More from the market</h2>
                  <Link href="/shop">
                    Shop all <ArrowRight />
                  </Link>
                </div>
                {grid(products.filter((x) => x.id !== product.id).slice(0, 5))}
              </>
            )}
          </>
        ) : (
          <>
            <div className="heading">
              <h1>{heading}</h1>
            </div>
            {status}
            {data && !products.length && (
              <Link href="/location">Change delivery area</Link>
            )}
            {route === "categories" ? (
              <>
                {tiles}
                {edits}
              </>
            ) : route === "collections" ? (
              edits
            ) : route === "shops" ? (
              stores
            ) : (
              <>
                <div className="tools">
                  <label>
                    <input
                      type="checkbox"
                      checked={available}
                      onChange={(e) => stock(e.target.checked)}
                    />{" "}
                    In stock only
                  </label>
                  <select
                    aria-label="Sort products"
                    value={sort}
                    onChange={(e) => order(e.target.value)}
                  >
                    <option value="default">Recommended</option>
                    <option value="low">Price · low to high</option>
                    <option value="high">Price · high to low</option>
                    <option value="saving">Biggest savings</option>
                  </select>
                </div>
                {data &&
                  (!visible.length ? (
                    <p>
                      {onlySaved
                        ? "Tap a heart to save items."
                        : route === "deals"
                          ? "No offers available in this area."
                          : "No matching groceries."}{" "}
                      <Link href="/shop">Browse all groceries</Link>
                    </p>
                  ) : route === "deals" ? (
                    <>
                      {visible.some((p) => deals.includes(p)) && (
                        <>
                          <div className="heading">
                            <h2>Price drops</h2>
                          </div>
                          {grid(visible.filter((p) => deals.includes(p)))}
                        </>
                      )}
                      {visible.some((p) => budget.includes(p)) && (
                        <>
                          <div className="heading">
                            <h2>Under ₹100</h2>
                          </div>
                          {grid(visible.filter((p) => budget.includes(p)))}
                        </>
                      )}
                    </>
                  ) : (
                    grid(visible)
                  ))}
              </>
            )}
          </>
        )}
        <footer>
          <div>
            <Link href="/">
              <Image
                alt="Trug"
                width={85}
                height={36}
                src="/market/trug.png"
                unoptimized
              />
            </Link>
            <Link href="/location">
              <MapPin size={16} />
              Hyderabad · {pin}
            </Link>
          </div>
          <div>
            <b>Shop</b>
            <Link href="/shop">Groceries</Link>
            <Link href="/collections">Collections</Link>
            <Link href="/deals">Deals</Link>
            <Link href="/shops">Stores</Link>
          </div>
          <div>
            <b>My Trug</b>
            <Link href="/account">Account</Link>
            <Link href="/orders">Orders</Link>
            <Link href="/addresses">Addresses</Link>
            <Link href="/wallet">Wallet</Link>
          </div>
          <div>
            <b>Customer care</b>
            <Link href="/support">Help & refunds</Link>
            <Link href="/notifications">Inbox</Link>
            <Link href="/subscriptions">Subscriptions</Link>
            <Link href="/privacy">Privacy policy</Link>
            <Link href="/terms">Terms of service</Link>
          </div>
        </footer>
      </main>
    </>
  );
}
