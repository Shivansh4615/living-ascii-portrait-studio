# Living ASCII Portrait Studio

An interactive web studio that transforms uploaded human portraits into living, animated, responsive ASCII digital artwork on HTML5 Canvas.

> **Status:** Milestone 1 (Project scaffolding and responsive studio UI complete). Engines and tests are being built across active milestones.

## Planned Architecture

```text
living-ascii-portrait-studio/
├── index.html
├── styles.css
├── js/
│   ├── app.js
│   ├── ascii-engine.js
│   ├── animation-engine.js
│   ├── interaction-engine.js
│   ├── image-processor.js
│   ├── effects.js
│   └── export.js
├── python/
│   └── process_image.py
├── assets/
│   └── default/
├── tests/
│   └── README.md
├── README.md
├── requirements.txt
└── .gitignore
```

## Running Locally

Serve the project over a local static HTTP server (required for ES modules):

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in Chrome or Edge.
