---
title: "AI app and game building has grown about 6% a week since June"
description: We counted six months of public GitHub activity. Commits co-written by Claude grew 4.7x and new game projects built with Claude Code grew 3.7x, while GitHub as a whole grew 1.4x. Here is the data, the method and the caveats.
published: 2026-12-05T18:44:00-06:00
section: Analysis
image: /assets/news/ai-built-software-growth-2026-12/growth.png
imageAlt: Line chart, indexed to the week of June 1, 2026. Commits co-authored by Claude reach 473 and new game repos mentioning Claude Code reach 372 by late November, while all new public GitHub repos reach 137.
tags: AI-built apps, AI-built games, vibe coding, Claude Code, GitHub, data
disclosure: I run RemadeByAI, a free directory of apps built with AI, so I have an interest in this trend being real. That's why every number below comes from public GitHub data anyone can re-run, not from our own listing count.
---
Lately it has felt like there are more AI-built apps and games every time we look. Our own directory grew from 302 to 379 listings in a week, but that number mostly measures how hard we hunted. So we asked a question we could actually check: is the amount of software being built with AI going up across the board, and by how much?

Short answer: yes, a lot. Over the 26 weeks from June 1 to November 29, 2026, public code co-written by Claude grew about **6.4% per week**, compounded. That is 4.7 times as much in late November as in early June. New game projects that mention Claude Code grew about **5.4% per week** (3.7x). GitHub as a whole grew about 1.3% a week (1.4x) over the same time.

## The chart

![Commits co-authored by Claude and new game repos mentioning Claude Code both rose about fourfold from June to late November 2026, while all new GitHub repos rose 1.4x](/assets/news/ai-built-software-growth-2026-12/growth.png)

All three lines start at 100 in the week of June 1. The blue and orange lines are AI-built work. The dashed gray line is every new public repository on GitHub, so you can see how much of the rise is just GitHub getting busier. (Not much.)

## The numbers

| Weekly count (GitHub search) | Week of Jun 1 | Week of Nov 23 | Change | Per week |
|---|---|---|---|---|
| Public commits with a "Co-Authored-By: Claude" line | 3.0 million | 14.1 million | 4.7x | +6.4% |
| New game repos whose README mentions "Claude Code" | 1,026 | 3,815 | 3.7x | +5.4% |
| New repos whose README says "built with Claude" | 585 | 1,328 | 2.3x | +3.3% |
| New repos tagged claude-code | 2,187 | 6,186 | 2.8x | +4.3% |
| New repos tagged vibe-coding | 130 | 268 | 2.1x | +2.9% |
| All new public repos (baseline) | 1.88 million | 2.56 million | 1.4x | +1.3% |

"Per week" is the compound weekly rate that turns the first week into the last one over 25 steps. A trend line through all 26 weeks gives almost the same answer (+6.7% for commits, +6.4% for games).

## It wasn't a smooth climb

The growth came in a burst. Through June, July and August the AI lines rose slowly, not much faster than GitHub overall. Then from late August to mid-October they took off: weekly Claude co-authored commits went from 4.4 million (week of August 24) to 10.8 million (week of October 12), and new Claude Code game repos from 1,191 to 3,658. Since then the climb has slowed: the last four weeks were 37% above the four before for commits and 16% above for games, while repos tagged claude-code stayed about level.

So "6% a week" is the six-month average, not a promise about next week. A fair way to say it: **AI-assisted app and game building roughly quadrupled in six months, while GitHub overall grew by about a third.**

## It matches what others see

- **GitHub's own [Octoverse 2026](https://github.blog/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/)** (published October 28) reports 34.3 billion commits in the year to September 2026, about three times two years earlier. It says activity "accelerated sharply after June 2026", that about 55% of commits since June came from brand-new repositories, and that the share of pull requests started by an AI agent went from 17% in March to over 40% in September.
- **LangPop's [AI coding tool index](https://www.langpop.com/ai/tools)** counted about 4.1 million Claude Code commits in the week of July 26 to August 1, 2026, using the same commit search. We got 4.27 million for the week of July 27 to August 2, so the two counts agree.
- **SemiAnalysis** estimated in February 2026 ([report via GIGAZINE](https://gigazine.net/gsc_news/en/20260210-claude-code-github-commits-4-percent-20-percent)) that Claude Code already wrote about 4% of public GitHub commits.

## How we measured it

We ran the same GitHub search for each Monday-to-Sunday week from June 1 to November 29, 2026 and recorded the total count GitHub reports:

- Commits: `"Co-Authored-By: Claude"` with `committer-date` set to each week. Claude Code adds this line to commits by default.
- Repositories, by `created` date: `topic:claude-code`, `topic:vibe-coding`, `"built with Claude" in:readme`, `"vibe coded" in:readme`, `game "Claude Code" in:readme`, and `is:public` for the baseline.

The raw weekly numbers are here: [weekly-counts.csv](/assets/news/ai-built-software-growth-2026-12/weekly-counts.csv). We pulled them on December 5, 2026.

## What this can't tell you

- **GitHub's counts are estimates.** For big commit searches GitHub flags the results as incomplete, and LangPop saw the same query swing by about 13%. Week-to-week wiggles mean little; the six-month shape is what holds up.
- **It only sees what is labeled.** People can delete the co-author line, and many tools (Cursor, Copilot, ChatGPT pasted code) don't add one, so this undercounts AI-built work overall. It leans heavily toward Claude because Claude Code signs its commits.
- **Public code only.** Private repos, app stores and itch.io aren't in it.
- **A mention isn't proof.** A README that says "Claude Code" usually means it was built with it, but not always. Spam repo families also show up now and then; the spike in game repos in the week of November 16 may be partly that.
- **One commit is not one app.** Commits measure how much building is happening, not how many finished apps come out of it.

## What it means for you

More people are building software they couldn't have built a year ago, and a lot of it is games. Most of it never leaves GitHub. That's why we check each one by hand before it goes on RemadeByAI: it has to work today and really be built with AI. Browse [the newest listings](/new/), the [games](/games/), or [list your own](/list/).
