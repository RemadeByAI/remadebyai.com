#!/usr/bin/env python3
"""Lists new hunt candidates from the GitHub topics that RemadeByAI mines, minus apps already listed.

    python3 tools/hunt-candidates.py [days]      (default 14: repos created in the last 14 days)

Needs the gh CLI (signed in). Prints one line per repo: topic, stars, repo, licence, description,
homepage. It only finds candidates: check each one against the listing rules (end-user app or game,
AI evidence, licence or clear price) before adding it. Other sources are in docs/HUNT-SOURCES.md.
"""
import json, os, subprocess, sys, datetime

TOPICS = ['vibe-coded', 'built-with-claude', 'ai-generated', 'vibecoding', 'made-with-ai',
          'vibe-coding', 'claude-code']
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
days = int(sys.argv[1]) if len(sys.argv) > 1 else 14
since = (datetime.date.today() - datetime.timedelta(days=days)).isoformat()

known = set()
for app in json.load(open(os.path.join(ROOT, 'projects.json'), encoding='utf-8'))['projects']:
    for k in ('url', 'source', 'download'):
        if app.get(k):
            known.add(app[k].lower().rstrip('/'))

seen = set()
for topic in TOPICS:
    out = subprocess.run(['gh', 'api', '-X', 'GET', 'search/repositories', '-f', f'q=topic:{topic} created:>{since}',
                          '-f', 'sort=stars', '-f', 'per_page=100'], capture_output=True, text=True)
    if out.returncode:
        print(f'# {topic}: {out.stderr.strip()[:200]}', file=sys.stderr)
        continue
    for r in json.loads(out.stdout).get('items', []):
        url = r['html_url'].lower()
        if url in seen or url in known:
            continue
        seen.add(url)
        lic = (r.get('license') or {}).get('spdx_id') or '-'
        print(f"{topic}\t{r['stargazers_count']}\t{r['full_name']}\t{lic}\t{(r['description'] or '')[:100]}\t{r.get('homepage') or ''}")
