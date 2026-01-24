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
  {
    id: 5,
    name: "publishers_tenancy",
    sql: `
      CREATE TABLE IF NOT EXISTS publishers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS publisher_api_keys (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        publisher_id TEXT NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT 'default',
        key_hash TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        revoked_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS publisher_api_keys_publisher_id_idx ON publisher_api_keys(publisher_id);
      CREATE INDEX IF NOT EXISTS publisher_api_keys_revoked_at_idx ON publisher_api_keys(revoked_at);

      -- Default demo publisher for local/dev usage.
      INSERT INTO publishers (id, name)
      VALUES ('demo', 'Demo Publisher')
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        updated_at = now();

      ALTER TABLE advertisers
      ADD COLUMN IF NOT EXISTS publisher_id TEXT REFERENCES publishers(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS advertisers_publisher_id_idx ON advertisers(publisher_id);

      ALTER TABLE campaigns
      ADD COLUMN IF NOT EXISTS publisher_id TEXT REFERENCES publishers(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS campaigns_publisher_id_idx ON campaigns(publisher_id);

      -- Backfill existing "direct" campaigns to demo publisher so legacy seed data keeps working.
      UPDATE campaigns
      SET publisher_id = 'demo'
      WHERE publisher_id IS NULL AND source = 'direct';

      -- Keep advertisers aligned with their direct campaigns (best-effort backfill).
      UPDATE advertisers a
      SET publisher_id = c.publisher_id
      FROM campaigns c
      WHERE c.advertiser_id = a.id
        AND c.source = 'direct'
        AND a.publisher_id IS NULL;

      ALTER TABLE creatives
      ADD COLUMN IF NOT EXISTS publisher_id TEXT REFERENCES publishers(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS creatives_publisher_id_idx ON creatives(publisher_id);

      -- Backfill creatives publisher_id from campaigns.
      UPDATE creatives cr
      SET publisher_id = c.publisher_id
      FROM campaigns c
      WHERE c.id = cr.campaign_id
        AND cr.publisher_id IS NULL;

      -- Attribute events/decisions to a publisher.
      ALTER TABLE ad_decisions
      ADD COLUMN IF NOT EXISTS publisher_id TEXT REFERENCES publishers(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS ad_decisions_publisher_id_idx ON ad_decisions(publisher_id);

      ALTER TABLE ad_impressions
      ADD COLUMN IF NOT EXISTS publisher_id TEXT REFERENCES publishers(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS ad_impressions_publisher_id_idx ON ad_impressions(publisher_id);

      ALTER TABLE ad_clicks
      ADD COLUMN IF NOT EXISTS publisher_id TEXT REFERENCES publishers(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS ad_clicks_publisher_id_idx ON ad_clicks(publisher_id);

      ALTER TABLE ad_conversions
      ADD COLUMN IF NOT EXISTS publisher_id TEXT REFERENCES publishers(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS ad_conversions_publisher_id_idx ON ad_conversions(publisher_id);

      -- Backfill legacy events to demo publisher.
      UPDATE ad_decisions SET publisher_id = 'demo' WHERE publisher_id IS NULL;
      UPDATE ad_impressions SET publisher_id = 'demo' WHERE publisher_id IS NULL;
      UPDATE ad_clicks SET publisher_id = 'demo' WHERE publisher_id IS NULL;
      UPDATE ad_conversions SET publisher_id = 'demo' WHERE publisher_id IS NULL;
    `,
  },
  {
    id: 6,
    name: "publisher_key_scopes_and_last_used",
    sql: `
      ALTER TABLE publisher_api_keys
      ADD COLUMN IF NOT EXISTS scopes TEXT[] NOT NULL DEFAULT ARRAY['ads:decide'];

      ALTER TABLE publisher_api_keys
      ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ;
    `,
  },
  {
    id: 7,
    name: "decision_ads_audit",
    sql: `
      CREATE TABLE IF NOT EXISTS ad_decision_ads (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        ads_request_id TEXT NOT NULL,
        publisher_id TEXT REFERENCES publishers(id) ON DELETE SET NULL,
        request_id TEXT,
        ad_unit_id TEXT,
        ad_instance_id TEXT,
        advertiser_id TEXT,
        campaign_id UUID,
        creative_id TEXT,
        reasons JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS ad_decision_ads_ads_request_id_idx ON ad_decision_ads(ads_request_id);
      CREATE INDEX IF NOT EXISTS ad_decision_ads_publisher_id_idx ON ad_decision_ads(publisher_id);
      CREATE UNIQUE INDEX IF NOT EXISTS ad_decision_ads_unique_idx ON ad_decision_ads(ads_request_id, ad_instance_id);
    `,
  },
  {
    id: 8,
    name: "decision_no_fill_reason",
    sql: `
      ALTER TABLE ad_decisions
      ADD COLUMN IF NOT EXISTS no_fill_reason TEXT;

      ALTER TABLE ad_decisions
      ADD COLUMN IF NOT EXISTS decision_reason_codes JSONB;

      CREATE INDEX IF NOT EXISTS ad_decisions_no_fill_reason_idx ON ad_decisions(no_fill_reason);
    `,
  },
  {
    id: 9,
    name: "decision_query_policy",
    sql: `
      ALTER TABLE ad_decisions
      ADD COLUMN IF NOT EXISTS query_policy_allowed BOOLEAN;

      ALTER TABLE ad_decisions
      ADD COLUMN IF NOT EXISTS query_policy_reason_codes JSONB;
    `,
  },
  {
    id: 10,
    name: "offer_sources",
    sql: `
      CREATE TABLE IF NOT EXISTS offer_sources (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        publisher_id TEXT REFERENCES publishers(id) ON DELETE CASCADE,
        source_id TEXT NOT NULL,
        url TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
        etag TEXT,
        last_modified TEXT,
        last_checked_at TIMESTAMPTZ,
        last_ingested_at TIMESTAMPTZ,
        last_ingested_count INTEGER,
        last_error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS offer_sources_publisher_id_idx ON offer_sources(publisher_id);
      CREATE INDEX IF NOT EXISTS offer_sources_status_idx ON offer_sources(status);

      -- Enforce unique source_id within a publisher.
      CREATE UNIQUE INDEX IF NOT EXISTS offer_sources_unique_per_publisher_idx
      ON offer_sources(publisher_id, source_id)
      WHERE publisher_id IS NOT NULL;

      -- Enforce unique source_id for global (network) sources.
      CREATE UNIQUE INDEX IF NOT EXISTS offer_sources_unique_global_idx
      ON offer_sources(source_id)
      WHERE publisher_id IS NULL;
    `,
  },
];
