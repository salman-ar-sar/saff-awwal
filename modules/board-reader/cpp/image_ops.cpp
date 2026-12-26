// Pixel work: resize, blur, morphology, connected components, colour isolation.
#include <algorithm>
#include <cmath>
#include <cstring>
#include <limits>

#include "board_reader_internal.h"

namespace saff {
namespace detail {

double exp_portable(double x) {
  if (!(x > -700)) return 0;
  if (x > 700) x = 700;
  const double ln2 = 0.693147180559945309417;
  const int k = static_cast<int>(std::floor(x / ln2 + .5));
  const double r = x - k * ln2;
  double term = 1, sum = 1;
  for (int i = 1; i < 16; i++) { term *= r / i; sum += term; }
  return std::ldexp(sum, k);
}

double median(std::vector<double> v) {
  if (v.empty()) return 0;
  std::sort(v.begin(), v.end());
  const size_t n = v.size();
  return n % 2 ? v[n / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

uint64_t Rng::next() {
  uint64_t z = (s_ += 0x9E3779B97F4A7C15ull);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
  return z ^ (z >> 31);
}
double Rng::uniform() { return static_cast<double>(next() >> 11) * (1.0 / 9007199254740992.0); }
double Rng::normal() {
  uint32_t sum = 0;
  for (int i = 0; i < 3; i++) {
    const uint64_t r = next();
    sum += static_cast<uint32_t>(r & 0xFFFF) + static_cast<uint32_t>((r >> 16) & 0xFFFF) +
           static_cast<uint32_t>((r >> 32) & 0xFFFF) + static_cast<uint32_t>(r >> 48);
  }
  return (static_cast<double>(sum) + 6.0) / 65536.0 - 6.0;
}

namespace {

uint8_t to_u8(float v) {
  v += .5f;
  return v <= 0 ? 0 : v >= 255 ? 255 : static_cast<uint8_t>(v);
}

const uint8_t* src_row(const uint8_t* rgba, int stride, int y) {
  return rgba + static_cast<size_t>(y) * static_cast<size_t>(stride);
}

struct Span { int a, b; float wa, wb; };  // source pixels a..b, end weights (inner ones weigh 1)

Span area_span(int i, double ratio, int n) {
  const double lo = i * ratio, hi = std::min<double>(n, (i + 1) * ratio);
  Span s;
  s.a = std::min(n - 1, static_cast<int>(lo));
  s.b = std::max(s.a, std::min(n - 1, static_cast<int>(std::ceil(hi)) - 1));
  s.wa = static_cast<float>(s.a == s.b ? hi - lo : s.a + 1 - lo);
  s.wb = static_cast<float>(hi - s.b);
  return s;
}

void resize_area(const uint8_t* rgba, int w, int h, int stride, Rgb& out) {
  const double rx = static_cast<double>(w) / out.w, ry = static_cast<double>(h) / out.h;
  std::vector<Span> xs(static_cast<size_t>(out.w));
  for (int x = 0; x < out.w; x++) xs[static_cast<size_t>(x)] = area_span(x, rx, w);
  const size_t rowlen = static_cast<size_t>(out.w) * 3;
  std::vector<float> line(rowlen), acc(rowlen);
  int have = -1;                                   // source row held in `line`
  for (int y = 0; y < out.h; y++) {
    const Span v = area_span(y, ry, h);
    std::fill(acc.begin(), acc.end(), 0.f);
    for (int sy = v.a; sy <= v.b; sy++) {
      if (sy != have) {
        const uint8_t* s = src_row(rgba, stride, sy);
        float* o = line.data();
        for (const Span& p : xs) {
          const uint8_t* q = s + static_cast<size_t>(p.a) * 4;
          float r = q[0] * p.wa, g = q[1] * p.wa, b = q[2] * p.wa;
          if (p.b > p.a) {
            uint32_t ir = 0, ig = 0, ib = 0;
            for (int k = p.a + 1; k < p.b; k++) { q += 4; ir += q[0]; ig += q[1]; ib += q[2]; }
            q += 4;
            r += static_cast<float>(ir) + q[0] * p.wb;
            g += static_cast<float>(ig) + q[1] * p.wb;
            b += static_cast<float>(ib) + q[2] * p.wb;
          }
          *o++ = r; *o++ = g; *o++ = b;
        }
        have = sy;
      }
      const float wt = sy == v.a ? v.wa : sy == v.b ? v.wb : 1.f;
      for (size_t i = 0; i < rowlen; i++) acc[i] += wt * line[i];
    }
    const float norm = static_cast<float>(1 / (rx * ry));
    uint8_t* o = out.px.data() + static_cast<size_t>(y) * rowlen;
    for (size_t i = 0; i < rowlen; i++) o[i] = to_u8(acc[i] * norm);
  }
}

struct Taps { int i[4]; float w[4]; };

Taps cubic_taps(int i, double ratio, int n) {      // same kernel as OpenCV INTER_CUBIC (a = -0.75)
  const double f = (i + .5) * ratio - .5, fl = std::floor(f), A = -.75;
  const double t = f - fl;
  Taps k;
  double w[4];
  w[0] = ((A * (t + 1) - 5 * A) * (t + 1) + 8 * A) * (t + 1) - 4 * A;
  w[1] = ((A + 2) * t - (A + 3)) * t * t + 1;
  w[2] = ((A + 2) * (1 - t) - (A + 3)) * (1 - t) * (1 - t) + 1;
  w[3] = 1 - w[0] - w[1] - w[2];
  for (int j = 0; j < 4; j++) {
    k.i[j] = std::max(0, std::min(n - 1, static_cast<int>(fl) - 1 + j));
    k.w[j] = static_cast<float>(w[j]);
  }
  return k;
}

void resize_cubic(const uint8_t* rgba, int w, int h, int stride, Rgb& out) {
  const double rx = static_cast<double>(w) / out.w, ry = static_cast<double>(h) / out.h;
  std::vector<Taps> xs(static_cast<size_t>(out.w));
  for (int x = 0; x < out.w; x++) xs[static_cast<size_t>(x)] = cubic_taps(x, rx, w);
  const size_t rowlen = static_cast<size_t>(out.w) * 3;
  std::vector<float> ring[4];
  int held[4] = {-1, -1, -1, -1};
  for (auto& r : ring) r.resize(rowlen);
  for (int y = 0; y < out.h; y++) {
    const Taps v = cubic_taps(y, ry, h);
    const float* rows[4];
    for (int j = 0; j < 4; j++) {
      const int sy = v.i[j], slot = sy % 4;        // four neighbouring rows never share a slot
      std::vector<float>& line = ring[slot];
      if (held[slot] != sy) {
        const uint8_t* s = src_row(rgba, stride, sy);
        float* o = line.data();
        for (const Taps& k : xs)
          for (int c = 0; c < 3; c++) {
            float a = 0;
            for (int m = 0; m < 4; m++) a += k.w[m] * s[static_cast<size_t>(k.i[m]) * 4 + static_cast<size_t>(c)];
            *o++ = a;
          }
        held[slot] = sy;
      }
      rows[j] = line.data();
    }
    uint8_t* o = out.px.data() + static_cast<size_t>(y) * rowlen;
    for (size_t i = 0; i < rowlen; i++)
      o[i] = to_u8(rows[0][i] * v.w[0] + rows[1][i] * v.w[1] + rows[2][i] * v.w[2] + rows[3][i] * v.w[3]);
  }
}

int reflect(int i, int n) {                        // dcb|abcd|cba
  if (n == 1) return 0;
  const int p = 2 * (n - 1);
  i %= p;
  if (i < 0) i += p;
  return i < n ? i : p - i;
}

// Sliding max/min by doubling: after the pass with step s, v[i] covers v[i .. i+2s-1].
// n rows of Lanes values in, n-k+1 valid rows out. Two buffers, because in place it would not vectorise.
template <class T, bool Max, size_t Lanes>
void slide(std::vector<T>& v, std::vector<T>& spare, size_t n, int k) {
  for (int have = 1; have < k;) {
    const int s = std::min(have, k - have);
    n -= static_cast<size_t>(s);
    const T* __restrict a = v.data();
    const T* __restrict b = v.data() + static_cast<size_t>(s) * Lanes;
    T* __restrict o = spare.data();
    for (size_t i = 0; i < n * Lanes; i++) o[i] = Max ? (a[i] > b[i] ? a[i] : b[i]) : (a[i] < b[i] ? a[i] : b[i]);
    v.swap(spare);
    have += s;
  }
}

template <class T, bool Max>
void morph(Image<T>& im, int kw, int kh) {         // pixels outside the image are ignored
  const T neutral = Max ? std::numeric_limits<T>::lowest() : std::numeric_limits<T>::max();
  if (kw > 1) {
    const size_t r = static_cast<size_t>(kw / 2), w = static_cast<size_t>(im.w);
    std::vector<T> b(w + 2 * r), spare(b.size());
    for (int y = 0; y < im.h; y++) {
      T* p = im.row(y);
      std::fill_n(b.data(), r, neutral);
      std::copy_n(p, w, b.data() + r);
      std::fill_n(b.data() + r + w, r, neutral);
      slide<T, Max, 1>(b, spare, b.size(), kw);
      std::copy_n(b.data(), w, p);
    }
  }
  if (kh > 1) {
    constexpr size_t kLanes = 64;
    const size_t r = static_cast<size_t>(kh / 2), h = static_cast<size_t>(im.h);
    std::vector<T> b((h + 2 * r) * kLanes), spare(b.size());
    for (int x = 0; x < im.w; x += static_cast<int>(kLanes)) {
      const size_t n = std::min(kLanes, static_cast<size_t>(im.w - x));
      std::fill(b.begin(), b.end(), neutral);
      for (int y = 0; y < im.h; y++) std::copy_n(im.row(y) + x, n, b.data() + (static_cast<size_t>(y) + r) * kLanes);
      slide<T, Max, kLanes>(b, spare, h + 2 * r, kh);
      for (int y = 0; y < im.h; y++) std::copy_n(b.data() + static_cast<size_t>(y) * kLanes, n, im.row(y) + x);
    }
  }
}

}  // namespace

Rgb resize_rgba(const uint8_t* rgba, int w, int h, int stride, int out_w, int out_h) {
  Rgb out;
  out.w = out_w; out.h = out_h;
  out.px.resize(static_cast<size_t>(out_w) * static_cast<size_t>(out_h) * 3);
  if (out_w == w && out_h == h) {
    uint8_t* o = out.px.data();
    for (int y = 0; y < h; y++) {
      const uint8_t* s = src_row(rgba, stride, y);
      for (int x = 0; x < w; x++, s += 4) { *o++ = s[0]; *o++ = s[1]; *o++ = s[2]; }
    }
  } else if (out_w <= w && out_h <= h) {
    resize_area(rgba, w, h, stride, out);
  } else {
    resize_cubic(rgba, w, h, stride, out);
  }
  return out;
}

void blur3(Rgb& im) {                              // 1-2-1 in both directions
  const size_t n = static_cast<size_t>(im.w) * 3;
  std::vector<uint8_t> prev(n), cur(n);
  std::vector<uint16_t> sum(n + 6);
  auto row = [&](int y) { return im.px.data() + static_cast<size_t>(y) * n; };
  std::copy(row(reflect(-1, im.h)), row(reflect(-1, im.h)) + n, prev.begin());
  for (int y = 0; y < im.h; y++) {
    uint8_t* p = row(y);
    std::copy(p, p + n, cur.begin());
    const uint8_t* next = y + 1 < im.h ? row(y + 1) : prev.data();
    uint16_t* s = sum.data() + 3;
    for (size_t i = 0; i < n; i++) s[i] = static_cast<uint16_t>(prev[i] + 2 * cur[i] + next[i]);
    const size_t in = im.w > 1 ? 3 : 0;
    for (size_t c = 0; c < 3; c++) { sum[c] = s[in + c]; s[n + c] = s[n - 3 - in + c]; }
    for (size_t i = 0; i < n; i++) p[i] = static_cast<uint8_t>((sum[i] + 2 * sum[i + 3] + sum[i + 6] + 8) >> 4);
    prev.swap(cur);
  }
}

template <class T> void dilate(Image<T>& im, int kw, int kh) { morph<T, true>(im, kw, kh); }
template <class T> void erode(Image<T>& im, int kw, int kh) { morph<T, false>(im, kw, kh); }
template void dilate(Mask&, int, int);
template void dilate(Plane16&, int, int);
template void erode(Mask&, int, int);
template void erode(Plane16&, int, int);

PlaneF gaussian(const Plane16& L3, double sigma) {
  const int r = static_cast<int>(sigma * 4 + .5) > 0 ? static_cast<int>(sigma * 4 + .5) : 1;
  std::vector<float> k(static_cast<size_t>(2 * r + 1));
  double total = 0;
  for (int i = -r; i <= r; i++) total += exp_portable(-i * i / (2 * sigma * sigma));
  for (int i = -r; i <= r; i++)
    k[static_cast<size_t>(i + r)] = static_cast<float>(exp_portable(-i * i / (2 * sigma * sigma)) / total);
  PlaneF out(L3.w, L3.h);
  const size_t w = static_cast<size_t>(L3.w);
  std::vector<float> b(w + 2 * static_cast<size_t>(r));
  for (int y = 0; y < L3.h; y++) {
    float* mid = b.data() + r;
    std::fill(b.begin(), b.end(), 0.f);
    for (int j = -r; j <= r; j++) {
      const uint16_t* s = L3.row(reflect(y + j, L3.h));
      const float c = k[static_cast<size_t>(j + r)] / 3;
      for (size_t x = 0; x < w; x++) mid[x] += c * s[x];
    }
    for (int i = 1; i <= r; i++) {
      mid[-i] = mid[reflect(-i, L3.w)];
      mid[L3.w - 1 + i] = mid[reflect(L3.w - 1 + i, L3.w)];
    }
    float* o = out.row(y);
    for (int j = 0; j <= 2 * r; j++) {
      const float c = k[static_cast<size_t>(j)];
      const float* s = b.data() + j;
      for (size_t x = 0; x < w; x++) o[x] += c * s[x];
    }
  }
  return out;
}

Components components(const Mask& m) {
  Components out;
  std::vector<Run>& runs = out.runs;
  std::vector<int> parent;
  auto find = [&](int a) {
    while (parent[static_cast<size_t>(a)] != a) {
      int& p = parent[static_cast<size_t>(a)];
      p = parent[static_cast<size_t>(p)];
      a = p;
    }
    return a;
  };
  size_t prev0 = 0, prev1 = 0;                     // runs of the row above
  for (int y = 0; y < m.h; y++) {
    const uint8_t* p = m.row(y);
    const size_t first = runs.size();
    size_t j = prev0;
    for (int x = 0; x < m.w;) {
      const void* hit = std::memchr(p + x, 1, static_cast<size_t>(m.w - x));
      if (!hit) break;
      const int a = static_cast<int>(static_cast<const uint8_t*>(hit) - p);
      int b = a;
      while (b < m.w && p[b]) b++;
      int label = -1;
      while (j < prev1 && runs[j].x1 < a) j++;     // 8-connected: touching corners count
      for (size_t k = j; k < prev1 && runs[k].x0 <= b; k++) {
        const int other = find(runs[k].label);
        if (label < 0) label = other;
        else if (label != other) {
          const int lo = std::min(label, other), hi = std::max(label, other);
          parent[static_cast<size_t>(hi)] = lo;
          label = lo;
        }
      }
      if (label < 0) { label = static_cast<int>(parent.size()); parent.push_back(label); }
      runs.push_back({y, a, b, label});
      x = b;
    }
    prev0 = first; prev1 = runs.size();
  }
  std::vector<int> id(parent.size(), -1);
  struct Ext { int x0, y0, x1, y1; int64_t area; };
  std::vector<Ext> ext;
  for (Run& r : runs) {
    int& i = id[static_cast<size_t>(find(r.label))];
    if (i < 0) { i = static_cast<int>(ext.size()); ext.push_back({r.x0, r.y, r.x1, r.y + 1, 0}); }
    Ext& e = ext[static_cast<size_t>(i)];
    e.x0 = std::min(e.x0, r.x0); e.x1 = std::max(e.x1, r.x1); e.y1 = r.y + 1; e.area += r.x1 - r.x0;
    r.label = i;
  }
  out.comps.reserve(ext.size());
  for (const Ext& e : ext) out.comps.push_back({e.x0, e.y0, e.x1 - e.x0, e.y1 - e.y0, e.area});
  return out;
}

const char* hue_name(Hue h) {
  switch (h) {
    case Hue::red: return "red";
    case Hue::green: return "green";
    case Hue::warm: return "warm";
    case Hue::white: return "white";
  }
  return "white";
}

Lit prepare(Rgb&& im) {
  Lit l;
  l.rgb = std::move(im);
  blur3(l.rgb);
  l.L3 = Plane16(l.rgb.w, l.rgb.h);
  const size_t n = l.L3.px.size();
  const uint8_t* p = l.rgb.px.data();
  for (size_t i = 0; i < n; i++) l.L3.px[i] = static_cast<uint16_t>(p[3 * i] + p[3 * i + 1] + p[3 * i + 2]);
  l.top3 = l.L3;                                   // white top-hat: only strokes thinner than 19 px remain
  erode(l.top3, 19, 19);
  dilate(l.top3, 19, 19);
  for (size_t i = 0; i < n; i++) l.top3.px[i] = static_cast<uint16_t>(l.L3.px[i] - l.top3.px[i]);
  return l;
}

Mask isolate(const Lit& lit, Hue hue) {
  const int w = lit.L3.w, h = lit.L3.h;
  const size_t n = lit.L3.px.size();
  const uint8_t* p = lit.rgb.px.data();
  Mask gate(w, h);
  uint8_t* g = gate.px.data();
  switch (hue) {                                   // integer forms of e.g. (R - max(G,B)) / (R + 20) > .33
    case Hue::red:
      for (size_t i = 0; i < n; i++) {
        const int R = p[3 * i], G = p[3 * i + 1], B = p[3 * i + 2];
        g[i] = static_cast<uint8_t>((100 * (R - std::max(G, B)) > 33 * (R + 20)) & (R > 60));
      }
      break;
    case Hue::green:
      for (size_t i = 0; i < n; i++) {
        const int R = p[3 * i], G = p[3 * i + 1];
        g[i] = static_cast<uint8_t>((100 * (G - R) > 33 * (G + 20)) & (G > 60));
      }
      break;
    case Hue::warm:
      for (size_t i = 0; i < n; i++) {
        const int R = p[3 * i], G = p[3 * i + 1], B = p[3 * i + 2];
        g[i] = static_cast<uint8_t>((100 * (R - B) > 55 * (R + 20)) & (R >= G) & (R > 70));
      }
      break;
    case Hue::white: {                             // neutral, bright, and dark somewhere near
      const uint16_t* L = lit.L3.px.data();
      for (size_t i = 0; i < n; i++) {
        const int R = p[3 * i], G = p[3 * i + 1], B = p[3 * i + 2];
        g[i] = static_cast<uint8_t>((std::max(R, std::max(G, B)) - std::min(R, std::min(G, B)) < 50) & (L[i] > 390));
      }
      Plane16 near = lit.L3;
      erode(near, 41, 41);
      for (size_t i = 0; i < n; i++) g[i] = static_cast<uint8_t>(g[i] & (near.px[i] < 240));
      near = lit.L3;
      dilate(near, 101, 101);
      for (size_t i = 0; i < n; i++) g[i] = static_cast<uint8_t>(g[i] & (10 * L[i] > 8 * near.px[i]));
      break;
    }
  }
  dilate(gate, 7, 7);                              // halo colour, so white-hot cores are included
  Plane16 T(w, h), peak(w, h);
  for (size_t i = 0; i < n; i++) T.px[i] = static_cast<uint16_t>(lit.top3.px[i] * g[i]);
  std::vector<uint16_t> col(static_cast<size_t>(w) + 2);
  for (int y = 0; y < h; y++) {                    // 3x3 sum, then the local lit level
    const uint16_t *a = T.row(reflect(y - 1, h)), *b = T.row(y), *c = T.row(reflect(y + 1, h));
    for (int x = 0; x < w; x++) col[static_cast<size_t>(x) + 1] = static_cast<uint16_t>(a[x] + b[x] + c[x]);
    col[0] = col[static_cast<size_t>(reflect(-1, w)) + 1];
    col[static_cast<size_t>(w) + 1] = col[static_cast<size_t>(reflect(w, w)) + 1];
    uint16_t* o = peak.row(y);
    for (size_t x = 0; x < static_cast<size_t>(w); x++) o[x] = static_cast<uint16_t>(col[x] + col[x + 1] + col[x + 2]);
  }
  dilate(peak, 41, 41);
  for (size_t i = 0; i < n; i++)                   // T > max(12, .42 * peak), in units of 3x / 27x brightness
    g[i] = T.px[i] > 36 && 900 * T.px[i] > 42 * peak.px[i];
  return gate;
}

}  // namespace detail
}  // namespace saff
