// Boxes are in Web Mercator metres: west, south, east, north. On a wide screen, the map adds land at the `inland` edge to keep its height down.
// `model` is the area of wave data to request, in degrees. West and south must be whole steps of 0.01 from -158.35 and 21.2, so that every page uses the same model points. PacIOOS covers -158.35 to -157.6 and 21.2 to 21.75.
// `places` give each spot a name, a position, the side of its label, and that side on a phone. `morePlaces` show only on a wide screen.
// `firstOnPhones` are the spots that get a label first on a phone, where not every label fits.
// `photo` is the area of photos/<key>-land.webp, in the same order as `box`.
// `coast` lists place names on the shore as patterns, without marks, to sort brown water advisories by shore. Kaena Point is on two shores, so it is left out.
// The photos are transparent over the sea, so that the wave colors show.
// `offshore_share` is the part of a northwest swell's height at the buoys northwest of Kauai that reaches this shore's buoy, or a list of [direction at those buoys, part], in clockwise order. Without it, the page has no "On its way".
// `wrap` is for a shore that the swell reaches by bending around the island: the direction that it then comes `from`, whether it gets there by a clockwise (1) or counterclockwise (-1) `turn`, the place `around` which the map draws the way, and the side whose swell `misses` the offshore buoys.
// `samoa_share` is the part of a south swell's height at the buoy in American Samoa that reaches this shore's buoy. A shore with it shows those swells in "On its way" instead.
// `big_wave` sets which waves the page counts at the buoy: higher than `feet`, with a period of `from` seconds or longer. The surf of the east side is mostly wind swell, so it counts from 6 seconds.
// `open_sea` is the arc of directions from the buoy, clockwise, that no part of Oahu blocks.
// `lee_share` is the part of a forecast swell's height that reaches a buoy behind the island, as a list of [direction, part] in clockwise order. NOAA's model does not see Oahu, so it gives the full height of the trade wind swell.
// Chosen on forecasts and readings from 9 May to 30 December 2026. It must stay 1 over the open sea, where the summer south swell comes from.
export const SHORES = {
  north: {
    key: "north", name: "North Shore, Oahu", facing: "North", timezone: "Pacific/Honolulu",
    coast: ["mokuleia", "kawaihapai", "waialua", "haleiwa", "puaena", "papailoa", "laniakea", "chuns", "kapaeloa", "waimea", "three tables", "sharks cove", "pipeline", "ehukai", "sunset", "kawela", "turtle bay", "kahuku"],
    buoy: { ndbc: "51201", cdip: "106", name: "Waimea Bay buoy", at: [-158.118, 21.671], open_sea: [238, 73] },
    big_wave: { feet: 6, from: 10 },
    offshore_share: 1,
    beach: { name: "Waimea Bay", faces: 315, point: "21.642,-158.066", wind_grid: "HFO/145,160" },
    winds: [{ id: "KFWH1", name: "Kii", miles: 8, side: "northeast", rows: 100 }, { id: "039HE", name: "Mokuleia", miles: 12, side: "west", rows: 24 }],
    tide: { id: "1612668", name: "Haleiwa", miles: 4 },
    map: {
      box: [-17621900, 2454200, -17579600, 2482900],
      model: [-158.3, 21.47, -157.915, 21.75],
      photo: [-17621900, 2448800, -17579600, 2495400],
      places: [["Kaena Point", -158.281, 21.575], ["Haleiwa", -158.105, 21.595, "right", "left"], ["Chuns", -158.082, 21.623, "left"], ["Waimea Bay", -158.066, 21.642], ["Sunset Beach", -158.041, 21.679], ["Kahuku Point", -157.982, 21.711, "right", "below"]],
      morePlaces: [["Mokuleia", -158.192, 21.582], ["Laniakea", -158.089, 21.616], ["Pipeline", -158.052, 21.664], ["Turtle Bay", -157.997, 21.705, "left"]],
      firstOnPhones: ["Haleiwa", "Waimea Bay"],
    },
  },
  south: {
    key: "south", name: "South Shore, Oahu", facing: "South", timezone: "Pacific/Honolulu",
    coast: ["ewa", "white plains", "sand island", "keehi", "kewalo", "ala moana", "magic island", "ala wai", "waikiki", "kahanamoku", "kuhio beach", "queens", "sans souci", "kaimana", "diamond head", "kahala", "waialae", "wailupe", "maunalua", "hawaii kai", "portlock", "hanauma", "sandys?", "makapuu"],
    buoy: { ndbc: "51211", cdip: "233", name: "Pearl Harbor buoy", at: [-157.959, 21.297], open_sea: [98, 270], lee_share: [[285, 1], [305, 0.5], [75, 0.5], [100, 1]] },
    big_wave: { feet: 3, from: 10 },
    samoa_share: 0.5,
    beach: { name: "Waikiki", faces: 210, point: "21.279,-157.832", wind_grid: "HFO/155,143" },
    winds: [{ id: "OOUH1", name: "Honolulu Harbor", miles: 3, side: "northwest", rows: 500 }, { id: "070HE", name: "Portlock", miles: 7, side: "east", rows: 24 }],
    tide: { id: "1612340", name: "Honolulu Harbor", miles: 3 },
    map: {
      box: [-17608500, 2408000, -17544000, 2442000],
      model: [-158.19, 21.2, -157.6, 21.41],
      photo: [-17608500, 2400400, -17544000, 2453900],
      places: [["Barbers Point", -158.107, 21.297, "below"], ["White Plains", -158.046, 21.303, "right", "below"], ["Ala Moana", -157.848, 21.286], ["Waikiki", -157.835, 21.276], ["Diamond Head", -157.810, 21.255, "left"], ["Makapuu Point", -157.649, 21.311, "left"]],
      morePlaces: [["Ewa Beach", -158.008, 21.314], ["Sandy Beach", -157.673, 21.285, "left"]],
      firstOnPhones: ["White Plains", "Waikiki", "Makapuu Point"],
    },
  },
  west: {
    key: "west", name: "West Side, Oahu", facing: "West", timezone: "Pacific/Honolulu",
    coast: ["yokohama", "keawaula", "makua", "makaha", "waianae", "pokai", "maili", "nanakuli", "tracks", "kahe", "ko ?olina", "kohola", "ulua", "electric beach", "barbers point"],
    buoy: { ndbc: "51212", cdip: "238", name: "Barbers Point buoy", at: [-158.149, 21.323], open_sea: [122, 334] },
    big_wave: { feet: 4, from: 10 },
    offshore_share: [[290, 0.5], [310, 0.5], [330, 0.45], [350, 0.4], [10, 0.3], [20, 0.25]],
    wrap: { from: 300, turn: -1, around: [-158.4, 21.68], misses: "south" },
    beach: { name: "Makaha", faces: 250, point: "21.477,-158.218", wind_grid: "HFO/139,152" },
    winds: [{ id: "017HE", name: "Waianae", miles: 3, side: "southeast", rows: 300 }, { id: "MKRH1", name: "Makua", miles: 4, side: "north", rows: 12 }],
    tide: { id: "1612482", name: "Waianae", miles: 3 },
    map: {
      box: [-17628600, 2414500, -17578600, 2463500],
      inland: "east",
      model: [-158.35, 21.2, -157.8, 21.65],
      photo: [-17628600, 2409600, -17556400, 2463500],
      places: [["Kaena Point", -158.281, 21.575], ["Makaha", -158.222, 21.477, "right", "left"], ["Waianae", -158.192, 21.445], ["Maili Point", -158.177, 21.402], ["Tracks", -158.132, 21.360], ["Ko Olina", -158.126, 21.336], ["Barbers Point", -158.107, 21.297]],
      morePlaces: [["Yokohama Bay", -158.251, 21.556], ["Makua", -158.230, 21.532], ["Nanakuli", -158.142, 21.376]],
      firstOnPhones: ["Kaena Point", "Makaha", "Tracks"],
    },
  },
  east: {
    key: "east", name: "East Side, Oahu", facing: "East", timezone: "Pacific/Honolulu",
    coast: ["laie", "malaekahana", "kokololio", "pounders", "hauula", "punaluu", "kahana", "kaaawa", "kualoa", "kaneohe", "oneawa", "castles", "kailua", "lanikai", "bellows", "sherwoods?", "waimanalo", "kaiona", "makapuu"],
    buoy: { ndbc: "51202", cdip: "098", name: "Mokapu Point buoy", at: [-157.681, 21.415], open_sea: [317, 164] },
    big_wave: { feet: 6, from: 6 },
    offshore_share: [[290, 0.3], [310, 0.35], [330, 0.45], [350, 0.55], [10, 0.65], [20, 0.7]],
    wrap: { from: 350, turn: 1, around: [-157.72, 21.95], misses: "east" },
    beach: { name: "Kailua", faces: 60, point: "21.397,-157.730", wind_grid: "HFO/160,149" },
    winds: [{ id: "BELH1", name: "Bellows", miles: 2, side: "southeast", rows: 100 }, { id: "065HE", name: "Makapuu", miles: 8, side: "southeast", rows: 24 }],
    tide: { id: "1612376", name: "Waimanalo", miles: 5 },
    map: {
      box: [-17589500, 2425500, -17529000, 2480500],
      inland: "west",
      model: [-158.18, 21.2, -157.6, 21.75],
      photo: [-17610000, 2416100, -17529000, 2480500],
      places: [["Kahuku Point", -157.982, 21.711], ["Laie", -157.913, 21.648], ["Kahana Bay", -157.874, 21.557, "left", "right"], ["Mokapu Point", -157.722, 21.459, "left"], ["Kailua", -157.734, 21.398, "left"], ["Waimanalo", -157.700, 21.340, "left"], ["Makapuu", -157.656, 21.311, "left"]],
      morePlaces: [["Punaluu", -157.883, 21.579], ["Kaaawa", -157.847, 21.548], ["Kualoa", -157.836, 21.510], ["Lanikai", -157.716, 21.392]],
      firstOnPhones: ["Kahuku Point", "Kailua", "Makapuu"],
    },
  },
};
