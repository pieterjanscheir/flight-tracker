// Draws artifact/map.js from Natural Earth country shapes. Run: npm install && npm run build:map
import {readFileSync,writeFileSync} from 'node:fs';
import {feature,mesh} from 'topojson-client';
import {geoMercator,geoPath} from 'd3-geo';
const w=JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json',import.meta.url)));
const k=1800/Math.PI; // 10 units per degree of longitude
const pr=geoMercator().scale(k).translate([0,0]).precision(.3).clipExtent([[-300,-960],[700,-60]]);
const path=geoPath(pr).digits(1);
const o=w.objects.countries;
const land=feature(w,w.objects.land);
const polys=land.features?land.features.flatMap(f=>f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates):land.geometry.coordinates;
const keep={type:'MultiPolygon',coordinates:polys.filter(c=>path.area({type:'Polygon',coordinates:c})>1.2)};
const out={land:path(keep),borders:path(mesh(w,o,(a,b)=>a!==b))};
writeFileSync(new URL('../artifact/map.js',import.meta.url),`const MAP=${JSON.stringify(out)};\n`);
console.log(out.land.length,out.borders.length,pr([4.4844,50.9014]),pr([31.4056,30.1219]));
