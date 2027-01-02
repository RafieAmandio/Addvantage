import { BATCH_CURRENT, BATCH_INCLUDES, BATCH_PAY_DAYS, BATCH_SEATS, BATCH_STARTS, BATCH_WHY } from "@tradevantage/shared/schema";

// Matches tradevantage.gg/batch: paper, ink, one yellow mark, the ridge to close.
// Table-based and inline-styled; the two images are hosted by the web app (public/email).
const PAPER = "#F4F3EF";
const INK = "#111214";
const GRAPHITE = "#3A3C40";
const MUTE = "#6B6D72";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'SF Mono', Menlo, Consolas, 'Courier New', monospace";
const SITE = "https://tradevantage.gg";
const ART = `${SITE}/email/batch`;
const YELLOW = "#FFD400";
const URL = `${SITE}/batch`;

function frame(opts: { preheader: string; title: string; body: string; cta?: string; ctaHref?: string; after?: string; foot?: string; art?: [file: string, alt: string]; held?: Date; includes?: boolean }) {
  const cta = opts.cta
    ? `<tr><td style="padding:28px 0 0;"><a href="${opts.ctaHref ?? URL}" style="display:inline-block;background:${INK};color:${PAPER};font-family:${SANS};font-weight:600;font-size:15px;text-decoration:none;padding:13px 22px;border-radius:10px;">${opts.cta} &rarr;</a></td></tr>`
    : "";
  const art = opts.art
    ? `<tr><td style="padding:24px 0 0;line-height:0;font-size:0;"><img src="${ART}/${opts.art[0]}.png" width="480" alt="${opts.art[1]}" style="display:block;width:100%;max-width:480px;height:auto;border:0;" /></td></tr>`
    : "";
  const held = opts.held
    ? `<tr><td style="padding:28px 0 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${YELLOW};border-radius:16px;"><tr><td style="padding:18px 22px;font-family:${SANS};color:${INK};"><div style="font-size:14px;line-height:1.4;">Held for you until</div><div style="padding:2px 0 0;font-weight:700;font-size:21px;line-height:1.25;letter-spacing:-0.4px;">${wib(opts.held)}</div></td></tr></table></td></tr>`
    : "";
  const after = opts.after ? `<tr><td style="padding:20px 0 0;">${opts.after}</td></tr>` : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="color-scheme" content="light only" /><title>${opts.title}</title></head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};"><tr><td align="center" style="padding:40px 24px 48px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:480px;">
<tr><td><a href="${SITE}"><img src="${SITE}/email/batch-logo.png" width="98" height="27" alt="+vantage" style="display:block;border:0;" /></a></td></tr>
${art}
<tr><td style="padding:${opts.art ? 32 : 56}px 0 0;font-family:${SANS};font-weight:700;font-size:34px;line-height:1.08;letter-spacing:-1.2px;color:${INK};">${opts.title}</td></tr>
<tr><td style="padding:16px 0 0;font-family:${SANS};font-size:17px;line-height:1.55;color:${GRAPHITE};">${opts.body}</td></tr>
${held}
${cta}
${opts.includes ? INCLUDES : ""}
${after}
${opts.art ? "" : `<tr><td style="padding:48px 0 0;line-height:0;font-size:0;"><img src="${SITE}/email/batch-ridge.png" width="480" alt="" style="display:block;width:100%;max-width:480px;height:auto;border:0;" /></td></tr>`}
<tr><td style="padding:${opts.art ? 48 : 20}px 0 0;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${MUTE};">TradeVantage &middot; ${opts.foot ?? `Batch ${BATCH_CURRENT}`}</td></tr>
</table></td></tr></table></body></html>`;
}

// What a seat includes, as cards: the mentoring wide, the rest two by two. Tables, because Outlook and Gmail need them.
const cardText = (name: string, note: string, size: number) =>
  `<div style="padding:12px 0 0;font-family:${SANS};font-weight:700;font-size:${size}px;line-height:1.25;letter-spacing:-0.3px;color:${INK};">${name}</div><div style="padding:4px 0 0;font-family:${SANS};font-size:14px;line-height:1.45;color:${GRAPHITE};">${note}</div>`;
const CARD = "background:#FFFFFF;border-radius:20px;";
const INCLUDES = (() => {
  const [first, ...rest] = BATCH_INCLUDES;
  const small = rest.map(
    ([art, name, note]) =>
      `<td width="48.5%" valign="top" style="${CARD}padding:14px 16px 20px;"><img src="${ART}/get-${art}.png" width="200" alt="" style="display:block;width:100%;max-width:200px;height:auto;margin:0 auto;border:0;" />${cardText(name, note, 16)}</td>`,
  );
  const gap = `<td width="3%" style="font-size:0;">&nbsp;</td>`;
  const space = `<tr><td colspan="3" height="12" style="height:12px;font-size:0;line-height:0;">&nbsp;</td></tr>`;
  return `<tr><td style="padding:48px 0 16px;font-family:${SANS};font-weight:700;font-size:24px;letter-spacing:-0.6px;color:${INK};">What you get</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;">
