import type { BatchChat } from "@/integrations/telegram/batch-bot.js";
import { BATCH_CURRENT, BATCH_INCLUDES, BATCH_PAY_DAYS, BATCH_RACE, BATCH_SEATS, BATCH_STARTS, BATCH_WHY } from "@tradevantage/shared/schema";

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
const CARD = "background:#FFFFFF;border-radius:20px;";
const URL = `${SITE}/batch`;

const NAME_RE = /^[\p{L}\p{M}'\u2019. -]{2,40}$/u;
/** Only plain names are printed; applicants type this themselves. */
const fullName = (name?: string | null) => {
  const n = (name ?? "").trim().replace(/\s+/g, " ");
  return NAME_RE.test(n) ? n : "You";
};

/** Thin and thick bars, the same ones every time for the same seat. */
function barcode(seed: number) {
  const bars = Array.from({ length: 15 }, (_, i) => 1 + ((seed * 7 + i * i * 3 + i) % 3));
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>${bars.map((w) => `<td width="${w}" height="34" style="width:${w}px;height:34px;background:${YELLOW};font-size:0;line-height:0;"></td><td width="2" style="width:2px;font-size:0;line-height:0;"></td>`).join("")}</tr></table>`;
}

/**
 * Their ticket: a yellow part with their name, a black stub with the seat number, and a torn edge between them.
 * The punched holes are paper-coloured half circles on a row of their own; Outlook shows them as small squares.
 */
function ticket(o: { name?: string | null; seatNo?: number | null; until?: Date }) {
  const label = "font-size:13px;line-height:1.3;";
  const hole = (side: "top" | "bottom") => {
    const r = side === "top" ? ["0 0 0 11px", "0 0 11px 0"] : ["11px 0 0 0", "0 11px 0 0"];
    const half = (bg: string, radius: string) => `<td width="11" height="11" style="width:11px;height:11px;background:${bg};font-size:0;line-height:0;"><div style="width:100%;height:11px;background:${PAPER};border-radius:${radius};font-size:0;line-height:0;"></div></td>`;
    const edge = (bg: string, radius: string) => `<td height="11" style="height:11px;background:${bg};border-radius:${radius};font-size:0;line-height:0;">&nbsp;</td>`;
    return side === "top" ? `<tr>${edge(YELLOW, "18px 0 0 0")}${half(YELLOW, r[0]!)}${half(INK, r[1]!)}${edge(INK, "0 18px 0 0")}</tr>` : `<tr>${edge(YELLOW, "0 0 0 18px")}${half(YELLOW, r[0]!)}${half(INK, r[1]!)}${edge(INK, "0 0 18px 0")}</tr>`;
  };
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;font-family:${SANS};color:${INK};">
${hole("top")}
<tr><td valign="top" style="background:${YELLOW};padding:10px 0 10px 20px;"><div style="${label}font-weight:700;">&#9733; TradeVantage Batch ${BATCH_CURRENT}</div>
<div style="padding:22px 0 0;${label}">Admit one</div><div style="font-weight:800;font-size:28px;line-height:1.1;letter-spacing:-0.9px;">${fullName(o.name)}</div>
<div style="padding:20px 0 0;${label}">${o.until ? "Claim before" : "Status"}</div><div style="font-weight:700;font-size:16px;line-height:1.3;letter-spacing:-0.2px;">${o.until ? wib(o.until) : "Paid and confirmed"}</div></td>
<td width="11" style="width:11px;background:${YELLOW};border-right:2px dashed ${PAPER};font-size:0;line-height:0;">&nbsp;</td><td width="11" style="width:11px;background:${INK};font-size:0;line-height:0;">&nbsp;</td>
<td width="96" align="center" valign="middle" style="width:96px;background:${INK};color:${YELLOW};padding:10px 14px 10px 0;"><div style="${label}">${o.seatNo ? "Seat" : "One"}</div>${o.seatNo ? `<div style="font-weight:800;font-size:54px;line-height:1;letter-spacing:-2.5px;">${o.seatNo}</div>` : ""}<div style="${label}">of ${BATCH_SEATS}</div><div style="padding:14px 0 0;">${barcode(o.seatNo ?? 1)}</div></td></tr>
${hole("bottom")}</table>`;
}

type Frame = Parameters<typeof frame>[0];
/** HTML as Telegram takes it: bold and links only, no styles, no named entities. */
const plain = (html: string) =>
  html.replace(/<(strong|a)\b([^>]*)>/g, (_, t: string, rest: string) => (t === "a" ? `<a href="${/href="([^"]*)"/.exec(rest)?.[1] ?? SITE}">` : "<b>")).replace(/<\/strong>/g, "</b>").replace(/&rsquo;/g, "\u2019").replace(/&nbsp;/g, " ").replace(/<div[^>]*>|<\/div>|<t\w+[^>]*>|<\/t\w+>/g, "");
/** One message, twice: the email, and the short version for Telegram. */
function mail(o: Frame): { html: string; chat: BatchChat } {
  const t = o.ticket && [o.ticket.seatNo ? `\u{1F39F} <b>Seat ${o.ticket.seatNo} of ${BATCH_SEATS}</b>` : "", o.ticket.until ? `Claim before ${wib(o.ticket.until)}` : ""].filter(Boolean).join("\n");
  return {
    html: frame(o),
    chat: {
      text: [`<b>${plain(o.title)}</b>`, plain(o.body), t, o.race && `<b>${RACE_TITLE}</b>\n${plain(RACE_TEXT)}`].filter(Boolean).join("\n\n"),
      ...((o.cta || o.race) && { button: { text: o.cta ?? "Add my BingX UID", url: o.ctaHref || o.race || URL } }),
      ...(o.art && { art: `${ART}/${o.art[0]}` }),
    },
  };
}

function frame(opts: { preheader: string; title: string; body: string; cta?: string; ctaHref?: string; after?: string; foot?: string; art?: [file: string, alt: string]; /** The seat page, when the BingX race still has places. */ race?: string | false; ticket?: { name?: string | null; seatNo?: number | null; until?: Date }; includes?: boolean }) {
  const cta = opts.cta
    ? `<tr><td style="padding:28px 0 0;"><a href="${opts.ctaHref ?? URL}" style="display:inline-block;background:${INK};color:${PAPER};font-family:${SANS};font-weight:600;font-size:15px;text-decoration:none;padding:13px 22px;border-radius:10px;">${opts.cta} &rarr;</a></td></tr>`
    : "";
  const art = opts.art
    ? `<tr><td style="padding:28px 0 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${CARD}"><tr><td style="line-height:0;font-size:0;"><img src="${ART}/${opts.art[0]}" width="480" alt="${opts.art[1]}" style="display:block;width:100%;max-width:480px;height:auto;border:0;border-radius:20px;" /></td></tr></table></td></tr>`
    : "";
  const held = opts.ticket ? `<tr><td style="padding:28px 0 0;">${ticket(opts.ticket)}</td></tr>` : "";
  const after = opts.after ? `<tr><td style="padding:20px 0 0;">${opts.after}</td></tr>` : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="color-scheme" content="light only" /><title>${opts.title}</title></head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${opts.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};"><tr><td align="center" style="padding:40px 24px 48px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:480px;">
<tr><td><a href="${SITE}"><img src="${ART}/logo.png" width="90" height="20" alt="+vantage" style="display:block;border:0;" /></a></td></tr>
${art}
<tr><td style="padding:${opts.art ? 32 : 56}px 0 0;font-family:${SANS};font-weight:700;font-size:34px;line-height:1.08;letter-spacing:-1.2px;color:${INK};">${opts.title}</td></tr>
<tr><td style="padding:16px 0 0;font-family:${SANS};font-size:17px;line-height:1.55;color:${GRAPHITE};">${opts.body}</td></tr>
${held}
${cta}
${opts.race ? `<tr><td style="padding:28px 0 0;">${race(opts.cta ? undefined : opts.race)}</td></tr>` : ""}
${opts.includes ? INCLUDES : ""}
${after}
${opts.art ? "" : `<tr><td style="padding:48px 0 0;line-height:0;font-size:0;"><img src="${SITE}/email/batch-ridge.png" width="480" alt="" style="display:block;width:100%;max-width:480px;height:auto;border:0;" /></td></tr>`}
<tr><td style="padding:${opts.art ? 48 : 20}px 0 0;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${MUTE};">TradeVantage &middot; ${opts.foot ?? `Batch ${BATCH_CURRENT}`}</td></tr>
</table></td></tr></table></body></html>`;
}

// What a seat includes, as cards: the mentoring wide, the rest two by two. Tables, because Outlook and Gmail need them.
// Each pair is two table rows (picture and name, then the line under it), so a name that wraps never pushes its neighbour out of line.
const INCLUDES = (() => {
  const img = (art: string, w: number) => `<img src="${ART}/get-${art}.png" width="${w}" alt="" style="display:block;width:100%;max-width:${w}px;height:auto;border:0;" />`;
  const head = (name: string, size: number) => `<div style="padding:14px 0 0;font-family:${SANS};font-weight:700;font-size:${size}px;line-height:1.25;letter-spacing:-0.3px;color:${INK};">${name}</div>`;
  const gap = `<td width="12" style="width:12px;font-size:0;line-height:0;">&nbsp;</td>`;
  const table = (rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;margin:0 0 12px;">${rows}</table>`;
  const [first, ...rest] = BATCH_INCLUDES;
  const pair = (two: typeof rest) =>
    table(
      `<tr>${two.map(([art, name]) => `<td valign="top" style="background:#FFFFFF;border-radius:20px 20px 0 0;padding:18px 18px 0;">${img(art, 150)}${head(name, 16)}</td>`).join(gap)}</tr>
<tr>${two.map(([, , note]) => `<td valign="top" style="background:#FFFFFF;border-radius:0 0 20px 20px;padding:4px 18px 18px;font-family:${SANS};font-size:14px;line-height:1.45;color:${GRAPHITE};">${note}</td>`).join(gap)}</tr>`,
    );
  return `<tr><td style="padding:44px 0 16px;font-family:${SANS};font-weight:700;font-size:24px;line-height:1.2;letter-spacing:-0.6px;color:${INK};">What you get</td></tr>
<tr><td>${table(`<tr><td style="${CARD}padding:18px;">${img(first[0], 444)}${head(first[1], 20)}</td></tr>`)}${pair(rest.slice(0, 2) as typeof rest)}${pair(rest.slice(2) as typeof rest)}</td></tr>`;
})();

