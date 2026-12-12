---
title: "Steam's AI label counts AI art, not AI code. Here are 245 games where AI wrote the code"
description: Over half of November's new Steam games carried Steam's AI disclosure, but since January that label doesn't cover AI coding tools. We looked at the 245 games on RemadeByAI where AI wrote most of the code. Only 2 are on Steam.
published: 2026-12-11T21:36:00-06:00
section: Analysis
image: /assets/news/steam-ai-label-misses-code-2026-12/where-games-live.png
imageAlt: Bar chart of 245 games coded with AI by where they are published. 85 on GitHub Pages, 73 on their own site, Vercel or Netlify, 62 on itch.io, 22 as downloads from GitHub, 2 on Steam and 1 in the App Store or Google Play.
tags: AI-built games, Steam, itch.io, vibe coding, Claude Code, data
disclosure: I run RemadeByAI, a free directory of apps and games built with AI, so I have an interest in AI-made games getting attention. The Steam figures below come from GamesChart and SteamDB, not from us; the rest is our own listing data, and it's small.
---
The big number in games news this month is about Steam. [GamesChart counted](https://gameschart.com/data/steam-ai-disclosure-count) that 2,790 of the 5,280 games released on Steam in November 2026, or **52.8%**, carried Steam's AI disclosure. That's the first month above half, up from 28.7% in January. TechPowerUp, [reading SteamDB](https://www.techpowerup.com/355452/nearly-50-of-all-new-steam-games-released-in-2026-openly-used-ai), puts it at 12,276 of 30,244 games for the year so far.

It's easy to read that as "half of new games are made by AI". But the label measures something narrower than that, and it misses the kind of AI game we spend our days looking at.

## What Steam's label counts

In January Valve rewrote its disclosure form. As [PC Gamer reported](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/), the form is now about AI content that "ships with your game, and is consumed by players": art, voices, music, writing, translations. AI tools used behind the scenes, including coding assistants, don't need to be disclosed. The form says "efficiency gains" from them are "not the focus of this section". GamesChart's own notes say the same thing.

So a game whose art was made with an image generator gets the label. A game where Claude Code or Codex wrote every line, but the art was drawn by hand, doesn't need one. The 52.8% is mostly a count of AI art, voices and text. Steam has no count of AI-written code.

## Where AI-coded games actually are

RemadeByAI lists games only when the maker says, or the commit history shows, that AI wrote most of the code. We've listed **245** of them since November 22. Here's where they're published:

![Bar chart: 85 games on GitHub Pages, 73 on their own site, Vercel or Netlify, 62 on itch.io, 22 as downloads from GitHub, 2 on Steam and 1 in an app store](/assets/news/steam-ai-label-misses-code-2026-12/where-games-live.png)

| | Games | Share |
|---|---|---|
| Play in a web browser | 229 | 93% |
| Free | 241 | 98% |
| Source code public | 162 | 66% |
| Open-source license | 120 | 49% |
| Made for a game jam | 29 | 12% |
| On Steam | 2 | 0.8% |

Only two are on Steam: [CODEX MORTIS](/apps/codex-mortis/), a paid roguelike shooter its developer says was vibe-coded with Claude Code, and [Meet Claude](/apps/meet-claude/), a free one. Both carry Steam's AI disclosure anyway, because AI also made their art or writing, and both chose to mention the code too.

The rest live where it costs nothing to publish and nothing to play: GitHub Pages, itch.io, a free Vercel or Netlify site. Most are small, browser-based and free. A Steam page costs $100 and a store review. A link to a GitHub Pages site costs nothing and goes up the same day.

## Who wrote the code

| AI tool named by the maker | Games |
|---|---|
| Claude (mostly through Claude Code) | 215 |
| OpenAI Codex | 15 |
| Cursor | 5 |
| Lovable | 4 |
| Gemini | 3 |
| Others (Grok, GitHub Copilot, local models) | 5 |

A game can use more than one tool, so this adds up to more than 245. Claude leads by a long way, but that is partly how we find games: Claude Code signs its commits, so its games are easy to spot on GitHub, while Cursor and pasted ChatGPT code usually leave no trace. 110 of the 245 have AI co-author lines in their commit history; the others rest on the maker's own words, an itch.io AI disclosure, or the rules of an AI-only game jam.

itch.io handles this differently from Steam: its AI disclosure has a separate "code" box. For 28 of our games, that box is part of how we confirmed the AI code.

## What this means

- **Steam's number is about content, not code.** It's a good measure of AI art and voice in commercial games. It tells you little about how many games are now written by AI, because the rule says not to report that.
- **AI-coded games are mostly a different crowd.** They're hobby projects, jam entries and experiments, often made by one person in days or weeks and given away in the browser. That world barely touches Steam.
- **Nobody is counting them well.** The best public signal we know is GitHub: commits co-written by Claude grew about 4.7 times from June to November, as [we wrote last week](/news/ai-built-software-growth-2026-12/). Our 245 are a hand-checked sample, not a census.

## Caveats

- Our list is a sample, not a count of everything. We find games through GitHub, itch.io, jams and makers who write in, and that leans toward open-source browser games and toward Claude.
- "Where it's published" is each game's main link. A few itch.io games also have a GitHub page, and a couple of web games are also on mobile.
- We didn't check every Steam game for AI code; we couldn't. The point is that Steam's form doesn't ask.

The data behind this story is free to reuse: [ai-coded-games.csv](/assets/news/steam-ai-label-misses-code-2026-12/ai-coded-games.csv) (one row per game). Every listing says how we know AI wrote it. Browse the [games](/games/), or see them [by AI tool](/built-with/).
