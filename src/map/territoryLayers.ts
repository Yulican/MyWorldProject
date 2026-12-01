import {
  Skia,
  createPicture,
  drawAsImageFromPicture,
  type SkCanvas,
  type SkImage,
  type SkPathBuilder,
} from '@shopify/react-native-skia';
import { DIRECTION_COUNT, DIRECTION_OFFSETS, hexCenterX, hexCenterY, isWaterBiome, type World } from '../sim';
import { HEX_PX } from './mapGeometry';
import { HolyLook, codeKind, codeLook, codeReligion } from './holyCode';
import { MODES, MapModeId, type MapModeData } from './mapModes';
import { BuilderSet, keptBuilder, sharedFillPaint, sharedStrokePaint } from './paints';
import { MODE_ICON_ALPHA, RELIGION_COLORS, withAlpha } from './palette';
import { cellsInRange, drawModeOverview, plainCopy, renderTileWith, tileCells, type WorldLayers } from './worldPicture';

/**
 * Territory overview resolution in pixels per hex size. Lower than the
 * terrain overview: it is rebuilt with every snapshot, and borders and dots
 * stay readable when zoomed out.
 */
const OVERVIEW_PX_PER_HEX = 12;
const ROAD_COLOR = 'rgba(92,65,40,0.9)';
const ROAD_DIM = `rgba(92,65,40,${0.9 * MODE_ICON_ALPHA})`;
/** Settlement dot radius in hex sizes, by dotSize class. */
const DOT_RADIUS = [0.14, 0.21, 0.28];

const RUIN_COLOR = '#9a9284';
const OUTLINE_COLOR = '#1b1b1b';
const ANCHOR_COLOR = '#1f3b63';
/** Icons in fill modes (Requirement Kartenmodi 3): roads, dots, cities, ruins and anchors at MODE_ICON_ALPHA. */
const RIM_DIM = withAlpha('#1b1b1b', MODE_ICON_ALPHA);
const RUIN_DIM = withAlpha(RUIN_COLOR, MODE_ICON_ALPHA);
const OUTLINE_DIM = withAlpha(OUTLINE_COLOR, MODE_ICON_ALPHA);
const ANCHOR_DIM = withAlpha(ANCHOR_COLOR, MODE_ICON_ALPHA);
/** Flags of seats of government and capitals (world.seats). */
const SEAT_COLOR = '#e3b23c';
const CAPITAL_COLOR = '#b3262e';
/** Borders between peoples at war (dashed) and the frame around a besieged seat. */
const WAR_COLOR = '#e01e1e';
/** A burning hex (Wild Fire): an ember tint and a flame. */
const FIRE_TINT = 'rgba(255,96,16,0.35)';
const FIRE_COLOR = '#ff7a1a';
const FIRE_CORE = '#ffd23f';
/** Shrines and temples (Requirement Religion 18.4): unattended grey, under construction pale. */
const HOLY_GREY = '#a7a299';
const HOLY_WORKS = 'rgba(244,238,224,0.75)';

/**
 * The war as the map draws it (a copy taken with each society snapshot, see
 * worldStore.mapWar): per people pair (a * 256 + b) the wars they fight on
 * opposite sides (allies too), per cell 1 while besieged; and per cell 1
 * while it burns (Wild Fire, Requirement Gacha 7.3), copied with the same snapshot.
 */
export type MapWar = {
  readonly foe: Uint8Array;
  readonly siege: Uint8Array;
  readonly burning: Uint8Array;
  /** Per people id the mother of a vassal (Requirement Mandat 7), 0 none. Optional for callers without vassals. */
  readonly vassal?: Uint8Array;
  /** Per cell the shrine or temple (map/holyCode.ts), 0 none. Optional for callers without them. */
  readonly holy?: Uint8Array;
};

/**
 * Shrines and temples are drawn only in the Political mode (Requirement Religion 18.4), and only from zoom tier 1
 * on (the tier zoom ×2 is drawn at), see renderTerritoryTile's `holyIcons`.
 */
export function holyShown(mode: MapModeData | undefined): boolean {
  return mode === undefined || mode.id === MapModeId.Political;
}

/** Whether a map mode fills hexes: territories then lose their tint and their icons are dimmed (Requirement Kartenmodi 3). */
export function modeDims(mode: MapModeData | undefined): boolean {
  return mode !== undefined && mode.id !== MapModeId.Political && MODES[mode.id]?.fill === true;
}

