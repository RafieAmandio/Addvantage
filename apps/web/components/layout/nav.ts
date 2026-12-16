import { isMockMode } from "@/lib/config/public";

/** App menu: the sidebar renders it, search offers its pages. */
export interface NavEntry {
  label: string;
  href: string;
  group: string;
  icon: string;
  /** Shown with a SOON tag; the route renders a coming-soon page. */
  soon?: boolean;
  /** Left out of the menu; the route still works and keeps its header title. */
  hidden?: boolean;
  /** One-line header tagline for the route. */
  tagline: string;
}

export const nav: NavEntry[] = [
  { label: "Home", href: "/app", group: "main", icon: "home", tagline: "Your desk: consensus, calendar and the active plan." },
  { label: "Today's Brief", href: "/app/brief", group: "main", icon: "brief", tagline: "What moved overnight and what matters before the open." },
  { label: "News", href: "/app/news", group: "main", icon: "news", tagline: "Market-moving news with what it means for price." },
  { label: "Calendar", href: "/app/calendar", group: "main", icon: "calendar", tagline: "Scheduled events, forecasts and their last reactions." },
  { label: "Channel", href: "/app/channel", group: "main", icon: "channel", tagline: "Desk notes and threads from the analysts." },
  { label: "Trading Plan", href: "/app/plan", group: "tools", icon: "plan", tagline: "Entries, stops and targets with the thesis behind them." },
  { label: "Consultation", href: "/app/consult", group: "tools", icon: "consult", tagline: "Ask the desk about a setup, one to one." },
  { label: "Education", href: "/app/education", group: "tools", icon: "education", tagline: "Primers and video modules for the method." },
  { label: "Hashtags", href: "/app/tags", group: "tools", icon: "tags", tagline: "Every item filed by theme." },
  { label: "Instruments", href: "/app/instrument", group: "tools-forex", icon: "instruments", tagline: "Every pair at a glance: price, range used, RSI and whether to act now." },
  { label: "RSI Heatmap", href: "/app/heatmap", group: "tools-forex", icon: "heatmap", tagline: "Overbought and oversold across pairs and timeframes." },
  { label: "ATR Levels", href: "/app/atr", group: "tools-forex", icon: "atr", tagline: "Daily range bands per instrument." },
  { label: "Macro", href: "/app/macro", group: "tools-forex", icon: "macro", tagline: "Central banks, rate gaps, yields and risk mood for FX." },
  { label: "Morning Scan", href: "/app/lab/scan", group: "tools-forex", icon: "scan", hidden: true, tagline: "Read every market after the daily close, then rank today's plan." },
  { label: "Chart Lab", href: "/app/lab", group: "tools-forex", icon: "method", soon: !isMockMode(), tagline: "Key levels, breakouts and setups drawn on the chart for every market." },
  { label: "Gap Scanner", href: "/app/gap-screener", group: "tools-forex", icon: "gap", tagline: "Weekend gaps and whether they filled." },
  { label: "BTC Cycle", href: "/app/btc", group: "tools-crypto", icon: "btc", tagline: "Bitcoin's cycle read: the plan word, risk score, recovery checks and buyer costs." },
  { label: "Token Unlocks", href: "/app/unlocks", group: "tools-crypto", icon: "unlocks", tagline: "Supply shocks from upcoming unlocks, top 200 only." },
  { label: "Upgrade Radar", href: "/app/upgrades", group: "tools-crypto", icon: "radar", tagline: "Network upgrades and launches that move price." },
  { label: "Intel Map", href: "/app/intel", group: "tools", icon: "intel", tagline: "Where the news is coming from." },
  { label: "Watchlist", href: "/app/watchlist", group: "tools", icon: "watchlist", tagline: "The instruments you follow." },
  { label: "Journal", href: "/app/journal", group: "tools", icon: "journal", tagline: "Check a plan before you trade, log it, and see what links your winners." },
  { label: "Subscription", href: "/app/subscription", group: "account", icon: "subscription", tagline: "Your tier and billing." },
  { label: "Settings", href: "/app/settings", group: "account", icon: "settings", tagline: "Profile, notifications and preferences." },
  { label: "Admin", href: "/admin/review", group: "admin", icon: "admin", tagline: "Review queue and sources." },
];
