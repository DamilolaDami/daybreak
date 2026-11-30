# macOS installer artwork

`dmg-background.png` is the 768 × 512 Finder background. `dmg-background@2x.png`
is the original 1536 × 1024 artwork; electron-builder combines the pair for
Retina displays. Keep the two files at exactly the same aspect ratio.

The DMG configuration in `../electron-builder.json` places the native Daybreak
app icon at (192, 256) and the Applications link at (576, 256), with 96-point
icons. The artwork contains the arrow and instructions; Finder supplies the
actual draggable app, Applications shortcut and their labels.

This follows Mira's approach of preparing a background at the Finder window's
logical size and fixing icon coordinates. Positions are adjusted for Daybreak's
artwork rather than copied from Mira's lower icon row.

To prepare a replacement image, preserve its full-resolution original as the
`@2x` file, then create the standard-resolution copy:

```sh
sips --resampleWidth 768 apps/desktop/resources/dmg-background@2x.png \
  --out apps/desktop/resources/dmg-background.png
```
