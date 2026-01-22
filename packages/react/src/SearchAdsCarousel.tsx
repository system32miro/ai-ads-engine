import type {
  BazaarContent,
  ClickEvent,
  ClientMeta,
  ImpressionEvent,
  SearchAdsCarousel,
} from "@ai-ads-engine/contracts";
import React, { useEffect, useMemo, useRef } from "react";
import { randomId } from "./ids.js";

export type SearchAdsCarouselProps = {
  bazaarContent: BazaarContent | null;
  adUnitId: string;
  requestId?: string;
  client?: ClientMeta;
  minViewabilityMs?: number;
  redirectBaseUrl?: string;
  onImpression?: (event: ImpressionEvent) => void;
  onClick?: (event: ClickEvent) => void;
};

type ImpressionState = {
  impressionId?: string;
  firedAt?: number;
};

function clickIdFromAdDataToken(adDataToken: string): string | null {
  const parts = adDataToken.split(".");
  if (parts.length === 2 && parts[0]) return parts[0];
  return null;
}

export function SearchAdsCarouselView(props: SearchAdsCarouselProps) {
  const {
    bazaarContent,
    adUnitId,
    requestId,
    client,
    minViewabilityMs = 500,
    redirectBaseUrl,
    onImpression,
    onClick,
  } = props;

  const carousel: SearchAdsCarousel | null = bazaarContent?.ads_content ?? null;

  const cardsRef = useRef<Map<string, HTMLElement>>(new Map());
  const seenRef = useRef<Set<string>>(new Set());
  const impressionStateRef = useRef<Map<string, ImpressionState>>(new Map());

  const clickBase = useMemo(() => {
    if (!redirectBaseUrl) return null;
    return redirectBaseUrl.replace(/\/+$/, "");
  }, [redirectBaseUrl]);

  useEffect(() => {
    if (!carousel) return;
    if (typeof IntersectionObserver === "undefined") return;

    const timeouts = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const adInstanceId = el.dataset["adInstanceId"];
          if (!adInstanceId) continue;
          if (seenRef.current.has(adInstanceId)) {
            observer.unobserve(el);
            continue;
          }

          const isVisible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
          if (!isVisible) {
            const timeoutId = timeouts.get(adInstanceId);
            if (timeoutId) {
              window.clearTimeout(timeoutId);
              timeouts.delete(adInstanceId);
            }
            continue;
          }

          if (!timeouts.has(adInstanceId)) {
            const timeoutId = window.setTimeout(() => {
              const ad = carousel.ads.find((a) => a.adInstanceId === adInstanceId);
              if (!ad) return;

              const impressionId = randomId("imp");
              impressionStateRef.current.set(adInstanceId, {
                impressionId,
                firedAt: Date.now(),
              });
              seenRef.current.add(adInstanceId);

              onImpression?.({
                type: "impression",
                timestampMs: Date.now(),
                impressionId,
                viewabilityMs: minViewabilityMs,
                adDataToken: ad.adDataToken,
                adUnitId,
                requestId,
                adsRequestId: carousel.adsRequestId,
                adInstanceId,
                client,
              });

              const element = cardsRef.current.get(adInstanceId);
              if (element) observer.unobserve(element);
            }, minViewabilityMs);

            timeouts.set(adInstanceId, timeoutId);
          }
        }
      },
      { threshold: [0, 0.5, 1] },
    );

    for (const el of cardsRef.current.values()) observer.observe(el);

    return () => {
      observer.disconnect();
      for (const timeoutId of timeouts.values()) window.clearTimeout(timeoutId);
      timeouts.clear();
    };
  }, [carousel, adUnitId, requestId, client, minViewabilityMs, onImpression]);

  if (!carousel) return null;

  return (
    <section
      aria-label="Sponsored results"
      style={{
        border: "1px solid #e5e7eb",
        borderRadius: 12,
        padding: 12,
        background: "#fff",
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#6b7280" }}>
          {carousel.preamble}
        </span>
        <span style={{ fontSize: 11, color: "#9ca3af" }}>{carousel.adsRequestId}</span>
      </div>

      <div
        style={{
          display: "grid",
          gridAutoFlow: "column",
          gridAutoColumns: "minmax(220px, 1fr)",
          gap: 12,
          overflowX: "auto",
          paddingBottom: 4,
          scrollSnapType: "x mandatory",
        }}
      >
        {carousel.ads.map((ad) => {
          const href = clickBase
            ? `${clickBase}/r/${encodeURIComponent(ad.adDataToken)}`
            : ad.target.value;

          return (
            <a
              key={ad.adInstanceId}
              href={href}
              target="_blank"
              rel="noreferrer"
              data-ad-instance-id={ad.adInstanceId}
              ref={(node: HTMLAnchorElement | null) => {
                if (!node) {
                  cardsRef.current.delete(ad.adInstanceId);
                  return;
                }
                cardsRef.current.set(ad.adInstanceId, node);
              }}
              onClick={() => {
                const clickId = clickIdFromAdDataToken(ad.adDataToken) ?? randomId("clk");
                const impressionState = impressionStateRef.current.get(ad.adInstanceId);
                onClick?.({
                  type: "click",
                  timestampMs: Date.now(),
                  clickId,
                  impressionId: impressionState?.impressionId,
                  adDataToken: ad.adDataToken,
                  adUnitId,
                  requestId,
                  adsRequestId: carousel.adsRequestId,
                  adInstanceId: ad.adInstanceId,
                  client,
                });
              }}
              style={{
                scrollSnapAlign: "start",
                display: "block",
                border: "1px solid #eef2f7",
                borderRadius: 12,
                padding: 12,
                textDecoration: "none",
                color: "inherit",
                background: "#fafafa",
              }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                {ad.faviconUrl ? (
                  <img
                    src={ad.faviconUrl}
                    alt=""
                    width={20}
                    height={20}
                    style={{ borderRadius: 4, flex: "0 0 auto" }}
                  />
                ) : (
                  <div
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      background: "#e5e7eb",
                      flex: "0 0 auto",
                    }}
                  />
                )}
                <div style={{ fontSize: 12, color: "#6b7280" }}>
                  {ad.companyName ?? ad.advertiser?.name ?? ad.advertiserId}
                </div>
              </div>

              <div style={{ marginTop: 10, display: "flex", gap: 10 }}>
                <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 600,
                      lineHeight: 1.2,
                      marginBottom: 6,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                    }}
                  >
                    {ad.title}
                  </div>
                  {ad.body ? (
                    <div
                      style={{
                        fontSize: 13,
                        color: "#4b5563",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        display: "-webkit-box",
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: "vertical",
                      }}
                    >
                      {ad.body}
                    </div>
                  ) : null}
                </div>

                {ad.imageUrl ? (
                  <img
                    src={ad.imageUrl}
                    alt=""
                    width={64}
                    height={64}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 10,
                      objectFit: "cover",
                      flex: "0 0 auto",
                      background: "#e5e7eb",
                    }}
                  />
                ) : null}
              </div>

              <div style={{ marginTop: 10, fontSize: 12, color: "#2563eb" }}>Open</div>
            </a>
          );
        })}
      </div>
    </section>
  );
}
