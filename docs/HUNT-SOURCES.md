# Hunt sources

Where a hunt looks for new listings, best first. Every hunt covers apps AND games. Dedupe against
projects.json (url, source, download) before checking a candidate. Added 2026-12-11 after an API
web-search scan of new sources and a trial hunt (hunt 32: 18 listings from the new sources).

## Every hunt

1. **GitHub topics** (cloud): `python3 tools/hunt-candidates.py 14` lists new repos tagged vibe-coded,
   built-with-claude, ai-generated, vibecoding, made-with-ai, vibe-coding or claude-code that aren't
   listed yet. About half are dev tools, skills or asset packs: skip those. AI evidence: the README
   statement, or a commit count (`git clone --filter=blob:none --no-checkout`, count
   `Co-authored-by: Claude` trailers). Trial yield: 9 listings from ~180 repos.
2. **itch.io "AI-assisted code" filter** (PC browser, or WebFetch for the RSS; the cloud proxy blocks
   itch.io and img.itch.zone): `https://itch.io/games/top-rated/ai-code/exclude-jam`,
   `.../newest/ai-code/exclude-jam` and `.../newest/ai-code/tag-vibe-coded` (add `.xml` for RSS).
   The maker ticks the box, so the AI Disclosure on the store page is the evidence; quote it in
   builtWithAI. Prefer games published in 2026 with a real statement ("made with Claude Code") or
   many ratings; skip older games the maker tagged later. itch rate-limits: a few requests per run.
   Screenshots: the store page gallery (img.itch.zone originals), fetched on EX2.
3. **Show HN via the HN Algolia API** (WebFetch works; curl from the cloud is blocked):
   `https://hn.algolia.com/api/v1/search_by_date?tags=show_hn&query=vibe%20coded` (also
   "vibe-coded", "claude code", "built with claude"). The post text is the AI evidence; cite the
   HN item URL. Many are closed SaaS: skip those without a clear free or stated price.
4. Older sources that still yield: new-repo GitHub README searches, itch.io AI jams
   (github.com/munimtechnologies/game-jam-ai-rules), ummydev/awesome-claude-fable-games via EX2
   Chrome, press checks, madewithlovable.com.

## Monthly

- **Vibeshelf** (vibeshelf.pro): curated monthly issue, each entry labelled with the AI tool.
- **Cursor forum "Built with Cursor"**: forum.cursor.com/c/showcase/built-with-cursor/18 (add .json).
- **VibeKing** (vibeking.fun): only entries whose "Built with" names an AI tool.
- **dev.to API**: dev.to/api/articles?tag=vibecoding (also claudecode, showdev).
- **Big AI-game lists on GitHub**: fengyiqicoder/awesome-fable-5.2 (fablelist.000ooo.ooo, 300+ live
  works), fengyiqicoder/awesome-opus-5.5, gamingnews5/awesome-opus-5.5-games (games.omgithub.com,
  3,000+ games), ygx2378/awesome-fable-5-2-games. Not mined yet; expect many tiny demos.

## Not worth it (checked 2026-12-11)

Steam AI disclosure (coding is not disclosed), Product Hunt vibe-coding topic (builder tools),
Lobsters, VibeShips (parked), vibecodeapps.org (B2B SaaS), Base44 /apps, v0 community (templates),
Replit gallery. Reddit (r/vibecoding, r/macapps with its AI-code flair) is untested: Claude can't
open reddit.com, so it needs the owner or a trial another way.

## Built with (2026-12-12)
- Every new listing gets `"builtWith": [...]` in projects.json, right above `builtWithAI`: the AI tools that wrote the CODE (claude, codex, cursor, lovable, gemini, copilot, grok, deepseek, local). Not tools that only made art, music or reviews. Empty list when the maker names no tool. The build guesses from `builtWithAI` if it's missing and prints the names, so add it.
- A tool gets a /built-with/<slug>/ page at 5 listings (MIN_TOOL_APPS) and needs an `intro` in TOOLS in build.js.
