import { BATCH_CURRENT, BATCH_STARTS } from "@tradevantage/shared/schema";

// Matches tradevantage.gg/batch: paper, ink, one yellow mark, the ridge to close.
// Table-based and inline-styled; the two images are hosted by the web app (public/email).
const PAPER = "#F4F3EF";
const INK = "#111214";
const GRAPHITE = "#3A3C40";
const MUTE = "#6B6D72";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'SF Mono', Menlo, Consolas, 'Courier New', monospace";
const SITE = "https://tradevantage.gg";
const URL = `${SITE}/batch`;

function frame(opts: { preheader: string; title: string; body: string; cta?: string; foot?: string }) {
  const cta = opts.cta
    ? `<tr><td style="padding:28px 0 0;"><a href="${URL}" style="display:inline-block;background:${INK};color:${PAPER};font-family:${SANS};font-weight:600;font-size:15px;text-decoration:none;padding:13px 22px;border-radius:10px;">${opts.cta} &rarr;</a></td></tr>`
    : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="color-scheme" content="light only" /><title>${opts.title}</title></head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};"><tr><td align="center" style="padding:56px 24px;">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="width:480px;max-width:100%;">
<tr><td><a href="${SITE}"><img src="${SITE}/email/batch-logo.png" width="98" height="27" alt="+vantage" style="display:block;border:0;" /></a></td></tr>
<tr><td style="padding:56px 0 0;font-family:${SANS};font-weight:700;font-size:28px;line-height:1.15;letter-spacing:-0.8px;color:${INK};">${opts.title}</td></tr>
<tr><td style="padding:16px 0 0;font-family:${SANS};font-size:16px;line-height:1.65;color:${GRAPHITE};">${opts.body}</td></tr>
${cta}
<tr><td style="padding:48px 0 0;line-height:0;font-size:0;"><img src="${SITE}/email/batch-ridge.png" width="480" alt="" style="display:block;width:100%;max-width:480px;height:auto;border:0;" /></td></tr>
<tr><td style="padding:20px 0 0;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${MUTE};">TradeVantage &middot; ${opts.foot ?? `Batch ${BATCH_CURRENT}`}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Sent once, right after someone joins the waitlist. */
export function batchWaitlistJoinedEmail() {
  return {
    subject: `You're on the Batch ${BATCH_CURRENT} list`,
    html: frame({
      preheader: `Applications open ${BATCH_STARTS}, 00:00 WIB.`,
      title: "You&rsquo;re on the list.",
      body: `Applications for Batch ${BATCH_CURRENT} open ${BATCH_STARTS}, 00:00&nbsp;WIB. We&rsquo;ll email you then.`,
    }),
  };
}

/** Sent to the whole waitlist when applications open. */
export function batchWaitlistOpenEmail() {
  return {
    subject: `Batch ${BATCH_CURRENT} applications are open`,
    html: frame({
      preheader: "Earn your seat.",
      title: "Applications are open.",
      body: "Earn your seat. The application takes about ten minutes, and every one is read by hand.",
      cta: "Apply now",
    }),
  };
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Stream form: sent at results time to everyone the desk accepted. */
export function streamAcceptedEmail(name: string) {
  const first = esc(name.trim().split(/\s+/)[0] ?? "");
  return {
    subject: "You got a seat for the free weekend",
    html: frame({
      preheader: "We will message you on Telegram with the details.",
      title: "You got a seat.",
      body: `${first ? `${first}, you` : "You"}&rsquo;re in for the TradeVantage free weekend. We&rsquo;ll message you on Telegram with the details.`,
      foot: "Free weekend",
    }),
  };
}
