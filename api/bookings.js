const STORAGE_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const STORAGE_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;

const kv = (command) => {
  if (!STORAGE_URL || !STORAGE_TOKEN) throw new Error("Booking storage is not configured");
  return fetch(`${STORAGE_URL.replace(/\/$/, "")}/${command.map(encodeURIComponent).join("/")}`, {
    headers: { Authorization: `Bearer ${STORAGE_TOKEN}` },
  }).then(async r => {
    if (!r.ok) throw new Error(`Storage ${r.status}`);
    const data = await r.json();
    if (data.error) throw new Error(data.error);
    return data.result;
  });
};

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (!ADMIN_TOKEN) return res.status(500).json({ error: "ADMIN_TOKEN is not configured" });
  const auth = req.headers.authorization || "";
  if (auth !== `Bearer ${ADMIN_TOKEN}`) return res.status(401).json({ error: "Unauthorized" });

  if (req.method === "GET") {
    try {
      const refs = await kv(["ZRANGE", "aj_media:booking_refs", "0", "-1", "REV"]);
      if (!Array.isArray(refs) || refs.length === 0) return res.status(200).json({ bookings: [] });

      const items = await Promise.all(refs.map(async ref => {
        const raw = await kv(["HGET", "aj_media:bookings", ref]);
        return raw ? JSON.parse(raw) : null;
      }));
      return res.status(200).json({ bookings: items.filter(Boolean) });
    } catch (error) {
      return res.status(503).json({ error: error.message });
    }
  }

  if (req.method === "PATCH") {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
    const ref = String(body.ref || "").slice(0, 30);
    const paid = body.paid === true;
    if (!ref) return res.status(400).json({ error: "Booking reference required" });

    try {
      const raw = await kv(["HGET", "aj_media:bookings", ref]);
      if (!raw) return res.status(404).json({ error: "Booking not found" });
      const booking = JSON.parse(raw);
      booking.paid = paid;
      booking.paidUpdatedAt = new Date().toISOString();
      await kv(["HSET", "aj_media:bookings", ref, JSON.stringify(booking)]);
      return res.status(200).json({ ok: true, booking });
    } catch (error) {
      return res.status(503).json({ error: error.message });
    }
  }

  res.setHeader("Allow", "GET, PATCH");
  return res.status(405).json({ error: "Method not allowed" });
}
