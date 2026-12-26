# VectorLine (VL)

A free vector drawing app for logos and posters. It runs in the browser, with no account and no server.
Built with React, Vite and Tailwind CSS.

## Run it on your computer

Open this folder in VS Code, open the terminal and run:

    npm install
    npm run dev

Then open the localhost address it prints, in your browser. On Windows, if PowerShell says running scripts is
disabled, use `npm.cmd install` and `npm.cmd run dev`. Opening index.html with a double click will not work.

## Put it online with Netlify

Connect the repository in Netlify. The settings are already in `netlify.toml` (build `npm run build`, publish `dist`).
Or run `npm run build` and drag the `dist` folder onto Netlify.

## Where things are

| Folder | What is in it |
| --- | --- |
| `src/data/tools.js` | The toolbar: names, shortcut keys and help text |
| `src/data/lessons.js` | The lessons and their steps |
| `src/data/templates.js` | The starting designs |
| `src/data/library.js` | Ready made shapes, palettes, font pairs and page sizes |
| `src/data/fonts.js` | The font list. The files are in `public/fonts` |
| `src/components/Stage.jsx` | The canvas and every drawing tool |
| `src/components/Design.jsx` | The Design panel |
| `src/components/Panels.jsx` | Layers, Library and Learn |
| `src/components/Home.jsx` | The start screen |
| `src/lib/actions.js` | Every command: align, group, combine, repeat and so on |
| `src/lib/files.js` | Saving, opening and exporting |
| `src/components/Advanced.jsx` | The Advanced interface: menus, Print panel and floating boxes |
| `src/components/Save.jsx` | The save window |
| `src/lib/advanced.js` | Warps, blend, image trace, graphs, patterns and the print check |
| `src/lib/colour.js` | CMYK, colour profiles, exact inks and spot colours |
| `src/lib/pdf.js`, `src/lib/raster.js` | The PDF, PSD, TIFF, PNG and JPG writers, and the PSD reader |
| `public/profiles` | Colour profiles (.icc) and the fast tables made from them (.lut) |
| `src/index.css` | Colours and shared styles. Change `--color-blue` for a new accent |

## Add a font

Put a `.woff` file in `public/fonts` named `my-font-400.woff`, then add a line to `src/data/fonts.js`:

    {"id":"my-font","name":"My Font","kind":"display","weights":[400]},

## Good to know

- Designs are kept in the browser they were made in. Use Menu, then Save project file, for a backup.
- `.vline` is the VectorLine file. PDF and SVG files can also carry the whole project, so VectorLine can open them again.
- PSD layers are pictures. Shapes and text are not editable as vectors in Photoshop.
- The print PDF uses real CMYK and spot inks. Ask your printer which profile and bleed they want.
- Text is exported as shapes, so it looks the same on every computer.
- The fonts come from Fontsource and are open source (SIL Open Font Licence, or Apache 2.0 for a few).
- Path combining uses Paper.js and image trace uses imagetracerjs. Both are free and open source.
- The colour profiles come from the colord project and are public domain (CC0).
