# TraderLanza — AI Trading Intelligence Terminal

Production-grade AI Trading Intelligence platform focused on **Cryptocurrency** (`BTC/USDT`, `ETH/USDT`, major altcoins) and **Gold** (`XAU/USD`), featuring live market data, extensible real-time news intelligence, deterministic technical analysis, multi-timeframe bias scoring, 12-step trade setup validation, causal historical validation, trading journal, and quantitative backtesting lab.

## Architecture

- **Framework**: Next.js App Router (TypeScript) + Tailwind CSS + TradingView Lightweight Charts
- **Storage**: Built-in `node:sqlite` (`data/traderlanza.db`) for OHLCV cache, historical news archive, watchlist, alerts, journal entries, and preferences
- **Market Data Providers** (no paid key required):
  - **Crypto**: Binance Vision (`data-api.binance.vision`), Binance Spot, Coinbase Exchange fallback, CoinGecko Global stats, Binance Perpetual Futures (funding & open interest where available)
  - **Gold & Macro**: Yahoo Finance Chart API (`GC=F` Gold Futures, `DX-Y.NYB` DXY, `^TNX` US 10Y Yield) with Binance `PAXGUSDT` 24/7 physical-gold proxy fallback
- **News Intelligence Providers** (extensible `NewsProvider` interface):
  - Free out-of-the-box: CoinDesk, Cointelegraph, Decrypt, Federal Reserve Press Releases, FXStreet, Investing.com RSS + GDELT Doc 2.0 API
  - Optional API-key providers via `.env.local`: `FINNHUB_API_KEY`, `NEWSDATA_API_KEY`, `CRYPTOPANIC_API_KEY`
- **Quantitative Engines**:
  - `src/lib/quant/indicators.ts`: EMA (9/20/50/200), Wilder's RSI(14), MACD(12,26,9), ATR(14), VWAP, Swing HH/HL/LH/LL, BOS/CHOCH, Support/Resistance clustering, RSI Divergence
  - `src/lib/quant/biasEngine.ts`: Multi-timeframe (`15m`, `1h`, `4h`, `1d`) bias scoring, MTF conflict detection, dynamic S/R, scenarios, invalidation
  - `src/lib/quant/historicalValidation.ts`: Causal bar-by-bar historical simulation (next-bar open entry, fees + slippage, In-Sample / Out-of-Sample split, Wilson 95% CI, MFE/MAE, duration IQR)
  - `src/lib/quant/setupDetector.ts`: 12-step validation gate enforcing `NO TRADE` on unclear or conflicting market conditions
  - `src/lib/quant/backtestEngine.ts`: Configurable Backtesting Lab with equity curve and drawdown

## Getting Started

```bash
npm install
npm test
npm run build
npm run dev
```

Copy `.env.example` to `.env.local` if you want to enable optional Finnhub, NewsData, CryptoPanic, Telegram Bot, or SMTP webhook integrations.
