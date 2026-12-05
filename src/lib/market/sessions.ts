import type { MarketSession } from "@/types/trading";

export function getMarketSession(unixSeconds?: number): MarketSession {
  const date = unixSeconds ? new Date(unixSeconds * 1000) : new Date();
  const utcHour = date.getUTCHours();

  if (utcHour >= 13 && utcHour < 17) return "LONDON_NY_OVERLAP";
  if (utcHour >= 8 && utcHour < 13) return "LONDON";
  if (utcHour >= 17 && utcHour < 22) return "NEW_YORK";
  if (utcHour >= 0 && utcHour < 8) return "ASIA";
  return "AFTER_HOURS";
}

export function formatSessionLabel(session: MarketSession): string {
  switch (session) {
    case "ASIA":
      return "Asia Session";
    case "LONDON":
      return "London Session";
    case "LONDON_NY_OVERLAP":
      return "London / NY Overlap";
    case "NEW_YORK":
      return "New York Session";
    case "AFTER_HOURS":
      return "Rollover / Late NY";
  }
}

export function timeframeToSeconds(tf: string): number {
  switch (tf) {
    case "1m":
      return 60;
    case "5m":
      return 300;
    case "15m":
      return 900;
    case "30m":
      return 1800;
    case "1h":
      return 3600;
    case "4h":
      return 14400;
    case "1d":
      return 86400;
    default:
      return 3600;
  }
}
