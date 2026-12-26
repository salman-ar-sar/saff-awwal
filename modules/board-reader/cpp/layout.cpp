// Which cell is which prayer, by position only; sanity checks; the date row.
// Checks only ever lower confidence. They never change a value.
#include <algorithm>
#include <cmath>
#include <set>

#include "board_reader_internal.h"

namespace saff {
namespace detail {

const char* const kKeyNames[kKeyCount] = {
    "fajr.adhan", "fajr.iqama", "dhuhr.adhan", "dhuhr.iqama", "asr.adhan", "asr.iqama", "maghrib.adhan",
    "maghrib.iqama", "isha.adhan", "isha.iqama", "sunrise", "jumuah", "eid", "taraweeh"};

namespace {

Field read_cell(const Cell& c) {
  Field f;
  f.located = true;
  f.box = c.box;
  f.x = c.x; f.y = c.y;
  if (c.blank) { f.status = Status::blank; f.conf = .9; return f; }
  f.conf = c.digits.empty() ? 0 : 1;
  bool gap = false;
  for (const Digit& d : c.digits) {
    f.text += d.d < 0 ? '?' : static_cast<char>('0' + d.d);
    f.conf = std::min(f.conf, d.conf);
    gap = gap || d.d < 0;
  }
  f.conf = std::floor(f.conf * 1000 + .5) / 1000;
  const size_t n = c.digits.size();
  if (gap || n < 3 || n > 4) { f.status = Status::unreadable; return f; }
  f.minute = c.digits[n - 2].d * 10 + c.digits[n - 1].d;
  f.hour = n == 4 ? c.digits[0].d * 10 + c.digits[1].d : c.digits[0].d;
  if (f.hour == 0 || f.hour > 12 || f.minute > 59) {
    f.status = f.hour == 0 || f.hour == 88 ? Status::placeholder : Status::invalid;
    return f;
  }
  f.status = Status::time;
  f.has_value = true;
  return f;
}

struct Placed { const Cell* c; double v; };           // v: row coordinate with the tilt removed
using Row = std::vector<Placed>;

struct Layout {
  double score = 0;
  const Cell* slot[5][2] = {};                        // row, adhan/iqama column
  std::vector<std::vector<const Cell*>> extra;        // rows below the five prayers
  std::vector<double> extra_v;
  double bottom = 0, step = 0;
  int above = 0;                                      // cells found where a sixth row above would be
};

double mean_v(const Row& r) {
  double s = 0;
  for (const Placed& p : r) s += p.v;
  return s / static_cast<double>(r.size());
}

// Best 5 x 2 grid through any two rows that have exactly two cells.
bool fit_grid(const std::vector<Cell>& cells, const Tilt& tilt, double H, Layout& out) {
  if (cells.size() < 4) return false;
  double xm = 0;
  for (const Cell& c : cells) xm += c.x / static_cast<double>(cells.size());
  std::vector<Placed> all;
  for (const Cell& c : cells) all.push_back({&c, c.y - tilt((c.x + xm) / 2, c.y) * (c.x - xm)});
  std::stable_sort(all.begin(), all.end(), [](const Placed& a, const Placed& b) { return a.v < b.v; });
  std::vector<Row> rows;
  for (const Placed& p : all) {
    if (!rows.empty() && p.v - mean_v(rows.back()) < .55 * H) rows.back().push_back(p);
    else rows.push_back({p});
  }
  std::vector<double> V;
  std::vector<size_t> two;
  for (Row& r : rows) {
    std::stable_sort(r.begin(), r.end(), [](const Placed& a, const Placed& b) { return a.c->x < b.c->x; });
    if (r.size() == 2) two.push_back(V.size());
    V.push_back(mean_v(r));
  }

  bool found = false;
  std::set<const Cell*> best_used;
  for (size_t a = 0; a < two.size(); a++)
    for (size_t b = a + 1; b < two.size(); b++)
      for (int k = 1; k < 5; k++) {
        const size_t i = two[a], j = two[b];
        const double d = (V[j] - V[i]) / k;
        if (!(d >= 1.05 * H)) continue;
        for (int m = 0; m < 5 - k; m++) {
          Layout l;
          std::vector<const Cell*> used;
          double err = 0;
          int filled = 0;
          for (int q = 0; q < 5; q++) {
            const double v = V[i] + (q - m) * d, f = (v - V[i]) / (V[j] - V[i]);
            for (size_t side = 0; side < 2; side++) {
              const double x0 = rows[i][side].c->x, x = x0 + f * (rows[j][side].c->x - x0);
              for (size_t ri = 0; ri < rows.size(); ri++) {
                if (std::abs(V[ri] - v) > .28 * d) continue;
                for (const Placed& p : rows[ri]) {
                  const double dx = std::abs(p.c->x - x);
                  if (dx >= (p.c->blank ? .9 : .45) * H || std::find(used.begin(), used.end(), p.c) != used.end()) continue;
                  filled += !l.slot[q][side];
                  l.slot[q][side] = p.c;
                  used.push_back(p.c);
                  err += dx / H + std::abs(V[ri] - v) / d;
                }
              }
            }
          }
          const double top = V[i] - m * d;
          for (size_t ri = 0; ri < rows.size(); ri++)
            if (top - 1.5 * d < V[ri] && V[ri] < top - .5 * d)
              for (const Placed& p : rows[ri]) l.above += !p.c->blank;
          l.score = filled - .25 * err - 1.5 * l.above;
          if (found && !(l.score > out.score + 1e-6)) continue;
          l.bottom = top + 4 * d;
          l.step = d;
          out = l;
          best_used = std::set<const Cell*>(used.begin(), used.end());
          found = true;
        }
      }
  if (!found) return false;
  for (size_t ri = 0; ri < rows.size(); ri++) {
    if (!(V[ri] > out.bottom + .5 * out.step)) continue;
    std::vector<const Cell*> e;
    for (const Placed& p : rows[ri]) if (!p.c->blank && !best_used.count(p.c)) e.push_back(p.c);
    if (!e.empty()) { out.extra.push_back(e); out.extra_v.push_back(V[ri]); }
  }
  return true;
}

constexpr int kNone = -1;

int minutes(const Field& f, bool pm) { return f.has_value ? (f.hour % 12) * 60 + f.minute + (pm ? 720 : 0) : kNone; }

struct Range { int lo, hi; };
bool outside(int t, Range r) { return t != kNone && (t < r.lo || t > r.hi); }

}  // namespace

bool lay_out(const std::vector<Cell>& cells, const Tilt& tilt, double H, Board& out) {
  Layout l;
  if (!fit_grid(cells, tilt, H, l)) return false;
  auto& F = out.fields;
  auto put = [&](int key, const Cell* c) { F[static_cast<size_t>(key)] = read_cell(*c); };

  // Chronological boards put Sunrise second as a single-column row: Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha
  const Cell* lone = nullptr;
  int in_second = 0;
  for (const Cell* c : l.slot[1]) if (c && !c->blank) { if (!lone) lone = c; in_second++; }
  if (!l.extra.empty() && in_second == 1 && std::abs(l.extra_v[0] - l.bottom - l.step) < .3 * l.step) {
    const Field a = read_cell(*lone);
    bool noon = false;
    for (const Cell* c : l.slot[2]) {
      if (!c || c->blank) continue;
      const Field f = read_cell(*c);
      noon = noon || (f.has_value && (f.hour == 11 || f.hour == 12 || f.hour == 1));
    }
    out.chronological = a.has_value && a.hour >= 4 && a.hour <= 8 && noon;
  }
  const bool chrono = out.chronological;
  for (int q = 0; q < 5; q++) {
    if (chrono && q == 1) continue;
    const int prayer = chrono && q > 1 ? q - 1 : q;
    for (int s = 0; s < 2; s++) if (l.slot[q][s]) put(2 * prayer + s, l.slot[q][s]);
  }
  size_t first = 0;
  if (chrono) {
    put(kSunrise, lone);
    for (size_t s = 0; s < std::min<size_t>(2, l.extra[0].size()); s++) put(kIshaAdhan + static_cast<int>(s), l.extra[0][s]);
    first = 1;
  }

  // Extra rows. Two per row: Sunrise, Jumuah / Eid, Taraweeh. One per row: Sunrise, Jumuah, Taraweeh, Eid.
  double xs[2] = {0, 0};
  int pairs = 0;
  for (size_t i = first; i < l.extra.size(); i++)
    if (l.extra[i].size() >= 2) { xs[0] += l.extra[i][0]->x; xs[1] += l.extra[i][1]->x; pairs++; }
  const bool paired = pairs > 0;
  if (paired) { xs[0] /= pairs; xs[1] /= pairs; }
  static constexpr int kPaired[2][2] = {{kSunrise, kJumuah}, {kEid, kTaraweeh}};
  static constexpr int kSingle[4] = {kSunrise, kJumuah, kTaraweeh, kEid}, kSingleChrono[3] = {kJumuah, kTaraweeh, kEid};
  const int names = paired ? 2 : chrono ? 3 : 4;
  for (size_t e = first; e < l.extra.size(); e++) {
    const int i = static_cast<int>(e - first);
    int k = i;
    if (!paired && !chrono) {                          // a skipped row keeps its place, up to one row
      const double at = std::nearbyint((l.extra_v[e] - l.bottom) / l.step) - 1;
      if (at == i + 1) k = i + 1;
    }
    if (k >= names) break;
    for (size_t p = 0; p < std::min<size_t>(2, l.extra[e].size()); p++) {
      const Cell* c = l.extra[e][p];
      const int col = paired && std::abs(c->x - xs[1]) < std::abs(c->x - xs[0]);
      put(paired ? kPaired[k][col] : chrono ? kSingleChrono[k] : kSingle[k], c);
    }
  }

  // A lost row shifts every prayer below it, so an incomplete grid can never be confident.
  int gone = 0;
  for (const auto& r : l.slot) for (const Cell* c : r) gone += !c;
  double cap = gone <= 1 ? 1 : gone == 2 ? .5 : .3;
  if (cap < 1) out.warnings[kGridIncomplete] = true;
  if (l.above) { cap = std::min(cap, .5); out.warnings[kRowsShifted] = true; }
  for (Field& f : F) if (f.has_value) f.conf = std::min(f.conf, cap);

  std::array<int, kKeyCount> T;
  for (size_t k = 0; k < kKeyCount; k++) T[k] = minutes(F[k], !(k == kFajrAdhan || k == kFajrIqama || k == kSunrise));
  auto flag = [&](size_t k, Warning w) { F[k].conf = std::min(F[k].conf, .3); out.warnings[w] = true; };
  for (size_t a = 0; a < 10; a += 2)
    if (T[a] != kNone && T[a + 1] != kNone && (T[a + 1] < T[a] || T[a + 1] - T[a] > 90)) { flag(a, kGap); flag(a + 1, kGap); }
  for (size_t c = 0; c < 2; c++) {
    int prev = kNone;
    for (const size_t k : {kFajrAdhan + c, static_cast<size_t>(kSunrise), kDhuhrAdhan + c, kAsrAdhan + c, kMaghribAdhan + c, kIshaAdhan + c}) {
      if (T[k] == kNone) continue;
      if (prev != kNone && T[static_cast<size_t>(prev)] >= T[k]) { flag(static_cast<size_t>(prev), kOrder); flag(k, kOrder); }
      prev = static_cast<int>(k);
    }
  }
  static constexpr Range kPrayer[5] = {{150, 450}, {680, 870}, {840, 1110}, {960, 1305}, {1050, 1439}};
  int off = 0;
  for (size_t k = 0; k < 10; k++) if (outside(T[k], kPrayer[k / 2])) { flag(k, kRange); off++; }
  if (off >= 2) for (size_t k = 0; k < kKeyCount; k++) if (F[k].has_value) flag(k, kRowsShifted);
  auto wrap = [&](size_t k) { return T[k] == kNone ? kNone : T[k] % 1440; };
  if (outside(wrap(kDhuhrAdhan), {680, 840})) flag(kDhuhrAdhan, kRange);
  if (outside(wrap(kDhuhrIqama), {690, 870})) flag(kDhuhrIqama, kRange);
  if (outside(T[kJumuah], {690, 840})) flag(kJumuah, kRange);
  if (outside(T[kSunrise], {240, 510})) flag(kSunrise, kRange);
  return true;
}

// Rows of 6 or 8 digits. A date counts only when exactly one row can be one (the other is the clock).
Date board_date(const std::vector<Reading>& others, const Tilt& tilt, double H) {
  std::vector<const Reading*> by_y;
  for (const Reading& r : others) by_y.push_back(&r);
  std::stable_sort(by_y.begin(), by_y.end(), [](const Reading* a, const Reading* b) { return a->y < b->y; });
  using Line = std::vector<const Reading*>;
  std::vector<Line> lines, rows;
  for (const Reading* r : by_y) {
    bool placed = false;
    for (Line& l : lines) {
      const Reading* q = l[0];
      const double ratio = r->H / q->H;
      if (std::abs((r->y - q->y) - tilt(q->x, q->y) * (r->x - q->x)) < .4 * H && .6 < ratio && ratio < 1.6) {
        l.push_back(r);
        placed = true;
        break;
      }
    }
    if (!placed) lines.push_back({r});
  }
  for (Line& l : lines) {                              // a complete window stands alone (temperature may sit beside it)
    bool whole = false;
    for (const Reading* r : l)
      if (r->digits.size() == 6 || r->digits.size() == 8) { rows.push_back({r}); whole = true; }
    if (!whole) rows.push_back(l);
  }
  Date out;
  int candidates = 0;
  for (Line& l : rows) {
    std::stable_sort(l.begin(), l.end(), [](const Reading* a, const Reading* b) { return a->x < b->x; });
    std::vector<Digit> D;
    for (const Reading* r : l) D.insert(D.end(), r->digits.begin(), r->digits.end());
    if (D.size() != 6 && D.size() != 8) continue;
    double conf = 1;
    bool gap = false;
    for (const Digit& d : D) { gap = gap || d.d < 0; conf = std::min(conf, d.conf); }
    if (gap) continue;
    auto num = [&](size_t a, size_t b) { int v = 0; for (; a < b; a++) v = v * 10 + D[a].d; return v; };
    const int d = num(0, 2), m = num(2, 4), y = num(4, D.size()) + (D.size() == 6 ? 2000 : 0);
    if (d < 1 || d > 31 || m < 1 || m > 12 || y < 2024 || y > 2040) continue;          // Hijri years fail here too
    candidates++;
    out = {true, y, m, d, std::floor(conf * 1000 + .5) / 1000};
  }
  if (candidates != 1) return Date();
  static constexpr int kDays[12] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
  const int days = out.m == 2 && out.y % 4 == 0 ? 29 : kDays[out.m - 1];               // exact for 2024..2040
  return out.d <= days ? out : Date();
}

}  // namespace detail
}  // namespace saff
