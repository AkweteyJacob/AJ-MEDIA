// Vercel serverless function: POST /api/booking
// Sends (1) an email alert to the owner, (2) a confirmation email to the client,
// (3) a WhatsApp alert to the owner. All secrets come from environment variables.
const HITS = new Map();
const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").trim().slice(0, max);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = n => "GH₵" + Number(n || 0).toLocaleString("en-US");

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const ownerEmail = process.env.OWNER_EMAIL || "akweteyjacob152@gmail.com";

  // Only accept requests from your own site
  const allowed = (process.env.ALLOWED_ORIGIN || "").split(",").map(s => s.trim()).filter(Boolean);
  const origin = req.headers.origin || "";
  if (allowed.length && !allowed.includes(origin)) return res.status(403).json({ error: "Forbidden" });

  // Basic rate limit: 5 bookings per IP per 10 minutes
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const hits = (HITS.get(ip) || []).filter(t => now - t < 600000);
  if (hits.length >= 5) return res.status(429).json({ error: "Too many requests" });
  hits.push(now); HITS.set(ip, hits);

  const b = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  if (b.website) return res.status(200).json({ ok: true }); // honeypot: bots fill this in

  const d = {
    ref: clean(b.ref, 30), name: clean(b.name, 80), phone: clean(b.phone, 20), email: clean(b.email, 120),
    pkg: clean(b.package, 80), date: clean(b.date, 10), time: clean(b.time, 5), loc: clean(b.location, 120),
    note: clean(b.note, 500), photos: Number(b.photos) || 0, shootType: clean(b.shootType, 60),
    hours: Number(b.extraHours) || 0, resched: clean(b.rescheduling, 80),
    addons: Array.isArray(b.addons) ? b.addons.slice(0, 10).map(a => clean(a, 60)) : [],
    total: Number(b.total) || 0, deposit: Number(b.deposit) || 0,
  };
  if (d.name.length < 2 || !/^\+?[0-9\s-]{7,20}$/.test(d.phone) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !/^\d{2}:\d{2}$/.test(d.time) || d.loc.length < 3)
    return res.status(400).json({ error: "Invalid booking details" });

  const lines = [
    `Ref: ${d.ref}`, `Name: ${d.name}`, `Phone: ${d.phone}`, `Email: ${d.email}`,
    `Package: ${d.pkg}`, `Date: ${d.date} ${d.time}`, `Venue: ${d.loc}`, `Shoot type: ${d.shootType}`,
    `Photos: ${d.photos}`, `Extra hours: ${d.hours}`, `Add-ons: ${d.addons.join(", ") || "None"}`,
    `Rescheduling: ${d.resched}`, `Estimated total: ${money(d.total)}`, `Deposit due: ${money(d.deposit)}`,
    `Notes: ${d.note || "None"}`,
  ];
  const html = "<pre style='font:14px/1.6 monospace'>" + esc(lines.join("\n")) + "</pre>";

  const sendMail = (to, subject, body) => fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, html: body, reply_to: to === ownerEmail ? d.email : ownerEmail }),
  }).then(r => { if (!r.ok) throw new Error("mail " + r.status); });

  // WhatsApp template parameters cannot contain line breaks, so join with " | "
  const sendWhatsApp = () => fetch(`https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: process.env.OWNER_WHATSAPP, type: "template",
      template: { name: process.env.WHATSAPP_TEMPLATE || "booking_alert", language: { code: "en" },
        components: [{ type: "body", parameters: [{ type: "text", text: lines.join(" | ").replace(/\s{2,}/g, " ").slice(0, 900) }] }] },
    }),
  }).then(r => { if (!r.ok) throw new Error("wa " + r.status); });

  const confirm = `<p>Hi ${esc(d.name)},</p><p>Thank you for booking AJ Media. We received your request and will confirm your date once your deposit of <b>${money(d.deposit)}</b> is paid.</p>` + html + `<p>Questions? Reply to this email.</p>`;
  const results = await Promise.allSettled([
    sendMail(ownerEmail, `New booking ${d.ref}: ${d.name}`, html),
    sendMail(d.email, `Your AJ Media booking request ${d.ref}`, confirm),
    sendWhatsApp(),
  ]);
  results.forEach((r, i) => r.status === "rejected" && console.error("send failed", i, r.reason?.message));
  const ownerNotified = results[0].status === "fulfilled" || results[2].status === "fulfilled";
  return ownerNotified ? res.status(200).json({ ok: true }) : res.status(502).json({ error: "Could not deliver booking" });
}
