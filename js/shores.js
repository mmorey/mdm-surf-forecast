// Boxes and views are in Web Mercator metres: west, south, east, north. `view` is the part that wide screens and phones show.
// `model` is the area of wave data to request, in degrees. West and south must be whole steps of 0.01 from -158.35 and 21.2, so that every page uses the same model points. PacIOOS covers -158.35 to -157.6 and 21.2 to 21.75.
// `dial` is the center of the swell compass, as shares of the view. It sits on land, so that it hides no water.
// `photo_span` is the south and north edge of photos/<key>-land.webp, which has the same west and east edges as `box`.
// The photos are transparent over the sea, so that the wave colors show.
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
      dial: { wide: [0.785, 0.76], phone: [0.635, 0.72] },
      buoy_label: "right",
      photo_span: [2448800, 2495400],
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
      model: [-158.15, 21.2, -157.76, 21.4],
      dial: { wide: [0.457, 0.27], phone: [0.42, 0.3] },
      buoy_label: "right",
      photo_span: [2404000, 2450600],
      places: [["Barbers Point", -158.107, 21.297], ["White Plains", -158.046, 21.303, "right", "below"], ["Ala Moana", -157.848, 21.286], ["Waikiki", -157.835, 21.276], ["Diamond Head", -157.810, 21.255, "left"]],
      onPhones: ["White Plains", "Waikiki"],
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
      model: [-158.35, 21.23, -157.91, 21.53],
      dial: { wide: [0.76, 0.3], phone: [0.635, 0.32] },
      buoy_label: "left",
      photo_span: [2402900, 2458000],
      places: [["Makaha", -158.222, 21.477, "right", "left"], ["Waianae", -158.192, 21.445], ["Tracks", -158.132, 21.360], ["Ko Olina", -158.126, 21.336], ["Barbers Point", -158.107, 21.297]],
      onPhones: ["Makaha", "Tracks"],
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
      dial: { wide: [0.217, 0.66], phone: [0.26, 0.745] },
      buoy_label: "right",
      photo_span: [2418100, 2464700],
      places: [["Mokapu Point", -157.722, 21.459, "left"], ["Kailua", -157.734, 21.398, "left"], ["Waimanalo", -157.700, 21.340, "left"], ["Makapuu", -157.656, 21.311, "left"]],
      onPhones: ["Kailua", "Makapuu"],
    },
  },
};
