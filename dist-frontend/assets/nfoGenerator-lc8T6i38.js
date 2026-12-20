import{r as e}from"./rolldown-runtime-CRPlNszT.js";var t=e({generateMetadataFile:()=>s});function n(e){return e==null?``:String(e).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`).replace(/'/g,`&apos;`)}function r(e){let t=e.genres.map(e=>`  <genre>${n(e)}</genre>`).join(`
`),r=(e.directors||[]).map(e=>`  <director>${n(e)}</director>`).join(`
`),i=e.studio?`  <studio>${n(e.studio)}</studio>
`:``;return`<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<movie>
  <title>${n(e.title)}</title>
  <originaltitle>${n(e.originalTitle||e.title)}</originaltitle>
  <sorttitle>${n(e.title)}</sorttitle>
  <rating>${e.rating.toFixed(1)}</rating>
  <votes>${e.votes||15400}</votes>
  <year>${e.year}</year>
  <premiered>${n(e.premiered||`${e.year}-01-01`)}</premiered>
  <plot>${n(e.overview)}</plot>
  <outline>${n(e.tagline||e.overview.substring(0,150))}</outline>
  <tagline>${n(e.tagline||``)}</tagline>
  <runtime>${n(e.runtime||`120 min`)}</runtime>
  <mpaa>${n(e.certification||`PG-13`)}</mpaa>
  <id>${n(e.imdbId||`tt`+Math.floor(1e6+Math.random()*9e6))}</id>
  <tmdbid>${n(e.tmdbId||String(Math.floor(1e4+Math.random()*9e4)))}</tmdbid>
${t}
${r}
${i}  <thumb aspect="poster">${n(e.posterUrl)}</thumb>
  <fanart>
    <thumb>${n(e.fanartUrl||e.posterUrl)}</thumb>
  </fanart>
</movie>`}function i(e){let t=e.genres.map(e=>`  <genre>${n(e)}</genre>`).join(`
`),r=e.seasons?e.seasons.length:1,i=e.seasons?e.seasons.reduce((e,t)=>e+(t.episodeCount||0),0):10;return`<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<tvshow>
  <title>${n(e.title)}</title>
  <originaltitle>${n(e.originalTitle||e.title)}</originaltitle>
  <rating>${e.rating.toFixed(1)}</rating>
  <year>${e.year}</year>
  <premiered>${n(e.premiered||`${e.year}-01-01`)}</premiered>
  <plot>${n(e.overview)}</plot>
  <tagline>${n(e.tagline||``)}</tagline>
  <studio>${n(e.studio||`Network`)}</studio>
  <status>Ended</status>
  <season>${r}</season>
  <episode>${i}</episode>
  <mpaa>${n(e.certification||`TV-MA`)}</mpaa>
  <imdbid>${n(e.imdbId||`tt`+Math.floor(1e6+Math.random()*9e6))}</imdbid>
${t}
  <thumb aspect="poster">${n(e.posterUrl)}</thumb>
  <fanart>
    <thumb>${n(e.fanartUrl||e.posterUrl)}</thumb>
  </fanart>
</tvshow>`}function a(e,t,r,i,a){return`<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<episodedetails>
  <title>${n(i||`Episode ${r}`)}</title>
  <showtitle>${n(e.title)}</showtitle>
  <rating>${e.rating.toFixed(1)}</rating>
  <season>${t}</season>
  <episode>${r}</episode>
  <plot>${n(a||e.overview)}</plot>
  <aired>${n(e.premiered||`${e.year}-01-01`)}</aired>
  <runtime>${n(e.runtime||`45 min`)}</runtime>
</episodedetails>`}function o(e){let t=e.genres.map(e=>`  <genre>${n(e)}</genre>`).join(`
`),r=(e.tracks||[]).map(e=>`  <track>
    <position>${e.trackNumber}</position>
    <title>${n(e.title)}</title>
    <duration>${n(e.duration)}</duration>
  </track>`).join(`
`);return`<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<album>
  <title>${n(e.title)}</title>
  <artist>${n(e.artists&&e.artists[0]||e.title)}</artist>
  <year>${e.year}</year>
  <releasedate>${n(e.premiered||`${e.year}-01-01`)}</releasedate>
  <review>${n(e.overview)}</review>
  <rating>${e.rating.toFixed(1)}</rating>
  <label>${n(e.recordLabel||`Independent`)}</label>
  <musicbrainzalbumid>${n(e.musicBrainzId||`mb-`+Math.floor(1e5+Math.random()*9e5))}</musicbrainzalbumid>
${t}
${r}
</album>`}function s(e){return e.type===`movie`?r(e):e.type===`series`?i(e):o(e)}export{t as i,s as n,i as r,a as t};