# Flight tracker

Follow a single flight live on a map, with its altitude, speed, distance to go and a rough arrival time. It is set up for EgyptAir MS726 from Brussels to Cairo.

## Run it

You need Node 20 or later. There is nothing to install.

```bash
npm start
```

Open http://localhost:4726. Other devices on the same network can open it too, at your computer's network address.

## How it works

- `lib/flight.mjs` asks [adsb.lol](https://adsb.lol) for the plane's position every 45 seconds, and `server.mjs` serves the page. Browsers can't call that API directly, and it allowed 500 requests a day per address when this was written (December 2026), so all viewers share one request.
- `public/index.html` shows the map. Between updates it moves the plane along at its last known speed.
- Coverage depends on volunteers' ground receivers. When the signal is lost, the page shows an estimated position and says so.
- The arrival time is worked out from distance and speed. It is not the airline's estimate.

The server stops checking once the plane is seen on the ground in Cairo. The flight's data is kept in `state.json`; delete that file to start again.

## Vercel version

`api/flight.mjs` does the server's job on Vercel, and every push to `main` deploys it. It looks up the plane only while someone has the page open, so the flown path has gaps for the time nobody was watching. The data sits in Vercel's runtime cache, which can be cleared at any time. `lib/start.json` is the path recorded on 26 December 2026; it is ignored once it is 8 hours old.

## Track another flight

The flight is written into the code:

- `lib/flight.mjs`: `CALLSIGN` (the callsign, such as `MSR726`, not the ticket number `MS726`) and `DEST`
- `public/index.html`: the `BRU` and `CAI` coordinates, and the names and time zones in the text

## Claude artifact version

`artifact/` holds a version that runs as a Claude artifact. An artifact can't load map tiles or contact the flight API, so it has its own drawn map and reads positions from the artifact's database, in the `positions` collection. `next-update.mjs` prints the next position to write there; the tracker must be running.

To redraw the map:

```bash
npm install
npm run build:map
```

## Credits

Flight data from [adsb.lol](https://adsb.lol) ([ODbL](https://opendatacommons.org/licenses/odbl/)). Map tiles © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Country shapes from [Natural Earth](https://www.naturalearthdata.com) through [world-atlas](https://github.com/topojson/world-atlas).
