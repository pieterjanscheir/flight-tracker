# Flight tracker

See what's flying between two airports right now, or follow any flight live on a map. It also follows ships, Belgian trains and space stations.

Live at https://flight-tracker.scheir.eu

- **Route search:** "What's flying from Brussels to Cairo right now?" Leave one side empty to see everything leaving or heading to an airport.
- **Flight search:** by flight number (`MS726`), callsign (`MSR726`) or registration (`SU-GEJ`).
- **Flight page:** path since takeoff, rough arrival time, altitude, speed, wind, weather at both airports, and the plane itself.
- **Window view:** a flight full screen, above the city lights where it's flying, with the time left in big numbers. Open it from the flight page, or add `&view=window` to its address.
- **Which side to sit?** Pick a flight and a departure time to see which side gets the sun, and where to sit for the sunset or sunrise.
- **Out of the window:** on a flight's page, where the sun is and which cities are nearby on the left and right.
- **Flight log:** the flights you took, on a map, with the total distance, hours, airports and countries. Kept in your browser, and you can share it as a link.
- **Airport page:** who's arriving or leaving, with the latest official weather report. Open it by searching one airport, or by tapping an airport code on a flight page.
- **What's flying over me?** Planes within 100 km, nearest first, which way to look and how high.
- **Worldwide lists:** every Airbus A380, Airbus A340 or Boeing 747 in the air, giant cargo planes, military planes, and planes sending an emergency code.
- **Ships:** by name anywhere in the world, or whatever is on the map, with the last 24 hours of their track. Private yachts are left out.
- **Train alerts:** a phone notification 15 minutes before your train leaves, and when it's late, canceled or changes platform. For one departure, or every Monday to Friday.
- **Belgian trains:** departures, arrivals and delays per station, connections between two stations, disruptions, stations near you, and where a train is now.
- **Space:** the ISS and Tiangong live, when you can see them from where you are, the next rocket launches, and a live map and forecast of the northern lights.
- **Tonight:** what you can see from where you are: space stations, northern lights, the moon and the clouds.
- **Weather balloons:** live and worldwide, with their track, height and temperature.
- **Shared bikes:** how many are free near you or in a Belgian city.
- **Earthquakes:** worldwide, from the past day or week.
- **Rain:** a button on the map shows the latest rain radar.
- **Flight alerts:** a phone notification when a flight takes off and lands, even with the page closed. Set it up to two days ahead. Add a second one about 45 minutes before landing if you're picking someone up. On iPhone and iPad, add the site to the Home Screen first.
- **Several flights in one link:** share your list, or make one yourself: `?flights=MS726,SN2093`.
- **My flights, ships and trains:** saved in your browser and shown on the start page.
- **Live map:** move it to see what's flying there, and tap a plane to follow it. The shaded part is where it's night.

Every search has its own link, such as `/?flight=MS726` or `/?from=BRU&to=CAI`.

## Run it

You need Node 20.10 or later.

```bash
npm install
npm start
```

Open http://localhost:4726. On Vercel, every push to `main` deploys it.

## How it works

No free service answers "what's flying from X to Y", so the page works it out. It looks up every plane in circles along the way, matches each callsign to a list of about 620,000 known routes, and drops matches whose position or heading doesn't fit. One lookup covers 250 nautical miles (about 460 km) around a point. With only one airport given, it checks up to 24 areas, chosen to cover as many of that airport's known routes as possible.

| Part | What it does |
|---|---|
| `api/area.mjs` | Planes within 250 nautical miles of a point, with their route |
| `api/flight.mjs` | One flight: position, path since takeoff, route |
| `api/route.mjs` | Callsigns known on a route, or the airports one airport has routes with |
| `api/sky.mjs` | Worldwide lists |
| `api/alert.mjs`, `api/check.mjs` | Landing alerts: signing up, and the check that runs every minute |
| `api/ships.mjs` | Ships, combined from Norway and Finland |
| `api/space.mjs` | Orbits of the space stations |
| `lib/sources.mjs` | Calls to the live services, within their limits |
| `lib/routes.mjs` | Route list, flight numbers and callsigns |
| `public/app.js` | The page: planes, map and navigation |
| `public/trip.js` | Which side to sit, out of the window and the flight log |
| `public/others.js` | Ships, trains, space stations and rain |

