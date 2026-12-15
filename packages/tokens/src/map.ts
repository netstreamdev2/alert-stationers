/**
 * The store map in our colours, the same in the admin, the website and the app: beige land, sky
 * water, white streets, navy highways, quiet labels, and pink only for what matters (the route and
 * the store pins). Applied over Mapbox's "light" style by layer, so it needs no hosted custom style.
 */
import type { Palette } from "./index";

/** The base style the overrides are written for. */
export const MAP_STYLE = "mapbox://styles/mapbox/light-v11";

/** KwaZulu-Natal: where the stores are. [west, south, east, north] */
export const KZN_BOUNDS: [number, number, number, number] = [28.8, -31.2, 33.0, -26.8];
/** Durban city centre, where the map opens. */
export const DURBAN = { lat: -29.8587, lng: 31.0218 } as const;

export interface MapLayer {
  id: string;
  type: string;
}

export type PaintOverride = { paint?: Record<string, unknown>; hidden?: boolean };

/** What to change on one layer of the base style, or nothing. */
export function mapPaint(layer: MapLayer, c: Palette): PaintOverride | null {
  const { id, type } = layer;
  if (type === "background") return { paint: { "background-color": c.tintSand } };
  if (type === "fill") {
    if (/water/.test(id)) return { paint: { "fill-color": c.tintSky } };
    if (/building/.test(id)) return { paint: { "fill-color": c.line, "fill-opacity": 0.7 } };
    if (/park|landcover|landuse|national/.test(id)) return { paint: { "fill-color": c.tintSage, "fill-opacity": 0.8 } };
    if (/land/.test(id)) return { paint: { "fill-color": c.tintSand } };
    return null;
  }
  if (type === "line") {
    if (/waterway/.test(id)) return { paint: { "line-color": c.tintSky } };
    if (/admin|boundary/.test(id)) return { paint: { "line-color": c.lineStrong } };
    if (/road|bridge|tunnel/.test(id)) {
      if (/case/.test(id)) return { paint: { "line-color": c.line } };
      if (/motorway|trunk/.test(id)) return { paint: { "line-color": c.navy, "line-opacity": 0.5 } };
      return { paint: { "line-color": c.surface } };
    }
    return null;
  }
  if (type === "symbol") {
    // Shops and businesses would compete with our pins.
    if (/poi|transit|airport/.test(id)) return { hidden: true };
    const major = /settlement-major|settlement-label|state|country/.test(id);
    return { paint: { "text-color": major ? c.ink : c.muted, "text-halo-color": c.tintSand, "text-halo-width": 1.2 } };
  }
  return null;
}
