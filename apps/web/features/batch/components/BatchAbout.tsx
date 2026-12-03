// What the batch is and what a seat includes. Facts only: every line here is in VIP+ today (see AccessSection).
const GET = [
  ["Daily and weekly trading plan", "Levels, bias and the reasons behind them, before the session opens."],
  ["1v1 with the founders", "Your trades and your plan, reviewed by the people who run the desk."],
  ["Live classes", "Weekly, recorded, and kept in the library."],
  ["The full education library", "Every module, from the first principles to the desk's own methods."],
  ["News with its impact", "Unfiltered headlines, what they move, and the economic calendar."],
  ["The private channels", "The founder broadcast and every collab channel, closed to the public."],
] as const;

const HOW = [
  ["Apply", "The form opens at 00:00 WIB on 4 January. It takes about ten minutes."],
  ["The desk reads it", "Every application, read by hand."],
  ["You hear back", "If you are chosen, we reach you on the handle you gave us."],
] as const;

function Block({ eyebrow, title, children }: { eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-y-8 border-t border-tv-ink pt-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-x-16 md:pt-10">
      <div>
        <p className="tv-eyebrow text-tv-mute">{eyebrow}</p>
        <h2 className="mt-4 text-[clamp(2rem,3.6vw,3rem)] font-semibold leading-[1] tracking-[-0.035em]">{title}</h2>
      </div>
      <div>{children}</div>
    </div>
  );
}

function List({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <ol>
      {rows.map(([t, d], i) => (
        <li key={t} className="grid grid-cols-[2.5rem_1fr] border-b border-tv-stone py-5 first:pt-0">
          <span className="pt-1 font-mono text-[12px] tracking-[0.08em] text-tv-mute">{String(i + 1).padStart(2, "0")}</span>
          <div>
            <p className="text-[19px] font-semibold tracking-[-0.015em]">{t}</p>
            <p className="mt-1.5 text-[16px] leading-[1.55] text-tv-graphite">{d}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function BatchAbout() {
  return (
    <section className="px-4 py-24 md:px-8 md:py-32">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-24 md:gap-32">
        <Block eyebrow="What this is" title="A seat at the desk.">
          <div className="space-y-5 text-[clamp(1.15rem,1.6vw,1.35rem)] leading-[1.5] tracking-[-0.01em]">
            <p>Batch 2027 is a year inside TradeVantage, next to the people who run it. You read the same plans, sit in the same classes and get your trades reviewed by the founders.</p>
            <p className="text-tv-graphite">It is not sold. Every seat is given to a trader the desk chooses, and most applications will not get one.</p>
          </div>
        </Block>
        <Block eyebrow="What a seat includes" title="Everything the desk uses.">
          <List rows={GET} />
        </Block>
        <Block eyebrow="How admission works" title="Three steps. One decision.">
          <List rows={HOW} />
        </Block>
      </div>
    </section>
  );
}