/** Settlement dots come in three sizes by population. */
function dotSize(people: number): number {
  return people < 10 ? 0 : people < 25 ? 1 : 2;
}

/** Corner pair (unit offsets) of the hex edge facing each direction. */
const EDGE_CORNERS = DIRECTION_OFFSETS.map(([dx, dy]) => {
  const angle = Math.atan2(dy, dx);
  const a = angle - Math.PI / 6;
  const b = angle + Math.PI / 6;
  return [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)] as const;
});

/**
 * Detail tiles of territories are rendered at this share of the terrain
 * tiles' resolution: tints, borders and dots stay crisp enough, and they are
 * rendered again with every snapshot.
 */
export const TERRITORY_TILE_RESOLUTION = 0.5;

/**
 * Who lives where, drawn like the terrain: one image for zoomed-out views
 * (built here, from the current society snapshot), transparent tile images
 * near the screen when zoomed in (renderTerritoryTile, see tileImages.ts).
 */
export type TerritoryOverview = {
  overview: SkImage;
  /** Region of picture space the overview image covers (same as the terrain overview). */
  overviewRect: WorldLayers['overviewRect'];
};

export function buildTerritoryOverview(
  world: World,
  colorOf: (civ: number) => string,
  terrain: WorldLayers,
  war: MapWar,
  mode?: MapModeData,
): TerritoryOverview {
  const rect = terrain.overviewRect;
  const k = OVERVIEW_PX_PER_HEX / HEX_PX;
  const size = { width: Math.ceil(rect.width * k), height: Math.ceil(rect.height * k) };
  const all = cellsInRange(world, 0, world.width, 0, world.height);
  const picture = createPicture((canvas) => {
    canvas.scale(k, k);
    canvas.translate(-rect.x, -rect.y);
    // Zoomed out, the map mode's colors (no numbers) lie under the territories.
    if (mode && mode.id !== MapModeId.Political && mode.bucket.length === world.cellCount) {
      drawModeOverview(canvas, world, all, mode, Skia.XYWHRect(rect.x, rect.y, rect.width, rect.height));
    }
    drawTerritory(canvas, world, all, colorOf, war, modeDims(mode));
  }, size);
  const image = drawAsImageFromPicture(picture, size);
  picture.dispose();
  if (!image) throw new Error('Could not render the territory overview.');
  return { overview: plainCopy(image), overviewRect: rect };
}

/**
 * A fingerprint of everything a territory tile shows (owners and their
 * colors, dot sizes, city icons, ruins, roads, open and war borders, sieges). Equal fingerprints draw
 * the same image, so a new society snapshot only re-renders tiles that actually look different.
 */
export function territoryTileSignature(
  world: World,
  chunk: number,
  chunkCols: number,
  colorOf: (civ: number) => string,
  war: MapWar,
  dimmed = false,
  holyIcons = false,
): number {
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    h = Math.imul(h ^ v, 0x01000193);
  };
  mix(dimmed ? 1 : 0);
  mix(holyIcons ? 1 : 0);
  const holy = holyOf(world, war, holyIcons);
  for (const { cells } of tileCells(world, chunk, chunkCols)) {
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const owner = world.owner[c];
      mix(world.roads[c]);
      mix(owner);
      mix(war.burning[c]);
      if (!owner) {
        mix(world.ruins[c] > 0 ? 1 : 0);
        continue;
      }
      mix(dotSize(world.population[c]));
      mix(world.cityTier[c]);
      mix(openEdges(world, c, owner));
      mix(warEdges(world, c, owner, war));
      mix(war.siege[c]);
      mix(world.harbors[c]);
      mix(world.seats[c]);
      if (holy) mix(holy[c]);
      const color = colorOf(owner);
      for (let k = 1; k < color.length; k++) mix(color.charCodeAt(k));
      const mother = war.vassal ? war.vassal[owner] : 0;
      mix(mother);
      if (mother) {
        const outer = colorOf(mother);
        for (let k = 1; k < outer.length; k++) mix(outer.charCodeAt(k));
      }
    }
  }
  return h >>> 0;
}

