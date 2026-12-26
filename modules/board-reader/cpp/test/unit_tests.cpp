// Runs under AddressSanitizer and UBSan. unit_tests [layout|ops|junk|board]...   (no argument: all)
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <map>
#include <memory>
#include <string>
#include <thread>
#include <vector>

#include "../board_reader.h"
#include "../board_reader_internal.h"

using namespace saff::detail;

static int g_failed = 0;
static void check(bool ok, const std::string& what) {
  if (!ok) { g_failed++; std::printf("  FAIL %s\n", what.c_str()); }
}

// ---------- ports of spikes/ocr/led/test_layout.py ----------
struct At { double x, y; const char* text; };

static Cell cell(const At& a) {
  Cell c;
  c.x = a.x; c.y = a.y; c.H = 40;
  for (const char* p = a.text; *p; p++) if (*p != ':') c.digits.push_back({*p - '0', .99});
  return c;
}

static const char* const kMain[5][2] = {{"4:59", "5:29"}, {"12:24", "12:39"}, {"3:35", "3:50"}, {"6:31", "6:36"}, {"7:40", "7:55"}};
static void two(std::vector<At>& v, int row, const char* const t[2]) {
  v.push_back({300, 100. + 80 * row, t[0]});
  v.push_back({500, 100. + 80 * row, t[1]});
}
static const std::vector<At> kPairedExtras = {{250, 620, "6:14"}, {500, 620, "01:00"}, {250, 720, "9:00"}, {500, 720, "8:45"}};

struct Sheet {
  bool ok = false;
  Board b;
  std::string value(int k) const {            // "low:" marks a value that is not confident
    const Field& f = b.fields[static_cast<size_t>(k)];
    char s[32];
    if (!f.has_value) return "-";
    std::snprintf(s, sizeof s, "%s%d:%02d", f.conf >= .75 ? "" : "low:", f.hour, f.minute);
    return s;
  }
};
static Sheet lay(const std::vector<At>& v) {
  std::vector<Cell> c;
  for (const At& a : v) c.push_back(cell(a));
  Sheet s;
  s.ok = lay_out(c, Tilt(), 40, s.b);
  return s;
}
static void expect(const Sheet& s, int key, const char* want) {
  check(s.value(key) == want, std::string(kKeyNames[key]) + " = " + s.value(key) + ", want " + want);
}

static void test_layout() {
  std::printf("layout: paired extra rows\n");
  std::vector<At> base;
  for (int i = 0; i < 5; i++) two(base, i, kMain[i]);
  std::vector<At> v = base;
  v.insert(v.end(), kPairedExtras.begin(), kPairedExtras.end());
  Sheet s = lay(v);
  for (int i = 0; i < 10; i++) expect(s, i, kMain[i / 2][i % 2]);
  expect(s, kSunrise, "6:14"); expect(s, kJumuah, "1:00"); expect(s, kEid, "9:00"); expect(s, kTaraweeh, "8:45");
  check(!s.b.chronological, "standard layout");

  std::printf("layout: single-file extra rows\n");
  v = base;
  const char* const one[4] = {"6:14", "1:00", "8:45", "9:00"};
  for (int i = 0; i < 4; i++) v.push_back({500, 500. + 80 * i, one[i]});
  s = lay(v);
  expect(s, kSunrise, "6:14"); expect(s, kJumuah, "1:00"); expect(s, kTaraweeh, "8:45"); expect(s, kEid, "9:00");

  std::printf("layout: chronological\n");
  v.clear();
  two(v, 0, kMain[0]);
  v.push_back({300, 180, "6:14"});
  for (int i = 1; i < 5; i++) two(v, i + 1, kMain[i]);
  v.push_back({300, 700, "1:00"});
  s = lay(v);
  check(s.b.chronological, "chronological layout");
  expect(s, kSunrise, "6:14"); expect(s, kDhuhrAdhan, "12:24"); expect(s, kIshaIqama, "7:55"); expect(s, kJumuah, "1:00");

  for (int lost = 0; lost < 5; lost++) {      // must never give a confident shifted value
    std::printf("layout: row %d lost\n", lost);
    v.clear();
    for (int i = 0; i < 5; i++) if (i != lost) two(v, i, kMain[i]);
    v.insert(v.end(), kPairedExtras.begin(), kPairedExtras.end());
    s = lay(v);
    for (int i = 0; i < 10; i++) {
      const std::string got = s.value(i);
      check(got == "-" || got.compare(0, 3, "low") == 0 || got == kMain[i / 2][i % 2], std::string("confident shifted ") + kKeyNames[i] + " " + got);
    }
  }

  std::printf("layout: placeholders are not times\n");
  v = base;
  v[0].text = "0:00"; v[1].text = "0:09"; v[2].text = "88:88"; v[3].text = "13:10"; v[4].text = "3:60";
  s = lay(v);
  const Status want[5] = {Status::placeholder, Status::placeholder, Status::placeholder, Status::invalid, Status::invalid};
  for (size_t i = 0; i < 5; i++) check(!s.b.fields[i].has_value && s.b.fields[i].status == want[i], std::string("placeholder ") + v[i].text);
}

