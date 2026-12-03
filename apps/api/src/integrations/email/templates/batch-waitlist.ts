import { BATCH_CURRENT, BATCH_STARTS } from "@tradevantage/shared/schema";

// Paper desk look, matching tradevantage.gg/batch: paper, ink, one yellow mark. Table-based and inline-styled.
const PAPER = "#F4F3EF";
const INK = "#111214";
const GRAPHITE = "#3A3C40";
const MUTE = "#6B6D72";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'IBM Plex Mono', 'Courier New', monospace";
const URL = "https://tradevantage.gg/batch";

function frame(title: string, eyebrow: string, body: string, cta?: string) {
  const button = cta
    ? `<tr><td style="padding:28px 0 0;"><a href="${URL}" style="display:inline-block;background:${INK};color:${PAPER};font-family:${SANS};font-weight:600;font-size:15px;text-decoration:none;padding:14px 24px;border-radius:10px;">${cta} &rarr;</a></td></tr>`
    : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${title}</title></head>
<body style="margin:0;padding:0;background:${PAPER};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};"><tr><td align="center" style="padding:48px 20px;">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="width:520px;max-width:100%;">
<tr><td style="font-family:${SANS};font-weight:700;font-size:18px;color:${INK};"><span style="display:inline-block;width:10px;height:10px;background:#FFD400;border:1px solid ${INK};margin-right:8px;"></span>+vantage</td></tr>
<tr><td style="padding:40px 0 0;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${MUTE};">${eyebrow}</td></tr>
<tr><td style="padding:12px 0 0;font-family:${SANS};font-weight:600;font-size:34px;line-height:1.05;letter-spacing:-1px;color:${INK};">${title}</td></tr>
<tr><td style="padding:18px 0 0;font-family:${SANS};font-size:16px;line-height:1.6;color:${GRAPHITE};">${body}</td></tr>
${button}
<tr><td style="padding:48px 0 0;border-bottom:1px solid #D9D8D3;"></td></tr>
<tr><td style="padding:16px 0 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${MUTE};">You get this because you joined the Batch ${BATCH_CURRENT} waitlist at tradevantage.gg/batch. One more email when applications open, nothing else.</td></tr>
</table></td></tr></table></body></html>`;
}

/** Sent once, right after someone joins the waitlist. */
export function batchWaitlistJoinedEmail() {
  return {
    subject: `You're on the Batch ${BATCH_CURRENT} list`,
    html: frame(
      "You're on the list.",
      `Batch ${BATCH_CURRENT}`,
      `Applications open ${BATCH_STARTS}, 00:00 WIB. We'll email you the moment they do.<br /><br />Seats are earned, not bought. Every application is read by the desk.`,
    ),
  };
}

/** Sent to the whole waitlist when applications open. */
export function batchWaitlistOpenEmail() {
  return {
    subject: `Batch ${BATCH_CURRENT} applications are open`,
    html: frame(
      "Applications are open.",
      `Batch ${BATCH_CURRENT}`,
      "Earn your seat. The application takes about ten minutes, and every one is read by the desk.",
      "Apply now",
    ),
  };
}