/** The shrine and temple bytes to draw, if shown and taken from this world. */
function holyOf(world: World, war: MapWar, shown: boolean): Uint8Array | undefined {
  return shown && war.holy && war.holy.length === world.cellCount ? war.holy : undefined;
}

/** Bit d set when the hex's border towards direction d is dashed: its people opened their borders to the neighbor's. */
function openEdges(world: World, c: number, owner: number): number {
  let mask = 0;
  for (let d = 0; d < DIRECTION_COUNT; d++) {
    const nb = world.neighbors[c * DIRECTION_COUNT + d];
    if (nb < 0) continue;
    const other = world.owner[nb];
    if (other !== 0 && other !== owner && world.openBorders[owner * 256 + other]) mask |= 1 << d;
  }
  return mask;
}

/** Bit d set when the hex's border towards direction d faces a people its owner is at war with (red, dashed). */
function warEdges(world: World, c: number, owner: number, war: MapWar): number {
  let mask = 0;
  for (let d = 0; d < DIRECTION_COUNT; d++) {
    const nb = world.neighbors[c * DIRECTION_COUNT + d];
    if (nb < 0) continue;
    const other = world.owner[nb];
    if (other !== 0 && other !== owner && war.foe[owner * 256 + other] > 0) mask |= 1 << d;
  }
  return mask;
}

/** Dashes along a border edge that is open: start and end as shares of the edge, flat so drawing allocates nothing. */
const DASHES = [0, 0.3, 0.45, 0.55, 0.7, 1];

/** One territory detail tile as a transparent image; null where nobody lives. */
export function renderTerritoryTile(
  world: World,
  chunk: number,
  chunkCols: number,
  pxPerUnit: number,
  colorOf: (civ: number) => string,
  war: MapWar,
  dimmed = false,
  holyIcons = false,
): SkImage | null {
  const settled = tileCells(world, chunk, chunkCols).some(({ cells }) =>
    cells.some((c) => world.owner[c] !== 0 || world.roads[c] !== 0 || world.ruins[c] !== 0 || war.burning[c] !== 0),
  );
  if (!settled) return null;
  const holy = holyOf(world, war, holyIcons);
  return renderTileWith(world, chunk, chunkCols, pxPerUnit, [
    (canvas, cells) => drawTerritory(canvas, world, cells, colorOf, war, dimmed, holy),
  ]);
}

/**
 * A tint and a border per civilization, roads, a dot per tribe sized by
 * population, a city icon per settlement with buildings, and a ruin icon on
 * free hexes with ruins. Borders towards a people at war are red and dashed,
 * besieged seats get a red frame. Each hex draws its half of a road (center
 * to edge), so roads join across tiles and the map wrap.
 */
// Path builders kept from one tile to the next (see BuilderSet); drawTerritory empties all of them.
const tintPaths = new BuilderSet<number>();
const borderPaths = new BuilderSet<number>();
const dotPaths = new BuilderSet<number>();
const rimPath = keptBuilder();
const roadPath = keptBuilder();
const outlinePath = keptBuilder();
const ruinPath = keptBuilder();
const anchorPath = keptBuilder();
const warPath = keptBuilder();
/** The outer line of a vassal's border, in its mother's color (Requirement Mandat 7), per mother. */
const vassalPaths = new BuilderSet<number>();
const seatFlagPath = keptBuilder();
const polePath = keptBuilder();
const capitalFlagPath = keptBuilder();
const fireTintPath = keptBuilder();
const flamePath = keptBuilder();
const flameCorePath = keptBuilder();
/** Shrine and temple fills: per attended religion, grey (unattended), pale (being built); ruins go with the ruin path. */
const holyPaths = new BuilderSet<number>();
const holyGreyPath = keptBuilder();
const holyWorksPath = keptBuilder();

