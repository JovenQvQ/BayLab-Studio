# Third-party components

The three offline pages include their applicable licence texts in HTML comments at the end of each file. The build reads the texts from the installed packages. Exact dependency versions and integrity hashes are in [package-lock.json](package-lock.json).

| Component | Use | Upstream licence |
| --- | --- | --- |
| [Three.js 0.180.0](https://github.com/mrdoob/three.js/tree/r180) | Model rendering and orbit controls | MIT |
| [Lucide 0.468.0](https://github.com/lucide-icons/lucide) | Interface icons | ISC and MIT for the Feather portions |
| [fflate 0.8.4](https://github.com/101arrowz/fflate) | ZIP, compression and decompression | MIT |
| [web-ifc 0.0.81](https://github.com/ThatOpen/engine_web-ifc/tree/43189a7d65cd6e471d3fb674939dd1844ee46ac6) | IFC parsing in the browser, including WebAssembly | MPL 2.0 |
| [Inter](https://github.com/rsms/inter) and [IBM Plex Mono](https://github.com/IBM/plex) via [Fontsource](https://fontsource.org/) | Typography | SIL Open Font License 1.1 |

The [web-ifc source at the release commit](https://github.com/ThatOpen/engine_web-ifc/archive/43189a7d65cd6e471d3fb674939dd1844ee46ac6.zip) is available under MPL 2.0. BayLab bundles the published package without edits to its source. The WebAssembly payload is embedded in the offline HTML.

The Python, CAD and video tools listed in [Rebuild.md](learning/Rebuild.md) are separate development dependencies. Their installations and build caches are excluded. The walkthrough has AI-generated English narration. The model, diagrams and sample rates were created for this teaching case. The competition task book and organiser drawings are excluded.

These notices identify third-party terms. No project-wide licence has been specified for the original BayLab material.
