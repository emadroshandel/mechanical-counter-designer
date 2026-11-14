# Publishing checklist (GitHub + search visibility)

This folder is a ready-to-push repository. The URLs inside assume the GitHub user **emadroshandel** and
the repository name **mechanical-counter-designer**. If you choose another name, search-and-replace
`emadroshandel.github.io/mechanical-counter-designer` and `github.com/emadroshandel/mechanical-counter-designer`
in `src/index.html`, `README.md`, `llms.txt`, `robots.txt`, `sitemap.xml`, `CITATION.cff`, `package.json`, then run `node build.mjs`.

## 1. Create and push the repository (about 5 minutes)

```bash
cd github-repo
# the workflows are shipped in workflow/ — move them where GitHub looks for them:
mkdir -p .github/workflows && mv workflow/*.yml .github/workflows/ && rmdir workflow
npm install && npm test   # optional: run the regression test locally
git init -b main
git add .
git commit -m "Mechanical Counter Designer v1.4.0"
gh repo create emadroshandel/mechanical-counter-designer --public --source . --push \
  --description "Free browser app to design mechanical counters (odometer, Geneva drive, dial register): gear calculations with theory, DXF drawings, 3D exploded view, STL." \
  --homepage "https://emadroshandel.github.io/mechanical-counter-designer/"
```
(Without the `gh` CLI: create an empty public repo on github.com with that name, then `git remote add origin … && git push -u origin main`.)

## 2. Turn on GitHub Pages
Repository → **Settings → Pages → Source: GitHub Actions**. The included `pages.yml` workflow runs the tests, builds and deploys on every push; `ci.yml` runs the tests on every push and pull request.
The app then lives at https://emadroshandel.github.io/mechanical-counter-designer/

## 3. Make the repository easy to find on GitHub
- **Topics** (Settings → About → ⚙):
  `mechanical-engineering`, `mechanism-design`, `machine-design`, `gear`, `gears`, `involute-gear`, `odometer`,
  `geneva-mechanism`, `counter`, `dxf`, `cad`, `threejs`, `engineering-calculator`, `3d-printing`, `stl`, `kinematics`, `education`
- **Social preview**: Settings → General → Social preview → upload `og-image.png`.
- **Release**: create release `v1.4.0` and attach `dist/MechanicalCounterDesigner.html` (run `node build.mjs` first) so people can download the offline app.
- Pin the repository on your GitHub profile.

## 4. Help search engines find it
- **Google Search Console**: add property `https://emadroshandel.github.io/mechanical-counter-designer/`
  (HTML-tag verification: paste the `<meta name="google-site-verification" …>` tag into `src/index.html` `<head>`, rebuild, push),
  then submit `sitemap.xml` and request indexing of the home page.
- **Bing Webmaster Tools**: import from Search Console (Bing also feeds DuckDuckGo and several AI assistants).
- Already in place: descriptive title and meta description, canonical URL, Open Graph image, schema.org
  `SoftwareApplication` data, a crawlable About & FAQ section, `robots.txt` that allows search and AI crawlers, `sitemap.xml`, `llms.txt`.

## 5. Get it in front of people (this matters most)
Search engines and AI assistants mostly find tools through links from places people already read:
- **Zenodo DOI**: link the GitHub repo at zenodo.org and every release gets a citable DOI that is indexed by Google Scholar and OpenAIRE. Add the DOI badge to the README.
- A short post with the 3D GIF/screenshot on LinkedIn, r/MechanicalEngineering, r/engineering, r/3Dprinting, the FreeCAD forum, and Hacker News ("Show HN").
- Pull requests to curated lists, e.g. *awesome-mechanical-engineering*, *awesome-cad* and *awesome-3d-printing*.
- Mention it in a paper, course notes or a blog post that links to the live URL.

## 6. Recheck after about 30 days
Search for "mechanical counter design calculator", "odometer counter design", "Geneva drive counter calculator"
and ask an AI assistant the same, and note what comes up. Nobody can guarantee a ranking; visibility grows with links and use.
