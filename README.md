# show-image

A Claude Code plugin that shows images inline in the conversation, as pictures in your terminal.

![A photo shown inline in Claude Code, with an Open link under it](docs/screenshot.png)

- An image Claude reads with the Read tool is shown to you too.
- An image file a Bash command writes and names, such as one saved with `curl -o`, is shown when the
  command finishes. At most 4 per command.
- Claude can also call the `show_image` tool for any other image you should see.

Under each picture is an `⤢ Open (Ctrl+click)` link to the file. In the [Herdr](https://herdr.dev)
desktop app, the [image-view](https://github.com/sahksas/herdr-image-view) mod opens it large.

PNG, JPEG, WebP, GIF and BMP. A picture is scaled to fit the conversation, at most 24 rows tall.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install show-image --marketplace sahksas/claude-show-image
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```sh
claude plugin install show-image --marketplace sahksas/claude-show-image
```

## Requirements

- A terminal that draws images. If Claude Code doesn't detect it (inside the Herdr app, for one),
  start Claude Code with `CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1`.
- ImageMagick (`convert`) for anything other than a PNG under 2 MB; those are converted to PNG, at
  most 800 px on the longest side.

## What it runs

`convert` and `base64` to turn an image into PNG, `realpath` to make a relative path absolute, and
`printenv HOME` to expand `~/`. It reads only the image files named above. Nothing reaches the
network.

## License

MIT. The photo in the screenshot is by [Jess Loiterton](https://www.pexels.com/@jess-vide) on
[Pexels](https://www.pexels.com/photo/rock-mountains-on-blue-sea-at-sunset-5232444/).
