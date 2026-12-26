// Private to the library and its tests. Not a public API.
#pragma once
#include <array>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

#if defined(__clang__)
#pragma STDC FP_CONTRACT OFF  // fused multiply-add would make results differ between CPUs
#endif

namespace saff {
namespace detail {

constexpr uint64_t kDefaultSeed = 1;

// ---------- maths that gives the same bits on every platform (no libm beyond sqrt/floor) ----------
double exp_portable(double x);
double median(std::vector<double> v);  // 0 for an empty list

// splitmix64
class Rng {
 public:
  explicit Rng(uint64_t seed) : s_(seed) {}
  uint64_t next();
  double uniform();                        // [0,1)
  double uniform(double a, double b) { return a + (b - a) * uniform(); }
  double normal();                         // sum of 12 uniforms: mean 0, sd 1
 private:
  uint64_t s_;
};

// ---------- images ----------
template <class T>
struct Image {
  int w = 0, h = 0;
  std::vector<T> px;
  Image() = default;
  Image(int w_, int h_) : w(w_), h(h_), px(static_cast<size_t>(w_) * static_cast<size_t>(h_)) {}
  T* row(int y) { return px.data() + static_cast<size_t>(y) * static_cast<size_t>(w); }
  const T* row(int y) const { return px.data() + static_cast<size_t>(y) * static_cast<size_t>(w); }
};
using Mask = Image<uint8_t>;    // 0 or 1
using Plane16 = Image<uint16_t>;
using PlaneF = Image<float>;

struct Rgb {                    // interleaved 8-bit RGB
  int w = 0, h = 0;
  std::vector<uint8_t> px;
};

// Area average when shrinking, bicubic when growing, plain copy when the size is unchanged.
Rgb resize_rgba(const uint8_t* rgba, int w, int h, int stride, int out_w, int out_h);
void blur3(Rgb& im);
template <class T> void dilate(Image<T>& im, int kw, int kh);
template <class T> void erode(Image<T>& im, int kw, int kh);
PlaneF gaussian(const Plane16& L3, double sigma);  // input holds 3 x brightness; output is brightness

struct Run { int y, x0, x1, label; };              // x1 is exclusive
struct Comp { int x, y, w, h; int64_t area; };
struct Components { std::vector<Run> runs; std::vector<Comp> comps; };
Components components(const Mask& m);               // 8-connected

enum class Hue { red, green, warm, white };
const char* hue_name(Hue h);

struct Lit {                    // what one scale of the photo needs for all four hues
  Rgb rgb;                      // blurred
  Plane16 L3;                   // R+G+B
  Plane16 top3;                 // white top-hat of L3
};
Lit prepare(Rgb&& im);
Mask isolate(const Lit& lit, Hue hue);

// ---------- digit groups ----------
struct Box { double x0, y0, x1, y1; };
struct Point { double x, y; };
struct Group {
  Box box;
  std::vector<float> x, y;      // lit pixels
  float x_max = 0;
  double mean_x = 0, mean_y = 0;
};
struct Groups {
  bool ok = false;
  double H = 0;                 // digit height, pixels
  std::vector<Group> groups;
  std::vector<Point> blanks;    // centres of lit colons with no digits
};
Groups find_groups(Mask& m);    // also removes window-frame lines from m

struct Tilt {                   // slope of a digit row as a plane over the image
  double c0 = 0, cx = 0, cy = 0;
  double operator()(double x, double y) const { return c0 + cx * x + cy * y; }
};
Tilt tilt_field(const std::vector<Group>& gs, double H);

// ---------- digits ----------
using Pose = std::array<double, 8>;      // right edge x, centre y, height, slope, slant, width, pitch, colon gap
struct Digit { int d; double conf; };    // d = -1: nothing lit
struct Reading {
  Pose q{};
  std::vector<Digit> digits;             // left to right
  double fit = 0, x = 0, y = 0, H = 0;
  Box box{};                             // bounds of the digits, pixels
};
// One reading per group, in order. The search is random, so two calls can disagree on a poor cell.
std::vector<Reading> read_groups(const PlaneF& L, const Mask& mask, const std::vector<Group>& gs,
                                 const Tilt& tilt, double H, Rng& rng);
// Combines independent runs: the reading with the most summed confidence wins, and its confidence is
// that sum over all runs, so runs that disagree lower it. Groups nobody could read are dropped.
std::vector<Reading> vote(const std::vector<std::vector<Reading>>& runs);

// ---------- layout ----------
enum class Status { time, placeholder, blank, missing, invalid, unreadable };
enum Key { kFajrAdhan, kFajrIqama, kDhuhrAdhan, kDhuhrIqama, kAsrAdhan, kAsrIqama, kMaghribAdhan,
           kMaghribIqama, kIshaAdhan, kIshaIqama, kSunrise, kJumuah, kEid, kTaraweeh, kKeyCount };
extern const char* const kKeyNames[kKeyCount];

struct Cell {
  double x = 0, y = 0, H = 0;
  bool blank = false;
  std::vector<Digit> digits;
  Box box{};
};
struct Field {
  bool has_value = false;
  int hour = 0, minute = 0;
  Status status = Status::missing;
  double conf = 0;
  std::string text;
  bool located = false;
  Box box{};
  double x = 0, y = 0;
};
enum Warning { kGridIncomplete, kGap, kOrder, kRange, kRowsShifted, kWarningCount };
struct Board {
  std::array<Field, kKeyCount> fields;
  std::array<bool, kWarningCount> warnings{};
  bool chronological = false;
};
bool lay_out(const std::vector<Cell>& cells, const Tilt& tilt, double H, Board& out);

struct Date { bool has_value = false; int y = 0, m = 0, d = 0; double conf = 0; };
Date board_date(const std::vector<Reading>& others, const Tilt& tilt, double H);

// ---------- driver ----------
std::string read_board_seeded(const uint8_t* rgba, int width, int height, int stride, uint64_t seed);

}  // namespace detail
}  // namespace saff