/** The BingX race, in one card. The link is only needed where the email has no button to the seat page. */
const RACE_TITLE = `The first ${BATCH_RACE.winners} get $${BATCH_RACE.prize}`;
const RACE_TEXT = `Open BingX under TradeVantage, pass KYC, deposit $${BATCH_RACE.deposit.toLocaleString("en-US")} and make one trade, any trade. The first ${BATCH_RACE.winners} paid seats to finish get $${BATCH_RACE.prize} from us. Add your BingX UID on your seat page to start.`;
const race = (href?: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${CARD}font-family:${SANS};"><tr><td style="padding:18px;"><div style="font-weight:700;font-size:20px;line-height:1.25;letter-spacing:-0.4px;color:${INK};">${RACE_TITLE}</div><div style="padding:6px 0 0;font-size:15px;line-height:1.5;color:${GRAPHITE};">${RACE_TEXT}</div>${href ? `<div style="padding:12px 0 0;"><a href="${href}" style="color:${INK};font-weight:700;font-size:15px;">Add my BingX UID &rarr;</a></div>` : ""}</td></tr></table>`;

const payUrl = (token: string) => `${URL}/pay/${token}`;
const wib = (d: Date) =>
  `${d.toLocaleString("en-GB", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false })} WIB`;

/** "ada lovelace" is "Ada". Anything that isn't a plain name (links, digits) is left out, since applicants type it themselves. */
export function firstName(name?: string | null) {
  const n = name?.trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}\p{M}'’-]{2,20}$/u.test(n) ? n[0]!.toUpperCase() + n.slice(1) : "";
}
/** "Ada, you're in." or, without a usable name, "You're in." */
const to = (name: string | null | undefined, text: string) => (firstName(name) ? `${firstName(name)}, ${text}` : text[0]!.toUpperCase() + text.slice(1));

