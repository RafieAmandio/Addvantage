import { BATCH_CURRENT, BATCH_STARTS } from "@tradevantage/shared/schema";

// Matches tradevantage.gg/batch: paper, ink, one yellow mark, the ridge to close.
// Table-based and inline-styled; the two images are hosted by the web app (public/email).
const PAPER = "#F4F3EF";
const INK = "#111214";
const GRAPHITE = "#3A3C40";
const MUTE = "#6B6D72";
const RULE = "#D9D8D3";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'SF Mono', Menlo, Consolas, 'Courier New', monospace";
const SITE = "https://tradevantage.gg";
const URL = `${SITE}/batch`;

const eyebrow = (text: string) =>
  `<span style="font-family:${MONO};font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${MUTE};">${text}</span>`;

function frame(opts: { preheader: string; title: string; body: string; block: string }) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="color-scheme" content="light only" /><title>${opts.title}</title></head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};"><tr><td align="center" style="padding:40px 0 0;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;">
<tr><td align="center" style="padding:0 24px;"><a href="${SITE}"><img src="${SITE}/email/batch-logo.png" width="122" height="34" alt="+vantage" style="display:block;border:0;" /></a></td></tr>
<tr><td align="center" style="padding:64px 24px 0;">${eyebrow(`Batch ${BATCH_CURRENT}`)}</td></tr>
<tr><td align="center" style="padding:14px 24px 0;font-family:${SANS};font-weight:700;font-size:42px;line-height:1.02;letter-spacing:-1.6px;color:${INK};">${opts.title}</td></tr>
<tr><td align="center" style="padding:20px 40px 0;font-family:${SANS};font-size:17px;line-height:1.6;color:${GRAPHITE};">${opts.body}</td></tr>
<tr><td align="center" style="padding:40px 24px 0;">${opts.block}</td></tr>
<tr><td style="padding:64px 0 0;line-height:0;font-size:0;"><img src="${SITE}/email/batch-ridge.png" width="600" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0;" /></td></tr>
<tr><td align="center" style="padding:20px 24px 40px;font-family:${SANS};font-size:12px;line-height:1.6;color:${MUTE};">You joined the Batch ${BATCH_CURRENT} waitlist at <a href="${URL}" style="color:${MUTE};">tradevantage.gg/batch</a>.</td></tr>
</table></td></tr></table></body></html>`;
}

/** Sent once, right after someone joins the waitlist. */
export function batchWaitlistJoinedEmail() {
  const [day, ...rest] = BATCH_STARTS.split(", "); // "Monday, 4 January 2027"
  const date = rest.join(", ") || BATCH_STARTS;
  return {
    subject: `You're on the Batch ${BATCH_CURRENT} list`,
    html: frame({
      preheader: `Applications open ${BATCH_STARTS}, 00:00 WIB.`,
      title: "You&rsquo;re on the list.",
      body: "We&rsquo;ll email you the moment applications open.<br />Every one is read by hand.",
      block: `<table role="presentation" width="360" cellpadding="0" cellspacing="0" style="width:360px;max-width:100%;border-top:1px solid ${INK};border-bottom:1px solid ${RULE};">
<tr><td align="center" style="padding:22px 0 0;">${eyebrow("Applications open")}</td></tr>
<tr><td align="center" style="padding:10px 0 0;font-family:${SANS};font-weight:700;font-size:30px;letter-spacing:-0.8px;color:${INK};">${date}</td></tr>
<tr><td align="center" style="padding:8px 0 22px;font-family:${MONO};font-size:13px;letter-spacing:1px;color:${GRAPHITE};">${day} &middot; 00:00 WIB</td></tr>
</table>`,
    }),
  };
}

/** Sent to the whole waitlist when applications open. */
export function batchWaitlistOpenEmail() {
  return {
    subject: `Batch ${BATCH_CURRENT} applications are open`,
    html: frame({
      preheader: "Earn your seat. The application takes about ten minutes.",
      title: "Applications are open.",
      body: "Earn your seat. The application takes about ten minutes,<br />and every one is read by hand.",
      block: `<a href="${URL}" style="display:inline-block;background:${INK};color:${PAPER};font-family:${SANS};font-weight:600;font-size:16px;text-decoration:none;padding:16px 30px;border-radius:12px;">Apply now &rarr;</a>`,
    }),
  };
}
