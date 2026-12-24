// Boxes and views are in Web Mercator metres: west, south, east, north. `view` is the part that wide screens and phones show.
// `model` is the area of wave data to request, in degrees. PacIOOS covers -158.35 to -157.6 and 21.2 to 21.75.
// `dial` is the center of the swell compass, as shares of the view. It sits on land, so that it hides no waves.
// `photo_span` is the south and north edge of photos/<key>.webp, which has the same west and east edges as `box`.
// The aerial photos have blank patches offshore. `photographed` outlines, as shares of the photo, the part with real imagery.
// `open_sea` is the arc of directions from the buoy, clockwise, that no part of Oahu blocks.
export const SHORES = {
  north: {
    key: "north", name: "North Shore, Oahu", facing: "North", timezone: "Pacific/Honolulu",
    buoy: { ndbc: "51201", cdip: "106", name: "Waimea Bay buoy", at: [-158.118, 21.671], open_sea: [238, 73] },
    beach: { name: "Waimea Bay", faces: 315, point: "21.642,-158.066", wind_grid: "HFO/145,160" },
    winds: [{ id: "KFWH1", name: "Kii", from_beach: "8 miles northeast", rows: 100 }, { id: "039HE", name: "Mokuleia", from_beach: "12 miles west", rows: 24 }],
    tide: { id: "1612668", name: "Haleiwa", miles: 4 },
    map: {
      box: [-17621900, 2454200, -17579600, 2482900],
      view: { wide: [-17621900, 2454200, -17579600, 2481400], phone: [-17621900, 2449700, -17579600, 2481400] },
      model: [-158.3, 21.47, -157.915, 21.75],
      dial: { wide: [0.82, 0.76], phone: [0.755, 0.715] },
      buoy_label: "right",
      photo_span: [2448800, 2495400],
      photographed: [[-0.033, 0.727], [0.000, 0.717], [0.066, 0.685], [0.165, 0.668], [0.256, 0.645], [0.339, 0.645], [0.372, 0.660], [0.442, 0.651], [0.462, 0.614], [0.504, 0.562], [0.545, 0.507], [0.578, 0.422], [0.619, 0.334], [0.661, 0.266], [0.700, 0.213], [0.747, 0.181], [0.797, 0.142], [0.859, 0.129], [0.896, 0.142], [0.927, 0.172], [0.968, 0.245], [1.000, 0.303], [1.040, 0.361], [1.040, 1.160], [0.140, 1.160], [0.136, 1.068], [0.111, 0.999], [0.083, 0.936], [0.000, 0.826], [-0.033, 0.787]],
      places: [["Kaena Point", -158.281, 21.575], ["Haleiwa", -158.105, 21.595, "right", "left"], ["Waimea Bay", -158.066, 21.642], ["Sunset Beach", -158.041, 21.679], ["Kahuku Point", -157.982, 21.711, "below"]],
      onPhones: ["Haleiwa", "Waimea Bay"],
    },
  },
  south: {
    key: "south", name: "South Shore, Oahu", facing: "South", timezone: "Pacific/Honolulu",
    buoy: { ndbc: "51211", cdip: "233", name: "Pearl Harbor buoy", at: [-157.959, 21.297], open_sea: [98, 270] },
    beach: { name: "Waikiki", faces: 210, point: "21.279,-157.832", wind_grid: "HFO/155,143" },
    winds: [{ id: "OOUH1", name: "Honolulu Harbor", from_beach: "3 miles northwest", rows: 500 }, { id: "070HE", name: "Portlock", from_beach: "7 miles east", rows: 24 }],
    tide: { id: "1612340", name: "Honolulu Harbor", miles: 3 },
    map: {
      box: [-17604200, 2413000, -17561900, 2441700],
      view: { wide: [-17604200, 2415900, -17561900, 2443900], phone: [-17604200, 2416600, -17561900, 2446600] },
      model: [-158.145, 21.2, -157.76, 21.4],
      dial: { wide: [0.457, 0.27], phone: [0.42, 0.3] },
      buoy_label: "below",
      photo_span: [2404000, 2450600],
      photographed: [[-0.033, -0.350], [-0.033, 0.457], [0.000, 0.469], [0.020, 0.533], [0.045, 0.579], [0.078, 0.601], [0.180, 0.582], [0.300, 0.553], [0.400, 0.527], [0.442, 0.513], [0.462, 0.533], [0.505, 0.560], [0.590, 0.578], [0.655, 0.585], [0.705, 0.619], [0.745, 0.648], [0.765, 0.684], [1.033, 0.684], [1.033, -0.350]],
      places: [["Barbers Point", -158.107, 21.297], ["Ala Moana", -157.848, 21.286], ["Waikiki", -157.835, 21.276], ["Diamond Head", -157.810, 21.255, "left"]],
      onPhones: ["Waikiki"],
    },
  },
  west: {
    key: "west", name: "West Side, Oahu", facing: "West", timezone: "Pacific/Honolulu",
    buoy: { ndbc: "51212", cdip: "238", name: "Barbers Point buoy", at: [-158.149, 21.323], open_sea: [122, 334] },
    beach: { name: "Makaha", faces: 250, point: "21.477,-158.218", wind_grid: "HFO/139,152" },
    winds: [{ id: "017HE", name: "Waianae", from_beach: "3 miles southeast", rows: 300 }, { id: "MKRH1", name: "Makua", from_beach: "4 miles north", rows: 12 }],
    tide: { id: "1612482", name: "Waianae", miles: 3 },
    map: {
      box: [-17628600, 2419800, -17578600, 2453700],
      view: { wide: [-17627000, 2420200, -17578600, 2453700], phone: [-17627000, 2421000, -17578600, 2456500] },
      model: [-158.345, 21.23, -157.91, 21.53],
      dial: { wide: [0.76, 0.3], phone: [0.72, 0.32] },
      buoy_label: "left",
      photo_span: [2402900, 2458000],
      photographed: [[0.238, -0.044], [0.238, 0.088], [0.250, 0.180], [0.300, 0.265], [0.345, 0.342], [0.352, 0.427], [0.385, 0.474], [0.415, 0.474], [0.466, 0.474], [0.482, 0.519], [0.482, 0.663], [0.505, 0.788], [0.530, 0.843], [0.552, 0.863], [0.650, 0.847], [0.750, 0.818], [0.862, 0.788], [0.880, 0.810], [0.940, 0.830], [1.033, 0.843], [1.033, -0.044]],
      places: [["Makaha", -158.222, 21.477, "right", "left"], ["Waianae", -158.192, 21.445], ["Ko Olina", -158.126, 21.336], ["Barbers Point", -158.107, 21.297]],
      onPhones: ["Makaha"],
    },
  },
  east: {
    key: "east", name: "East Side, Oahu", facing: "East", timezone: "Pacific/Honolulu",
    buoy: { ndbc: "51202", cdip: "098", name: "Mokapu Point buoy", at: [-157.681, 21.415], open_sea: [317, 164] },
    beach: { name: "Kailua", faces: 60, point: "21.397,-157.730", wind_grid: "HFO/160,149" },
    winds: [{ id: "BELH1", name: "Bellows", from_beach: "2 miles southeast", rows: 100 }, { id: "065HE", name: "Makapuu", from_beach: "8 miles southeast", rows: 24 }],
    tide: { id: "1612376", name: "Waimanalo", miles: 5 },
    map: {
      box: [-17576200, 2425600, -17533900, 2454300],
      view: { wide: [-17576200, 2427700, -17544000, 2450400], phone: [-17576200, 2426400, -17544000, 2453400] },
      model: [-157.89, 21.28, -157.605, 21.51],
      dial: { wide: [0.217, 0.66], phone: [0.24, 0.72] },
      buoy_label: "right",
      photo_span: [2418100, 2464700],
      photographed: [[-0.033, -0.350], [0.095, -0.350], [0.095, -0.280], [0.150, -0.185], [0.182, -0.123], [0.203, -0.045], [0.208, 0.017], [0.200, 0.087], [0.232, 0.097], [0.262, 0.109], [0.300, 0.156], [0.335, 0.150], [0.388, 0.180], [0.408, 0.147], [0.440, 0.118], [0.470, 0.121], [0.500, 0.147], [0.516, 0.192], [0.514, 0.243], [0.490, 0.354], [0.466, 0.436], [0.500, 0.451], [0.538, 0.469], [0.562, 0.508], [0.570, 0.560], [0.562, 0.611], [0.540, 0.656], [0.562, 0.719], [0.625, 0.701], [0.660, 0.731], [0.682, 0.796], [0.688, 0.884], [0.670, 0.960], [0.627, 1.022], [0.583, 1.085], [0.566, 1.115], [0.118, 1.115], [0.095, 1.085], [0.000, 1.020], [-0.033, 1.000]],
      places: [["Mokapu Point", -157.722, 21.459, "left"], ["Kailua", -157.734, 21.398, "left"], ["Waimanalo", -157.700, 21.340, "left"], ["Makapuu", -157.656, 21.311, "left"]],
      onPhones: ["Kailua", "Makapuu"],
    },
  },
};
