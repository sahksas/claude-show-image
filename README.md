# show-image

A Claude Code plugin that shows images inline in the conversation: images Claude reads, images a
command writes, and any it passes to the `show_image` tool. Each gets an `⤢ Open` link, which
[image-view](https://github.com/sahksas/herdr-image-view) opens large in Herdr.

![A photo shown inline in Claude Code, with an Open link under it](docs/screenshot.png)

## Install

```
/plugin install show-image --marketplace sahksas/claude-show-image
```

Needs a terminal that draws images (set `CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1` if it isn't detected,
as in Herdr) and ImageMagick for anything but small PNGs.

## Runs

`convert`, `base64`, `realpath`. No network.

## License

MIT. Photo by [Jess Loiterton](https://www.pexels.com/@jess-vide) on [Pexels](https://www.pexels.com).
