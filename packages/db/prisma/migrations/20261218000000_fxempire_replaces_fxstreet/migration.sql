-- FXStreet refuses requests from our server (HTTP 403 on every poll); FXEmpire's forecasts feed replaces it.
UPDATE "sources" SET "enabled" = false WHERE "code" = 'FXS';
INSERT INTO "sources" ("code", "name", "url", "adapter", "enabled", "poll_minutes") VALUES
  ('FXE', 'FXEmpire Forecasts', 'https://www.fxempire.com', 'rss', true, 60)
ON CONFLICT ("code") DO NOTHING;
