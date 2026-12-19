# Celestial Atlas · 星穹档案

A four-scale cosmic atlas — near-Earth orbit, solar system, galaxy, deep space — navigated by
continuous scroll-through zoom, with a data dossier for every object and a time simulation that
actually moves the sky.

**Live:** https://37kfq9br41o7cpxj6d8.traesite.cn/

## What it does

- **Continuous scale transitions** across roughly ten orders of magnitude, driven by wheel input,
  with drag-to-rotate and numeric shortcuts (1–4) to jump between scales.
- **Time simulation** running at 15 days per second: planet positions propagate from J2000 mean
  orbital elements instead of showing a frozen snapshot.
- **Reading layer** — collapsible object archives, science notes, and explicit labelling of what is
  observed versus what is artistic compression, so the piece works as science communication.
- Pause / resume and time-rate control without leaving the scene.

## Stack

- Vanilla JavaScript and WebGL (Three.js bundled in `app.js`)
- No build step, no framework
- Local textures for Earth day/night/clouds, the Moon, Saturn's rings and the Milky Way band

## Structure

```
index.html                 sections, scale labels, dossiers, science notes
app.js                     scene, scale manager, orbital maths, UI wiring
assets/textures/           planet and sky textures
```

## Run locally

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## Data sources

- NASA JPL Planetary Fact Sheet and Solar System Exploration (masses, orbits, rotations)
- IAU constellation boundaries and star naming; SIMBAD stellar parameters
- Event Horizon Telescope Collaboration (Sgr A*, 2022)
- Solar System Scope (CC BY 4.0) for planet, moon and sky imagery

All approximations are documented in the in-product science note rather than hidden.
