---
title: "Apps get kept, games get finished: what 593 AI-built projects did in 2026"
description: I ran the numbers on the full commit history of all 593 GitHub projects on RemadeByAI. Two weeks after we listed them, 72% of the apps were still being worked on, but only 18% of the games.
published: 2026-12-22T03:20:00-06:00
section: Analysis
image: /assets/news/year-in-ai-built-software-2026/kept.png
imageAlt: Bar chart of projects with new commits after being listed. More than two weeks after listing, 72% of 201 apps and 18% of 88 games had new commits.
tags: AI-built apps, AI-built games, vibe coding, open source, GitHub, Claude Code, year in review, data
disclosure: I run RemadeByAI, a free directory of apps and games built with AI, so I have an interest in this software being taken seriously. The projects below are the ones we chose to list, not a random sample. My company's own apps are not among the 593.
---
The usual complaint about AI-built software is that nobody sticks around. Someone types a prompt, posts a screenshot and moves on. There is certainly a flood of it: Sensor Tower counted almost 560,000 new apps in Apple's App Store in the first half of 2026, [TechSpot reported](https://www.techspot.com/news/113213-apple-app-store-inundated-low-quality-vibecoded-apps.html), while downloads barely rose.

Whether people stick around is something you can check. Every project on GitHub keeps a dated record of each change. RemadeByAI lists 730 AI-built apps and games, and 593 of them have a public history there. On December 22 I pulled all 593 histories and counted.

For the projects we list, the complaint is mostly wrong about apps and mostly right about games. I don't think that is bad news for games.

## Apps get kept, games get finished

![More than two weeks after listing, 72% of apps and 18% of games had new commits](/assets/news/year-in-ai-built-software-2026/kept.png)

We listed 289 of these projects between November 21 and 30, so each has had at least three weeks to go quiet. Of the 201 apps, 145 (**72%**) were still getting new work more than two weeks after we listed them. Of the 88 games, 16 (**18%**) were.

Older projects tell the same story. Among those started before October, 94 of 114 apps had a commit in December, against 9 of 48 games.

A quiet game isn't necessarily an abandoned one. 51 of the 88 games had already gone more than a week without a change on the day we found them. They worked, they were online, and the maker was apparently done. [Tiny Skies](/apps/tiny-skies/) won Most Polished at Vibe Jam 2026, and its last commit is from May 6. A short game can be finished. An app that reads your bank account or edits your photos never quite is.

The games that did keep going are mostly the big ones: role-playing games, city builders, flight sims and multiplayer arenas, such as [World of ClaudeCraft](/apps/world-of-claudecraft/), [Little City](/apps/little-city/) and [The Lost Storm](/apps/the-lost-storm/).

## Size and company matter, but don't explain it

Games are usually smaller and made by one person, so maybe that is the whole difference. It isn't. I split both groups by how they looked on the day we listed them. This is the share still getting commits more than two weeks later:

| When we listed it | Apps | Games |
|---|---|---|
| All | 72% of 201 | 18% of 88 |
| Under 50 commits | 33% of 43 | 4% of 55 |
| 50 commits or more | 83% of 158 | 42% of 33 |
| One person | 40% of 52 | 7% of 68 |
| More than one person | 83% of 149 | 55% of 20 |

Apps are ahead in every row. But look down the columns too. A project that already had a second person was far more likely to still be moving. That doesn't prove company keeps a project alive, since lively projects also attract people. If you want to guess whether an AI-built app will still be looked after next month, though, the number of contributors is a good place to start.

## How long they took

![30% of games and 9% of apps have all their commits on one day, and 35% of apps and 7% of games have commits on more than 30 days](/assets/news/year-in-ai-built-software-2026/days.png)

The typical game has 11 commits on 3 different days. For 63 of the 210 games, everything happened on a single day.

The typical app has 137 commits on 13 days, and more than a third have been worked on for over 30 separate days. "Built in a weekend" is a fair description of many games here. It doesn't describe most of the apps.

## Each new Opus took over in about a month

Claude Code adds a line to its commits naming the model that helped, so the histories double as a record of which model people used, month by month.

![Share of projects signed by each Claude model per month. Opus 4.5 leads in January, 4.6 from February to April, 4.7 in May, 4.8 in June and July, Opus 5 in August and Opus 5.5 from September on](/assets/news/year-in-ai-built-software-2026/models.png)

