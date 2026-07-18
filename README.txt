SDLE Practice Simulation
========================
Open index.html in any browser (double-click) to use the site.

For full PWA features (install on iPhone home screen, offline mode),
serve the folder over HTTP, e.g.:
    python3 -m http.server 8000
then open http://localhost:8000 — or upload the folder to any static host
(GitHub Pages, Netlify, etc.) and open it in Safari > Share > Add to Home Screen.

Files:
  index.html         – app shell (all pages)
  style.css          – theme (light/dark, glassmorphism, responsive)
  script.js          – exam engine, timer, charts, dashboard
  questions.js/.json – 1,226 questions extracted from "Mar-June 2026 Questions" PDF
  img/               – 592 question images extracted from the PDF
  manifest.json, service-worker.js, icons/ – PWA support

Educational practice platform only — NOT the official SCFHS examination.
Answers are community recall material and may contain errors.
