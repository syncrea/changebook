---
changebook: minor
---

**Large changes stay light.** A version keeps a short summary per file instead of repeating every diff and file, and
the server, the web and the CLI read a file only when it is needed. The Changes tab opens the first 50 files, renders
each one as it comes near the screen and loads a collapsed file when you open it, so a change of thousands of files
with dozens of versions stays within the server's memory. Revealing a thread far down the Changes tab now lands on its
line. Update the plugin together with the server: an older `changebook comments` cannot read the new index, and a
newer one says when the server needs an update.

**An easier local start.** `changebook serve` prints a one-time login link and takes keys (`l` a new link, `o` open
the browser, `q` stop). `changebook token --name <agent>` gives an agent elsewhere its own revocable token instead of
the passphrase. Under WSL, `changebook open` opens the Windows browser.

**Memory.** On Node 24 the image's heap is now 384 MB in all, as intended; it was 576 MB in the 512 MB container.
