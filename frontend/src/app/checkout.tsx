import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  rpc,
  paymentReady,
  pay,
  money,
  type Product,
  type Shop,
  type Order,
} from "./api";
type Slot = {
  id: string;
  starts_at: string;
  ends_at: string;
  cutoff_at: string;
  delivery_fee_paise: number;
  state?: string;
};
type Offer = {
  eta_minutes: number;
  fee_paise?: number;
  minimum_subtotal_paise?: number;
  expires_at?: string;
};
type Address = {
  id: string;
  address_line: string;
  postcode: string;
  recipient: string;
  phone: string;
  latitude?: number;
  longitude?: number;
};
async function options(id: string, pin: string) {
  const args = { p_location: id, p_postcode: pin };
  const [slots, offer, addresses, online, wallet] = await Promise.all([
    rpc<Slot[]>("delivery_calendar", args).catch(() => []),
    rpc<Offer>("delivery_offer", args).catch(() => null),
    rpc<Address[]>("list_delivery_addresses").catch(() => []),
    rpc<boolean>("online_payment_available", { p_location: id })
      .then((ok) => ok && paymentReady())
      .catch(() => false),
    rpc<{ orders_available: boolean; balance_paise: number }>(
      "wallet_snapshot",
      { p_location: id },
    ).catch(() => null),
  ]);
  return {
    slots,
    offer,
    addresses: addresses.filter((a) => a.postcode === pin),
    online,
    wallet,
    now: Date.now(),
  };
}
export default function Checkout({
  user,
  shop,
  items,
  bag,
  total,
  pin,
  done,
}: {
  user: User;
  shop: Shop;
  items: Product[];
  bag: Record<string, number>;
  total: number;
  pin: string;
  done: () => void;
}) {
  const [tip, setTip] = useState(0),
    [coupon, setCoupon] = useState(""),
    [credits, setCredits] = useState(false);
  const [quote, price] = useState<{
    key: string;
    shipping_paise: number;
    credit_paise: number;
    coupon_paise: number;
  } | null>(null);
  const [data, set] = useState<Awaited<ReturnType<typeof options>>>(),
    [slot, choose] = useState(""),
    [address, pick] = useState(""),
    [error, show] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      options(shop.id, pin).then((result) => {
        if (active) set(result);
      });
    void refresh();
    const timer = setInterval(refresh, 45000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [shop.id, pin]);
  const quoteKey = JSON.stringify([
    slot,
    total,
    coupon,
    credits,
    shop.id,
    pin,
    data?.now,
  ]);
  useEffect(() => {
    if (!coupon && !credits) return;
    let active = true;
    const timer = setTimeout(() => {
      void rpc<{
        shipping_paise: number;
        credit_paise: number;
        coupon_paise: number;
      }>(slot ? "scheduled_delivery_savings" : "customer_delivery_savings", {
        p_location: shop.id,
        p_postcode: pin,
        p_subtotal: total,
        p_code: coupon || null,
        p_credits: credits,
      })
        .then((r) => {
          if (active) price({ ...r, key: quoteKey });
        })
        .catch(() => {
          if (active) price(null);
        });
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [slot, total, coupon, credits, shop.id, pin, quoteKey]);
  if (!data) return <p>Checking delivery and payment options…</p>;
  const { offer, wallet, online, now } = data;
  const slots = items.every((p) => p.allow_scheduled !== false)
    ? data.slots.filter(
        (s) =>
          (!s.state || s.state === "open") && Date.parse(s.cutoff_at) > now,
      )
    : [];
  const instant =
    offer &&
    items.every((p) => p.allow_instant !== false) &&
    (!offer.expires_at || Date.parse(offer.expires_at) > now);
  const selected = slots.find((s) => s.id === slot);
  const fee =
    selected?.delivery_fee_paise ?? offer?.fee_paise ?? shop.delivery_fee_paise;
  const valid = quote?.key === quoteKey && quote.shipping_paise === fee;
  const reduction = valid ? quote.credit_paise + quote.coupon_paise : 0;
  const missing = !!(
    (coupon || credits) &&
    (!valid || (coupon && !quote.coupon_paise))
  );
  const amount = total + fee + tip - reduction;
  const minimum = Math.max(
    shop.minimum_order_paise || 0,
    selected ? 0 : offer?.minimum_subtotal_paise || 0,
  );
  const saved = data.addresses.find((a) => a.id === address);
  const canWallet = wallet?.orders_available && wallet.balance_paise >= amount;
  if (!instant && !slots.length)
    return <p>No delivery windows available for this bag in {pin}.</p>;
  async function submit(form: FormData, submittedAt: number) {
    if (busy || missing || (!selected && !instant)) return;
    if (
      (selected && Date.parse(selected.cutoff_at) <= submittedAt) ||
      (!selected &&
        offer?.expires_at &&
        Date.parse(offer.expires_at) <= submittedAt)
    ) {
      show("Delivery option expired. Choose another time.");
      return;
    }
    wait(true);
    show("");
    const method = form.get("method");
    const pinned =
      saved &&
      saved.address_line === form.get("line") &&
      typeof saved.latitude === "number" &&
      typeof saved.longitude === "number";
    const args = {
      p_location: shop.id,
      p_items: items.map((p) => ({ sku_id: p.id, packs: bag[p.id] })),
      p_expected_total_paise: total + fee,
      p_recipient: String(form.get("name")).trim(),
      p_phone: "+91" + form.get("phone"),
      p_address: String(form.get("line")).trim(),
      p_postcode: pin,
      p_slot: selected?.id ?? null,
      p_notes: String(form.get("notes") || "").trim(),
      p_coupon: coupon || null,
      p_use_credits: credits,
      p_savings_paise: reduction,
      p_is_gift: false,
      p_gift_note: null,
      p_tip_paise: tip,
      ...(pinned
        ? {
            p_latitude: saved.latitude,
            p_longitude: saved.longitude,
            p_method: method,
          }
        : {}),
    };
    try {
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify([user.id, method, args])),
      );
      const storage =
        "trug-order-" + Array.from(new Uint8Array(hash)).join("-");
      const key = localStorage.getItem(storage) || crypto.randomUUID();
      localStorage.setItem(storage, key);
      const order = await rpc<Order>(
        pinned
          ? "place_pinned_checkout"
          : method === "wallet"
            ? "place_wallet_order_checkout"
            : "place_razorpay_checkout",
        { ...args, p_key: key },
      );
      if (!order?.id) throw Error();
      localStorage.removeItem(storage);
      done();
      if (method === "online")
        await pay(order.id).catch(() =>
          window.dispatchEvent(new Event("trug-payment-retry")),
        );
    } catch {
      show("Could not confirm checkout. Check My orders before retrying.");
      wait(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit(
          new FormData(e.currentTarget),
          performance.timeOrigin + e.timeStamp,
        );
      }}
    >
      <b>Delivery to Hyderabad · {pin}</b>
      {data.addresses.length > 0 && (
        <select
          aria-label="Saved address"
          value={address}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">New address</option>
          {data.addresses.map((a) => (
            <option key={a.id} value={a.id}>
              {a.address_line}
            </option>
          ))}
        </select>
      )}
      <fieldset key={address}>
        <input
          name="name"
          required
          placeholder="Recipient name"
          defaultValue={saved?.recipient}
        />
        <input
          name="phone"
          required
          pattern="[6-9][0-9]{9}"
          placeholder="Mobile number"
          defaultValue={(saved?.phone || user.phone || "").slice(-10)}
        />
        <input
          name="line"
          required
          minLength={8}
          placeholder="Flat, building, street and locality"
          defaultValue={saved?.address_line}
        />
      </fieldset>
      <select
        aria-label="Delivery time"
        value={slot}
        onChange={(e) => choose(e.target.value)}
      >
        {instant ? (
          <option value="">Instant · about {offer.eta_minutes} min</option>
        ) : (
          <option disabled value="">
            Choose a delivery time
          </option>
        )}
        {slots.map((s) => (
          <option value={s.id} key={s.id}>
            {new Date(s.starts_at).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
              dateStyle: "short",
              timeStyle: "short",
            })}{" "}
            –{" "}
            {new Date(s.ends_at).toLocaleTimeString("en-IN", {
              timeZone: "Asia/Kolkata",
              timeStyle: "short",
            })}{" "}
            IST
          </option>
        ))}
      </select>
      <div className="row">
        Delivery <b>{money(fee)}</b>
      </div>
      <input
        name="notes"
        placeholder="Delivery instructions (optional)"
        maxLength={200}
      />
      <input
        aria-label="Coupon"
        placeholder="Coupon code"
        value={coupon}
        onChange={(e) => setCoupon(e.target.value.trim().toUpperCase())}
      />
      <label>
        <input
          type="checkbox"
          style={{ width: "auto" }}
          checked={credits}
          onChange={(e) => setCredits(e.target.checked)}
        />{" "}
        Use available credits
      </label>
      <label>
        Rider tip (₹)
        <input
          type="number"
          min={0}
          max={500}
          step={1}
          value={tip / 100 || ""}
          placeholder="Optional"
          onChange={(e) => setTip(Number(e.target.value) * 100)}
        />
      </label>
      {missing && (
        <small>
          Checking savings. Remove any invalid code or unavailable credits to
          proceed.
        </small>
      )}
      {reduction > 0 && <b>Saved {money(reduction)}</b>}
      {online || canWallet ? (
        <select aria-label="Payment method" name="method">
          {online && <option value="online">Pay online via Razorpay</option>}
          {canWallet && (
            <option value="wallet">
              Trug wallet · {money(wallet.balance_paise)}
            </option>
          )}
        </select>
      ) : (
        <p>No payment method available right now.</p>
      )}
      {minimum > total && <p>Minimum subtotal {money(minimum)}</p>}
      <button
        className="solid"
        disabled={
          busy ||
          missing ||
          (!online && !canWallet) ||
          total < minimum ||
          (!selected && (!instant || !!slot))
        }
      >
        {busy ? "Confirming…" : "Place order · " + money(amount)}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
