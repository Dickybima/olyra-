# KLIEO QUANTUM

Landing site for **KLIEO QUANTUM** — an autonomous MCP agent built on the Elysium network.
Theme: marble & gold colonnade (3D, scroll-driven) + engraved sage-green "Kleio" muse footage.

## Run locally
The 3D scene loads as an ES module, so serve the folder over HTTP (opening `index.html` directly shows a still fallback):

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Structure
- `index.html` — page sections (intro, hero, muse, cinema, capabilities, terminal, Elysium, connect)
- `css/style.css` — theme tokens and layout
- `js/main.js` — intro, scroll effects, reveal, simulated terminal
- `js/temple.js` — three.js colonnade, gate and quantum orb
- `vendor/three.module.min.js` — three.js r170
- `assets/video/kleio-muse.mp4` — looping muse clip cut from the brand video
- `assets/img/` — posters and sigil

## To customise
- Stats in section I and the terminal replies are placeholders / simulated.
- Replace `https://YOUR-KLIEO-ENDPOINT/mcp` in the Connect section with the real MCP endpoint.
- Set the X/Twitter link and "Read the Codex" link in `index.html`.
