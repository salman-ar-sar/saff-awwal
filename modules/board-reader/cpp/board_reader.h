// Reads masjid 7-segment LED prayer boards from a photo. C++17, no dependencies.
#pragma once
#include <cstdint>
#include <string>

namespace saff {

// rgba: RGBA8888, already upright (EXIF orientation applied), `height` rows of `stride_bytes` each.
// Pass the pixel values as stored in the photo: do NOT convert Display P3 (iPhone) photos to sRGB.
// On iOS draw into a context that uses the image's own colour space. Converting makes red LEDs
// more saturated and can lose a small, far-away board.
// Alpha is ignored. The buffer must really hold what width/height/stride describe.
//
// Returns UTF-8 JSON (fields always holds all 14 keys):
//   {"found":bool,"hue":"red|green|warm|white"|null,"score":n,
//    "layout":"standard|chronological|unknown",
//    "fields":{"fajr.adhan":{"value":"5:14"|null,
//                            "status":"time|placeholder|blank|missing|invalid|unreadable",
//                            "conf":0..1,"text":"514","box":[x,y,w,h]|null}, ...},
//    "date":{"value":"YYYY-MM-DD"|null,"conf":n},
//    "warnings":["grid_incomplete"|"gap"|"order"|"range"|"rows_shifted"]}
// Values are 12 h as displayed. box is in fractions 0..1 of the input, x,y = top-left.
//
// Never throws. Bad or unusable input gives "found":false. Out of memory gives the same, or an
// empty string if not even that can be allocated.
// Thread-safe and deterministic. Do not build with -ffast-math: it breaks both determinism and
// the NaN handling.
std::string read_board(const uint8_t* rgba, int width, int height, int stride_bytes);

}  // namespace saff
