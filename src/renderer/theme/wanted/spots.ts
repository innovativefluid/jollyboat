// The places the Wanted theme's pictures were taken from: the camera (world to clip space, where it
// stood, its opening in degrees), and for a wall the way from the picture to the artwork's place on
// it (0..1, y down; the wall is 12 x 6 m at z = -5). Metres; `x` is the middle of the wall,
// `boat` where the boat floats (x, z) and its heading.

export type TSpotName = 'wall' | 'yard' | 'pit' | 'lane';
export type TSpot = { camera: number[]; eye: [number, number, number]; fov: number; x?: number; wall?: number[]; drums: number[]; boat: [number, number, number] };

export const SPOTS: Record<TSpotName, TSpot> = {
  wall: {
    camera: [1.02355, -0.0222664, 0.148013, 0.147986, 0, 2.16832, 0.0690725, 0.0690603, 0.153533, 0.148442, -0.986751, -0.986575, 0.890491, -4.60623, 5.29709, 5.45614],
    eye: [-1.68, 1.7374, 5.4],
    fov: 49.41,
    x: 0,
    wall: [1.41377, 0.0280331, -0.280816, -0.185387, 1.48915, -0.122795, -0.26095, 0.0572103, 1],
    drums: [-6.4],
    boat: [1.75, -2.7, 2.8]
  },
  yard: {
    camera: [1.02347, 0.03503, -0.232876, -0.232834, 0, 2.20522, 0.067922, 0.06791, -0.245633, 0.145958, -0.970315, -0.970143, -13.387, -5.12312, 8.3095, 8.46801],
    eye: [14.376, 1.7374, 5.4],
    fov: 48.69,
    x: 12,
    wall: [2.65937, 0.0407465, -0.688484, 0.438445, 2.23679, -0.54224, 0.617151, 0.0831562, 1],
    drums: [17.6],
    boat: [13.4, -2.7, 2.8]
  },
  pit: {
    camera: [1.02345, -0.037771, 0.251103, 0.251058, 0, 2.21562, 0.0676047, 0.0675926, 0.266097, 0.145273, -0.965781, -0.965609, -23.1095, -3.83406, -0.379612, -0.219558],
    eye: [21.176, 1.7374, 5.4],
    fov: 48.48,
    x: 24,
    wall: [1.24386, 0.024588, -0.231236, -0.287967, 1.36219, -0.0526223, -0.405341, 0.0501796, 1],
    drums: [17.6],
    boat: [25.6, -2.8, 2.8]
  },
  lane: {
    camera: [0.0134947, -0.197725, 0.996915, 0.996738, 0, 2.46718, 0.0799054, 0.0798912, 1.17854, 0.00226402, -0.0114151, -0.011413, -2.17039, -4.46674, 4.83408, 4.9932],
    eye: [-5.1, 1.4, 1.9],
    fov: 44,
    drums: [17.6],
    boat: [5.4, -0.3, 1.2]
  }
};
