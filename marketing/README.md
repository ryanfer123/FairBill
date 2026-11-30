# FairBill product site

The public site explains how FairBill reviews itemised hospital charges. It serves self-hosted assets and uses fictional data for the walkthrough. All walkthrough changes happen in the browser.

## Preview

From the repository root, run `python3 -m http.server 8000 --directory marketing` and open [the local site](http://127.0.0.1:8000/). The site needs no build step.

## Design and screenshots

The paper surfaces, pastel action colours, ink outlines and small offset shadows match FairBill’s LifeAnchor-inspired Android design. The site starts with the system colour scheme, offers a persistent Dark mode toggle and honours reduced motion. Font notices are in `assets/`.

The hero, scheme results and bill-review gallery use FairBill 2.0.0 screenshots captured on a Samsung. The layout removes the phone status bar and uses fictional test records. App source links and the signed ARM64 APK point to the matching release.
