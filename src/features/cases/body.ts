/** The figure as path data, shared by the screen and the snapshot. Drawn in a 240 × 516 space. */
const dot = (x: number, y: number, rx: number, ry = rx) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`;

/** Drawn for the left half; `both` mirrors about the midline. */
export const SHAPES: Record<string, { both: boolean; d: string }> = {
  Spine: { both: false, d: Array.from({ length: 9 }, (_, i) => { const w = 16 + i * 0.7; return `M${112 - i * 0.35 + 3} ${92 + i * 15}h${w - 6}q3 0 3 3v6q0 3-3 3h${-(w - 6)}q-3 0-3-3v-6q0-3 3-3z`; }).join('') },
  Pelvis: { both: true, d: 'M117 232c-20-7-37-2-41 12-2 10 5 22 15 24 7-9 16-10 26-8z' },
  Acetabulum: { both: true, d: 'M72 262a17 17 0 0 1 17 10l-8 4a9 9 0 0 0-9-5z' },
  Hip: { both: true, d: dot(75, 284, 11.5) },
  Femur: { both: true, d: 'M66 299h18l-2 66H71z' },
  Knee: { both: true, d: dot(77, 380, 13, 12) },
  Tibia: { both: true, d: 'M68 396h18l-4 66h-9z' },
  Ankle: { both: true, d: dot(77.5, 473, 8.5) },
  Foot: { both: true, d: 'M70 485h15l2 14q0 6-7 6H57q-8 0-6-6 3-6 19-14z' },
  Shoulder: { both: true, d: dot(68, 104, 14) },
  Humerus: { both: true, d: 'M55 119l17 3-8 52-13-3z' },
  Elbow: { both: true, d: dot(55, 184, 10) },
  Forearm: { both: true, d: 'M47 196l14 3-8 48-11-2z' },
  Wrist: { both: true, d: dot(45, 256, 7.5) },
  Hand: { both: true, d: 'M37 266h15q4 12 0 25-3 9-9 9t-8-9q-2-13 2-25z' },
};

/** The soft outline behind the bones: [path, line width, filled] */
export const FIGURE: [string, number, boolean][] = [
  [dot(120, 42, 24, 29), 0, true],
  ['M110 66h20v22h-20z', 4, true],
  ['M66 100q54-18 108 0l-8 70 6 78q-52 22-104 0l6-78z', 16, true],
  ['M66 104L54 184 43 282M174 104l12 80 11 98', 33, false],
  ['M80 262l-3 118 1 112M160 262l3 118-1 112', 42, false],
  ['M78 494H60M162 494h18', 28, false],
];
