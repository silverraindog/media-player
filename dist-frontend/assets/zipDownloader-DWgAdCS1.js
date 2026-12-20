const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/vendor-jszip-D2a2QvLM.js","assets/rolldown-runtime-CRPlNszT.js"])))=>i.map(i=>d[i]);
import{o as e}from"./rolldown-runtime-CRPlNszT.js";import{n as t,t as n}from"./nfoGenerator-lc8T6i38.js";import{t as r}from"./preload-helper-BX4g8YCu.js";async function i(e){if(!e)return null;try{if(e.startsWith(`data:image/`))return await(await fetch(e)).blob();let t=`/api/media/image-proxy?url=${encodeURIComponent(e)}`,n=await fetch(t);if(n.ok)return await n.blob();let r=await fetch(e,{mode:`cors`});return r.ok?await r.blob():null}catch(t){return console.warn(`Failed to fetch image blob for packaging:`,e,t),null}}async function a(e,t=`poster.jpg`){if(e)try{if(e.startsWith(`data:image/`)){let n=document.createElement(`a`);n.href=e,n.download=t,document.body.appendChild(n),n.click(),document.body.removeChild(n);return}let n=`/api/media/download-art?url=${encodeURIComponent(e)}&filename=${encodeURIComponent(t)}`,r=document.createElement(`a`);r.href=n,r.download=t,document.body.appendChild(r),r.click(),document.body.removeChild(r)}catch(e){console.error(`Failed to trigger artwork download:`,e)}}async function o(a){let{default:o}=await r(async()=>{let{default:t}=await import(`./vendor-jszip-D2a2QvLM.js`).then(t=>e(t.default,1));return{default:t}},__vite__mapDeps([0,1])),s=new o,c=`${a.title.replace(/[/\\?%*:|"<>]/g,`_`)} (${a.year})`,l=s.folder(c);if(!l)return;let u=t(a);a.type===`movie`?(l.file(`${c}.nfo`,u),l.file(`movie.nfo`,u)):a.type===`series`?(l.file(`tvshow.nfo`,u),a.seasons&&a.seasons.forEach(e=>{let t=String(e.seasonNumber).padStart(2,`0`),r=l.folder(`Season ${t}`);r&&e.episodes&&e.episodes.forEach(i=>{let o=String(i.episodeNumber).padStart(2,`0`),s=n(a,e.seasonNumber,i.episodeNumber,i.title,i.plot);r.file(`${a.title} - S${t}E${o} - ${i.title.replace(/[/\\?%*:|"<>]/g,`_`)}.nfo`,s)})})):(l.file(`album.nfo`,u),l.file(`artist.nfo`,u));let d=a.posterUrl,f=a.fanartUrl;if(d){let e=await i(d);e&&(a.type===`album`?(l.file(`folder.jpg`,e),l.file(`cover.jpg`,e)):(l.file(`poster.jpg`,e),l.file(`${c}-poster.jpg`,e)))}if(f){let e=await i(f);e&&(l.file(`fanart.jpg`,e),l.file(`backdrop.jpg`,e),l.file(`${c}-fanart.jpg`,e))}l.file(`metadata.json`,JSON.stringify(a,null,2));let p=`# ${a.title} (${a.year}) - Media & Metadata Package
Type: ${a.type.toUpperCase()}
Rating: ${a.rating}/10
Genres: ${a.genres.join(`, `)}

## Included Artwork:
${d?`- poster.jpg / folder.jpg (Official Cover Art)`:`- [No poster available]`}
${f?`- fanart.jpg / backdrop.jpg (Cinematic Background Banner)`:`- [No fanart available]`}

## Samba (SMB) Transfer Instructions:
- **macOS**: Copy this folder to \`/Volumes/media/${a.type===`movie`?`Movies`:a.type===`series`?`TV Shows`:`Music`}/\`
- **Linux**: Copy this folder to \`/mnt/media/${a.type===`movie`?`Movies`:a.type===`series`?`TV Shows`:`Music`}/\`
- **Windows**: Copy this folder to \`Z:\\${a.type===`movie`?`Movies`:a.type===`series`?`TV Shows`:`Music`}\\\`

## Compatible Players:
- Plex Media Server (Local Media Assets agent)
- Jellyfin Media Server (NFO Metadata Provider)
- Kodi Entertainment Center (Direct NFO reader)
- Emby Server (NFO reader)
- MusicBrainz Picard / Foobar2000 (Music tags)
`;l.file(`README.txt`,p),a.type===`movie`&&l.file(`${c}.en.srt`,`1
00:00:01,000 --> 00:00:04,000
[${a.title} - English Subtitles]
`);let m=await s.generateAsync({type:`blob`}),h=URL.createObjectURL(m),g=document.createElement(`a`);g.href=h,g.download=`${c}_media_package.zip`,document.body.appendChild(g),g.click(),document.body.removeChild(g),URL.revokeObjectURL(h)}function s(e,t){let n=new Blob([t],{type:`text/plain;charset=utf-8`}),r=URL.createObjectURL(n),i=document.createElement(`a`);i.href=r,i.download=e,document.body.appendChild(i),i.click(),document.body.removeChild(i),URL.revokeObjectURL(r)}async function c(a){let{default:o}=await r(async()=>{let{default:t}=await import(`./vendor-jszip-D2a2QvLM.js`).then(t=>e(t.default,1));return{default:t}},__vite__mapDeps([0,1])),s=new o;for(let e of a){let r=e.matchedMedia;if(!r){let t=e.name.match(/\((\d{4})\)/),n=t?parseInt(t[1],10):new Date().getFullYear(),i=e.name.replace(/\.[^/.]+$/,``).replace(/\s*\(\d{4}\).*$/,``).trim();r={id:e.id,title:i,year:n,type:e.type===`folder`?`series`:`movie`,rating:7,genres:[`Drama`],overview:`Auto-generated metadata package for ${e.name}. Please enrich or sync this title within the Samba Vault App.`,posterUrl:``,fanartUrl:``,recommendedFolderStructure:``,recommendedFilenames:[]}}let a=`${r.title.replace(/[/\\?%*:|"<>]/g,`_`)} (${r.year})`,o=s.folder(a);if(!o)continue;let c=t(r);r.type===`movie`?(o.file(`${a}.nfo`,c),o.file(`movie.nfo`,c)):r.type===`series`?(o.file(`tvshow.nfo`,c),r.seasons&&r.seasons.forEach(e=>{let t=String(e.seasonNumber).padStart(2,`0`),i=o.folder(`Season ${t}`);i&&e.episodes&&e.episodes.forEach(a=>{let o=String(a.episodeNumber).padStart(2,`0`),s=n(r,e.seasonNumber,a.episodeNumber,a.title,a.plot);i.file(`${r.title} - S${t}E${o} - ${a.title.replace(/[/\\?%*:|"<>]/g,`_`)}.nfo`,s)})})):(o.file(`album.nfo`,c),o.file(`artist.nfo`,c));let l=r.posterUrl,u=r.fanartUrl;if(l){let e=await i(l);e&&(r.type===`album`?(o.file(`folder.jpg`,e),o.file(`cover.jpg`,e)):(o.file(`poster.jpg`,e),o.file(`${a}-poster.jpg`,e)))}if(u){let e=await i(u);e&&(o.file(`fanart.jpg`,e),o.file(`backdrop.jpg`,e),o.file(`${a}-fanart.jpg`,e))}o.file(`metadata.json`,JSON.stringify(r,null,2));let d=`# ${r.title} (${r.year}) - Media & Metadata Package
Type: ${r.type.toUpperCase()}
Rating: ${r.rating}/10
Genres: ${r.genres.join(`, `)}

## Samba (SMB) Transfer Instructions:
- Move this folder onto your Samba share directly to allow automated scraper detection.
`;o.file(`README.txt`,d)}let c=await s.generateAsync({type:`blob`}),l=URL.createObjectURL(c),u=document.createElement(`a`);u.href=l,u.download=`samba_vault_bulk_artifacts_${Date.now()}.zip`,document.body.appendChild(u),u.click(),document.body.removeChild(u),URL.revokeObjectURL(l)}export{s as i,a as n,o as r,c as t};