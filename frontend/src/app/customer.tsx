import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { client, rpc, money, pay, type Order } from "./api";
import type { User } from "@supabase/supabase-js";
import {
  trackingTopic,
  acceptTrackingPacket,
  type TrackingContext,
} from "./tracking";
export const titles = {
  account: "Account",
  orders: "My orders",
  subscriptions: "Subscriptions",
  addresses: "Addresses",
  wallet: "Wallet",
  notifications: "Inbox",
  support: "Help & refunds",
  checkout: "Checkout",
};
export type Screen = keyof typeof titles;
export function Login() {
  const [phone, set] = useState(""),
    [busy, wait] = useState(false),
    [error, show] = useState("");
  async function submit(f: FormData) {
    if (!client || busy) return;
    wait(true);
    show("");
    try {
      if (phone) {
        const r = await client.auth.verifyOtp({
          phone,
          token: String(f.get("otp")),
          type: "sms",
        });
        if (r.error) throw r.error;
      } else {
        const number = "+91" + f.get("phone");
        const r = await client.auth.signInWithOtp({ phone: number });
        if (r.error) throw r.error;
        set(number);
      }
    } catch {
      show(
        phone
          ? "Code not accepted. Check the code or request another."
          : "Could not send an SMS. Please try again later.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit(new FormData(e.currentTarget));
      }}
    >
      <h3>Sign in to Trug</h3>
      {phone ? (
        <>
          <p>Enter the code sent to {phone}</p>
          <input
            key="otp"
            name="otp"
            required
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{4,8}"
            aria-label="SMS code"
          />
          <button type="button" onClick={() => set("")}>
            Change number
          </button>
        </>
      ) : (
        <>
          <label htmlFor="phone">Indian mobile number (+91)</label>
          <input
            key="phone"
            id="phone"
            name="phone"
            required
            autoComplete="tel-national"
            inputMode="tel"
            pattern="[6-9][0-9]{9}"
          />
        </>
      )}
      <button className="solid" disabled={busy}>
        {phone ? "Verify code" : "Send code"}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
function useLive<T>(
  name: string,
  args: Record<string, unknown>,
  topic: string,
  ms = 20000,
) {
  const key = JSON.stringify(args);
  const [state, set] = useState<{ value?: T; error?: boolean }>({}),
    [rev, change] = useState(0);
  useEffect(() => {
    let active = true,
      seq = 0;
    async function load() {
      if (!active || document.hidden) return;
      const id = ++seq;
      try {
        const value = await rpc<T>(name, JSON.parse(key));
        if (active && id === seq) set({ value });
      } catch {
        if (active && id === seq) set({ error: true });
      }
    }
    void load();
    const ch =
      topic &&
      client
        ?.channel(topic, { config: { private: true } })
        .on("broadcast", { event: "*" }, load)
        .subscribe();
    const timer = setInterval(load, ms);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
      if (ch) void client?.removeChannel(ch);
    };
  }, [name, key, topic, ms, rev]);
  return { ...state, refresh: () => change((x) => x + 1) };
}
const time = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
function Tracking({ id }: { id: string }) {
  const { value: t, error } = useLive<TrackingContext>(
    "tracking_context",
    { p_order: id },
    "trug:tracking:" + id,
    6000,
  );
  const [code, reveal] = useState("");
  const [point, set] = useState<{
    session: string;
    lat: number;
    lng: number;
    ts: number;
  }>();
  useEffect(() => {
    if (!t?.sessionId || t.orderId !== id) return;
    const ch = client
      ?.channel(trackingTopic(t.sessionId), { config: { private: true } })
      .on("broadcast", { event: "location" }, ({ payload }) => {
        const fix = acceptTrackingPacket(payload, t, Date.now());
        if (fix)
          set((last) =>
            last && last.ts > fix.ts
              ? last
              : {
                  session: t.sessionId,
                  lat: fix.lat,
                  lng: fix.lng,
                  ts: fix.ts,
                },
          );
      })
      .subscribe();
    return () => {
      if (ch) void client?.removeChannel(ch);
    };
  }, [t, id]);
  const snap = t?.snapshot;
  const live =
    point &&
    point.session === t?.sessionId &&
    (!snap || point.ts > Date.parse(snap.captured_at))
      ? point
      : null;
  const lat = live?.lat ?? snap?.latitude,
    lng = live?.lng ?? snap?.longitude;
  if (error || lat == null || lng == null)
    return (
      <>
        <p>Waiting for a rider location…</p>
        {code ? (
          <strong>{code}</strong>
        ) : (
          <button
            onClick={() =>
              rpc<string>("customer_handover_code", { p_order: id })
                .then(reveal)
                .catch(() => reveal(""))
            }
          >
            Show handover code
          </button>
        )}
      </>
    );
  const x = Math.floor(((lng + 180) / 360) * 32768),
    y = Math.floor(
      ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 32768,
    );
  const cx = (((lng + 180) / 360) * 32768 - x) * 256,
    cy =
      (((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) *
        32768 -
        y) *
      256;
  return (
    <section>
      {code ? (
        <p>Share only when receiving the delivery · {code}</p>
      ) : (
        <button
          onClick={() =>
            rpc<string>("customer_handover_code", { p_order: id })
              .then(reveal)
              .catch(() => reveal(""))
          }
        >
          Show handover code
        </button>
      )}
      <b>Rider location · {t?.phase || "On the way"}</b>
      <div className="map">
        {[-1, 0, 1].flatMap((i) =>
          [-1, 0, 1].map((j) => (
            <span
              key={i + ":" + j}
              style={{
                left: "calc(50% + " + (256 * i - cx) + "px)",
                top: "calc(50% + " + (256 * j - cy) + "px)",
                backgroundImage:
                  "url(https://tile.openstreetmap.org/15/" +
                  (x + i) +
                  "/" +
                  (y + j) +
                  ".png)",
              }}
            />
          )),
        )}
        <i />
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>
      </div>
      <small>
        Last reported{" "}
        {time(live ? new Date(live.ts).toISOString() : snap!.captured_at)} IST
      </small>
    </section>
  );
}
type Detail = Order & {
  items: { name: string; packs: number; line_total_paise: number }[];
  timeline: { status: string; created_at: string }[];
  delivery_fee_paise: number;
  slot_starts_at: string;
  tip_paise?: number;
  subtotal_paise: number;
};
function Receipt({
  id,
  topic,
  back,
  help,
}: {
  id: string;
  topic: string;
  back: () => void;
  help: () => void;
}) {
  const {
    value: o,
    error,
    refresh,
  } = useLive<Detail>("get_order", { p_order: id }, topic, 10000);
  const [message, show] = useState(""),
    [busy, wait] = useState(false);
  const savings = o
    ? o.subtotal_paise +
      o.delivery_fee_paise +
      (o.tip_paise ?? 0) -
      o.total_paise
    : 0;
  async function act(fn: () => Promise<unknown>) {
    wait(true);
    show("");
    try {
      await fn();
      refresh();
    } catch {
      show("Unable to confirm. Refresh your order before retrying.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button onClick={back}>← All orders</button>
      {!o ? (
        <p>{error ? "Order unavailable" : "Loading…"}</p>
      ) : (
        <>
          <h3>
            #{o.order_number} · {o.status}
          </h3>
          {o.status === "dispatched" && (
            <>
              <Tracking id={id} />
              <Conversation id={id} rider />
            </>
          )}
          {o.slot_starts_at && (
            <small>Delivery window starts {time(o.slot_starts_at)} IST</small>
          )}
          {o.timeline?.map((e, i) => (
            <div key={i} className="row">
              {e.status}
              <small>{time(e.created_at)}</small>
            </div>
          ))}
          <h3>Receipt</h3>
          {o.items.map((l, i) => (
            <div key={i} className="row">
              {l.packs} × {l.name}
              <span>{money(l.line_total_paise)}</span>
            </div>
          ))}
          <div className="row">
            Delivery<span>{money(o.delivery_fee_paise)}</span>
          </div>
          {!!o.tip_paise && (
            <div className="row">
              Rider tip<span>{money(o.tip_paise)}</span>
            </div>
          )}
          {savings > 0 && (
            <div className="row">
              Discounts &amp; credits<span>−{money(savings)}</span>
            </div>
          )}
          <div className="row">
            Total<span>{money(o.total_paise)}</span>
          </div>
          <p>
            {o.payment_method} · {o.payment_status.replaceAll("_", " ")}
          </p>
          {o.payment_status.includes("refund") && (
            <strong>
              {o.payment_status === "refunded"
                ? "Refund confirmed"
                : o.payment_status === "refund_failed"
                  ? "Refund needs support"
                  : "Refund in progress"}
            </strong>
          )}
          {o.status === "placed" && (
            <>
              {o.payment_method === "online" &&
                o.payment_status === "pending" && (
                  <button
                    disabled={busy}
                    className="solid"
                    onClick={() => act(() => pay(id))}
                  >
                    Complete payment
                  </button>
                )}
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm("Cancel this order?"))
                    void act(() =>
                      o.payment_status === "pending"
                        ? rpc("cancel_unpaid_checkout", { p_order: id })
                        : rpc("cancel_customer_order", {
                            p_order: id,
                            p_reason: "changed_mind",
                          }),
                    );
                }}
              >
                Cancel order
              </button>
            </>
          )}
          <button onClick={help}>Get help or request a refund</button>
          {message && <p role="alert">{message}</p>}
        </>
      )}
    </>
  );
}
type Row = {
  id: string;
  label: string;
  address_line: string;
  postcode: string;
  kind: string;
  code: string;
  status: string;
  category: string;
  state: string;
  last_message: string;
  created_at: string;
  product_name: string;
  next_date: string;
  order_number: number;
  total_paise: number;
  payment_status: string;
  refund_state: string;
  balance_paise: number;
  activity: { amount_paise: number; kind: string }[];
  display_name: string;
};
const calls = {
  account: "customer_profile",
  subscriptions: "list_subscriptions",
  wallet: "wallet_snapshot",
  notifications: "list_customer_inbox",
  addresses: "list_delivery_addresses",
  orders: "list_orders",
  support: "support_list",
};
export function Customer({
  orderId = "",
  screen,
  user,
  go,
  pin,
}: {
  orderId?: string;
  screen: Exclude<Screen, "checkout">;
  user: User;
  go: (s: Screen) => void;
  pin: string;
}) {
  const router = useRouter();
  const [id, select] = useState(orderId),
    [message, show] = useState(""),
    [busy, wait] = useState(false);
  const [request, setRequest] = useState("");
  const topic = "trug:customer:" + user.id;
  const { value, error, refresh } = useLive<Row | Row[]>(
    calls[screen],
    screen === "support"
      ? { p_scope: "customer", p_status: "all" }
      : screen === "wallet"
        ? { p_location: null }
        : {},
    id && screen === "orders" ? "" : topic,
  );
  async function send(name: string, args: Record<string, unknown>) {
    if (busy) return;
    wait(true);
    show("");
    try {
      await rpc(name, args);
      if (name === "support_create")
        sessionStorage.removeItem("trug-help-" + user.id);
      show("Saved");
      refresh();
      setRequest("");
    } catch {
      show("Could not confirm. Check the details and try again.");
    } finally {
      wait(false);
    }
  }
  const note = (
    <>
      {message && <p role="status">{message}</p>}
      {error && <button onClick={refresh}>Couldn’t refresh · Retry</button>}
    </>
  );
  if (screen === "orders" && id)
    return (
      <Receipt
        id={id}
        topic={topic}
        back={() => router.push("/orders")}
        help={() => {
          sessionStorage.setItem("trug-help-" + user.id, id);
          go("support");
        }}
      />
    );
  return (
    <>
      {note}
      {screen === "account" && (
        <>
          <p>+{user.phone}</p>
          {value && !Array.isArray(value) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send("update_customer_profile", {
                  p_name: new FormData(e.currentTarget).get("name"),
                  p_email: null,
                  p_language: null,
                  p_orders: null,
                  p_subscriptions: null,
                });
              }}
            >
              <input
                required
                name="name"
                aria-label="Full name"
                placeholder="Full name"
                defaultValue={value.display_name || ""}
              />
              <button className="solid" disabled={busy}>
                Save name
              </button>
            </form>
          )}
          {(
            [
              "orders",
              "addresses",
              "wallet",
              "subscriptions",
              "notifications",
              "support",
            ] as const
          ).map((s) => (
            <button className="line" key={s} onClick={() => go(s)}>
              {titles[s]} →
            </button>
          ))}
          <button
            onClick={async () => {
              const res = await client?.auth.signOut({ scope: "local" });
              if (res?.error) show("Sign out failed");
              else {
                localStorage.removeItem("@trug/shopping-v1");
                location.reload();
              }
            }}
          >
            Sign out
          </button>
        </>
      )}
      {screen === "wallet" && value && !Array.isArray(value) && (
        <>
          <h2>{money(value.balance_paise)}</h2>
          {value.activity.map((a, i) => (
            <div key={i} className="row">
              {a.kind}
              <span>{money(a.amount_paise)}</span>
            </div>
          ))}
        </>
      )}
      {screen === "addresses" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void send("save_customer_address", {
              p_id: crypto.randomUUID(),
              p_label: f.get("label"),
              p_recipient: f.get("name"),
              p_phone: "+" + user.phone,
              p_address: f.get("address"),
              p_locality: f.get("locality"),
              p_postcode: pin,
              p_latitude: null,
              p_longitude: null,
              p_landmark: "",
              p_instructions: "",
              p_default: false,
            });
          }}
        >
          <b>New address · {pin}</b>
          {["label", "name", "address", "locality"].map((x) => (
            <input key={x} name={x} placeholder={x} aria-label={x} required />
          ))}
          <button className="solid" disabled={busy}>
            Save address
          </button>
        </form>
      )}
      {screen === "support" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const key = request || crypto.randomUUID();
            setRequest(key);
            void send("support_create", {
              p_id: key,
              p_kind: "ticket",
              p_category: f.get("category"),
              p_body: f.get("body"),
              p_order: sessionStorage.getItem("trug-help-" + user.id) || null,
            });
          }}
        >
          {sessionStorage.getItem("trug-help-" + user.id) && (
            <small>
              For order{" "}
              {sessionStorage.getItem("trug-help-" + user.id)?.slice(0, 8)}{" "}
              <button
                type="button"
                onClick={() => {
                  sessionStorage.removeItem("trug-help-" + user.id);
                  refresh();
                }}
              >
                Unlink
              </button>
            </small>
          )}
          <select name="category" aria-label="Issue">
            <option value="payment">Payment or refund</option>
            <option value="missing">Missing items</option>
            <option value="delivery">Delivery</option>
            <option value="spoilage">Damaged items</option>
            <option value="other">Other</option>
          </select>
          <input
            name="body"
            placeholder="Describe what happened"
            required
            minLength={8}
          />
          <button disabled={busy} className="solid">
            Submit request
          </button>
        </form>
      )}
      {!value && !error && <p>Loading…</p>}
      {Array.isArray(value) &&
        (!value.length ? (
          <p>No entries yet.</p>
        ) : (
          value.map((r) => (
            <section className="record" key={r.id}>
              {screen === "support" && (
                <>
                  <p>
                    {r.state} · {r.last_message}
                  </p>
                  {id === r.id ? (
                    <Conversation id={r.id} />
                  ) : (
                    <button onClick={() => select(r.id)}>Open messages</button>
                  )}
                </>
              )}
              {screen === "orders" ? (
                <button onClick={() => router.push("/orders/" + r.id)}>
                  #{r.order_number} · {r.status} · {money(r.total_paise)} →
                </button>
              ) : (
                <b>{r.product_name || r.label || r.category || r.kind}</b>
              )}
              <p>
                {[
                  r.code,
                  r.address_line,
                  r.postcode,
                  r.next_date,
                  r.status,
                  r.payment_status,
                  r.refund_state,
                ]
                  .filter(Boolean)
                  .join(" · ")
                  .replaceAll("_", " ")}
              </p>
              {r.created_at && <small>{time(r.created_at)} IST</small>}
              {screen === "addresses" && (
                <button
                  onClick={() => {
                    if (confirm("Remove this address?"))
                      void send("remove_delivery_address", { p_id: r.id });
                  }}
                >
                  Remove
                </button>
              )}
              {screen === "subscriptions" &&
                r.status !== "cancelled" &&
                ["pause", "resume", "cancel"]
                  .filter(
                    (x) =>
                      x === "cancel" ||
                      (r.status === "active" ? x === "pause" : x === "resume"),
                  )
                  .map((x) => (
                    <button
                      key={x}
                      disabled={busy}
                      onClick={() => {
                        if (confirm(x + " this subscription?"))
                          void send("change_subscription", {
                            p_id: r.id,
                            p_action: x,
                            p_from: null,
                            p_to: null,
                          });
                      }}
                    >
                      {x}
                    </button>
                  ))}
            </section>
          ))
        ))}
    </>
  );
}