function drawTerritory(
  canvas: SkCanvas,
  world: World,
  cells: Int32Array,
  colorOf: (civ: number) => string,
  war: MapWar,
  dimmed = false,
  holy?: Uint8Array,
) {
  const tints = tintPaths;
  const borders = borderPaths;
  const dots = dotPaths;
  const rim = rimPath();
  const roads = roadPath();
  const outlines = outlinePath();
  const ruins = ruinPath();
  const anchors = anchorPath();
  const warLines = warPath();
  let wars = 0;
  // Flag poles go with the outlines; the pennants are only drawn on tiles that have seats.
  const seatFlags = seatFlagPath();
  const capitalFlags = capitalFlagPath();
  // Flag poles apart from the outlines: flags stay at full strength in fill modes.
  const poles = polePath();
  let seats = 0;
  let capitals = 0;
  const fireTints = fireTintPath();
  const flames = flamePath();
  const flameCores = flameCorePath();
  let fires = 0;
  const holyGrey = holyGreyPath();
  const holyWorks = holyWorksPath();
  let holies = 0;
  const pathFor = (paths: BuilderSet<number>, civ: number) => paths.get(civ);

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const owner = world.owner[c];
    const roadBits = world.roads[c];
    const burning = war.burning[c];
    if (!owner && !roadBits && !world.ruins[c] && !burning) continue;
    const col = c % world.width;
    const row = (c - col) / world.width;
    const x = hexCenterX(col) * HEX_PX;
    const y = hexCenterY(col, row) * HEX_PX;
    if (burning) {
      addHex(fireTints, x, y, HEX_PX + 0.5);
      addFlame(flames, flameCores, x, y);
      fires++;
    }
    for (let d = 0; d < DIRECTION_COUNT; d++) {
      if (!(roadBits & (1 << d))) continue;
      const [dx, dy] = DIRECTION_OFFSETS[d];
      roads.moveTo(x, y);
      roads.lineTo(x + dx * HEX_PX * 0.5, y + dy * HEX_PX * 0.5);
    }
    if (!owner) {
      if (world.ruins[c]) {
        addRuin(ruins, x, y);
        addRuin(outlines, x, y);
      }
      continue;
    }

    if (!dimmed) addHex(pathFor(tints, owner), x, y, HEX_PX + 0.5);

    // Border on every edge towards a hex that isn't ours, slightly inset so
    // two neighboring civilizations both show their line; dashed where we
    // opened our borders to them.
    // A vassal: its own line further in, the outer line in the mother's color; towards the mother only dashed in hers.
    const mother = war.vassal ? war.vassal[owner] : 0;
    const r = HEX_PX * (mother ? 0.8 : 0.88);
    const rOut = HEX_PX * 0.93;
    const open = openEdges(world, c, owner);
    const hostile = warEdges(world, c, owner, war);
    for (let d = 0; d < DIRECTION_COUNT; d++) {
      const nb = world.neighbors[c * DIRECTION_COUNT + d];
      if (nb >= 0 && world.owner[nb] === owner) continue;
      const [ax, ay, bx, by] = EDGE_CORNERS[d];
      const x0 = x + ax * r;
      const y0 = y + ay * r;
      const dx = (bx - ax) * r;
      const dy = (by - ay) * r;
      if (hostile & (1 << d)) {
        for (let k = 0; k < DASHES.length; k += 2) {
          warLines.moveTo(x0 + dx * DASHES[k], y0 + dy * DASHES[k]);
          warLines.lineTo(x0 + dx * DASHES[k + 1], y0 + dy * DASHES[k + 1]);
        }
        wars++;
        continue;
      }
      if (mother) {
        const toMother = nb >= 0 && world.owner[nb] === mother;
        const outer = pathFor(vassalPaths, mother);
        const ox = x + ax * rOut;
        const oy = y + ay * rOut;
        const odx = (bx - ax) * rOut;
        const ody = (by - ay) * rOut;
        if (toMother) {
          for (let k = 0; k < DASHES.length; k += 2) {
            outer.moveTo(ox + odx * DASHES[k], oy + ody * DASHES[k]);
            outer.lineTo(ox + odx * DASHES[k + 1], oy + ody * DASHES[k + 1]);
          }
          continue;
        }
        outer.moveTo(ox, oy);
        outer.lineTo(ox + odx, oy + ody);
      }
      const border = pathFor(borders, owner);
      if (open & (1 << d)) {
        for (let k = 0; k < DASHES.length; k += 2) {
          border.moveTo(x0 + dx * DASHES[k], y0 + dy * DASHES[k]);
          border.lineTo(x0 + dx * DASHES[k + 1], y0 + dy * DASHES[k + 1]);
        }
      } else {
        border.moveTo(x0, y0);
        border.lineTo(x0 + dx, y0 + dy);
      }
    }

    if (war.siege[c]) {
      addHex(warLines, x, y, HEX_PX * 0.7);
      wars++;
    }
    if (world.harbors[c]) addAnchor(anchors, world, c, x, y);
    if (world.seats[c] === 2) {
      addFlag(poles, capitalFlags, x, y, true);
      capitals++;
    } else if (world.seats[c]) {
      addFlag(poles, seatFlags, x, y, false);
      seats++;
    }
    if (holy && holy[c] !== 0) {
      addHolyIcon(holy[c], ruins, holyGrey, holyWorks, outlines, x, y);
      holies++;
    }
    // City tier from the core (share of used slots): 0 tribe dot, 1 small, 2 big city.
    const level = world.cityTier[c];
    if (level > 0) {
      addCity(pathFor(dots, owner), x, y, level);
      addCity(outlines, x, y, level);
      continue;
    }
    const radius = HEX_PX * DOT_RADIUS[dotSize(world.population[c])];
    rim.addCircle(x, y, radius + HEX_PX * 0.06);
    pathFor(dots, owner).addCircle(x, y, radius);
  }

  tints.drawAll((civ, path) => canvas.drawPath(path.detach(), sharedFillPaint(withAlpha(colorOf(civ), 0.28))));
  canvas.drawPath(roads.detach(), sharedStrokePaint(dimmed ? ROAD_DIM : ROAD_COLOR, HEX_PX * 0.1));
  borders.drawAll((civ, path) => canvas.drawPath(path.detach(), sharedStrokePaint(colorOf(civ), HEX_PX * 0.12)));
  vassalPaths.drawAll((civ, path) => canvas.drawPath(path.detach(), sharedStrokePaint(colorOf(civ), HEX_PX * 0.08)));
  if (wars > 0) canvas.drawPath(warLines.detach(), sharedStrokePaint(WAR_COLOR, HEX_PX * 0.14));
  canvas.drawPath(rim.detach(), sharedFillPaint(dimmed ? RIM_DIM : '#1b1b1b'));
  canvas.drawPath(ruins.detach(), sharedFillPaint(dimmed ? RUIN_DIM : RUIN_COLOR));
  dots.drawAll((civ, path) =>
    canvas.drawPath(path.detach(), sharedFillPaint(dimmed ? withAlpha(colorOf(civ), MODE_ICON_ALPHA) : colorOf(civ))),
  );
  if (holies > 0) {
    holyPaths.drawAll((r, path) => canvas.drawPath(path.detach(), sharedFillPaint(RELIGION_COLORS[r % RELIGION_COLORS.length])));
    canvas.drawPath(holyGrey.detach(), sharedFillPaint(HOLY_GREY));
    canvas.drawPath(holyWorks.detach(), sharedFillPaint(HOLY_WORKS));
  }
  canvas.drawPath(outlines.detach(), sharedStrokePaint(dimmed ? OUTLINE_DIM : OUTLINE_COLOR, HEX_PX * 0.05));
  canvas.drawPath(poles.detach(), sharedStrokePaint(OUTLINE_COLOR, HEX_PX * 0.05));
  canvas.drawPath(anchors.detach(), sharedStrokePaint(dimmed ? ANCHOR_DIM : ANCHOR_COLOR, HEX_PX * 0.07));
  if (seats > 0) canvas.drawPath(seatFlags.detach(), sharedFillPaint(SEAT_COLOR));
  if (capitals > 0) canvas.drawPath(capitalFlags.detach(), sharedFillPaint(CAPITAL_COLOR));
  // Fires above everything else on the hex, so a burning city shows it.
  if (fires > 0) {
    canvas.drawPath(fireTints.detach(), sharedFillPaint(FIRE_TINT));
    canvas.drawPath(flames.detach(), sharedFillPaint(FIRE_COLOR));
    canvas.drawPath(flameCores.detach(), sharedFillPaint(FIRE_CORE));
  }
}

