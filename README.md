# VoxelMud Prism

[**Open Prism**](https://prism.voxelmud.com/) · [Mac app](https://github.com/danielgtaylor/voxelmud-prism/releases/latest/download/Prism-Mac.zip) · [Seven scenes in motion](https://github.com/danielgtaylor/voxelmud-prism/releases/latest/download/Prism-Presets.mp4) · [All downloads](https://github.com/danielgtaylor/voxelmud-prism/releases/latest)

Prism turns music into moving pictures. Clap to launch fireworks, sing to stir wet paint, or fly through a city that rebuilds itself to the beat. Every one of the 70 presets opens in the same editor you can use to build your own.

![Time loom, Star struck and Ghost garden](docs/lessons.jpg)

## Try it

1. Prism opens on **Hyperbloom** the first time. Press **Play** to fly through the arches to **Sunroof**, or open the sound menu beside it to choose **Room mic** or a local song. Ask the people around you before using the mic.
2. Tap the preset name or press **B**. Try **Sky parade**, **Copper maze** or **Wet paint**. Choose **Perform** and let the controls fade. Double-tap the picture for fullscreen where supported.
3. Choose **Make** to see the layers. Try **Audio → Bounce**, drag it onto a slider, then drag the colored name sideways to change how far the beat moves it. Choose **Learn** in the preset picker for three guided experiments.
4. **Share → Copy link** puts the scene in the address. Friends can play or remix it without an account. Audio stays on your device. For a listening party, cue the same song separately and choose **Start together in 2 min**.

[Walkthrough and recipes](docs/guide.md) · [All 52 sources, 36 effects and their controls](docs/tools.md)

## Where it runs

Use a WebGPU-capable browser over HTTPS. On iPad, open Prism in Safari and optionally choose **Add to Home Screen**. The player can reload offline once cached. The standalone [Prism.html](https://github.com/danielgtaylor/voxelmud-prism/releases/latest/download/Prism.html) includes Sunroof and runs locally in a compatible desktop browser.

The Mac download requires Apple silicon, macOS 15 or later and WebGPU-capable WebKit. It is signed ad hoc and has no Apple notarization. macOS may block the first launch. The experimental **Mac audio** input can pick up other apps, including calls and alerts. iPad supports the mic and local files. Instrument detection runs locally and can confuse overlapping sounds.

Prism includes bright, fast motion. Settings offers **Calm motion** and a dimmer. Press **P** to freeze the picture.

## Build

Use Node.js 24 and npm. Building the native app also requires the Xcode command line tools.

```sh
npm ci
npm test
npm run dev
```

- `npm run build` type-checks the project and creates `build/Prism.html` and the installable site under `build/web/`.
- `npm run mac` builds and signs `build/Prism.app` for the current Mac architecture.
- `npm run smoke` exercises a remix in an isolated Chrome profile after building. See the [test and rendering commands](docs/guide.md#build-and-check).
- [GitHub Pages](.github/workflows/pages.yml) tests changes and deploys only `build/web/` from the main branch.

## Credits

Daniel G. Taylor’s [Rift](media/rift-license.txt) provides Sunroof for the player and the First Light soundtrack for the seven-scene preview. The player embeds the notices for Rift, [Space Grotesk](media/space-grotesk-license.txt), Lucide and the [instrument models and training sources](media/instruments-credit.txt).
