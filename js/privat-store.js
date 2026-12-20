import { DATABASE_URL } from "./firebase-config.v15.js";

function baseUrl() {
  return String(DATABASE_URL || "").trim().replace(/\/$/, "");
}

async function dbFetch(path, options = {}) {
  const response = await fetch(`${baseUrl()}${path}`, {
    ...options,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Speicherfehler (${response.status})`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text || text === "null") return null;
  return JSON.parse(text);
}

function asOrderList(value) {
  if (Array.isArray(value)) {
    return value.filter(Boolean).map((order, index) => ({
      ...order,
      id: order?.id || String(index)
    }));
  }
  if (value && typeof value === "object") {
    return Object.entries(value)
      .filter(([, order]) => order)
      .map(([key, order]) => ({ ...order, id: order.id || key }));
  }
  return [];
}

export async function getPrivatRound(id) {
  const clean = String(id || "").trim();
  if (!clean) throw new Error("Link unvollständig");
  const round = await dbFetch(`/rounds/_privat/${encodeURIComponent(clean)}.json`);
  if (!round) throw new Error("Diese Freundesrunde gibt es nicht mehr");
  const title = String(round.title || "");
  const address = String(round.address || "");
  const kind = String(round.kind || "");
  if (kind && kind !== "privat") throw new Error("Keine private Freundesrunde");
  if (/Donnerstag/i.test(title) || /HERKO/i.test(address) || round.greeting || round.closing) {
    throw new Error("Keine private Freundesrunde");
  }
  if (round.open === false) throw new Error("Diese Runde ist schon geschlossen");
  round.orders = asOrderList(round.orders);
  return round;
}

export async function addPrivatOrder(roundId, { slogan, items }) {
  const round = await getPrivatRound(roundId);
  const cleanItems = (items || [])
    .map((item) => ({
      name: String(item.name || "").trim().slice(0, 80),
      qty: Math.max(1, Math.min(99, Number(item.qty) || 1)),
      price: Math.max(0, Number(item.price) || 0),
      note: String(item.note || "").trim().slice(0, 400)
    }))
    .filter((item) => item.name);
  if (!String(slogan || "").trim()) throw new Error("Bitte deinen Namen eintragen");
  if (!cleanItems.length) throw new Error("Mindestens ein Gericht wählen");
  const order = {
    slogan: String(slogan).trim().slice(0, 60),
    items: cleanItems,
    createdAt: new Date().toISOString()
  };
  const created = await dbFetch(
    `/rounds/_privat/${encodeURIComponent(round.id)}/orders.json`,
    { method: "POST", body: JSON.stringify(order) }
  );
  return { id: created?.name || "", ...order };
}
