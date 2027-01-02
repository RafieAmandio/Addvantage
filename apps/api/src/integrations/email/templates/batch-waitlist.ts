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

function frame(opts: { preheader: string; title: string; body: string; cta?: string; ctaHref?: string; after?: string; foot?: string }) {
  const cta = opts.cta
    ? `<tr><td style="padding:28px 0 0;"><a href="${opts.ctaHref ?? URL}" style="display:inline-block;background:${INK};color:${PAPER};font-family:${SANS};font-weight:600;font-size:15px;text-decoration:none;padding:13px 22px;border-radius:10px;">${opts.cta} &rarr;</a></td></tr>`
    : "";
  const after = opts.after ? `<tr><td style="padding:20px 0 0;">${opts.after}</td></tr>` : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="color-scheme" content="light only" /><title>${opts.title}</title></head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};"><tr><td align="center" style="padding:56px 24px;">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="width:480px;max-width:100%;">
<tr><td><a href="${SITE}"><img src="${SITE}/email/batch-logo.png" width="98" height="27" alt="+vantage" style="display:block;border:0;" /></a></td></tr>
<tr><td style="padding:56px 0 0;font-family:${SANS};font-weight:700;font-size:28px;line-height:1.15;letter-spacing:-0.8px;color:${INK};">${opts.title}</td></tr>
<tr><td style="padding:16px 0 0;font-family:${SANS};font-size:16px;line-height:1.65;color:${GRAPHITE};">${opts.body}</td></tr>
${cta}
${after}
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

/** Sent once to someone who started an application and stopped. */
export function batchUnfinishedEmail() {
  return {
    subject: `Your Batch ${BATCH_CURRENT} application isn't finished`,
    html: frame({
      preheader: "Pick up where you left off.",
      title: "Pick up where you left off.",
      body: `You started an application for Batch ${BATCH_CURRENT} but didn&rsquo;t send it. Changed your mind? Ignore this, we won&rsquo;t remind you again.`,
      cta: "Finish it",
      ctaHref: `${URL}#apply`,
    }),
  };
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// The free weekend session: today, 17:00 to 19:00 WIB (10:00 to 12:00 UTC).
const MEET = "https://meet.tradevantage.gg";
const EVENT = { title: "TradeVantage Free Weekend", start: "20261206T100000Z", end: "20261206T120000Z" };
const q = encodeURIComponent;
const CAL = {
  google: `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${q(EVENT.title)}&dates=${EVENT.start}/${EVENT.end}&location=${q(MEET)}&details=${q(`Join: ${MEET}`)}`,
  apple: `${SITE}/free-weekend.ics`,
  outlook: `https://outlook.live.com/calendar/0/action/compose?subject=${q(EVENT.title)}&startdt=2026-12-06T10:00:00Z&enddt=2026-12-06T12:00:00Z&location=${q(MEET)}&body=${q(`Join: ${MEET}`)}`,
};
const pill = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;margin:0 6px 8px 0;border:1px solid #C9C7C0;color:${INK};font-family:${SANS};font-weight:600;font-size:13px;text-decoration:none;padding:8px 13px;border-radius:8px;">${label}</a>`;

/** Stream form: sent at results time to everyone the desk accepted. Carries the meeting link and add-to-calendar buttons. */
export function streamAcceptedEmail(name: string) {
  const first = esc(name.trim().split(/\s+/)[0] ?? "");
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 0;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${MUTE};width:72px;">${k}</td><td style="padding:6px 0;font-family:${SANS};font-size:16px;color:${INK};">${v}</td></tr>`;
  return {
    subject: "You got a seat: today 17:00 WIB",
    html: frame({
      preheader: "Today, 17:00 WIB at meet.tradevantage.gg",
      title: "You got a seat.",
      body: `${first ? `${first}, you` : "You"}&rsquo;re in for the TradeVantage free weekend.
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 4px;border-top:1px solid #DCDAD3;border-bottom:1px solid #DCDAD3;width:100%;">${row("When", "Today, 17:00 WIB")}${row("Where", `<a href="${MEET}" style="color:${INK};font-weight:600;text-decoration:none;">meet.tradevantage.gg</a>`)}</table>
<span style="font-size:14px;color:${MUTE};">Join a few minutes early. This link is only for people who earned a seat.</span>`,
      cta: "Join the meeting",
      ctaHref: MEET,
      after: `<div style="font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${MUTE};padding:0 0 10px;">Add to calendar</div>${pill(CAL.google, "Google")}${pill(CAL.apple, "Apple")}${pill(CAL.outlook, "Outlook")}<div style="font-family:${SANS};font-size:13px;color:${MUTE};padding-top:10px;">Problem joining? Message <a href="https://t.me/amandiooo" style="color:${INK};font-weight:600;text-decoration:none;">@amandiooo</a> on Telegram.</div>`,
      foot: "Free weekend",
    }),
  };
}