/** Live numbers, said only when they say something: people in line, else how few seats are left. */
export interface BatchLive {
  left: number;
  inLine: number;
}
export function liveLine({ left, inLine }: BatchLive) {
  if (inLine > 0) return `${inLine === 1 ? "1 person is" : `${inLine} people are`} in line for a seat right now.`;
  return left > 0 && left <= 20 ? `Only ${left} of ${BATCH_SEATS} seats left.` : "";
}
const live = (l: BatchLive) => (liveLine(l) ? ` <strong style="color:${INK};">${liveLine(l)}</strong>` : "");

/** Sent once, right after someone joins the waitlist. We only have their email here, so no name. */
export function batchWaitlistJoinedEmail() {
  return {
    subject: `You're on the list for Batch ${BATCH_CURRENT}`,
    ...mail({
      preheader: `${BATCH_SEATS} seats. You'll know when it opens.`,
      art: ["joined.png", "A closed door, light showing under it"],
      includes: true,
      title: "You&rsquo;re on the list.",
      body: `Batch ${BATCH_CURRENT} opens ${BATCH_STARTS}, 00:00&nbsp;WIB, and we&rsquo;ll email you when it does. ${BATCH_WHY} Being on the list doesn&rsquo;t hold one for you, so be quick.`,
    }),
  };
}

