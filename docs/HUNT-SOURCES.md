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
5. **AI Rebuilds** (ai-rebuilds.com, added 2026-12-15 by the owner): ~92 tracked projects that rebuild
   existing software or games, in 7 categories, each tagged AI-built, AI-assisted or no label, often
   naming the tool (Claude Code, Codex, Cursor), mostly GitHub repos with stars. New entries feed:
   ai-rebuilds.com/feed.xml. Take only AI-built/AI-assisted end-user apps and games (it already has
   PhotoCraft, so expect overlap: dedupe). Skip game decompilations, engine reimplementations and
   clones of commercial games, and the "tools for rebuilders" section.
6. **Foundplay "best AI games"** (foundplay.io/lists/best-ai-games, added 2026-12-15 by the owner):
   ranked free browser games made WITH AI (not games with AI features); the site tracks ~360 AI-made
   games and names the tool per game (Claude/Claude Code, Cursor, ChatGPT, Gemini, Rosebud, Gameer).
   Each game runs on its maker's own site, so check the maker's page for the AI statement, a licence
   or price, and screenshots. Skip Rosebud/Gameer no-code builder games only if nothing beyond the
   builder is shown; the separate "games where AI makes the content" list is out of scope.

## Monthly

- **Vibeshelf** (vibeshelf.pro): curated monthly issue, each entry labelled with the AI tool.
- **Cursor forum "Built with Cursor"**: forum.cursor.com/c/showcase/built-with-cursor/18 (add .json).
- **VibeKing** (vibeking.fun): only entries whose "Built with" names an AI tool.
- **dev.to API**: dev.to/api/articles?tag=vibecoding (also claudecode, showdev).
- **Big AI-game lists on GitHub**: fengyiqicoder/awesome-fable-5.2 (fablelist.000ooo.ooo, 300+ live
  works) and fengyiqicoder/awesome-opus-5.5, plus JackChen-me/awesome-gpt-6.3-astra-games and
  aigameshq/awesome-astra-games: mined 2026-12-22 in hunt 42 (about 1,000 unlisted entries, 60 opened,
  51 listed). They work from makers' X posts, so they give AI evidence but rarely a license. Next time
  look only at entries added after Dec 22. OpenAI's own games showcase has 29 demos without makers or
  licenses: skip. Mined for GitHub entries in hunt 43 (2026-12-23): gamingnews5/awesome-opus-5.5-games (games.omgithub.com, 3,000+
  games), ygx2378/awesome-fable-5-2-games.
  Mined 2026-12-28 in hunts 44 to 46: fengyiqicoder/awesome-opus-5.6 (439 live works, checked by its
  maker every 12 hours, links each maker's X post), plus new entries in the lists above. The best
  source of the three hunts for games. Start there next time and look only at entries added since.
  Mined again 2026-12-30 in hunt 47, with ygx2378/awesome-fable-5-2-games: look only at entries added
  after Dec 30. Mined again 2027-01-02 in hunt 49 (about a dozen entries left unopened, listed in the
  hunt notes): look only at entries added after Jan 2. Check that the GitHub releases page really has files: a git tag alone doesn't mean there
  is a download.

## Not worth it (checked 2026-12-11)

Steam AI disclosure (coding is not disclosed), Product Hunt vibe-coding topic (builder tools),
Lobsters, VibeShips (parked), vibecodeapps.org (B2B SaaS), Base44 /apps, v0 community (templates),
Replit gallery. Reddit (r/vibecoding, r/macapps with its AI-code flair) is untested: Claude can't
open reddit.com, so it needs the owner or a trial another way.

## Built with (2026-12-12)
- Every new listing gets `"builtWith": [...]` in projects.json, right above `builtWithAI`: the AI tools that wrote the CODE (claude, codex, cursor, lovable, gemini, copilot, grok, deepseek, local). Not tools that only made art, music or reviews. Empty list when the maker names no tool. The build guesses from `builtWithAI` if it's missing and prints the names, so add it.
- A tool gets a /built-with/<slug>/ page at 5 listings (MIN_TOOL_APPS) and needs an `intro` in TOOLS in build.js.
