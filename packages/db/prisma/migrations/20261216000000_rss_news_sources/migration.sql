-- Register the RSS news sources: central bank press feeds (FED, ECB, BOE, BOJ, BOC) and the
-- FX desks (FXStreet, InvestingLive, FinancialJuice). Adapter: apps/worker/src/adapters/rss.ts.
INSERT INTO "sources" ("code", "name", "url", "adapter", "enabled", "poll_minutes") VALUES
  ('FED', 'Federal Reserve — Press releases', 'https://www.federalreserve.gov', 'rss', true, 60),
  ('ECB', 'European Central Bank — Press', 'https://www.ecb.europa.eu', 'rss', true, 60),
  ('BOE', 'Bank of England — News', 'https://www.bankofengland.co.uk', 'rss', true, 60),
  ('BOJ', 'Bank of Japan — What''s new', 'https://www.boj.or.jp/en', 'rss', true, 60),
  ('BOC', 'Bank of Canada — Press releases', 'https://www.bankofcanada.ca', 'rss', true, 60),
  ('FXS', 'FXStreet — News', 'https://www.fxstreet.com', 'rss', true, 60),
  ('ILV', 'InvestingLive (ForexLive)', 'https://investinglive.com', 'rss', true, 60),
  ('FJ', 'FinancialJuice — Squawk', 'https://www.financialjuice.com', 'rss', true, 60)
ON CONFLICT ("code") DO NOTHING;