Six versions of Opus had a turn at the top in twelve months. People switch fast. [Opus 5.5 came out on September 22](https://thenewstack.io/claude-opus-5-5-release/), and 11 of our projects have commits signed by it that same day. Opus 5.6 first shows up in these histories yesterday, December 21, in 18 projects on its first day.

This only covers Claude, because most other tools don't leave the model's name behind. 493 of the 593 projects have at least one commit signed by an AI tool, and in the typical project 82% of commits are. For the other 100, our evidence that AI wrote the code comes from somewhere else, such as the maker saying so.

## Mostly one person, sometimes a crowd

328 of the 593 projects (55%) are the work of one person, as far as the commits show. For games it's 76%.

At the other end, 98 apps and 5 games have ten or more contributors, and a few drew real crowds. [SolidCraft](/apps/solidcraft/), a CAD program, has commits from 886 people since October 7. [PhotoCraft](/apps/photocraft/) has 791 since September 30. The biggest crowd belongs to [Clean Your TV](/apps/clean-your-tv/), which strips ads and preloaded apps from Android TVs: 1,455 people since October 17, about half of them with exactly one change. Many of those changes add notes for one more TV model. AI helps with the typing there. What it can't know is how the TV in your living room behaves, and that is what all those people supply.

(I'm not counting [Vscrs](/apps/vscrs/), which carries over years of history from Visual Studio Code.)

## What people remade

Of the 411 apps on the site, 20 are alternatives to an Adobe product. Six stand in for Acrobat or its free reader, four for Lightroom and two for Photoshop. Ten of the 20 come from one group of apps, the [ArtCraft](/apps/artcraft-launcher/) suite.

After Adobe, the same targets keep coming back: dictation apps like Wispr Flow, meeting recorders like Otter.ai and Granola, note apps like Obsidian and Typora, screen recorders like Screen Studio, and the Windows taskbar. These are tools people keep open all day, so small annoyances add up.

## A year of projects

One for each month, by the date of its first commit. "Latest" is its most recent one.

| Project | Began | People | Latest |
|---|---|---|---|
| [Voicebox](/apps/voicebox/), voice cloning and dictation on your own computer | Jan 25 | 133 | Dec 16 |
| [micasa](/apps/micasa/), home maintenance tracker for the terminal | Feb 8 | 1 | Oct 25 |
| [Pieria](/apps/pieria/), a museum wall for your TV | Mar 19 | 1 | Dec 21 |
| [Tiny Skies](/apps/tiny-skies/), flight game on a tiny planet | Apr 3 | 1 | May 6 |
| [GeoLibre](/apps/geolibre/), map analysis in the browser | May 27 | 112 | Dec 22 |
| [World of ClaudeCraft](/apps/world-of-claudecraft/), online role-playing game | Jun 10 | 92 | Dec 15 |
| [openGym](/apps/opengym/), workout tracker you host yourself | Jul 18 | 215 | Dec 13 |
| [Concat](/apps/concat/), video editor with no watermark | Aug 25 | 67 | Dec 18 |
| [PhotoCraft](/apps/photocraft/), photo editor modeled on Photoshop | Sep 30 | 791 | Dec 22 |
| [SolidCraft](/apps/solidcraft/), 3D CAD | Oct 7 | 886 | Dec 22 |
| [Legatum](/apps/legatum/), historical strategy game | Nov 22 | 8 | Dec 22 |
| [Opensky](/apps/opensky/), AI agent that works your desktop | Dec 14 | 34 | Dec 22 |

## What this can't tell you

- **We picked these.** A project has to work before we list it, and we find active ones more easily. The share of all AI-built software that is still alive is surely lower than ours.
- **It's early.** Three to four and a half weeks is a short test. 485 of the 593 projects began in September or later, partly because we only started looking in November. Whether the apps are still being kept a year from now is the real question.
- **Commits aren't quality.** A finished app can be good and silent. A busy one can be a mess.
- **It leans toward Claude.** Claude Code signs its commits, so its projects are the easiest to confirm.
- **Histories can be edited.** Some makers squash weeks of work into one commit or build in private first, which makes a project look quicker than it was. A few projects are forks that carry an older project's history.
- **People means email addresses.** Someone who commits from two addresses counts twice, and a person who only opens issues isn't counted.

## How I counted

A script went through every commit on each project's main branch, leaving out merges and automated accounts. A contributor is a distinct commit email that isn't an AI tool or a bot. Days are calendar days in UTC. "Typical" means the median. The model chart does include merge commits.

The numbers for each project are in [projects.csv](/assets/news/year-in-ai-built-software-2026/projects.csv), so anyone can check them, or run them again next December and see who's still here.

You can browse the [apps](/apps/), the [games](/games/) and the [newest listings](/new/), or [list your own](/list/).