/** Sent to the whole waitlist when applications open. */
export function batchWaitlistOpenEmail() {
  return {
    subject: `Batch ${BATCH_CURRENT} is open. ${BATCH_SEATS} seats.`,
    ...mail({
      preheader: "Your invitation to apply.",
      art: ["open.png", "A golden ticket standing on a podium"],
      includes: true,
      title: `Your invitation to Batch ${BATCH_CURRENT}.`,
      body: `Applications just opened. ${BATCH_WHY} Once they&rsquo;re taken, everyone else waits in line. Apply now and you get a private answer within six hours.`,
      cta: "Apply for a seat",
    }),
  };
}

/** One reminder to someone who started an application and stopped. */
export function batchUnfinishedEmail(name?: string | null) {
  return {
    subject: to(name, "no seat is being held for you yet"),
    ...mail({
      preheader: "Your application isn't sent.",
      art: ["unfinished.png", "A yellow armchair, half of it only drawn in outline"],
      title: to(name, "you stopped halfway."),
      body: `Your application for Batch ${BATCH_CURRENT} isn&rsquo;t sent, so no seat is being held for you. There are only ${BATCH_SEATS}. Changed your mind? Ignore this, we won&rsquo;t remind you again.`,
      cta: "Finish my application",
      ctaHref: `${URL}#apply`,
    }),
  };
}

/** Right after someone applies. */
export function batchReceivedEmail(name?: string | null, botUrl?: string | null) {
  return {
    subject: to(name, "we have your application"),
    ...mail({
      preheader: "Your private answer comes within six hours.",
      art: ["received.png", "An hourglass with yellow sand"],
      includes: true,
      title: to(name, "we have your application."),
      body: `Within six hours you get a private answer: a seat, or a place in line. ${BATCH_WHY}`,
      ...(botUrl && { cta: "Get it on Telegram too", ctaHref: botUrl }),
    }),
  };
}