/**
 * A shrine (a spire) or a temple (a gable on three columns) in the hex's lower left (Requirement Religion 18.4):
 * filled in the attended religion's color, grey when unattended, pale while being built or repaired; a ruin is a
 * broken stub in the ruins' color. Every look has the dark outline.
 */
function addHolyIcon(
  code: number,
  ruins: SkPathBuilder,
  grey: SkPathBuilder,
  works: SkPathBuilder,
  outlines: SkPathBuilder,
  x: number,
  y: number,
) {
  const look = codeLook(code);
  const fill =
    look === HolyLook.Attended
      ? holyPaths.get(codeReligion(code))
      : look === HolyLook.Unattended
        ? grey
        : look === HolyLook.Works
          ? works
          : ruins;
  const temple = codeKind(code) === 2;
  const u = HEX_PX * 0.11;
  const hx = x - HEX_PX * 0.42;
  const base = y + HEX_PX * 0.62;
  if (look === HolyLook.Ruin) {
    // Broken: the spire's lower part, or two columns of different height on the base.
    if (temple) {
      addHolyRect(fill, outlines, hx - u * 1.5, base - u * 0.5, u * 3, u * 0.5);
      addHolyRect(fill, outlines, hx - u * 1.2, base - u * 2.2, u * 0.6, u * 1.7);
      addHolyRect(fill, outlines, hx + u * 0.6, base - u * 1.3, u * 0.6, u * 0.8);
    } else {
      addSpire(fill, hx, base, u, 0.55);
      addSpire(outlines, hx, base, u, 0.55);
    }
    return;
  }
  if (!temple) {
    addSpire(fill, hx, base, u, 1);
    addSpire(outlines, hx, base, u, 1);
    return;
  }
  // Base, three columns, gable.
  addHolyRect(fill, outlines, hx - u * 1.6, base - u * 0.5, u * 3.2, u * 0.5);
  for (let k = -1; k <= 1; k++) addHolyRect(fill, outlines, hx + k * u * 1.05 - u * 0.3, base - u * 2.2, u * 0.6, u * 1.7);
  addGable(fill, hx, base - u * 2.2, u);
  addGable(outlines, hx, base - u * 2.2, u);
}

