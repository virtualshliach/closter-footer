# closter-footer

Custom code for chabadcloster.org (Chabad of Closter), a ChabadOne site. GitHub Pages
serves it at `https://virtualshliach.github.io/closter-footer/`.

The site holds one line in its custom header (`header-line.html`) and one in its custom
footer (`footer-line.html`). Everything else is changed here.

| File | What it does |
|---|---|
| `footer.js` | Decides which page loads which file (`PAGES`), or the whole site (`EVERY`) |
| `header.js` | Hides the old page until a custom design is ready, so it doesn't flash first |
| `tools/test.js` | Checks to run before every push: `node tools/test.js` |

No custom pages yet. Every change to `main` goes live on the website. This repository is
public: never put secret keys, passwords or people's details in it.
