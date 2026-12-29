# Chrome Web Store listing

## Title

Live Sports Scores: NBA, NFL, NHL, MLB & Premier League

## Short summary

Live NBA, NFL, NHL, MLB and Premier League scores, box scores and standings in one click. Follow the wild card race.

## Long description

Know the score without losing your place. Open Live Sports Scores from your Chrome toolbar to see who's playing, who's ahead, and who's chasing the last playoff spot. No sign-up and no extra tab required.

**Five leagues. One scoreboard.** Follow live NBA, NFL, NHL, MLB, and Premier League scores alongside start times and final results. Whether it's NBA tipoff, NFL Sunday, NHL overtime, MLB opening day, or a Premier League derby, your next score check is one click away.

**Go beyond the final score.** Click a matchup to see its box score right in the popup. Compare team stats and check player numbers when available. Want the full game page? Open it on ESPN from the box score.

**Follow the playoff race.** Switch to Standings for NBA conference standings and the play-in picture, wild card races for the NFL, NHL, and MLB, or the Premier League table. See which teams are above the cutoff and which are still chasing, without leaving the popup.

**Catch up or look ahead.** Use the date arrows to revisit results or see upcoming matchups. Today's scoreboard refreshes every 60 seconds while the Scores view is open.

Add Live Sports Scores to Chrome and pin it to your toolbar. Next time someone asks “What's the score?”, you'll know where to look.

An independent extension. Sports data comes from ESPN's public feeds; live updates and stats depend on feed availability. Not affiliated with ESPN or any league.

## Privacy practices: single purpose and permissions

- **Single purpose:** Show live sports scores, schedules, game box scores, and league standings in a single Chrome toolbar popup.
- **Host permission — `https://site.api.espn.com/*`:** Read public scoreboards, game summaries, and league standings to display in the popup.
- **Other permissions:** None. The optional ESPN game link opens a new tab only when clicked and does not require the `tabs` permission. No `storage` permission is requested.
- **Remote code:** No. All extension code is packaged; remote requests retrieve sports data or images.
- **User data:** The extension does not collect personal data or track browsing.
- **Privacy policy URL:** `https://harshbhaskar28.github.io/Live-Sports-Extension/privacy-policy.html` after enabling GitHub Pages for `main` → `/docs`. Open the public URL before submitting; use the actual Pages URL if the repository has a custom domain.

## Category

Entertainment.

## Launch checklist

1. After merging the submission kit, enable GitHub Pages from the repository's [Pages settings](https://github.com/harshbhaskar28/Live-Sports-Extension/settings/pages) using `main` → `/docs`. Check the policy link in an incognito window.
2. In the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), upload the supplied extension ZIP with the navy scoreboard icon already included. Use the copy above in Store listing and Privacy practices. Upload `store-assets/store-icon.png`, the small promo tile, and the screenshots in numbered order.
3. Pin the extension during your final smoke test. Check scores, a box score, a standings view, and the privacy policy link. Preview the listing before submitting for review.
4. At launch, put the store link near the top of the project README and share a screenshot with relevant sports communities where promotion is allowed. Lead with a feature the audience wants: game-night scores, playoff cutlines, or the Premier League table.
5. Use impressions and installs in the dashboard to evaluate the listing. When changing the lead screenshot or summary, compare similar in-season traffic windows. Keep copy specific to actual features; invite honest feedback, not incentivized reviews.

To rebuild the branded ZIP, run `scripts/package-extension.sh --icon store-assets/store-icon.png` from the repository root (requires `zip` and ImageMagick). The script without `--icon` uses the runtime icons already in the repository.