function addGable(path: SkPathBuilder, x: number, y: number, u: number) {
  path.moveTo(x - u * 1.7, y);
  path.lineTo(x + u * 1.7, y);
  path.lineTo(x, y - u * 1.1);
  path.close();
}

/** A spire standing on `base`, cut at `share` of its height with a jagged top (a ruin's stub) below 1. */
function addSpire(path: SkPathBuilder, x: number, base: number, u: number, share: number) {
  const w = u * 0.9;
  const top = base - u * 3.4 * share;
  path.moveTo(x - w, base);
  path.lineTo(x + w, base);
  if (share < 1) {
    const half = w * (1 - share);
    path.lineTo(x + half, top);
    path.lineTo(x - half * 0.2, top + u * 0.35);
    path.lineTo(x - half, top);
  } else {
    path.lineTo(x, top);
  }
  path.close();
}

function addHolyRect(fill: SkPathBuilder, outlines: SkPathBuilder, x: number, y: number, w: number, h: number) {
  addRectPath(fill, x, y, w, h);
  addRectPath(outlines, x, y, w, h);
}

function addRectPath(path: SkPathBuilder, x: number, y: number, w: number, h: number) {
  path.moveTo(x, y);
  path.lineTo(x + w, y);
  path.lineTo(x + w, y + h);
  path.lineTo(x, y + h);
  path.close();
}

/** A flame in the hex's upper right: an outer tongue and a yellow core. */
function addFlame(outer: SkPathBuilder, core: SkPathBuilder, x: number, y: number) {
  const u = HEX_PX * 0.22;
  const fx = x + HEX_PX * 0.35;
  const fy = y - HEX_PX * 0.2;
  outer.moveTo(fx, fy - u * 2);
  outer.quadTo(fx + u * 1.4, fy - u * 0.4, fx + u * 0.9, fy + u * 0.8);
  outer.quadTo(fx, fy + u * 1.3, fx - u * 0.9, fy + u * 0.8);
  outer.quadTo(fx - u * 1.3, fy - u * 0.2, fx - u * 0.3, fy - u * 0.9);
  outer.quadTo(fx - u * 0.1, fy - u * 0.3, fx, fy - u * 2);
  outer.close();
  core.moveTo(fx, fy - u * 0.7);
  core.quadTo(fx + u * 0.6, fy + u * 0.1, fx + u * 0.4, fy + u * 0.6);
  core.quadTo(fx, fy + u * 0.9, fx - u * 0.4, fy + u * 0.6);
  core.quadTo(fx - u * 0.6, fy + u * 0.1, fx, fy - u * 0.7);
  core.close();
}

