#include "board_reader.h"

#include <algorithm>
#include <cmath>

#include "board_reader_internal.h"

namespace saff {
namespace detail {
namespace {

constexpr double kLongSide = 2000;            // the photo is read at this size, then at half of it
constexpr double kGoodEnough = 8;             // score at which the half-size pass is skipped
constexpr size_t kRuns = 5;                   // independent searches that vote on every cell
constexpr double kWorthVoting = .5;           // a hue scoring below this share of the best one gets a single search
constexpr int kMinSide = 64;                  // smaller inputs cannot hold a readable board

struct Result {
  bool found = false;
  Hue hue = Hue::red;
  double score = 0;
  Board board;
  Date date;
};

// Boxes arrive in pixels of the resized photo and leave as fractions.
Box as_fraction(const Box& b, int w, int h) {
  auto f = [](double v, int n) { v = (v + .5) / n; return v > 0 ? (v < 1 ? v : 1.) : 0.; };
  return {f(b.x0, w), f(b.y0, h), f(b.x1, w), f(b.y1, h)};
}

// Turns digit readings into fields.
Result interpret(const std::vector<Reading>& R, const Groups& g, const Tilt& tilt, const Lit& lit, Hue hue) {
  const double H = g.H;
  Result out;
  out.hue = hue;
  std::vector<Cell> cells;
  for (const Reading& r : R)
    if (r.digits.size() >= 3 && r.digits.size() <= 4 && .7 < r.H / H && r.H / H < 1.4) {
      Cell c;
      c.x = r.x; c.y = r.y; c.H = r.H; c.digits = r.digits; c.box = r.box;
      cells.push_back(c);
    }
  for (const Point& b : g.blanks) {           // no digits to measure: assume two slots either side of the colon
    Cell c;
    c.x = b.x + .9 * H; c.y = b.y; c.H = H; c.blank = true;
    c.box = {b.x - 1.8 * H, b.y - .5 * H, b.x + 1.8 * H, b.y + .5 * H};
    cells.push_back(c);
  }
  if (!lay_out(cells, tilt, H, out.board)) return out;

  std::vector<Reading> others;                // everything that is not a prayer cell may be the date
  for (const Reading& r : R) {
    const bool used = std::any_of(out.board.fields.begin(), out.board.fields.end(), [&](const Field& f) {
      return f.located && std::abs(f.x - r.x) < .5 && std::abs(f.y - r.y) < .5;
    });
    if (!used && r.digits.size() >= 2) others.push_back(r);
  }
  out.date = board_date(others, tilt, H);
  for (Field& f : out.board.fields) {
    if (f.located) f.box = as_fraction(f.box, lit.L3.w, lit.L3.h);
    if (f.status == Status::time || f.status == Status::placeholder || f.status == Status::blank) out.score += f.conf;
  }
  out.found = true;
  return out;
}

Result read_hue(const Lit& lit, Hue hue, uint64_t seed, double best_score) {
  Mask mask = isolate(lit, hue);
  const Groups g = find_groups(mask);
  if (!g.ok) return Result();
  Rng rng(seed);
  const Tilt tilt = tilt_field(g.groups, g.H);
  const PlaneF L = gaussian(lit.L3, std::max(.6, .022 * g.H));
  std::vector<std::vector<Reading>> runs;
  auto run = [&] { runs.push_back(read_groups(L, mask, g.groups, tilt, g.H, rng)); };
  run();
  Result r = interpret(vote(runs), g, tilt, lit, hue);
  if (!r.found || r.score < kWorthVoting * best_score) return r;
  while (runs.size() < kRuns) run();
  return interpret(vote(runs), g, tilt, lit, hue);
}

Result read_photo(const uint8_t* rgba, int w, int h, int stride, uint64_t seed) {
  Result best;
  if (!rgba || w < kMinSide || h < kMinSide || static_cast<int64_t>(stride) < static_cast<int64_t>(w) * 4) return best;
  for (const double side : {kLongSide, kLongSide / 2}) {
    const double s = side / std::max(w, h);
    int ow = w, oh = h;
    if (std::abs(s - 1) >= .02) {
      ow = static_cast<int>(w * s + .5);
      oh = static_cast<int>(h * s + .5);
    }
    if (ow < kMinSide / 2 || oh < kMinSide / 2) break;       // a thin strip
    const Lit lit = prepare(resize_rgba(rgba, w, h, stride, ow, oh));
    for (const Hue hue : {Hue::red, Hue::green, Hue::warm, Hue::white}) {
      Result r = read_hue(lit, hue, seed, best.score);
      if (r.found && (!best.found || r.score > best.score)) best = std::move(r);
    }
    if (best.found && best.score > kGoodEnough) break;
  }
  return best;
}

// ---------- JSON (written by hand: printf would follow the phone's locale) ----------
void put_number(std::string& s, double v, int decimals) {
  int64_t scale = 1;
  for (int i = 0; i < decimals; i++) scale *= 10;
  const int64_t n = static_cast<int64_t>(std::floor(v * static_cast<double>(scale) + .5));
  s += std::to_string(n / scale);
  std::string frac = std::to_string(n % scale + scale).substr(1);
  while (!frac.empty() && frac.back() == '0') frac.pop_back();
  if (!frac.empty()) s += '.' + frac;
}

void put_two(std::string& s, int v) { s += static_cast<char>('0' + v / 10 % 10); s += static_cast<char>('0' + v % 10); }

const char* status_name(Status s) {
  switch (s) {
    case Status::time: return "time";
    case Status::placeholder: return "placeholder";
    case Status::blank: return "blank";
    case Status::missing: return "missing";
    case Status::invalid: return "invalid";
    case Status::unreadable: return "unreadable";
  }
  return "missing";
}

std::string to_json(const Result& r) {
  const Board& b = r.board;
  std::string s = "{\"found\":";
  s += r.found ? "true,\"hue\":\"" : "false,\"hue\":";
  if (r.found) { s += hue_name(r.hue); s += '"'; } else s += "null";
  s += ",\"score\":";
  put_number(s, r.score, 3);
  // with cells missing, the row order is a guess
  s += ",\"layout\":\"";
  s += !r.found || b.warnings[kGridIncomplete] ? "unknown" : b.chronological ? "chronological" : "standard";
  s += "\",\"fields\":{";
  for (size_t k = 0; k < kKeyCount; k++) {
    const Field& f = b.fields[k];
    if (k) s += ',';
    s += '"'; s += kKeyNames[k]; s += "\":{\"value\":";
    if (f.has_value) { s += '"' + std::to_string(f.hour) + ':'; put_two(s, f.minute); s += '"'; }
    else s += "null";
    s += ",\"status\":\""; s += status_name(f.status);
    s += "\",\"conf\":"; put_number(s, f.conf, 3);
    s += ",\"text\":\"" + f.text + "\",\"box\":";
    if (f.located) {
      const double v[4] = {f.box.x0, f.box.y0, f.box.x1 - f.box.x0, f.box.y1 - f.box.y0};
      for (int i = 0; i < 4; i++) { s += i ? ',' : '['; put_number(s, v[i], 4); }
      s += ']';
    } else s += "null";
    s += '}';
  }
  s += "},\"date\":{\"value\":";
  if (r.date.has_value) {
    s += '"' + std::to_string(r.date.y) + '-'; put_two(s, r.date.m); s += '-'; put_two(s, r.date.d); s += '"';
  } else s += "null";
  s += ",\"conf\":"; put_number(s, r.date.conf, 3);
  s += "},\"warnings\":[";
  static const char* const kNames[kWarningCount] = {"grid_incomplete", "gap", "order", "range", "rows_shifted"};
  bool first = true;
  for (size_t w = 0; w < kWarningCount; w++)
    if (b.warnings[w]) { if (!first) s += ','; first = false; s += '"'; s += kNames[w]; s += '"'; }
  return s + "]}";
}

}  // namespace

std::string read_board_seeded(const uint8_t* rgba, int width, int height, int stride, uint64_t seed) {
  try {
    return to_json(read_photo(rgba, width, height, stride, seed));
  } catch (...) {                             // in practice only std::bad_alloc
  }
  try { return to_json(Result()); } catch (...) { return std::string(); }
}

}  // namespace detail

std::string read_board(const uint8_t* rgba, int width, int height, int stride_bytes) {
  return detail::read_board_seeded(rgba, width, height, stride_bytes, detail::kDefaultSeed);
}

}  // namespace saff
