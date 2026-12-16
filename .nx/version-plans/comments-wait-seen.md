---
changebook: patch
---

**`changebook comments --wait` waits for the next review after you have read one.** Reading the reviews with plain `changebook comments` (or `--json`) now counts as having seen them, so a wait afterwards no longer prints them again at once, for example in a bundle folder an agent pulled and worked through.
