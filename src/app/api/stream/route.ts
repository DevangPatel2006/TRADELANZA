import { getMarketTicker } from "@/lib/market/providers";
import { formatSessionLabel, getMarketSession } from "@/lib/market/sessions";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      req.signal.addEventListener("abort", () => {
        closed = true;
        try {
          controller.close();
        } catch {
          // ignore
        }
      });

      const pushSnapshot = async () => {
        if (closed) return;
        try {
          const [btc, eth, gold] = await Promise.all([
            getMarketTicker("BTC/USDT", "Bitcoin"),
            getMarketTicker("ETH/USDT", "Ethereum"),
            getMarketTicker("XAU/USD", "Gold Spot"),
          ]);
          const session = getMarketSession();
          const payload = JSON.stringify({
            type: "TICKER_UPDATE",
            session,
            sessionLabel: formatSessionLabel(session),
            tickers: [btc, eth, gold],
            sentAt: new Date().toISOString(),
          });
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        } catch {
          // keep stream alive
        }
      };

      await pushSnapshot();
      const interval = setInterval(pushSnapshot, 12_000);
      req.signal.addEventListener("abort", () => clearInterval(interval));
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
