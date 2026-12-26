// Digit groups, tilt, board-wide digit geometry and 7-segment decoding.
#include <algorithm>
#include <cmath>
#include <numeric>

#include "board_reader_internal.h"

namespace saff {
namespace detail {
namespace {

// ---------- grouping ----------
constexpr int kMinGroups = 4, kMaxGroups = 80;
constexpr size_t kMaxBlanks = 300;    // noise guard: real boards have a handful

double digit_height(const std::vector<Comp>& cs) {
  std::vector<int> count;
  int total = 0;
  for (const Comp& c : cs)
    if (c.h >= 11 && c.area >= 12 && c.w < 9 * static_cast<int64_t>(c.h)) {
      if (static_cast<size_t>(c.h) >= count.size()) count.resize(static_cast<size_t>(c.h) + 1);
      count[static_cast<size_t>(c.h)]++;
      total++;
    }
  if (total < 4) return 0;
  double best = -1, H = 0;
  for (size_t h = 11; h < count.size(); h++) {
    if (!count[h]) continue;
    int near = 0;
    for (size_t k = 11; k < count.size(); k++)
      if (std::abs(static_cast<double>(k) / static_cast<double>(h) - 1) < .15) near += count[k];
    const double s = near * std::sqrt(static_cast<double>(h));
    if (s >= best) { best = s; H = static_cast<double>(h); }
  }
  return H;
}

int odd_at_least_3(double v) { return std::max(3, static_cast<int>(v) | 1); }

void close(Mask& m, int kw, int kh) { dilate(m, kw, kh); erode(m, kw, kh); }

// Value at percentile p (linear interpolation, like numpy). Reorders v.
double percentile(std::vector<float>& v, double p) {
  const double at = p / 100 * static_cast<double>(v.size() - 1);
  const size_t lo = static_cast<size_t>(at);
  const auto mid = v.begin() + static_cast<std::ptrdiff_t>(lo);
  std::nth_element(v.begin(), mid, v.end());
  const double a = *mid;
  if (lo + 1 >= v.size()) return a;
  const double b = *std::min_element(mid + 1, v.end());
  return a + (b - a) * (at - static_cast<double>(lo));
}

// ---------- outline of a group at a given slope and slant ----------
struct Edge { double xr, yc, H, xl; };

struct Outline {                      // slope fixed; the slant can then be varied cheaply
  const Group& g;
  std::vector<float> y, tmp;
  double yc, H;
  Outline(const Group& g_, double slope) : g(g_), y(g_.y.size()) {
    const float s = static_cast<float>(slope);
    for (size_t i = 0; i < y.size(); i++) y[i] = g.y[i] - s * (g.x[i] - g.x_max);
    tmp = y;
    const double t = percentile(tmp, 1.5), b = percentile(tmp, 98.5);
    yc = (t + b) / 2;
    H = b - t + 1;
  }
  Edge at(double slant) {
    const float sl = static_cast<float>(slant), c = static_cast<float>(yc);
    for (size_t i = 0; i < y.size(); i++) tmp[i] = g.x[i] + sl * (y[i] - c);
    Edge e;
    e.xr = percentile(tmp, 99.3);
    e.xl = percentile(tmp, .7);
    e.yc = yc;
    e.H = H;
    return e;
  }
};

double group_slope(const Group& g) {
  double best = 1e30, s = 0;
  for (int i = 0; i < 37; i++) {
    const double c = -.36 + .02 * i, h = Outline(g, c).H;
    if (h < best) { best = h; s = c; }
  }
  return s;
}

// ---------- segment sampling ----------
constexpr int kProbes = 11, kPts = 5;         // segments a..g, 2 holes, 2 outside; 5 points each
constexpr int kMaxSlots = 10;
constexpr double kT = .075;                   // half a stroke, in digit heights

struct Probe { double u0, u1, v; };           // u = u0 + width * u1, from the slot's right edge; v centred
struct ProbeTable { Probe p[kProbes][kPts]; };

constexpr ProbeTable make_probes() {
  ProbeTable t{};
  for (int i = 0; i < kPts; i++) {
    const double m = .22 + .14 * i, v = .16 + .045 * i, c = .4 + .05 * i;
    t.p[0][i] = {0, m - 1, -.5 + kT};
    t.p[1][i] = {-kT, 0, -v};
    t.p[2][i] = {-kT, 0, v};
    t.p[3][i] = {0, m - 1, .5 - kT};
    t.p[4][i] = {kT, -1, v};
    t.p[5][i] = {kT, -1, -v};
    t.p[6][i] = {0, m - 1, 0};
    t.p[7][i] = {0, c - 1, -.23};
    t.p[8][i] = {0, c - 1, .23};
    t.p[9][i] = {0, m - 1, -.66};
    t.p[10][i] = {0, m - 1, .66};
  }
  return t;
}
constexpr ProbeTable kProbe = make_probes();

double slot_offset(int i, int n, double pitch, double gap) {
  return i * pitch + gap * (n == 8 ? (i >= 4) + (i >= 6) : i / 2);
}

template <class T>
float sample(const Image<T>& im, double X, double Y) {     // bilinear, clamped; NaN goes to 0
  const double mx = im.w - 1.001, my = im.h - 1.001;
  X = X > 0 ? (X < mx ? X : mx) : 0;
  Y = Y > 0 ? (Y < my ? Y : my) : 0;
  const int x = static_cast<int>(X), y = static_cast<int>(Y);
  const float fx = static_cast<float>(X - x), fy = static_cast<float>(Y - y);
  const T *a = im.row(y) + x, *b = a + im.w;
  return (static_cast<float>(a[0]) * (1 - fx) + static_cast<float>(a[1]) * fx) * (1 - fy) +
         (static_cast<float>(b[0]) * (1 - fx) + static_cast<float>(b[1]) * fx) * fy;
}

Point place(const Pose& q, double u, double v) {
  return {q[0] + q[2] * (u - q[4] * v), q[1] + q[2] * (v + q[3] * u)};
}

struct Grid { int n; float v[kMaxSlots][kProbes]; };       // one number per slot (0 = rightmost) and probe

template <class T>
void sample_slot(const Image<T>& im, const Pose& q, int n, int i, float* out, double dx = 0, double dy = 0) {
  const double off = slot_offset(i, n, q[6], q[7]);
  for (int j = 0; j < kProbes; j++) {
    float s = 0;
    for (int k = 0; k < kPts; k++) {
      const Probe& p = kProbe.p[j][k];
      const Point at = place(q, p.u0 + q[5] * p.u1 - off, p.v);
      s += sample(im, at.x + dx, at.y + dy);
    }
    out[j] = s / kPts;
  }
}

Grid sample_grid(const PlaneF& L, const Pose& q, int n, double dx = 0, double dy = 0) {
  Grid g;
  g.n = n;
  for (int i = 0; i < n; i++) sample_slot(L, q, n, i, g.v[i], dx, dy);
  return g;
}

float small_median(float* v, int n) {
  std::sort(v, v + n);
  return n % 2 ? v[n / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

// Brightness -> 0..1 litness, relative to the lit and unlit level of this cell and slot.
Grid normalise(const Grid& S) {
  Grid N;
  N.n = S.n;
  float off[kMaxSlots], top[kMaxSlots], t[kMaxSlots];
  for (int i = 0; i < S.n; i++) {
    float lo[3] = {1e30f, 1e30f, 1e30f};                   // third-lowest of all eleven probes
    for (int j = 0; j < kProbes; j++) {
      const float v = S.v[i][j];
      if (v < lo[0]) { lo[2] = lo[1]; lo[1] = lo[0]; lo[0] = v; }
      else if (v < lo[1]) { lo[2] = lo[1]; lo[1] = v; }
      else if (v < lo[2]) lo[2] = v;
    }
    off[i] = std::min(lo[2], (S.v[i][7] + S.v[i][8]) / 2);
    float a = -1e30f, b = -1e30f;                          // two brightest segments
    for (int j = 0; j < 7; j++) {
      const float v = S.v[i][j];
      if (v > a) { b = a; a = v; } else if (v > b) b = v;
    }
    top[i] = (a + b) / 2;
  }
  std::copy(off, off + S.n, t);
  const float off_cell = small_median(t, S.n);
  std::copy(top, top + S.n, t);
  const float range = small_median(t, S.n) - off_cell;
  for (int i = 0; i < S.n; i++) {
    const float o = std::max(off[i], off_cell * .8f);
    const float on = std::max(top[i], o + .55f * std::max(range, 1.f));
    const float inv = 1 / std::max(on - o, 6.f);
    for (int j = 0; j < kProbes; j++) N.v[i][j] = std::max(-.2f, std::min(1.2f, (S.v[i][j] - o) * inv));
  }
  return N;
}

float clip01(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

// ---------- digit patterns ----------
constexpr int kPats = 13;
constexpr int kPatDigit[kPats] = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 6, 7, 9};   // last three: tail-less variants
constexpr float kVariantCost = .15f;
constexpr float P = 1, o = -1;
constexpr float kPat[kPats][7] = {            // segments a b c d e f g
    {P, P, P, P, P, P, o}, {o, P, P, o, o, o, o}, {P, P, o, P, P, o, P}, {P, P, P, P, o, o, P},
    {o, P, P, o, o, P, P}, {P, o, P, P, o, P, P}, {P, o, P, P, P, P, P}, {P, P, P, o, o, o, o},
    {P, P, P, P, P, P, P}, {P, P, P, P, o, P, P}, {o, o, P, P, P, P, P}, {P, P, P, o, o, P, o},
    {P, P, P, o, o, P, P}};

void pattern_scores(const float* N, float* sc) {
  float a[7];
  for (int j = 0; j < 7; j++) a[j] = clip01(N[j]) - .5f;
  for (int p = 0; p < kPats; p++) {
    float s = p >= 10 ? -kVariantCost : 0.f;
    for (int j = 0; j < 7; j++) s += a[j] * kPat[p][j];
    sc[p] = s;
  }
}

float best_score(const float* N, int* pat = nullptr) {
  float sc[kPats];
  pattern_scores(N, sc);
  int b = 0;
  for (int p = 1; p < kPats; p++) if (sc[p] > sc[b]) b = p;
  if (pat) *pat = b;
  return sc[b];
}

float hole_cost(const float* N) { return .8f * (clip01(N[7]) + clip01(N[8])); }

double objective(const Grid& N, float* best = nullptr) {
  float s = 0;
  for (int i = 0; i < N.n; i++) {
    const float b = best_score(N.v[i]);
    if (best) best[i] = b;
    s += b - hole_cost(N.v[i]) - .5f * (clip01(N.v[i][9]) + clip01(N.v[i][10]));
  }
  return static_cast<double>(s) / N.n;
}

float brightest_segment(const float* v) { return *std::max_element(v, v + 7); }

// Slots needed to reach the lit left edge xl.
int slots_needed(double xl, double xr, double H, double pitch, double w, double gap) {
  int n = 1;
  for (int k = 1; k < 9; k++)
    if (xr - H * (k * pitch + gap * (k / 2)) + .4 * (pitch - w) * H > xl) n++;
  return n;
}

// ---------- geometry shared by the whole board ----------
using Shape = std::array<double, 4>;          // slant, width, pitch, colon gap
constexpr int kSlants = 25;                   // -.12 .. .36 step .02

struct CellTable { double slope; Edge e[kSlants]; };

Edge edge_at(const CellTable& t, double slant) {
  double f = (slant + .12) / .02;
  f = f > 0 ? std::min<double>(f, kSlants - 1) : 0;
  const int i = std::min(kSlants - 2, static_cast<int>(f));
  const double a = f - i;
  const Edge &p = t.e[i], &q = t.e[i + 1];
  return {p.xr + a * (q.xr - p.xr), p.yc + a * (q.yc - p.yc), p.H + a * (q.H - p.H), p.xl + a * (q.xl - p.xl)};
}

double shape_score(const PlaneF& L, const std::vector<CellTable>& cells, size_t count, const Shape& c) {
  std::array<double, 14> s{};
  count = std::min(count, s.size());
  for (size_t i = 0; i < count; i++) {
    const Edge e = edge_at(cells[i], c[0]);
    const int n = slots_needed(e.xl, e.xr, e.H, c[2], c[1], c[3]);
    s[i] = objective(normalise(sample_grid(L, {e.xr, e.yc, e.H, cells[i].slope, c[0], c[1], c[2], c[3]}, n)));
  }
  std::sort(s.begin(), s.begin() + static_cast<std::ptrdiff_t>(count));
  const size_t skip = count / 5;              // the worst fifth may be junk
  double t = 0;
  for (size_t i = skip; i < count; i++) t += s[i];
  return t / static_cast<double>(count - skip) - .8 * c[3];     // most boards have evenly spaced digits
}

template <class T>
void keep_best(std::vector<std::pair<double, T>>& v, size_t n) {
  std::stable_sort(v.begin(), v.end(), [](const auto& a, const auto& b) { return a.first > b.first; });
  if (v.size() > n) v.resize(n);
}

Shape fit_shape(const PlaneF& L, const std::vector<const Group*>& gs, const Tilt& tilt, Rng& rng) {
  std::vector<CellTable> cells;
  for (const Group* g : gs) {
    CellTable t;
    t.slope = tilt(g->mean_x, g->mean_y);
    Outline o(*g, t.slope);
    for (int i = 0; i < kSlants; i++) t.e[i] = o.at(-.12 + .02 * i);
    cells.push_back(t);
  }
  std::vector<std::pair<double, Shape>> best;
  for (int i = 0; i < 700; i++) {
    Shape c = {rng.uniform(-.08, .32), rng.uniform(.42, .72), rng.uniform(.66, 1.12), rng.uniform(0, .35)};
    if (rng.uniform() <= .5) c[3] = 0;
    if (c[2] - c[1] > .1) best.emplace_back(shape_score(L, cells, 7, c), c);
  }
  keep_best(best, 8);
  for (const double r : {.05, .03, .015, .008}) {
    std::vector<std::pair<double, Shape>> cand;
    for (const auto& b : best) {
      cand.emplace_back(shape_score(L, cells, cells.size(), b.second), b.second);
      for (int k = 0; k < 9; k++) {
        Shape c = b.second;
        for (size_t j = 0; j < 4; j++)
          if (j < 3 || b.second[3] > 0) c[j] += r * rng.normal();
        c[3] = std::max(c[3], 0.);
        cand.emplace_back(shape_score(L, cells, cells.size(), c), c);
      }
    }
    best.swap(cand);
    keep_best(best, 6);
  }
  return best[0].second;
}

// ---------- one cell ----------
double pose_score(const PlaneF& L, const Pose& q, const Pose& q0, const Pose& sd, int n) {
  const Grid N = normalise(sample_grid(L, q, n));
  float best[kMaxSlots];
  double s = objective(N, best);
  int lit = 0, last = -1, good = 0;
  for (int i = 0; i < n; i++)
    if (brightest_segment(N.v[i]) > .5f) { lit++; last = i; good += best[i] > 2.1f; }
  const int holes = (last < 0 ? n : last + 1) - lit;       // blanks are only allowed on the left
  double pull = 0;
  for (size_t j = 0; j < 7; j++) { const double d = (q[j] - q0[j]) / (sd[j] * 3); pull += d * d; }
  return s + .6 * good / n + .25 * good - holes - .02 * pull;
}

struct Fit { double score; Pose q; int n; };

Fit search(const PlaneF& L, const Pose& q0, int n, const Pose& sd, Rng& rng, std::initializer_list<double> radii) {
  std::vector<std::pair<double, Pose>> cur{{pose_score(L, q0, q0, sd, n), q0}};
  for (const double r : radii) {
    const size_t parents = cur.size();
    for (size_t i = 0; i < parents; i++)
      for (size_t k = 0; k < 60 / parents; k++) {
        Pose q = cur[i].second;
        for (size_t j = 0; j < 8; j++) q[j] += r * rng.normal() * sd[j];
        cur.emplace_back(pose_score(L, q, q0, sd, n), q);
      }
    keep_best(cur, 4);
  }
  return {cur[0].first, cur[0].second, n};
}

struct Context {
  const PlaneF& L;
  const Mask& mask;
  const std::vector<Group>& gs;
  const Tilt& tilt;
  Shape shape;
  double Hb;                                  // digit height of a typical cell
};

Fit fit_pose(const Context& c, const Group& g, Rng& rng, const double* hard_slope) {
  const Shape& shape = c.shape;
  const double s0 = c.tilt(g.mean_x, g.mean_y), Hb = c.Hb;
  const Edge e = Outline(g, s0).at(shape[0]);
  const double xl = e.xl, H = e.H;
  const int n = slots_needed(xl, e.xr, H, shape[2], shape[1], shape[3]);
  const Pose base = {e.xr, e.yc, H, s0, shape[0], shape[1], shape[2], shape[3]};
  Pose sd = {.05 * H, .04 * H, .04 * H, .02, .02, .02, .015, 0};

  struct Job { Pose q; int n; };              // n = 0: work it out from the start pose
  std::vector<Job> jobs{{base, 0}};           // the outline may include frame lines or miss a dim last digit
  if (.7 < H / Hb && H / Hb < 1.5 && std::abs(H / Hb - 1) > .06)
    for (const double dy : {0., .5, -.5}) {
      Pose q = base;
      q[2] = Hb;
      q[1] += dy * (H - Hb);
      jobs.push_back({q, 0});
    }
  for (size_t i = 0, k = std::min<size_t>(2, jobs.size()); i < k; i++) {
    Pose q = jobs[i].q;
    q[0] -= .14 * q[2];
    jobs.push_back({q, 0});
  }
  std::vector<Job> eight;
  if (n >= 5) {                               // clock and date windows often have real colon gaps
    sd[7] = .03;
    const double W = (e.xr - xl) / H, w = shape[1], p = shape[2];
    const Pose two[2] = {jobs[0].q, jobs[1].q};
    for (const Pose& from : two) {
      for (const double gap : {(W - 5 * p - w) / 2, (W - 5 * p - .14) / 2, .1, .2, .3})
        if (.02 < gap && gap < .6) { Pose q = from; q[7] = gap; jobs.push_back({q, 0}); }
      for (const double gap : {(W - 7 * p - w) / 2, (W - 7 * p - .14) / 2})            // DD MM YYYY
        if (.02 < gap && gap < .6) { Pose q = from; q[7] = gap; eight.push_back({q, 8}); }
    }
  }
  if (hard_slope)                             // second try for a cell that fits worse than the rest of the board
    for (const double dx : {-.18, -.06, .06})
      for (const double dy : {-.18, -.09, 0., .09, .18}) {
        Pose q = base;
        q[2] = Hb;
        q[3] = *hard_slope;
        q[0] += dx * Hb;
        q[1] += dy * Hb;
        jobs.push_back({q, 0});
      }
  for (const int k : {n - 1, n - 2}) if (k >= 3) jobs.push_back({base, k});            // the left edge may be junk
  jobs.insert(jobs.end(), eight.begin(), eight.end());

  Fit best{-9, base, n};
  for (const Job& j : jobs) {
    int nn = j.n ? j.n
             : n >= 5 && j.q[7] != shape[3] ? 6
                                            : slots_needed(xl, j.q[0], j.q[2], shape[2], shape[1], j.q[7]);
    Fit f = search(c.L, j.q, nn, sd, rng, {.9, .45, .25});
    const int most = slots_needed(xl, f.q[0], f.q[2], f.q[6], f.q[5], f.q[7]);
    if (nn > most && nn < 6) {                // never read a slot with no lit pixels in the mask
      nn = most;
      f = search(c.L, f.q, nn, sd, rng, {.4, .2});
    }
    if (nn >= 5 && nn != 6 && nn != 8) f.score -= .3;
    if (f.score > best.score) best = f;
  }
  return search(c.L, best.q, best.n, sd, rng, {.5, .3, .2, .1});
}

double mean_of_brightest(const Grid& S, int n) {           // median over slots of the brightest segment
  std::vector<double> v;
  for (int i = 0; i < n; i++) v.push_back(brightest_segment(S.v[i]));
  return median(v);
}
double hole_level(const Grid& S, int n) {
  std::vector<double> v;
  for (int i = 0; i < n; i++) { v.push_back(S.v[i][7]); v.push_back(S.v[i][8]); }
  return median(v);
}

bool belongs_to_other(const Context& c, const Group& self, const Pose& q, int n) {
  const double off = slot_offset(n, n + 1, q[6], q[7]);
  double x = 0, y = 0;
  for (int j = 0; j < 7; j++)
    for (int k = 0; k < kPts; k++) {
      const Probe& p = kProbe.p[j][k];
      const Point at = place(q, p.u0 + q[5] * p.u1 - off, p.v);
      x += at.x / (7 * kPts);
      y += at.y / (7 * kPts);
    }
  for (const Group& g : c.gs)
    if (&g != &self && g.box.x0 - .4 * q[2] < x && x < g.box.x1 + .4 * q[2] && g.box.y0 < y && y < g.box.y1) return true;
  return false;
}

// Adds digits left of the fitted ones that the outline missed. Returns a confidence factor.
double extend_left(const Context& c, const Group& g, const Pose& q, int& n) {
  int m = n;
  while (4 <= m && m < 6) {                   // keep going while something is lit
    if (belongs_to_other(c, g, q, m)) break;
    float lit[kProbes];
    sample_slot(c.mask, q, m + 1, m, lit);
    if (brightest_segment(lit) < .5f) break;
    const Grid S = sample_grid(c.L, q, m + 1);
    const double off = hole_level(S, m), range = mean_of_brightest(S, m) - off;
    if (brightest_segment(S.v[m]) - off < .6 * range || (S.v[m][7] + S.v[m][8]) / 2 - off > .4 * range) break;
    m++;
  }
  if (m == 6) n = m;                          // five digits mean nothing
  if (n >= 4) return 1;
  // a digit-like thing left of the first slot is a dropped leading digit (e.g. a 1 with stray lit segments)
  const Grid S = sample_grid(c.L, q, n + 1);
  const double off = hole_level(S, n), range = std::max(mean_of_brightest(S, n) - off, 6.);
  float lit[kProbes];
  sample_slot(c.mask, q, n + 1, n, lit);
  if ((std::min(S.v[n][1], S.v[n][2]) - off) / range > .4 && std::min(lit[1], lit[2]) > .3f) {
    n++;
    return .85;
  }
  return 1;
}

double clip(double v, double lo, double hi) { return v < lo ? lo : v > hi ? hi : v; }

Reading read_group(const Context& c, const Group& g, Rng& rng, const double* hard_slope = nullptr) {
  Fit f = fit_pose(c, g, rng, hard_slope);
  int n = f.n;
  const Pose& q = f.q;
  const double trust = extend_left(c, g, q, n);

  // digits are not perfectly evenly mounted: nudge each slot on its own
  constexpr int kNudges = 21;
  static constexpr double kDx[7] = {-.105, -.07, -.035, 0, .035, .07, .105}, kDy[3] = {-.04, 0, .04};
  double nx[kNudges], ny[kNudges];
  nx[0] = ny[0] = 0;
  int count = 1;
  for (const double dx : kDx)
    for (const double dy : kDy)
      if (dx != 0 || dy != 0) { nx[count] = dx; ny[count] = dy; count++; }
  std::vector<Grid> N;
  float sj[kNudges][kMaxSlots];
  int dj[kNudges][kMaxSlots];
  for (int k = 0; k < kNudges; k++) {
    N.push_back(normalise(sample_grid(c.L, q, n, nx[k] * q[2], ny[k] * q[2])));
    for (int i = 0; i < n; i++) {
      const float* v = N.back().v[i];
      int pat;
      const float s = best_score(v, &pat);
      sj[k][i] = s - hole_cost(v) - static_cast<float>(std::abs(nx[k]) + std::abs(ny[k]));
      dj[k][i] = kPatDigit[pat];
    }
  }

  Reading r;
  int leftmost = -1;
  for (int i = n - 1; i >= 0; i--) {
    int b = 0;
    for (int k = 1; k < kNudges; k++) if (sj[k][i] > sj[b][i]) b = k;
    const float* v = N[static_cast<size_t>(b)].v[i];
    if (brightest_segment(v) < .5f) {
      if (leftmost >= 0) r.digits.push_back({-1, .9});
      continue;
    }
    if (leftmost < 0) leftmost = i;
    float sc[kPats];
    pattern_scores(v, sc);
    int pat = 0;
    for (int p = 1; p < kPats; p++) if (sc[p] > sc[pat]) pat = p;
    const int d = kPatDigit[pat];
    float second = -1e30f;
    for (int p = 0; p < kPats; p++) if (kPatDigit[p] != d) second = std::max(second, sc[p]);
    double worst = 1;                         // the segment that agrees least with the chosen digit
    for (int j = 0; j < 7; j++) worst = std::min(worst, static_cast<double>((clip01(v[j]) - .5f) * kPat[pat][j]));
    int near = 0, same = 0;                   // does a near-equal fit read differently?
    for (int k = 0; k < kNudges; k++)
      if (sj[k][i] > sj[b][i] - .6f) { near++; same += dj[k][i] == dj[b][i]; }
    const double margin = 7 * static_cast<double>(sc[pat] - second);
    double conf = 1 / (1 + exp_portable(-(margin - 1.2)));
    conf *= clip(1 - 2.5 * (-worst - .2), .1, 1);
    conf *= clip(1.25 - static_cast<double>(std::max(v[7], v[8])), .2, 1);
    conf *= clip(2.0 * same / near - 1, .1, 1);
    r.digits.push_back({d, conf * trust});
  }
  r.q = q;
  r.fit = f.score;
  r.x = q[0]; r.y = q[1]; r.H = q[2];
  const double left = -slot_offset(std::max(leftmost, 0), n, q[6], q[7]) - q[5];
  r.box = {1e30, 1e30, -1e30, -1e30};
  for (const double u : {left, 0.})
    for (const double v : {-.5, .5}) {
      const Point p = place(q, u, v);
      r.box.x0 = std::min(r.box.x0, p.x); r.box.x1 = std::max(r.box.x1, p.x);
      r.box.y0 = std::min(r.box.y0, p.y); r.box.y1 = std::max(r.box.y1, p.y);
    }
  return r;
}

}  // namespace

Groups find_groups(Mask& m) {
  Groups out;
  Mask t = m;
  close(t, 3, 5);
  const double H = digit_height(components(t).comps);
  if (H <= 0) return out;
  {                                           // window-frame lines: long and thin
    const Components c = components(m);
    for (const Run& r : c.runs) {
      const Comp& s = c.comps[static_cast<size_t>(r.label)];
      if ((s.h < .16 * H && s.w > .62 * H) || (s.w < .16 * H && s.h > 1.3 * H))
        std::fill(m.row(r.y) + r.x0, m.row(r.y) + r.x1, static_cast<uint8_t>(0));
    }
  }
  t = m;
  close(t, odd_at_least_3(.09 * H), odd_at_least_3(.17 * H));
  const Components cc = components(t);
  t = Mask();
  const std::vector<Comp>& cs = cc.comps;

  std::vector<int> idx, frag;
  std::vector<Point> dots;
  for (size_t i = 0; i < cs.size(); i++) {
    const Comp& s = cs[i];
    const double w = s.w, h = s.h, area = static_cast<double>(s.area);
    if (.6 * H < h && h < 2.6 * H && area > .03 * H * H && w < 11 * H) idx.push_back(static_cast<int>(i));
    else if (.2 * H < h && h <= .62 * H && w < .8 * H && area > .01 * H * H) frag.push_back(static_cast<int>(i));
    if (.05 * H < h && h < .35 * H && .05 * H < w && w < .35 * H) dots.push_back({s.x + w / 2, s.y + h / 2});
  }
  // join neighbours that sit side by side; sorted by x so that only nearby pairs are compared
  std::stable_sort(idx.begin(), idx.end(), [&](int a, int b) { return cs[static_cast<size_t>(a)].x < cs[static_cast<size_t>(b)].x; });
  std::vector<size_t> par(idx.size());
  std::iota(par.begin(), par.end(), size_t{0});
  auto find = [&](size_t a) { while (par[a] != a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (size_t i = 0; i < idx.size(); i++) {
    const Comp& a = cs[static_cast<size_t>(idx[i])];
    for (size_t j = i + 1; j < idx.size(); j++) {
      const Comp& b = cs[static_cast<size_t>(idx[j])];
      const double gap = b.x - (a.x + a.w);
      if (gap >= .95 * 2.6 * H) break;
      const double h = std::max(a.h, b.h);
      if (std::min(a.h, b.h) > .62 * h && gap < .95 * h && std::abs((a.y + a.h / 2.) - (b.y + b.h / 2.)) < .4 * h)
        par[find(i)] = find(j);
    }
  }
  std::vector<std::vector<int>> sets;
  {
    std::vector<int> set_of(idx.size(), -1);
    for (size_t i = 0; i < idx.size(); i++) {
      int& s = set_of[find(i)];
      if (s < 0) { s = static_cast<int>(sets.size()); sets.emplace_back(); }
      sets[static_cast<size_t>(s)].push_back(idx[i]);
    }
  }
  auto bounds = [&](const std::vector<int>& ids) {
    Box b{1e30, 1e30, -1e30, -1e30};
    for (const int i : ids) {
      const Comp& s = cs[static_cast<size_t>(i)];
      b.x0 = std::min<double>(b.x0, s.x); b.x1 = std::max<double>(b.x1, s.x + s.w);
      b.y0 = std::min<double>(b.y0, s.y); b.y1 = std::max<double>(b.y1, s.y + s.h);
    }
    return b;
  };
  auto wide = [&](const Box& b) { return b.x1 - b.x0 > .9 * H; };
  int n_wide = 0;                             // absorbing fragments only widens groups, so too many now is too many later
  for (const auto& s : sets) n_wide += wide(bounds(s));
  if (n_wide > kMaxGroups) return out;

  std::vector<Box> boxes;
  for (auto& ids : sets) {                    // absorb halves of digits with a dead segment
    const std::vector<int> base = ids;
    const Box b = bounds(base);
    size_t kept = 0;
    for (const int i : frag) {
      const Comp& a = cs[static_cast<size_t>(i)];
      bool take = false;
      if (a.x < b.x1 + .5 * H && a.x + a.w > b.x0 - .5 * H && a.w > .1 * H) {
        const Comp* q = nullptr;
        double d = 1e30;
        for (const int j : base) {
          const Comp& s = cs[static_cast<size_t>(j)];
          const double e = std::abs(s.x + s.w / 2. - a.x - a.w / 2.);
          if (e < d) { d = e; q = &s; }
        }
        take = a.y > q->y - .15 * H && a.y + a.h < q->y + q->h + .15 * H;
      }
      if (take) ids.push_back(i);
      else frag[kept++] = i;
    }
    frag.resize(kept);
    boxes.push_back(bounds(ids));
  }

  std::vector<int> group_of(cs.size(), -1);
  for (size_t k = 0; k < sets.size(); k++) {
    if (!wide(boxes[k])) continue;
    for (const int i : sets[k]) group_of[static_cast<size_t>(i)] = static_cast<int>(out.groups.size());
    out.groups.emplace_back();
    out.groups.back().box = boxes[k];
  }
  const int n = static_cast<int>(out.groups.size());
  if (n < kMinGroups || n > kMaxGroups) return out;
  for (const Run& r : cc.runs) {
    const int k = group_of[static_cast<size_t>(r.label)];
    if (k < 0) continue;
    Group& g = out.groups[static_cast<size_t>(k)];
    const uint8_t* p = m.row(r.y);
    for (int x = r.x0; x < r.x1; x++)
      if (p[x]) { g.x.push_back(static_cast<float>(x)); g.y.push_back(static_cast<float>(r.y)); }
  }
  for (Group& g : out.groups) {
    if (g.x.empty()) return out;              // cannot happen: closing never creates a component on its own
    double sx = 0, sy = 0;
    for (size_t i = 0; i < g.x.size(); i++) { sx += g.x[i]; sy += g.y[i]; }
    g.mean_x = sx / static_cast<double>(g.x.size());
    g.mean_y = sy / static_cast<double>(g.x.size());
    g.x_max = *std::max_element(g.x.begin(), g.x.end());
  }

  // blank cell with a lit colon: two dots stacked, not inside a group
  std::stable_sort(dots.begin(), dots.end(), [](const Point& a, const Point& b) { return a.y < b.y; });
  for (size_t i = 0; i < dots.size(); i++)
    for (size_t j = i + 1; j < dots.size(); j++) {
      const double dy = dots[j].y - dots[i].y;
      if (dy >= .95 * H) break;
      if (dy <= .35 * H || std::abs(dots[i].x - dots[j].x) >= .45 * H) continue;
      const Point c = {(dots[i].x + dots[j].x) / 2, (dots[i].y + dots[j].y) / 2};
      if (std::any_of(boxes.begin(), boxes.end(), [&](const Box& b) {
            return b.x0 - .3 * H < c.x && c.x < b.x1 + .3 * H && b.y0 - .2 * H < c.y && c.y < b.y1 + .2 * H;
          })) continue;
      out.blanks.push_back(c);
      if (out.blanks.size() > kMaxBlanks) return out;
    }
  out.H = H;
  out.ok = true;
  return out;
}

Tilt tilt_field(const std::vector<Group>& gs, double H) {
  std::vector<const Group*> W;
  for (const Group& g : gs) if (g.box.x1 - g.box.x0 > 1.6 * H) W.push_back(&g);
  if (W.empty()) for (const Group& g : gs) W.push_back(&g);
  std::vector<double> s;
  for (const Group* g : W) s.push_back(group_slope(*g));
  Tilt t;
  t.c0 = median(s);
  double mx = 0, my = 0, ms = 0;
  int n = 0;
  auto keep = [&](size_t i) { return std::abs(s[i] - t.c0) < .09; };
  for (size_t i = 0; i < W.size(); i++)
    if (keep(i)) { mx += W[i]->mean_x / 1e3; my += W[i]->mean_y / 1e3; ms += s[i]; n++; }
  if (n < 5) return t;
  mx /= n; my /= n; ms /= n;                  // ridge fit; the intercept separates because x and y are centred
  double xx = .05, yy = .05, xy = 0, xs = 0, ys = 0;
  for (size_t i = 0; i < W.size(); i++)
    if (keep(i)) {
      const double x = W[i]->mean_x / 1e3 - mx, y = W[i]->mean_y / 1e3 - my;
      xx += x * x; yy += y * y; xy += x * y; xs += x * s[i]; ys += y * s[i];
    }
  const double det = xx * yy - xy * xy;
  const double a = (xs * yy - ys * xy) / det, b = (ys * xx - xs * xy) / det;
  t.cx = a / 1e3; t.cy = b / 1e3;
  t.c0 = ms - a * mx - b * my;
  return t;
}

std::vector<Reading> read_groups(const PlaneF& L, const Mask& mask, const std::vector<Group>& gs,
                                 const Tilt& tilt, double H, Rng& rng) {
  std::vector<const Group*> core;             // the most digit-like groups set the shared geometry
  for (const Group& g : gs) core.push_back(&g);
  auto oddness = [&](const Group* g) { return std::abs((g->box.y1 - g->box.y0) / H - 1.1); };
  std::stable_sort(core.begin(), core.end(), [&](const Group* a, const Group* b) { return oddness(a) < oddness(b); });
  if (core.size() > 14) core.resize(14);
  const Shape shape = fit_shape(L, core, tilt, rng);
  std::vector<double> hs;
  for (const Group* g : core) hs.push_back(Outline(*g, tilt(g->mean_x, g->mean_y)).H);
  const Context c{L, mask, gs, tilt, shape, median(hs)};

  std::vector<Reading> R;
  std::vector<double> fits, slopes;
  for (const Group& g : gs) {
    R.push_back(read_group(c, g, rng));
    fits.push_back(R.back().fit);
    slopes.push_back(R.back().q[3] - tilt(R.back().x, R.back().y));
  }
  const double typical = median(fits), slope = median(slopes);
  for (size_t i = 0; i < gs.size(); i++)
    if (R[i].fit < typical - .5 && .75 * c.Hb < R[i].H && R[i].H < 1.35 * c.Hb) {
      const double s = tilt(gs[i].mean_x, gs[i].mean_y) + slope;
      Reading r = read_group(c, gs[i], rng, &s);
      if (r.fit > R[i].fit) R[i] = std::move(r);
    }
  return R;
}

bool usable(const Reading& r) { return r.fit > .9 && !r.digits.empty(); }

std::vector<Reading> vote(const std::vector<std::vector<Reading>>& runs) {
  std::vector<Reading> out;
  for (size_t g = 0; g < runs[0].size(); g++) {
    struct Choice { const Reading* best; std::vector<Digit> sum; double weight; };
    std::vector<Choice> choices;
    for (const auto& run : runs) {
      const Reading& r = run[g];
      if (!usable(r)) continue;
      double conf = 1;
      for (const Digit& d : r.digits) conf = std::min(conf, d.conf);
      auto same = [&](const Choice& c) {
        return std::equal(c.sum.begin(), c.sum.end(), r.digits.begin(), r.digits.end(),
                          [](const Digit& a, const Digit& b) { return a.d == b.d; });
      };
      const auto c = std::find_if(choices.begin(), choices.end(), same);
      if (c == choices.end()) { choices.push_back({&r, r.digits, conf}); continue; }
      for (size_t i = 0; i < r.digits.size(); i++) c->sum[i].conf += r.digits[i].conf;
      c->weight += conf;
      if (r.fit > c->best->fit) c->best = &r;
    }
    if (choices.empty()) continue;
    const Choice& c = *std::max_element(choices.begin(), choices.end(), [](const Choice& a, const Choice& b) { return a.weight < b.weight; });
    Reading r = *c.best;
    for (size_t i = 0; i < r.digits.size(); i++) r.digits[i].conf = c.sum[i].conf / static_cast<double>(runs.size());
    out.push_back(std::move(r));
  }
  return out;
}

}  // namespace detail
}  // namespace saff