static Reading reading(double x, double y, const char* text, double conf = .9) {
  Reading r;
  r.x = x; r.y = y; r.H = 40; r.fit = 4;
  for (const char* p = text; *p; p++) r.digits.push_back({*p - '0', conf});
  return r;
}

static void test_date_and_vote() {
  std::printf("date\n");
  Date d = board_date({reading(500, 100, "125341"), reading(500, 200, "120926")}, Tilt(), 40);
  check(d.has_value && d.y == 2026 && d.m == 9 && d.d == 12, "date beside a clock");
  d = board_date({reading(500, 200, "02112026"), reading(500, 300, "21051448")}, Tilt(), 40);
  check(d.has_value && d.y == 2026 && d.m == 11 && d.d == 2, "Gregorian beside Hijri");
  check(!board_date({reading(500, 100, "101126"), reading(500, 200, "120926")}, Tilt(), 40).has_value, "two possible dates");
  check(!board_date({reading(500, 200, "310226")}, Tilt(), 40).has_value, "31 February");
  check(!board_date({}, Tilt(), 40).has_value, "nothing");

  std::printf("vote\n");
  const std::vector<std::vector<Reading>> runs = {{reading(0, 0, "921", .5)}, {reading(0, 0, "321", .9)}, {reading(0, 0, "921", .7)}, {reading(0, 0, "921", .6)}};
  const std::vector<Reading> r = vote(runs);
  check(r.size() == 1 && r[0].digits[0].d == 9 && std::abs(r[0].digits[0].conf - .45) < 1e-9, "majority wins, dissent lowers confidence");
}

// ---------- image operations against slow, obvious versions ----------
static void test_ops() {
  std::printf("morphology against brute force\n");
  Rng rng(3);
  for (const int w : {1, 5, 63, 64, 65, 90}) for (const int k : {3, 7, 19, 41, 101}) {
    Plane16 a(w, 37);
    for (auto& p : a.px) p = static_cast<uint16_t>(rng.next() % 700);
    for (const bool max : {true, false}) {
      Plane16 b = a;
      if (max) dilate(b, k, 5); else erode(b, k, 5);
      bool same = true;
      for (int y = 0; y < a.h; y++) for (int x = 0; x < w; x++) {
        int v = max ? 0 : 65535;
        for (int j = std::max(0, y - 2); j <= std::min(a.h - 1, y + 2); j++)
          for (int i = std::max(0, x - k / 2); i <= std::min(w - 1, x + k / 2); i++) v = max ? std::max<int>(v, a.row(j)[i]) : std::min<int>(v, a.row(j)[i]);
        same = same && v == b.row(y)[x];
      }
      check(same, "morphology " + std::to_string(w) + " " + std::to_string(k));
    }
  }
  std::printf("components against flood fill\n");
  for (int t = 0; t < 20; t++) {
    Mask m(41, 33);
    for (auto& p : m.px) p = rng.uniform() < .25 + .02 * t;
    const Components c = components(m);
    int64_t runs = 0, set = 0;
    for (const Run& r : c.runs) runs += r.x1 - r.x0;
    Mask left = m;
    size_t n = 0;
    for (auto p : m.px) set += p;
    for (int y = 0; y < m.h; y++) for (int x = 0; x < m.w; x++) {
      if (!left.row(y)[x]) continue;
      n++;
      std::vector<std::pair<int, int>> todo{{x, y}};
      left.row(y)[x] = 0;
      while (!todo.empty()) {
        const auto [px, py] = todo.back();
        todo.pop_back();
        for (int j = std::max(0, py - 1); j <= std::min(m.h - 1, py + 1); j++)
          for (int i = std::max(0, px - 1); i <= std::min(m.w - 1, px + 1); i++)
            if (left.row(j)[i]) { left.row(j)[i] = 0; todo.push_back({i, j}); }
      }
    }
    check(n == c.comps.size() && runs == set, "components " + std::to_string(t));
  }
  std::printf("resize keeps a flat colour, exp, random numbers\n");
  std::vector<uint8_t> flat(static_cast<size_t>(97 * 71 * 4));
  for (size_t i = 0; i < flat.size(); i++) flat[i] = static_cast<uint8_t>(40 + 50 * (i % 4));
  for (const auto& s : {std::pair<int, int>{50, 37}, {97, 71}, {200, 146}, {13, 9}}) {
    const Rgb r = resize_rgba(flat.data(), 97, 71, 97 * 4, s.first, s.second);
    bool ok = r.px.size() == static_cast<size_t>(s.first * s.second * 3);
    for (size_t i = 0; i < r.px.size(); i++) ok = ok && r.px[i] == 40 + 50 * (i % 3);
    check(ok, "resize " + std::to_string(s.first));
  }
  for (double x = -30; x < 30; x += .37) check(std::abs(exp_portable(x) / std::exp(x) - 1) < 1e-13, "exp");
  double sum = 0, sq = 0;
  for (int i = 0; i < 100000; i++) { const double v = rng.normal(); sum += v; sq += v * v; }
  check(std::abs(sum / 1e5) < .02 && std::abs(sq / 1e5 - 1) < .02, "normal()");
}