function Conversation({ id, rider = false }: { id: string; rider?: boolean }) {
  const { value, error, refresh } = useLive<{
    thread: string;
    state: string;
    messages: { id: string; role: string; body: string; mine: boolean }[];
  }>(
    rider ? "get_delivery_chat" : "support_detail",
    rider ? { p_order: id } : { p_thread: id },
    rider ? "trug:delivery_chat:" + id : "trug:support:" + id,
    7000,
  );
  const [draft, edit] = useState(""),
    [pending, wait] = useState(false),
    [problem, set] = useState(false);
  const [key, reset] = useState("");
  if (error) return <button onClick={refresh}>Retry conversation</button>;
  if (!value || (rider && !value.thread)) return null;
  return (
    <details>
      <summary>{rider ? "Chat with rider" : "Conversation"}</summary>
      {value.messages.map((m) => (
        <p key={m.id}>
          <b>{rider ? (m.mine ? "You" : "Rider") : m.role}</b>{" "}
          {m.body || "Attachment"}
        </p>
      ))}
      {value.state !== "resolved" && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!draft.trim() || pending) return;
            const attempt = key || crypto.randomUUID();
            reset(attempt);
            wait(true);
            set(false);
            try {
              if (rider)
                await rpc("send_delivery_chat", {
                  p_order: id,
                  p_body: draft.trim(),
                  p_client_key: attempt,
                  p_thread: value.thread,
                });
              else
                await rpc("support_send", {
                  p_thread: id,
                  p_message: attempt,
                  p_body: draft.trim(),
                  p_photo: null,
                });
              edit("");
              reset("");
              refresh();
            } catch {
              set(true);
            } finally {
              wait(false);
            }
          }}
        >
          <input
            aria-label="Message"
            placeholder="Write a message"
            maxLength={500}
            value={draft}
            disabled={pending}
            onChange={(e) => {
              edit(e.target.value);
              reset("");
            }}
          />
          <button disabled={pending || !draft.trim()} className="solid">
            Send
          </button>
          {problem && <p role="alert">Could not confirm your message.</p>}
        </form>
      )}
    </details>
  );
}
export function Repeat({
  sku,
  shop,
  pin,
  done,
}: {
  sku: string;
  shop: string;
  pin: string;
  done: () => void;
}) {
  const [data, set] = useState<{
    item: { price_paise: number; fee_paise: number };
    slots: { id: string; starts_at: string }[];
    addresses: { id: string; label: string }[];
  }>();
  const [error, show] = useState(""),
    [busy, wait] = useState(false),
    [key] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let current = true;
    Promise.all([
      rpc<{ price_paise: number; fee_paise: number }>("subscription_product", {
        p_sku: sku,
        p_location: shop,
      }),
      rpc<
        { id: string; starts_at: string; state: string; cutoff_at: string }[]
      >("subscription_slots", { p_location: shop, p_postcode: pin }),
      rpc<{ id: string; label: string; postcode: string }[]>(
        "list_delivery_addresses",
      ),
    ])
      .then(([item, slots, addresses]) => {
        if (current)
          set({
            item,
            slots: slots.filter(
              (s) =>
                (!s.state || s.state === "open") &&
                Date.parse(s.cutoff_at) > Date.now() + 600000 &&
                Date.parse(s.starts_at) < Date.now() + 2592000000,
            ),
            addresses: addresses.filter((a) => a.postcode === pin),
          });
      })
      .catch(() => {
        if (current) show("Repeat delivery details unavailable.");
      });
    return () => {
      current = false;
    };
  }, [sku, shop, pin]);
  if (!data) return <p>{error || "Loading repeat options…"}</p>;
  if (!data.item || !data.slots.length)
    return <p>No recurring delivery windows available.</p>;
  if (!data.addresses.length)
    return <p>Save an address in this delivery area first.</p>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const f = new FormData(e.currentTarget),
          packs = Number(f.get("packs"));
        const slot = data.slots.find((s) => s.id === f.get("slot"))!;
        const cadence = f.get("cadence");
        const weekday =
          new Date(Date.parse(slot.starts_at) + 19800000).getUTCDay() || 7;
        if (
          !confirm(
            "Authorize recurring Trug Wallet payments of up to " +
              money(data.item.price_paise * packs + data.item.fee_paise) +
              " per delivery?",
          )
        )
          return;
        wait(true);
        try {
          await rpc("save_wallet_subscription", {
            p_id: key,
            p_location: shop,
            p_sku: sku,
            p_slot: slot.id,
            p_address: f.get("address"),
            p_packs: packs,
            p_cadence: cadence,
            p_weekdays: cadence === "weekly" ? [weekday] : [],
            p_max_unit: data.item.price_paise,
            p_max_fee: data.item.fee_paise,
            p_edit: false,
          });
          done();
        } catch {
          show("Check your wallet balance, address and delivery window.");
        } finally {
          wait(false);
        }
      }}
    >
      <label>
        Packs per delivery
        <input
          name="packs"
          type="number"
          min="1"
          max="30"
          required
          defaultValue="1"
        />
      </label>
      <select name="cadence" aria-label="Frequency">
        <option value="daily">Every day</option>
        <option value="alternate">Every other day</option>
        <option value="weekly">Weekly</option>
      </select>
      <select name="slot" aria-label="First delivery">
        {data.slots.map((s) => (
          <option key={s.id} value={s.id}>
            {time(s.starts_at)} IST
          </option>
        ))}
      </select>
      <select name="address" aria-label="Address">
        {data.addresses.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
      <button disabled={busy} className="solid">
        Review recurring payments
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
