import { Skia } from '@shopify/react-native-skia';

import { ART } from './art.generated';
import { MARK, TIMELINE as T } from './timeline';

const f = (n: number) => n.toFixed(4);
const { bar, place } = MARK;

/** The whole opening in one shader, so a frame costs one rectangle however much is moving. `ms` is the only thing that changes. */
export const SOURCE = `
uniform shader art;   // left half: ink. Right half: when the pen gets there.
uniform float2 size;  // the screen, in points
uniform float2 origin;
uniform float scale;
uniform float density;
uniform float still;
uniform float ms;

float ease(float a, float len) { return smoothstep(0.0, 1.0, (ms - a) / len); }

// How much of this pixel a rounded box covers. All in the mark's units.
float box(float2 p, float2 at, float2 wh, float r) {
  float2 d = abs(p - at - wh * 0.5) - wh * 0.5 + r;
  float away = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
  return clamp(0.5 - away * ${f(MARK.points / 1024)} * density, 0.0, 1.0);
}

half4 main(float2 p) {
  const float3 deep = float3(78.0, 20.0, 35.0) / 255.0;
  const float3 warm = float3(122.0, 35.0, 56.0) / 255.0;
  float dawn = mix(ease(${f(T.spreadAt)}, ${f(T.writeFor)}), ease(${f(T.stillAt)}, ${f(T.stillFor)}), still);
  float3 c = mix(deep, mix(deep, warm, p.y / size.y), dawn);
  float glow = 1.0 - smoothstep(0.0, 1.0, length((p - size * float2(0.5, 0.45)) / float2(size.x * 0.8, size.y * 0.32)));
  c = mix(c, float3(1.0, 0.588, 0.549), glow * 0.2 * dawn);

  // The launch mark.
  float2 m = (p - size * 0.5) / ${f(MARK.points / 1024)} + 512.0;
  float spread = ease(${f(T.spreadAt)}, ${f(T.spreadFor)}) * (1.0 - still);
  float gone = mix(spread, ease(${f(T.stillAt)}, ${f(T.stillFor)}), still);
  if (gone < 1.0) {
    float wide = spread * spread * size.x / ${f(MARK.points / 1024)};
    float a = box(m, float2(${f(bar.x)} - wide, ${f(bar.y)}), float2(${f(bar.width)} + wide * 2.0, ${f(bar.height)}), ${f(bar.radius)});
    for (int i = 0; i < 5; i++) {
      float n = float(i);
      float lit = ease(${f(T.fillAt)} + (4.0 - n) * ${f(T.fillStep)}, ${f(T.fillFor)}) * (1.0 - still);
      float x = ${f(bar.x)} + n * ${f(place.step)};
      a = max(a, box(m, float2(x, ${f(place.front.y)}), float2(${f(place.width)}, ${f(place.front.height)}), ${f(place.radius)}) * mix(${f(place.front.opacity)}, 1.0, lit));
      a = max(a, box(m, float2(x, ${f(place.behind.y)}), float2(${f(place.width)}, ${f(place.behind.height)}), ${f(place.radius)}) * ${f(place.behind.opacity)});
    }
    c = mix(c, float3(1.0, 0.953, 0.918), a * (1.0 - gone));
  }

  // The sentence. Wet ink is peach and dries to cream.
  float2 q = (p - origin) / scale;
  if (q.x > 0.0 && q.y > 0.0 && q.x < ${f(ART.width)} && q.y < ${f(ART.height)}) {
    float2 s = clamp(q * ${f(ART.pixels)}, float2(0.5), float2(${f(ART.width * ART.pixels - 0.5)}, ${f(ART.height * ART.pixels - 0.5)}));
    float ink = art.eval(s).r;
    float age = ms - ${f(T.writeAt)} - art.eval(s + float2(${f(ART.width * ART.pixels)}, 0.0)).r * ${f(T.writeFor - 60)};
    float a = mix(clamp(age / 45.0, 0.0, 1.0), ease(${f(T.stillAt)}, ${f(T.stillFor)}), still);
    float wet = exp(-max(age, 0.0) / 240.0) * (1.0 - still);
    c = mix(c, float3(1.0, 0.965 - 0.102 * wet, 0.945 - 0.165 * wet), ink * a);
  }
  return half4(half3(c), 1.0);
}`;

/** null if this phone cannot build it, and then there is no opening. */
export const makeEffect = () => Skia.RuntimeEffect.Make(SOURCE);