// ---------- bad and hostile input ----------
static bool balanced(const std::string& s) {
  int depth = 0;
  bool quoted = false;
  for (const char c : s) {
    if (static_cast<unsigned char>(c) < 32) return false;
    if (c == '"') quoted = !quoted;
    else if (!quoted && (c == '{' || c == '[')) depth++;
    else if (!quoted && (c == '}' || c == ']')) depth--;
  }
  return !quoted && !depth && s.front() == '{' && s.back() == '}';
}

// The buffer is exactly as long as the format needs, so the sanitizer sees any overread.
template <class F>
static std::string run(const char* name, int w, int h, int stride, F pixel, bool want_nothing = true) {
  const size_t size = static_cast<size_t>(stride) * static_cast<size_t>(h - 1) + static_cast<size_t>(w) * 4;
  std::unique_ptr<uint8_t[]> px(new uint8_t[size]);
  std::memset(px.get(), 255, size);           // bright padding would show up if it were read
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    const uint32_t c = pixel(x, y);
    for (int k = 0; k < 3; k++) px[static_cast<size_t>(y) * static_cast<size_t>(stride) + static_cast<size_t>(x * 4 + k)] = static_cast<uint8_t>(c >> (8 * k));
  }
  const auto t = std::chrono::steady_clock::now();
  const std::string a = saff::read_board(px.get(), w, h, stride);
  const double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t).count();
  std::printf("robust: %s %.2fs -> %.44s\n", name, sec, a.c_str());
  check(balanced(a), std::string(name) + ": malformed JSON");
  if (want_nothing) check(a.compare(0, 14, "{\"found\":false") == 0, std::string(name) + ": found a board");
  return a;
}

static void test_junk() {
  const uint8_t one[4] = {255, 0, 0, 255};
  const int big = std::numeric_limits<int>::max();
  const struct { const uint8_t* p; int w, h, s; } bad[] = {
      {nullptr, 0, 0, 0}, {nullptr, 100, 100, 400}, {one, 0, 0, 0}, {one, 1, 1, 4}, {one, -5, 10, 40}, {one, 10, -5, 40},
      {one, 1000, 1000, 100}, {one, 1000, 1000, -4000}, {one, big, 1, big}, {one, 1, big, 4}, {one, big, big, big}};
  for (const auto& b : bad) {
    const std::string s = saff::read_board(b.p, b.w, b.h, b.s);
    check(balanced(s) && s.compare(0, 14, "{\"found\":false") == 0, "bad arguments");
  }
  std::printf("robust: bad arguments done\n");
  auto noise = [](uint32_t mask, int cell) {
    return [mask, cell](int x, int y) {
      Rng r(static_cast<uint64_t>(y / cell) * 100003 + static_cast<uint64_t>(x / cell));
      return static_cast<uint32_t>(r.next()) & mask;
    };
  };
  auto flat = [](uint32_t c) { return [c](int, int) { return c; }; };
  run("all black", 900, 1200, 3600, flat(0));
  run("all white", 900, 1200, 3600, flat(0xFFFFFF));
  run("all red", 900, 1200, 3600, flat(0x0000FF));
  run("smallest accepted", 64, 64, 256, noise(0xFFFFFF, 1), false);
  run("noise", 1500, 1100, 6000, noise(0xFFFFFF, 1), false);
  run("red noise, 4 px blobs", 1500, 1100, 6000, noise(0x0000FF, 4), false);
  run("red noise, 12 px blobs", 1500, 1100, 6000, noise(0x0000FF, 12), false);
  run("red dots", 2000, 1100, 8000, [](int x, int y) { return x % 9 < 3 && y % 11 < 3 ? 0x2020FFu : 0u; }, false);
  run("red bars", 2000, 1100, 8000, [](int x, int y) { return x % 40 < 5 && y % 60 < 40 ? 0x2020FFu : 0u; }, false);
  run("one-pixel checkerboard", 2000, 1100, 8000, [](int x, int y) { return (x + y) % 2 ? 0x2020FFu : 0u; }, false);
  run("very wide", 20000, 70, 80000, noise(0xFFFFFF, 2));
  run("very tall", 70, 20000, 280, noise(0xFFFFFF, 2));
  run("wide, still readable", 4000, 200, 16000, noise(0x0000FF, 5));
  run("12 megapixels", 4000, 3000, 16000, noise(0x0000FF, 9), false);

}

