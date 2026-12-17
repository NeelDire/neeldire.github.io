# Neel Dire

Personal site for Neel Dire. It is a static page: `index.html`, `styles.css`, `site.js`, and a few assets. There is no build step. GitHub Pages serves the root of `main` at <https://neeldire.github.io>.

## Edit the page

Copy and links live in `index.html`. Appearance lives in `styles.css`. Commit to `main` and Pages updates the live site.

The hero line types itself. The short script under that line reads the text already in the HTML, so edit the sentence there. `site.js` fades sections in on scroll and types the sample commands in the redirect-check terminal. Both skip the motion when the visitor has asked for reduced motion.

### Add a project

In `index.html`, find `ul.projects`. Copy an `<li class="project">`, paste it after the others, and replace the name, the sentence, and the URL. Keep the sentence to what the project actually does. The numbers are generated in CSS.

A terminal block is optional. If you include one, put the commands in elements with the class `cmd`. The script types whatever text is there.

## What this page claims

Only things that are already true: Neel’s name, his GitHub and X accounts, his website at neeldire.com, work he does with Grok and AI agents, WolfZo on Wix, and the projects listed on the page. Do not add jobs, degrees, clients, testimonials, or metrics that are not real.

The redirect-check terminal shows example commands, not a saved scan.

## Address

This site’s address is <https://neeldire.github.io>. Do not add a `CNAME` file. <https://neeldire.com> is Neel’s personal website and is only a link on the page. It is not the address of this GitHub Pages site.

## Page not found

`404.html` is the page GitHub Pages serves when an address does not exist. It uses the same stylesheet, fonts, and header as the home page. Asset links are absolute (`/styles.css`, `/favicon.svg`, and so on) so the page still renders when the missing address is nested. It asks crawlers not to index it, and it is not listed in `sitemap.xml`.

## Checks

`.github/workflows/check.yml` runs on pushes and pull requests to `main`. It validates `index.html` and `404.html` with html-validate, and checks that every local `href` and `src` in the HTML points at a file in this repository, including files the stylesheets and the web manifest refer to. `.htmlvalidate.json` uses the recommended rules and allows `aria-label` on a `ul`, which is how the file list on the home page is named. External links are checked with retries. A timeout or a block from the other site does not fail the run. A confirmed 404 does.

## Fonts

Instrument Serif and Outfit are included under the SIL Open Font License. See `fonts/OFL.txt`.