/** They got a seat: where to pay and by when. */
export function batchSeatEmail(o: { token: string; payBy: Date; raceLeft?: number; name?: string | null; seatNo?: number | null }) {
  return {
    subject: to(o.name, `you made it. One of ${BATCH_SEATS}`),
    ...mail({
      preheader: `Yours until ${wib(o.payBy)}.`,
      art: ["seat.gif", "A yellow armchair on a podium, confetti falling"],
      ticket: { name: o.name, seatNo: o.seatNo, until: o.payBy },
      includes: true,
      title: to(o.name, "you made it."),
      body: `We read your answer, and we&rsquo;re impressed. Only ${BATCH_SEATS} traders get a seat in Batch ${BATCH_CURRENT}, and you&rsquo;re one of them. Congratulations. This ticket has your name on it, and there&rsquo;s no public checkout: the link below is yours alone.`,
      cta: "Claim my seat",
      ctaHref: payUrl(o.token),
      race: !!o.raceLeft && payUrl(o.token),
    }),
  };
}

/** Every seat is taken: they are in line. */
export function batchFullEmail(name?: string | null) {
  return {
    subject: to(name, "every seat is taken. You're in line"),
    ...mail({
      preheader: "We'll email you if a seat opens.",
      art: ["full.png", "A row of dark armchairs, all taken"],
      title: to(name, "every seat is taken."),
      body: `All ${BATCH_SEATS} seats are held right now, so we put you in line. Everyone has ${BATCH_PAY_DAYS} days to pay. If someone doesn&rsquo;t, their seat moves down the line, and we email you the moment it&rsquo;s your turn.`,
    }),
  };
}

export function batchPayReminderEmail(o: { token: string; payBy: Date; last: boolean; name?: string | null; seatNo?: number | null; live: BatchLive }) {
  return {
    subject: to(o.name, o.last ? "this is the last day for your seat" : "your seat is still reserved"),
    ...mail({
      preheader: `Yours until ${wib(o.payBy)}.`,
      art: o.last ? ["last-day.png", "The yellow armchair at night, lit by a lamp"] : ["reminder.png", "The yellow armchair next to a clock"],
      ticket: { name: o.name, seatNo: o.seatNo, until: o.payBy },
      title: to(o.name, o.last ? "this is the last day." : "your seat is still reserved."),
      body: o.last
        ? `When the time runs out, we release your seat, and we can&rsquo;t promise you another one.${live(o.live)}`
        : `We&rsquo;re holding one of only ${BATCH_SEATS} seats for you. Nobody else can take it until the time runs out. After that, it&rsquo;s no longer yours.${live(o.live)}`,
      cta: "Claim my seat",
      ctaHref: payUrl(o.token),
    }),
  };
}

/** Three days passed without a payment. */
export function batchReleasedEmail(name?: string | null) {
  return {
    subject: to(name, "your seat was released"),
    ...mail({
      preheader: "The time to pay ran out.",
      art: ["released.png", "An empty plinth, the yellow armchair now on the next one"],
      title: to(name, "your seat was released."),
      body: `The time to pay ran out, so your seat is open to someone else now. Already paid? Message <a href="https://t.me/amandiooo" style="color:${INK};font-weight:600;">@amandiooo</a> on Telegram and we&rsquo;ll sort it out.`,
    }),
  };
}

/** Paid. Whoever isn't in the BingX race yet is told about it, while there are places. */
export function batchPaidEmail({ name, seatNo, payToken, bingxUid, raceLeft }: { raceLeft?: number; name?: string | null; seatNo?: number | null; payToken?: string | null; bingxUid?: string | null }) {
  return {
    subject: to(name, `you're in. Welcome to Batch ${BATCH_CURRENT}`),
    ...mail({
      preheader: `One of ${BATCH_SEATS}.`,
      art: ["paid.png", "The yellow armchair next to a trading desk with two screens"],
      ticket: { name, seatNo },
      title: to(name, "you&rsquo;re in."),
      body: `You&rsquo;re one of ${BATCH_SEATS}. We got your payment, and your seat in Batch ${BATCH_CURRENT} is yours. We&rsquo;ll message you on Telegram with what happens next.`,
      race: !!raceLeft && !!payToken && !bingxUid && payUrl(payToken),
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