static void test_board() {
  // a drawn board: right values expected, and padding, stride and thread must not matter
  static const char* const rows[7][2] = {{"459", "529"}, {"1224", "1239"}, {"335", "350"}, {"631", "636"}, {"740", "755"}, {"614", "0100"}, {"000", "009"}};
  static const char* const seg[10] = {"abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcfgd"};
  auto board = [](int X, int Y) -> uint32_t {
    for (int r = 0; r < 7; r++) for (int c = 0; c < 2; c++) {
      const char* t = rows[r][c];
      const int n = static_cast<int>(std::strlen(t));
      for (int i = 0; i < n; i++) {
        const double H = 60, x = (X - (500 + 350 * c - 54. * (n - 1 - i))) / H + .6, y = (Y - (200 + 130 * r)) / H;   // slot is 0..0.6 x -.5...5
        for (const char* s = seg[t[i] - '0']; *s; s++) {
          const bool h = *s == 'a' || *s == 'd' || *s == 'g', up = *s == 'b' || *s == 'f', right = *s == 'b' || *s == 'c';
          const double cy = *s == 'a' ? -.425 : *s == 'd' ? .425 : 0;
          if (h ? std::abs(y - cy) < .06 && x > .12 && x < .48
                : std::abs(x - (right ? .525 : .075)) < .06 && (up ? y > -.4 && y < -.05 : y > .05 && y < .4)) return 0x3030FF;
        }
      }
    }
    return 0x100808;
  };
  const std::string tight = run("drawn board", 1000, 1200, 4000, board, false);
  const std::string padded = run("drawn board, stride > width*4", 1000, 1200, 4000 + 172, board, false);
  check(tight == padded, "stride changes the result");
  for (const char* want : {"\"found\":true", "\"fajr.adhan\":{\"value\":\"4:59\"", "\"dhuhr.iqama\":{\"value\":\"12:39\"", "\"isha.iqama\":{\"value\":\"7:55\"",
                           "\"sunrise\":{\"value\":\"6:14\"", "\"jumuah\":{\"value\":\"1:00\"", "\"eid\":{\"value\":null,\"status\":\"placeholder\"",
                           "\"taraweeh\":{\"value\":null,\"status\":\"placeholder\"", "\"layout\":\"standard\"", "\"warnings\":[]"})
    check(tight.find(want) != std::string::npos, std::string("drawn board lacks ") + want + " in " + tight);
  std::string threaded;                       // a small stack, like a phone's background thread
  std::thread([&] { threaded = run("drawn board, other thread", 1000, 1200, 4000, board, false); }).join();
  check(tight == threaded, "thread changes the result");
}

int main(int argc, char** argv) {
  auto want = [&](const char* n) {
    if (argc < 2) return true;
    for (int i = 1; i < argc; i++) if (!std::strcmp(argv[i], n)) return true;
    return false;
  };
  if (want("layout")) { test_layout(); test_date_and_vote(); }
  if (want("ops")) test_ops();
  if (want("junk")) test_junk();
  if (want("board")) test_board();
  std::printf(g_failed ? "%d FAILED\n" : "unit tests ok\n", g_failed);
  return g_failed != 0;
}
