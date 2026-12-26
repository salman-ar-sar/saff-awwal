# The opening's lettering

"أَتِمُّوا الصَّفَّ الأَوَّلَ فَالأَوَّلَ", "Complete the first row, then the next", in Thuluth.

The letters come from artwork by [Ba Alawi Masters Heritage Trust](https://baalwi.net), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): [arabic-book-editorial-marks](https://github.com/baalwi-heritage/arabic-book-editorial-marks) and [arabic-honorific-ligatures](https://github.com/baalwi-heritage/arabic-honorific-ligatures). The files used are in `art/`, unchanged. **We changed them:** letters were cut from several pieces, joined, resized and arranged into this sentence. The result, `lettering.svg` and `assets/opening.png`, is under the same licence. Keep the credit in `NOTICES.md` and in the app.

To rebuild after a change:

```bash
python3 -m venv .venv && .venv/bin/pip install shapely numpy pillow scipy scikit-image
.venv/bin/python build.py
```
