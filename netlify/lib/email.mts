// Order emails. Sent through SMTP when SMTP_PASSWORD is set (Zoho Mail by default), otherwise through
// Resend's HTTP API when RESEND_API_KEY is set. Also needs ORDER_FROM_EMAIL (the sender, e.g.
// "Easy Deco Home <sales@easydecohome.com.au>") and ORDER_EMAIL (where the supplier receives orders).
// SMTP settings: SMTP_HOST (default smtp.zoho.com.au), SMTP_PORT (default 465, SSL), SMTP_USER
// (default: the ORDER_FROM_EMAIL address), SMTP_PASSWORD (a Zoho app-specific password; a secret).
// If nothing is set, sending is skipped and the order is still marked paid. Ported from Easy Deco Home.
import nodemailer from "nodemailer";
import { BRAND, DOMAIN, SELLER, env } from "./env.mts";
import type { Order } from "./orders.mts";

export function emailConfigured(): boolean {
  return !!((env("SMTP_PASSWORD") || env("RESEND_API_KEY")) && env("ORDER_FROM_EMAIL"));
}

/** The bare address inside "Name <addr@x>" (or the string itself). */
export function addressOf(from: string): string {
  const m = /<([^>]+)>/.exec(from);
  return (m ? m[1] : from).trim();
}

type Transport = { sendMail(m: Record<string, unknown>): Promise<unknown> };
let makeTransport = (opts: Record<string, unknown>): Transport => nodemailer.createTransport(opts as any);
/** Tests only: replace the SMTP transport. */
export function setSmtpTransportFactory(f: (opts: Record<string, unknown>) => Transport) { makeTransport = f; }

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function money(v: number, currency: string): string {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency }).format(v);
}

const name = (l: Order["lines"][number]) => `${l.name}${l.option ? ` (${l.option})` : ""}`;
function lineText(o: Order) {
  return o.lines.map((l) => `${l.qty} × ${name(l)} [${l.id}]  ${money(l.amount, o.currency)}`);
}
function addressText(o: Order) {
  const a = o.address;
  return [a.line1, a.line2, `${a.city} ${a.region} ${a.postcode}`.trim(), a.country].filter(Boolean);
}
const freightText = (o: Order) => (o.freight === 0 ? "Free" : money(o.freight, o.currency));

export function customerEmail(o: Order) {
  const text = [
    `Hi ${o.customer.name},`,
    "",
    `Thanks for your order with ${BRAND}. Your payment has been received.`,
    "",
    `Order ${o.id}`,
    ...lineText(o),
    `Delivery  ${freightText(o)}`,
    `Total paid  ${money(o.total, o.currency)} ${o.currency}`,
    "",
    "Delivering to:",
    ...addressText(o),
    "",
    `Delivery usually takes ${o.leadTime}; we'll email tracking once it's on its way.`,
    "",
    `Sold by ${SELLER}. Your rights under ${o.consumerLaw} are not affected.`,
    `${BRAND} · https://${DOMAIN}`,
  ].join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#222">
<p>Hi ${esc(o.customer.name)},</p>
<p>Thanks for your order with ${esc(BRAND)}. Your payment has been received.</p>
<h2 style="font-size:18px">Order ${esc(o.id)}</h2>
<table cellpadding="6" style="border-collapse:collapse">${o.lines
    .map((l) => `<tr><td>${l.qty} ×</td><td>${esc(name(l))}</td><td align="right">${esc(money(l.amount, o.currency))}</td></tr>`)
    .join("")}
<tr><td></td><td>Delivery</td><td align="right">${esc(freightText(o))}</td></tr>
<tr><td></td><td><b>Total paid</b></td><td align="right"><b>${esc(money(o.total, o.currency))} ${esc(o.currency)}</b></td></tr></table>
<p><b>Delivering to</b><br>${addressText(o).map(esc).join("<br>")}</p>
<p>Delivery usually takes ${esc(o.leadTime)}; we'll email tracking once it's on its way.</p>
<p style="color:#666;font-size:13px">Sold by ${esc(SELLER)}. Your rights under ${esc(o.consumerLaw)} are not affected.<br>${esc(BRAND)} · https://${esc(DOMAIN)}</p></div>`;
  return { to: o.customer.email, subject: `Order ${o.id} confirmed – ${BRAND}`, text, html };
}

export function factoryEmail(o: Order, to: string) {
  const text = [
    `PAID ORDER ${o.id}${o.env === "demo" ? "  [SANDBOX TEST – DO NOT SHIP]" : ""}`,
    `Paid: ${o.paidAt}  Airwallex: ${o.intentId}`,
    "",
    ...lineText(o),
    `Delivery ${freightText(o)}  Total ${money(o.total, o.currency)} ${o.currency}`,
    "",
    "Ship to:",
    o.customer.name,
    ...addressText(o),
    `Phone: ${o.customer.phone}`,
    `Email: ${o.customer.email}`,
  ].join("\n");
  return { to, subject: `${o.env === "demo" ? "[TEST] " : ""}Paid order ${o.id} – ${o.address.country}`, text, html: `<pre style="font:14px/1.5 ui-monospace,monospace">${esc(text)}</pre>` };
}

export async function send(msg: { to: string; subject: string; text: string; html: string }): Promise<void> {
  const from = env("ORDER_FROM_EMAIL")!;
  if (env("SMTP_PASSWORD")) {
    const port = Number(env("SMTP_PORT") || 465);
    const transport = makeTransport({
      host: env("SMTP_HOST") || "smtp.zoho.com.au",
      port,
      secure: port === 465,
      auth: { user: env("SMTP_USER") || addressOf(from), pass: env("SMTP_PASSWORD") },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    });
    try {
      await transport.sendMail({ from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
    } catch (e) {
      // never pass the raw error on: it can echo the SMTP conversation
      const code = (e as { responseCode?: number; code?: string })?.responseCode ?? (e as { code?: string })?.code ?? "unknown";
      throw new Error(`Email send failed (SMTP ${code})`);
    }
    return;
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env("ORDER_FROM_EMAIL"), to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
  });
  if (!r.ok) throw new Error(`Email send failed (${r.status})`);
}
