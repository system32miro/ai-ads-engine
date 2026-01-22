export type Migration = {
  id: number;
  name: string;
  sql: string;
};

export const migrations: Migration[] = [
  {
    id: 1,
    name: "init_inventory",
    sql: `
      CREATE EXTENSION IF NOT EXISTS pgcrypto;

      CREATE TABLE IF NOT EXISTS schema_migrations (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS advertisers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        url TEXT,
        favicon_url TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS campaigns (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        advertiser_id TEXT NOT NULL REFERENCES advertisers(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'direct' CHECK (source IN ('direct', 'network')),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'archived')),
        priority INTEGER NOT NULL DEFAULT 100,
        start_at TIMESTAMPTZ,
        end_at TIMESTAMPTZ,
        allowed_countries TEXT[],
        daily_budget_micros BIGINT,
        total_budget_micros BIGINT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS campaigns_advertiser_id_idx ON campaigns(advertiser_id);
      CREATE INDEX IF NOT EXISTS campaigns_status_idx ON campaigns(status);

      CREATE TABLE IF NOT EXISTS creatives (
        id TEXT PRIMARY KEY,
        campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
        advertiser_id TEXT NOT NULL REFERENCES advertisers(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
        company_name TEXT,
        title TEXT NOT NULL,
        body TEXT,
        image_url TEXT,
        favicon_url TEXT,
        target_url TEXT NOT NULL,
        keywords TEXT[] NOT NULL DEFAULT '{}',
        search_tsv TSVECTOR,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS creatives_campaign_id_idx ON creatives(campaign_id);
      CREATE INDEX IF NOT EXISTS creatives_advertiser_id_idx ON creatives(advertiser_id);
      CREATE INDEX IF NOT EXISTS creatives_status_idx ON creatives(status);

      -- Keep search_tsv maintained via trigger (generated columns require IMMUTABLE expressions).
      CREATE OR REPLACE FUNCTION creatives_search_tsv_update() RETURNS trigger AS $$
      BEGIN
        NEW.search_tsv := to_tsvector(
          'simple',
          concat_ws(
            ' ',
            coalesce(NEW.title, ''),
            coalesce(NEW.body, ''),
            array_to_string(coalesce(NEW.keywords, '{}'::text[]), ' ')
          )
        );
        RETURN NEW;
      END
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS creatives_search_tsv_trigger ON creatives;
      CREATE TRIGGER creatives_search_tsv_trigger
      BEFORE INSERT OR UPDATE OF title, body, keywords
      ON creatives
      FOR EACH ROW
      EXECUTE FUNCTION creatives_search_tsv_update();

      CREATE INDEX IF NOT EXISTS creatives_search_tsv_gin_idx ON creatives USING GIN (search_tsv);
    `,
  },
  {
    id: 2,
    name: "events_and_metrics",
    sql: `
      CREATE TABLE IF NOT EXISTS ad_decisions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        request_id TEXT NOT NULL,
        ads_request_id TEXT,
        stable_id_hash TEXT,
        tier TEXT,
        country TEXT,
        surface TEXT,
        query TEXT,
        ad_unit_id TEXT,
        returned_ads INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS ad_decisions_created_at_idx ON ad_decisions(created_at DESC);
      CREATE INDEX IF NOT EXISTS ad_decisions_ad_unit_id_idx ON ad_decisions(ad_unit_id);

      CREATE TABLE IF NOT EXISTS ad_impressions (
        impression_id TEXT PRIMARY KEY,
        event_time TIMESTAMPTZ NOT NULL,
        timestamp_ms BIGINT NOT NULL,
        viewability_ms INTEGER,
        request_id TEXT,
        ad_unit_id TEXT,
        ads_request_id TEXT,
        ad_instance_id TEXT,
        advertiser_id TEXT,
        campaign_id UUID,
        creative_id TEXT,
        stable_id_hash TEXT,
        client_platform TEXT,
        client_app_version TEXT,
        client_sdk_version TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS ad_impressions_event_time_idx ON ad_impressions(event_time DESC);
      CREATE INDEX IF NOT EXISTS ad_impressions_campaign_id_idx ON ad_impressions(campaign_id);
      CREATE INDEX IF NOT EXISTS ad_impressions_ad_unit_id_idx ON ad_impressions(ad_unit_id);
      CREATE INDEX IF NOT EXISTS ad_impressions_creative_id_idx ON ad_impressions(creative_id);

      CREATE TABLE IF NOT EXISTS ad_clicks (
        click_id TEXT PRIMARY KEY,
        impression_id TEXT,
        event_time TIMESTAMPTZ NOT NULL,
        timestamp_ms BIGINT NOT NULL,
        request_id TEXT,
        ad_unit_id TEXT,
        ads_request_id TEXT,
        ad_instance_id TEXT,
        advertiser_id TEXT,
        campaign_id UUID,
        creative_id TEXT,
        stable_id_hash TEXT,
        client_platform TEXT,
        client_app_version TEXT,
        client_sdk_version TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS ad_clicks_event_time_idx ON ad_clicks(event_time DESC);
      CREATE INDEX IF NOT EXISTS ad_clicks_campaign_id_idx ON ad_clicks(campaign_id);
      CREATE INDEX IF NOT EXISTS ad_clicks_ad_unit_id_idx ON ad_clicks(ad_unit_id);
      CREATE INDEX IF NOT EXISTS ad_clicks_creative_id_idx ON ad_clicks(creative_id);

      CREATE TABLE IF NOT EXISTS ad_conversions (
        conversion_id TEXT PRIMARY KEY,
        click_id TEXT,
        event_time TIMESTAMPTZ NOT NULL,
        timestamp_ms BIGINT NOT NULL,
        value DOUBLE PRECISION,
        currency TEXT,
        request_id TEXT,
        ad_unit_id TEXT,
        ads_request_id TEXT,
        ad_instance_id TEXT,
        advertiser_id TEXT,
        campaign_id UUID,
        creative_id TEXT,
        stable_id_hash TEXT,
        client_platform TEXT,
        client_app_version TEXT,
        client_sdk_version TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS ad_conversions_event_time_idx ON ad_conversions(event_time DESC);
      CREATE INDEX IF NOT EXISTS ad_conversions_campaign_id_idx ON ad_conversions(campaign_id);
      CREATE INDEX IF NOT EXISTS ad_conversions_ad_unit_id_idx ON ad_conversions(ad_unit_id);
      CREATE INDEX IF NOT EXISTS ad_conversions_creative_id_idx ON ad_conversions(creative_id);
    `,
  },
  {
    id: 3,
    name: "click_dedupe_token_id",
    sql: `
      ALTER TABLE ad_clicks
      ADD COLUMN IF NOT EXISTS token_id TEXT;

      CREATE UNIQUE INDEX IF NOT EXISTS ad_clicks_token_id_uniq_idx
      ON ad_clicks(token_id)
      WHERE token_id IS NOT NULL;
    `,
  },
  {
    id: 4,
    name: "conversions_metadata",
    sql: `
      ALTER TABLE ad_conversions
      ADD COLUMN IF NOT EXISTS metadata JSONB;
    `,
  },
];
