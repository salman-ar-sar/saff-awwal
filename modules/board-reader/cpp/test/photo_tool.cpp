// Mac test tool: reads photos with ImageIO (EXIF orientation applied) and prints one line per run:
//   <file> <seed> <seconds> <peak extra MB> <json>
// photo_tool [--seeds first last] [--width W] [--srgb] photo...
//   --width rescales the photo first, to test big inputs
//   --srgb converts to sRGB, which callers should NOT do; it is here to measure how much that hurts
#include <CoreGraphics/CoreGraphics.h>
#include <ImageIO/ImageIO.h>
#include <malloc/malloc.h>

#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <new>
#include <vector>

#include "../board_reader.h"
#include "../board_reader_internal.h"

// Counts live C++ heap bytes, so peak memory of the library alone can be reported.
static size_t g_live = 0, g_peak = 0;
void* operator new(size_t n) {
  void* p = std::malloc(n ? n : 1);
  if (!p) throw std::bad_alloc();
  g_live += malloc_size(p);
  if (g_live > g_peak) g_peak = g_live;
  return p;
}
void operator delete(void* p) noexcept { if (p) { g_live -= malloc_size(p); std::free(p); } }
void operator delete(void* p, size_t) noexcept { operator delete(p); }

struct Photo { int w = 0, h = 0; std::vector<uint8_t> px; };

static bool load(const char* path, int width, bool srgb, Photo& out) {
  CFURLRef url = CFURLCreateFromFileSystemRepresentation(nullptr, reinterpret_cast<const UInt8*>(path),
                                                         static_cast<CFIndex>(std::strlen(path)), false);
  CGImageSourceRef src = url ? CGImageSourceCreateWithURL(url, nullptr) : nullptr;
  if (url) CFRelease(url);
  if (!src) return false;
  const int big = 1 << 20;                    // no size limit: full resolution, turned upright
  CFNumberRef max = CFNumberCreate(nullptr, kCFNumberIntType, &big);
  const void* keys[] = {kCGImageSourceCreateThumbnailFromImageAlways, kCGImageSourceCreateThumbnailWithTransform,
                        kCGImageSourceThumbnailMaxPixelSize};
  const void* vals[] = {kCFBooleanTrue, kCFBooleanTrue, max};
  CFDictionaryRef opt = CFDictionaryCreate(nullptr, keys, vals, 3, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  CGImageRef im = CGImageSourceCreateThumbnailAtIndex(src, 0, opt);
  CFRelease(opt); CFRelease(max); CFRelease(src);
  if (!im) return false;
  const double w = static_cast<double>(CGImageGetWidth(im)), h = static_cast<double>(CGImageGetHeight(im));
  out.w = width ? width : static_cast<int>(w);
  out.h = static_cast<int>(h * out.w / w + .5);
  out.px.assign(static_cast<size_t>(out.w) * static_cast<size_t>(out.h) * 4, 0);
  // drawing into the photo's own colour space keeps the stored pixel values
  CGColorSpaceRef own = CGImageGetColorSpace(im);
  CGColorSpaceRef cs = !srgb && own && CGColorSpaceGetModel(own) == kCGColorSpaceModelRGB
                           ? CGColorSpaceRetain(own) : CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef c = CGBitmapContextCreate(out.px.data(), static_cast<size_t>(out.w), static_cast<size_t>(out.h), 8,
                                         static_cast<size_t>(out.w) * 4, cs,
                                         static_cast<uint32_t>(kCGImageAlphaNoneSkipLast) | static_cast<uint32_t>(kCGBitmapByteOrder32Big));
  if (c) {
    CGContextSetInterpolationQuality(c, kCGInterpolationHigh);
    CGContextDrawImage(c, CGRectMake(0, 0, out.w, out.h), im);
    CGContextRelease(c);
  }
  CGColorSpaceRelease(cs);
  CGImageRelease(im);
  return c != nullptr;
}

int main(int argc, char** argv) {
  unsigned long long s0 = saff::detail::kDefaultSeed, s1 = s0;
  int width = 0, i = 1;
  bool srgb = false;
  for (; i < argc && argv[i][0] == '-'; i++) {
    if (!std::strcmp(argv[i], "--seeds") && i + 2 < argc) { s0 = std::strtoull(argv[++i], nullptr, 10); s1 = std::strtoull(argv[++i], nullptr, 10); }
    else if (!std::strcmp(argv[i], "--width") && i + 1 < argc) width = std::atoi(argv[++i]);
    else if (!std::strcmp(argv[i], "--srgb")) srgb = true;
    else { std::fprintf(stderr, "unknown option %s\n", argv[i]); return 2; }
  }
  for (; i < argc; i++) {
    Photo p;
    if (!load(argv[i], width, srgb, p)) { std::fprintf(stderr, "cannot read %s\n", argv[i]); return 1; }
    for (unsigned long long s = s0; s <= s1; s++) {
      const size_t before = g_live;
      g_peak = g_live;
      const auto t = std::chrono::steady_clock::now();
      // the default seed goes through the public entry point
      const std::string json = s == saff::detail::kDefaultSeed
                                   ? saff::read_board(p.px.data(), p.w, p.h, p.w * 4)
                                   : saff::detail::read_board_seeded(p.px.data(), p.w, p.h, p.w * 4, s);
      const double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t).count();
      std::printf("%s\t%llu\t%.3f\t%.1f\t%s\n", argv[i], s, sec, static_cast<double>(g_peak - before) / 1e6, json.c_str());
    }
  }
  return 0;
}
