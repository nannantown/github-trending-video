# github-trending-video

A fully automated daily video pipeline that turns the day's top GitHub Trending repositories into a short narrated video, published every day to Instagram and YouTube.

**Live account:** [@ai_trend_daily_ on Instagram](https://www.instagram.com/ai_trend_daily_/)

## What it does

Every day, without manual operation, the pipeline:

1. **Collects** the day's top trending repositories from GitHub.
2. **Enriches** each repository with structured data (what it is, why it is trending, who it is for).
3. **Writes** a Japanese narration script and captions from that data.
4. **Synthesizes** voice narration with a local TTS engine (AivisSpeech).
5. **Renders** the video with [Remotion](https://www.remotion.dev/) (React-based programmatic video).
6. **Publishes** to Instagram Reels and YouTube, with cover-frame selection, captions, retry handling, and posting-state tracking so a failed upload never double-posts.

## How it runs

- **GitHub Actions** workflows (`.github/workflows/`) drive the daily schedule, posting, token refresh, and stats collection. All credentials are GitHub Actions secrets — nothing sensitive is stored in this repository.
- **Scripts** (`scripts/`) implement each pipeline stage as small Node.js modules, each with its own test file (`*.test.mjs`, run with `npm test`).
- **Video compositions** (`src/`) are Remotion/React components; the same data renders both the Instagram and YouTube variants.
- **Data** (`data/`) holds the enriched trending data, posting ledger, and performance history used for weekly PDCA reviews of hooks and formats.

## Tech

TypeScript, React 19, Remotion 4, Node.js, GitHub Actions, AivisSpeech (TTS), Instagram Graph API, YouTube Data API.

## Status

In daily production. As of December 17, 2026, the account has published 218 posts and has about 2,100 followers, grown almost entirely through non-follower recommendations.

Built and operated by [Koki Naniwa](https://github.com/nannantown).
