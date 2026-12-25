# Prezo

Write a presentation in Markdown. Arrange it on a canvas with JSON. Compile it to one HTML file you can open offline or publish on any static website.

Slides are places on the canvas. Next enters a slide, then visits each bullet, paragraph, image, or table. Between details the camera pulls back to show their context, then moves closer again. Details within the same nested bullet group pull back only to their shared parent and its sub-bullets; moving between separate groups pulls back to the whole slide. Rotated slides turn upright as you enter them. The last stop returns to the title and the whole canvas.

## Try Jordi Torras’s TEDxEsade talk

[Download What’s Worth Learning in the Age of AI?](https://github.com/jordi-torras-ai/prezo/releases/download/tedx-esade-2026/TEDxEsade-2026.html) and open the file in a browser. It works offline.

To build the [talk from source](examples/tedx-esade-2026), install Node.js 22 or later and run these commands from the repository root.

```sh
npm ci
npm run tedx
```

Open `examples/tedx-esade-2026/dist/presentation.html` and use the arrow keys to explore. On the sandcastle slide, step through each sign and then zoom in on the castle.

To preview through HTTP, run the following command and open http://127.0.0.1:4173.

```sh
node dist/cli.js preview examples/tedx-esade-2026
```

The preview watches source files and rebuilds. Refresh the browser to see edits. Use `--port 4200` to change its port.

## Create a presentation anywhere

Install the local CLI once:

```sh
npm run build
npm link
```

Then, from any directory:

```sh
prezo init my-talk
prezo build my-talk
prezo check my-talk
prezo watch my-talk
```

Or call this checkout's `dist/cli.js` by absolute path without linking it. `init` refuses to overwrite an existing folder.

```text
my-talk/
├── presentation.json
├── slides/
│   └── 01-intro.md
├── assets/
└── dist/
    └── presentation.html
```

`prezo build . --output /somewhere/talk.html` changes the output destination. Relative output paths are relative to your shell's current directory. Source paths are relative to the presentation folder; Markdown image paths are relative to their Markdown file. The source folder can be moved independently of this repository.

## Write content

Use exactly one level-one heading for the slide title. Level-two headings name the template regions, and are not displayed. Use level-three headings for visible subheadings.

```md
# A different perspective

## main

- Start with the whole story.
- Give every detail its own moment.

## aside

![A short caption for the image.](../assets/orbit.svg)
```

Add your own orbit.svg to assets/ and select the `bullets-image` template for this layout. Single-region templates need only `main`; if there are no region headings, content belongs to the first region automatically. GitHub-style tables, emphasis, links, code, quotes, and nested lists are supported. Raw HTML is sanitized.

Every bullet is a stop. For nested lists, the parent's own text and each child are separate stops. A paragraph, image figure (including its caption), blockquote, code block, or entire table is a stop. Headings are context, not separate stops. The cards template groups each level-three heading and the content after it into one card and one stop.

Local PNG, JPEG, SVG, WebP, GIF, and AVIF images are embedded into the output. Remote images must be downloaded into your assets folder before compiling. SVGs must be self-contained, without scripts or external references. Ordinary links may point to websites, but following them requires connectivity.

## Arrange the canvas

```json
{
  "version": 1,
  "title": "Ideas in motion",
  "subtitle": "A small journey through a bigger picture.",
  "theme": "midnight",
  "background": { "pattern": "grid" },
  "transition": { "duration": 1100, "contextPause": 120 },
  "slides": [
    {
      "id": "introduction",
      "source": "slides/introduction.md",
      "template": "bullets-image",
      "frame": {
        "x": -2250,
        "y": 1050,
        "width": 1600,
        "height": 900,
        "rotation": -12
      }
    }
  ]
}
```

The order of the `slides` array is the presentation order, independent of spatial placement.

- `x` and `y` locate the **center** of a slide in canvas units. Positive x moves right; positive y moves down.
- `width` and `height` are design dimensions, normally 1600 × 900. The player scales them to the viewport without reflowing the slide.
- `rotation` is clockwise, in degrees. The camera rotates in the opposite direction to make the current slide readable.
- Frames are optional. Defaults arrange slides in a row below the title.
- `home` may contain a frame to control the opening camera. Otherwise it fits the title composition and the rotated bounds of all slides.
- `background.pattern` is `grid`, `dots`, or `none`. Optional `background.image` is a path relative to the presentation folder.
- `background.mode` is `fixed` (the default) or `canvas`. Fixed backgrounds stay attached to the screen; canvas backgrounds pan, rotate, and zoom with the slides, like artwork on the same sheet. Patterns follow the selected mode too. Canvas backgrounds are automatically sized to cover the journey, including rotated views and viewport resizing. A raster background becomes magnified when you zoom in; use a larger image for more detail. Your fixed logo and controls remain attached to the screen in either mode.
- `theme` is `midnight`, `paper`, or `forest`.
- `slideBackgroundOpacity` sets the default slide-panel opacity from `0` (transparent) to `1` (opaque, the default). A slide's own `backgroundOpacity` overrides it. Only the background fill fades; text, pictures, borders, and controls keep their normal appearance. If a custom theme's `--slide` color already has an alpha channel, this setting multiplies that alpha.
- `branding` defaults to `true`. Set `"branding": false` to remove the top Prezo label and tagline. Navigation controls remain visible.
- `tagline` customizes the top-right text, defaulting to `"A DIFFERENT POINT OF VIEW"`. Set `"tagline": ""` to hide only that text. The tagline is shown only when `branding` is `true`.
- `logo` adds your own stationary logo, independently of Prezo's `branding` setting. See the example below.
- Transition timings are milliseconds. Set `duration` and `contextPause` to zero for instant navigation. The browser's reduced-motion preference also removes movement.
- Set `transition.betweenDetails` to `"direct"` to move straight between details on the same slide. The camera still pulls back to the whole slide when leaving it. The default, `"context"`, also pulls back between details to their shared image or bullet group, or to the whole slide when they have no shared group. `contextPause` applies only when a transition includes that pullback. The **Show whole slide** button works in either mode.
- Add `"entrance": { "duration": 450, "stagger": 180 }` to fade in slide components one after another after the camera arrives. Timings are milliseconds. Titles remain visible. Navigating early reveals all components immediately, and reduced-motion preferences skip the effect. Omit `entrance` or set it to `false` to disable it.

For a logo that stays visible while the canvas moves, add this to `presentation.json`:

```json
"logo": {
  "src": "assets/logo.svg",
  "alt": "My company",
  "position": "top-right",
  "width": 160,
  "margin": 24
}
```

Positions are `top`, `bottom`, `left`, `right`, `top-left`, `top-right`, `bottom-left`, or `bottom-right`. Single-edge positions center the logo on that edge. Width and margin are screen pixels, and the image keeps its proportions. Bottom positions sit above the presentation controls. The logo stays fixed on home, slide, and detail views, including fullscreen, and does not intercept clicks or become a zoom stop. It is embedded in the final HTML like other images. Omit `logo` or set it to `false` to remove it. Use `"branding": false` if you want only your own logo rather than the built-in Prezo label and tagline.

Place a `theme.css` next to `presentation.json` to override the built-in styles. Local `url(...)` assets, including WOFF/WOFF2 fonts, are embedded. `@import` and remote assets are not supported, to keep the export self-contained.

For example:

```css
:root { --accent: #ffa879; }
.slide h1 { font-size: 70px; }
```

The player fits each attention element completely within the viewport, including in portrait mode. A dense desktop slide will naturally look small on a phone until you enter its details. The player reports overflowing content in a visible message and the browser console; shorten the content, use a different template, or increase the frame size. `prezo check` validates source structure and assets; it does not replace visual layout review in a browser.

## Templates

Run `prezo templates` to list layouts and required regions.

| Template | Regions | Layout |
| --- | --- | --- |
| `section` | `main` | Large section title and introduction |
| `text` | `main` | Title and paragraphs |
| `bullets` | `main` | Title and bullet points |
| `table` | `main` | Title and table |
| `image` | `main` | Title and large image |
| `bullets-image` | `main`, `aside` | Bullets left, image right |
| `image-bullets` | `main`, `aside` | Image left, bullets right |
| `text-image` | `main`, `aside` | Text left, image right |
| `table-image` | `main`, `aside` | Table left, image right |
| `comparison` | `main`, `aside` | Two equal columns |
| `quote` | `main` | Quote and attribution |
| `cards` | `main` | Three cards from level-three headings |

HTML templates live in `templates/`; shared layouts and themes live in `src/player/styles.css`.

For presentation-local templates, declare them in the configuration:

```json
{
  "templates": {
    "my-layout": {
      "label": "My layout",
      "file": "templates/my-layout.html",
      "slots": ["main", "aside"]
    }
  }
}
```

Use `{{title}}`, `{{number}}`, `{{presentation}}`, and the declared region names as placeholders. Wrap regions in `.slot` containers. Style `.layout-my-layout` in `theme.css`. Only use HTML templates you trust. To add interactivity, place the controls and inline JavaScript in a local template. Put images in Markdown or local CSS so the compiler can embed them.

## Areas of interest inside an image

Add `imageAreas` to a slide in `presentation.json`. Each key identifies a standalone Markdown image's attention stop; `prezo check` lists those IDs. Coordinates describe rectangles in percentages of the image, with `x` and `y` measured from its top-left corner:

```json
"imageAreas": {
  "main-1": [
    { "id": "detail", "label": "The detail to notice", "x": 10, "y": 20, "width": 30, "height": 40 },
    { "id": "result", "label": "The result", "x": 60, "y": 15, "width": 25, "height": 50 }
  ]
}
```

Next first frames the whole image, then visits the rectangles in array order. Between two areas of the same image, the camera returns to that image rather than the full slide. Previous reverses the sequence. You can also click a marked region to focus it. Regions remain visually unobtrusive until focused, when an outline identifies the selected area. Their labels are used for accessibility announcements.

The rectangles follow the rendered image as it scales and rotates. Image areas can zoom closer than text elements; SVGs stay sharp, while raster images may reveal pixels at high magnification. Use a standalone image on its own Markdown line with blank lines around it. Each rectangle must remain within the image, with positive width and height. See the `build` slide in the TEDxEsade presentation for a complete example.

## Adjust attention order

`prezo check my-talk` lists stable region-based IDs such as `main-1`, `main-2`, and `aside-1`. A slide may include:

```json
"attention": ["aside-1", "main-1", "main-3"]
```

The player follows exactly that order and omits unlisted details. An empty list means the slide has only its overview stop. Omitting `attention` uses the template's DOM reading order. IDs follow the source content order within each region, so review overrides after restructuring Markdown.

Image-area stop IDs combine the image ID and region ID, such as `main-1:detail`. Include those IDs if overriding the order of a slide with image areas.

## Present

Every build writes optional launchers next to the HTML:

```text
dist/
├── presentation.html
├── presentation.command   # macOS: double-click in Finder
└── presentation.cmd       # Windows: double-click in Explorer
```

They open Chrome in a resizable app window, without tabs or an address bar. Use the presentation's F key or fullscreen button to enter fullscreen, then F or Escape to leave it. The launchers locate the HTML relative to themselves, so you can copy the folder to another computer. They require Chrome, but do not require Node.js or Prezo. The Windows launcher uses the built-in PowerShell to safely construct the file URL; it does not change execution policies. Both support a `PREZO_CHROME` environment variable for a nonstandard Chrome executable. The HTML remains a standalone file if you prefer to open it normally.

Custom output names produce matching launchers: `--output talk.html` also writes `talk.command` and `talk.cmd`. Keep the launcher beside the corresponding HTML, and rebuild after renaming an export. If a transfer strips executable permissions on macOS, restore them with `chmod +x presentation.command`. Fullscreen entered through Chrome's own menu or operating-system shortcut remains controlled by Chrome: use Control–Command–F on macOS or F11 on Windows to leave that mode.

Open a presentation in a normal resizable app window, without browser tabs, an address bar, or bookmarks:

```sh
prezo present my-talk
# Or open an existing export, without rebuilding:
prezo present my-talk/dist/presentation.html
```

From this checkout, use `node dist/cli.js present examples/tedx-esade-2026`. This uses the installed Chrome, Chromium, or Edge browser's app-window mode, with standard window controls. It does not enter true fullscreen or require a web server. Pass `--browser /path/to/browser` to select an executable explicitly. Other browsers can still view the exported HTML normally; the HTML itself cannot remove a browser's tabs and address bar.

| Action | Keys |
| --- | --- |
| Next attention stop | Right, Down, Page Down, Space, Enter |
| Previous attention stop | Left, Up, Page Up, Backspace |
| Return home | Home |
| Last attention stop | End |
| Toggle fullscreen | F; Escape exits |
| Keyboard help | ? |

Wireless remotes emitting these standard keys work without configuration. Held-key repeats and navigation during a transition are ignored so the camera does not race ahead. Click a slide to enter its overview or click a detail to focus on it. Buttons remain available on touchscreens. While keyboard focus is on a button, Enter and Space activate that button normally.

The single arrows in the toolbar step through slides and their zoom areas. The double arrows jump to the overview of the previous or next slide. From Home, the double right arrow opens the first slide. Slide jumps stop at the ends of the deck.

The **Show whole slide** button beside Home zooms directly from a detail to its slide overview. It is disabled on Home and at slide level, and has no dedicated keyboard shortcut. Next from the slide overview starts that slide's detail sequence again.

The final Next returns home; Next from home starts the journey again. Fullscreen availability depends on the browser and embedding environment. The ordinary window remains usable if fullscreen is unavailable.

## Development and verification

```sh
npm run typecheck
npm test
npm run examples
```

To run the Playwright CLI checks, preview the TEDxEsade talk on port 4175. Run `scripts/check-tedx.js` for all slide views and `scripts/check-direct-transitions.js` for transitions. Create `output/playwright/tedx/` for the screenshots first.

The output uses inline styles, inline JavaScript, and embedded assets. A website that enforces a Content Security Policy must permit those resources for this page. It needs no application server, CDN, or network fetches for playback.