/** A seat of government's flag in the hex's upper left: a pole and a pennant (larger for a capital). */
function addFlag(pole: SkPathBuilder, flag: SkPathBuilder, x: number, y: number, capital: boolean) {
  const u = HEX_PX * (capital ? 0.2 : 0.16);
  const px = x - HEX_PX * 0.48;
  const top = y - HEX_PX * 0.62;
  pole.moveTo(px, top);
  pole.lineTo(px, top + u * 3);
  flag.moveTo(px, top);
  flag.lineTo(px + u * 1.8, top + u * 0.6);
  flag.lineTo(px, top + u * 1.2);
  flag.close();
}

/** A harbor's anchor, towards the first water next to the hex. */
function addAnchor(path: SkPathBuilder, world: World, cell: number, x: number, y: number) {
  let dx = 0.45;
  let dy = 0.45;
  for (let d = 0; d < DIRECTION_COUNT; d++) {
    const nb = world.neighbors[cell * DIRECTION_COUNT + d];
    if (nb >= 0 && isWaterBiome(world.biome[nb])) {
      [dx, dy] = DIRECTION_OFFSETS[d];
      dx *= 0.55;
      dy *= 0.55;
      break;
    }
  }
  const u = HEX_PX * 0.16;
  const ax = x + dx * HEX_PX;
  const ay = y + dy * HEX_PX;
  path.addCircle(ax, ay - u * 1.1, u * 0.3);
  path.moveTo(ax, ay - u * 0.8);
  path.lineTo(ax, ay + u);
  path.moveTo(ax - u * 0.6, ay - u * 0.3);
  path.lineTo(ax + u * 0.6, ay - u * 0.3);
  path.moveTo(ax - u, ay + u * 0.2);
  path.quadTo(ax - u * 0.8, ay + u * 1.1, ax, ay + u);
  path.quadTo(ax + u * 0.8, ay + u * 1.1, ax + u, ay + u * 0.2);
}

/** Houses in the hex: two for a small city, three and a tower for a big one. */
function addCity(path: SkPathBuilder, x: number, y: number, level: number) {
  const u = HEX_PX * (level === 1 ? 0.22 : 0.18);
  if (level === 1) {
    addHouse(path, x - u * 1.1, y + u * 0.3, u);
    addHouse(path, x + u * 1.1, y - u * 0.1, u);
    return;
  }
  const t = u * 0.6;
  path.moveTo(x - t, y + u * 0.3);
  path.lineTo(x + t, y + u * 0.3);
  path.lineTo(x + t, y - u * 1.8);
  path.lineTo(x, y - u * 2.5);
  path.lineTo(x - t, y - u * 1.8);
  path.close();
  addHouse(path, x - u * 1.8, y - u * 0.1, u);
  addHouse(path, x + u * 1.8, y - u * 0.1, u);
  addHouse(path, x, y + u * 1.5, u);
}

/** A house of half-width `u` standing on (x, y + 0.7 u). */
function addHouse(path: SkPathBuilder, x: number, y: number, u: number) {
  path.moveTo(x - u, y + u * 0.7);
  path.lineTo(x + u, y + u * 0.7);
  path.lineTo(x + u, y - u * 0.3);
  path.lineTo(x, y - u * 1.2);
  path.lineTo(x - u, y - u * 0.3);
  path.close();
}

/** Broken walls: two pillars of different height and a fallen block. */
function addRuin(path: SkPathBuilder, x: number, y: number) {
  const u = HEX_PX * 0.16;
  path.addRect(Skia.XYWHRect(x - u * 2, y - u * 1.6, u * 0.9, u * 2.6));
  path.addRect(Skia.XYWHRect(x + u * 0.8, y - u * 0.6, u * 0.9, u * 1.6));
  path.addRect(Skia.XYWHRect(x - u * 0.7, y + u * 0.6, u * 1.2, u * 0.5));
}

function addHex(path: SkPathBuilder, x: number, y: number, r: number) {
  const h = (Math.sqrt(3) / 2) * r;
  path.moveTo(x + r, y);
  path.lineTo(x + r / 2, y + h);
  path.lineTo(x - r / 2, y + h);
  path.lineTo(x - r, y);
  path.lineTo(x - r / 2, y - h);
  path.lineTo(x + r / 2, y - h);
  path.close();
}
