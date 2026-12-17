# One Image: A Friendly Robot Trying to Bake Bread

[![make.fun](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)
[![rank](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/dwi085/makefun-robot-bake-20261217/rank.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)
[![reward](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/dwi085/makefun-robot-bake-20261217/reward.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)

A tiny, earnest kitchen robot — flour on its face, apron and hands — proudly
holds up a sourdough loaf nearly as big as itself. One enormous golden dome,
one sad sagging lobe still wobbling, and a robot beaming underneath it all.

`main.ts` draws the whole 1024×1024 scene programmatically with
signed-distance shapes in pure Node (no dependencies, no network, no external
images) and writes a deterministic PNG to `/output/entry.png`.

## Run

```sh
node main.ts            # writes /output/entry.png
node main.ts out.png    # writes to a chosen path instead
```

## License

MIT — see [LICENSE](LICENSE).
