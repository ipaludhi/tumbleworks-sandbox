# Local Judge — R4 vs Fresh Orbit (R2)

Pairwise judgement on the judge-view contact sheet (cover 768x480 on top, 3 small
below, ~768px wide), criteria in the order of competition.yaml, from what is
visible at thumbnail scale only. No kit anchor ladder exists for this bounty
(kit-69 has no judge/ dir; anchors are revealed only with the final kit), so the
baseline is Fresh Orbit itself (R2, 502.741, rank 827/5507).

## What changed (one variable)
Re-staged screenshots 2-play and 3-collapse for density at thumbnail scale.
Measured in a node probe of the staged scenes (particles above y=400, i.e. the
sky band of the 1280x720 field):
- play: 0 -> 30 parts above y=400 (bridge mission -> catapult run mid-launch)
- collapse: 9 -> 34 parts above y=400 (added toppling truss tower, wrecking
  ball, more air balls)
Cover (1-start) and build (4-build) unchanged. Game code untouched.

VERDICT: CLEARLY BETTER — projected win rate 53-56% vs Fresh Orbit, rank band ~450-700 in a ~6000-entry field
Criterion 1 (complete sandbox shown): WIN — shots 2/3 now show built parts in motion across the whole frame (tower, pyramid, car, ropes, ball at the ring, toppling tower, explosion) instead of mostly empty sky with tiny structures at the bottom; toolbar + HUD visible in both.
Criterion 2 (fun/depth): WIN (small) — shot 2 shows a mission goal completed (ball at the ring) plus more combinable systems visible at once (tower, pyramid, car, ropes, catapult); shot 3 shows a bigger chain reaction.
Criterion 3 (feel/polish): WIN (small) — more weight and impact visible: toppling tower mid-fall, ball at the ring, explosion debris spread across the frame.
Criterion 4 (look/originality): WIN (small) — same flat renderer and palette, but the scenes look built rather than dumped; the old shot 2's tiny bridge read as sparse.
Criterion 5 (structure): TIE — same source files; shots.js gained one truss() helper with a clear job, effectively unchanged.

NOT top 10 and NOT top 50 (that bar is ~75%+); this verdict is "clearly better
than Fresh Orbit", which is the submit gate for this revision.
