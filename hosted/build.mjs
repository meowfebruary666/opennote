import {existsSync,cpSync,rmSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
rmSync('dist',{recursive:true,force:true});
mkdirSync('dist/server',{recursive:true});
cpSync('../public','dist/client/music',{recursive:true});
cpSync('public','dist/client',{recursive:true});
if(existsSync('.openai/hosting.json'))cpSync('.openai/hosting.json','dist/.openai/hosting.json');
cpSync('drizzle','dist/drizzle',{recursive:true});
const page='dist/client/music/index.html';
const html=readFileSync(page,'utf8')
 .replace('<meta charset="utf-8">',`<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self'; img-src 'self' blob: data: https://is1-ssl.mzstatic.com https://is2-ssl.mzstatic.com https://is3-ssl.mzstatic.com https://is4-ssl.mzstatic.com https://is5-ssl.mzstatic.com; media-src 'self' blob: https://audio-ssl.itunes.apple.com">`)
 .replace('src="app.js"','src="app.js?v=3"');
rmSync(page);
writeFileSync('dist/server/index.js', 'const appHTML='+JSON.stringify(html)+';\n'+readFileSync('worker.js','utf8'));