<tr><td colspan="3" style="${CARD}padding:20px 22px 24px;"><img src="${ART}/get-${first[0]}.png" width="436" alt="" style="display:block;width:100%;max-width:436px;height:auto;border:0;" />${cardText(first[1], first[2], 20)}</td></tr>
${space}<tr>${small[0]}${gap}${small[1]}</tr>${space}<tr>${small[2]}${gap}${small[3]}</tr>
</table></td></tr>`;
})();

/** Sent once, right after someone joins the waitlist. */
export function batchWaitlistJoinedEmail() {
  return {
    subject: `You're on the Batch ${BATCH_CURRENT} list`,
    html: frame({
      preheader: `Applications open ${BATCH_STARTS}, 00:00 WIB.`,
      art: ["joined", "A closed door, light showing under it"],
      includes: true,
      title: "You&rsquo;re on the list.",
      body: `Applications for Batch ${BATCH_CURRENT} open ${BATCH_STARTS}, 00:00&nbsp;WIB. We&rsquo;ll email you then. ${BATCH_WHY}`,
    }),
  };
}

/** Sent to the whole waitlist when applications open. */
export function batchWaitlistOpenEmail() {
  return {
    subject: `Batch ${BATCH_CURRENT} applications are open`,
    html: frame({
      preheader: `${BATCH_SEATS} seats.`,
      art: ["open", "The door wide open, yellow light coming through"],
      includes: true,
      title: "Applications are open.",
      body: `${BATCH_WHY} The application takes a few minutes, and you get your answer by email within six hours.`,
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
      art: ["unfinished", "A yellow armchair, half of it only drawn in outline"],
      title: "Pick up where you left off.",
      body: `You started an application for Batch ${BATCH_CURRENT} but didn&rsquo;t send it. Changed your mind? Ignore this, we won&rsquo;t remind you again.`,
      cta: "Finish it",
      ctaHref: `${URL}#apply`,
    }),
  };
}

const payUrl = (token: string) => `${URL}/pay/${token}`;
const wib = (d: Date) =>
  `${d.toLocaleString("en-GB", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false })} WIB`;

/** Right after someone applies. */
export function batchReceivedEmail() {
  return {
    subject: "We have your application",
    html: frame({
      preheader: "Your answer comes within six hours.",
      art: ["received", "An hourglass with yellow sand"],
      includes: true,
      title: "We have your application.",
      body: `Within six hours we&rsquo;ll email you whether you get a seat. ${BATCH_WHY}`,
    }),
  };
}

/** They got a seat: where to pay and by when. */
export function batchSeatEmail(o: { token: string; payBy: Date }) {
  return {
    subject: `You have a seat in Batch ${BATCH_CURRENT}`,
    html: frame({
      preheader: `Held for you until ${wib(o.payBy)}.`,
      art: ["seat", "A yellow armchair on a plinth"],
      held: o.payBy,
      includes: true,
      title: "You have a seat.",
      body: `One of the ${BATCH_SEATS} seats is yours if you pay in time. After that it goes to the next person in line.`,
      cta: "Pay for my seat",
      ctaHref: payUrl(o.token),
    }),
  };
}

/** Every seat is taken: they are in line. */
export function batchFullEmail() {
  return {
    subject: `Batch ${BATCH_CURRENT} is full for now`,
    html: frame({
      preheader: "You're in line.",
      art: ["full", "A row of taken chairs, the last place only an outline"],
      title: "All seats are taken. You&rsquo;re in line.",
      body: `All ${BATCH_SEATS} seats are held right now. People have ${BATCH_PAY_DAYS} days to pay, so some may open up. If one does and it&rsquo;s your turn, we&rsquo;ll email you.`,
    }),
  };
}

export function batchPayReminderEmail(o: { token: string; payBy: Date; last: boolean }) {
  return {
    subject: o.last ? "Last day to keep your seat" : "Your seat is still waiting",
    html: frame({
      preheader: `Held until ${wib(o.payBy)}.`,
      art: o.last ? ["last-day", "The yellow armchair at night, lit by a lamp"] : ["reminder", "The yellow armchair next to a clock"],
      held: o.payBy,
      title: o.last ? "Last day to keep your seat." : "Your seat is still waiting.",
      body: `${BATCH_WHY} If you don&rsquo;t pay in time, yours goes to the next person in line.`,
      cta: "Pay for my seat",
      ctaHref: payUrl(o.token),
    }),
  };
}

/** Three days passed without a payment. */
export function batchReleasedEmail() {
  return {
    subject: "Your seat was released",
    html: frame({
      preheader: "We didn't get your payment in time.",
      art: ["released", "An empty plinth, the yellow armchair now on the next one"],
      title: "Your seat was released.",
      body: `We didn&rsquo;t get your payment in time, so the seat goes to the next person in line. Already paid? Message <a href="https://t.me/amandiooo" style="color:${INK};font-weight:600;">@amandiooo</a> on Telegram and we&rsquo;ll sort it out.`,
    }),
  };
}

export function batchPaidEmail() {
  return {
    subject: `You're in Batch ${BATCH_CURRENT}`,
    html: frame({
      preheader: "We got your payment.",
      art: ["paid", "The yellow armchair next to a trading desk with two screens"],
      title: "You&rsquo;re in.",
      body: `We got your payment, and your seat in Batch ${BATCH_CURRENT} is yours. We&rsquo;ll message you on Telegram with what happens next.`,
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