## Limits

- Positions come from volunteers' receivers, so planes over oceans and remote areas can be missing. The page then estimates the position and says so.
- Some airlines fly under a callsign that differs from the ticket number (`BEL7XY` instead of `SN` and a number). Those are easier to find by route.
- The route list is community data and can be out of date.
- OpenSky, which supplies the path since takeoff, doesn't answer Vercel's servers. There, the path starts when someone first opens the flight. Run the tracker on your own computer to get the full path.
- Ship coverage is best around Norway, Finland, Rotterdam and Antwerp. Elsewhere it depends on volunteers' receivers, and few cover the open sea off Belgium. Positions that Open Waters gets from AISHub and aisstream.io are left out, because sharing those stops on 1 January 2027.
- Belgian trains don't share a live location. Their place on the map is worked out from the timetable and the delay.
- Arrival times are worked out from distance and speed. They are not the airline's estimate. Gates and delays need a paid service.

## Landing alerts

On Vercel, alerts need a **private** Blob store connected to the project, and a plan that allows a cron job every minute. The app makes its own push keys on first use. An alert holds the flight and the browser's push address. It's deleted once the message is sent, when it's canceled, or after 30 hours. On your own computer, alerts are kept in `.data/` and work while the tracker runs.

If the last signal was low and close to the airport, the message says the flight has *probably* landed. If the signal was lost earlier, it says the flight *should* have landed, about 25 minutes after the estimated time.

## Refresh the route list

```bash
git clone --depth 1 https://github.com/vradarserver/standing-data.git
curl -O https://davidmegginson.github.io/ourairports-data/airports.csv
node scripts/build-data.mjs standing-data airports.csv
```

## Claude artifact version

`artifact/` holds an earlier version, for MS726 only, that runs as a Claude artifact. `next-update.mjs` prints the next position for its database while the tracker is running. To redraw its map, run `npm run build:map`.

## Credits

- Positions: [adsb.fi](https://adsb.fi) (personal, non-commercial use only) and [adsb.lol](https://adsb.lol)
- Flown paths: [OpenSky Network](https://opensky-network.org)
- Routes: [Virtual Radar Server standing data](https://github.com/vradarserver/standing-data) and [adsbdb](https://www.adsbdb.com)
- Airports: [OurAirports](https://ourairports.com)
- Ships: contains information from the [Open Waters AIS](https://openwaters.io/ais/) volunteer database ([ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), free for non-commercial use, asked directly from the page), [Kystverket](https://kystdatahuset.no) (NLOD) and [Fintraffic / digitraffic.fi](https://www.digitraffic.fi/en/) (CC BY 4.0)
- Trains: [iRail](https://irail.be)
- Orbits: [CelesTrak](https://celestrak.org), worked out with [satellite.js](https://github.com/shashwatak/satellite-js)
- Rocket launches: [The Space Devs](https://thespacedevs.com)
- Airport weather reports: [aviationweather.gov](https://aviationweather.gov)
- Northern lights: [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov)
- Earthquakes: [US Geological Survey](https://earthquake.usgs.gov)
- Weather balloons: [SondeHub](https://sondehub.org) ([CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/))
- Shared bikes: [CityBikes](https://citybik.es)
- City lights in the window view: NASA Black Marble, from [NASA EOSDIS GIBS](https://earthdata.nasa.gov/gibs), drawn with [three.js](https://threejs.org)
- Rain: [RainViewer](https://www.rainviewer.com)
- Weather: [Open-Meteo](https://open-meteo.com)
- Map: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright)
- Artifact map: [Natural Earth](https://www.naturalearthdata.com)
