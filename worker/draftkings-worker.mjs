// Insert the import-free functions in the existing Worker; then dispatch bgDraftKings
// before the default route guards. Neither function takes account or stake information.
const BG_LIVE_ORIGIN = "https://dustincgbt.github.io";
const BG_PREVIEW_ORIGIN = "https://better-gamblers-redesign-preview.gardennylon16.chatgpt.site";
const BG_ENCODER = new TextEncoder();
const BG_LIFETIME_MS = 5 * 60 * 1000;
const BG_DK_PATH = /^\/deeplink\/odds\/1\/([0-9]{1,20})\/(-?[0-9]{1,6}(?:\.[0-9]{1,6})?|_)$/;
function bgDkOrigin(raw) {
  return raw === BG_LIVE_ORIGIN || raw === BG_PREVIEW_ORIGIN || raw === "https://better-gamblers.pages.dev";
}
function bgDkLink(raw) {
  try {
    const u = new URL(raw);
    if (u.origin !== "https://www.gambly.com" || u.username || u.password || u.hash ||
        !u.pathname.startsWith("/deeplink/odds/")) return null;
    u.searchParams.set("utm_campaign","betwise");
    return u;
  } catch { return null; }
}
function bgDkReply(req, data, status=200) {
  const origin=req.headers.get("Origin"), headers={"Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
  if(bgDkOrigin(origin)) headers["Access-Control-Allow-Origin"]=origin;
  return Response.json(data,{status,headers});
}
function bgDkKey(secret) {
  return crypto.subtle.importKey("raw",BG_ENCODER.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
function bgDkBytes(text) {
  return Uint8Array.from(text.match(/../g)||[], s=>Number.parseInt(s,16));
}
function bgDkHex(bytes) {
  return Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,"0")).join("");
}
function bgDkSelection(row, league, now) {
  if(row.book!=="DraftKings" || !Number.isFinite(row.line) || !Number.isInteger(row.price)) return null;
  const link=bgDkLink(row.href), match=link&&BG_DK_PATH.exec(link.pathname), start=Date.parse(row.startsAt);
  if(!match || match[2]==="_" || Number(match[2])!==row.line || !Number.isFinite(start) || start<=now+30_000) return null;
  if(typeof row.matchup!=="string" || !row.matchup.length || row.matchup.length>180) return null;
  const event=league+"@"+start+"@"+row.matchup.toLowerCase().replace(/[^a-z0-9]/g,"");
  return [match[1],match[2],Math.min(start-30_000,now+BG_LIFETIME_MS),event];
}
async function bgDkSignedRow(row,league,key,now) {
  const v=bgDkSelection(row,league,now);
  if(!v) return null;
  const signature=bgDkHex(await crypto.subtle.sign("HMAC",key,BG_ENCODER.encode(JSON.stringify(["better-gamblers-dk-v1",...v]))));
  return {player:row.player,matchup:row.matchup,startsAt:row.startsAt,line:row.line,price:row.price,side:row.side,book:"DraftKings",href:bgDkLink(row.href).href,offer:{id:v[0],points:v[1],until:v[2],event:v[3],signature}};
}
async function bgDkProof(p,key,now) {
  return p && typeof p.id==="string" && /^\d{1,20}$/.test(p.id) && typeof p.points==="string" &&
    /^-?\d{1,6}(?:\.\d{1,6})?$/.test(p.points) && Number.isSafeInteger(p.until) &&
    p.until>now && p.until<=now+BG_LIFETIME_MS && typeof p.event==="string" &&
    /^(nfl|nba|nhl)@\d{10,15}@[a-z0-9]{2,180}$/.test(p.event) &&
    typeof p.signature==="string" && /^[0-9a-f]{64}$/.test(p.signature) &&
    await crypto.subtle.verify("HMAC",key,bgDkBytes(p.signature),BG_ENCODER.encode(JSON.stringify(["better-gamblers-dk-v1",p.id,p.points,p.until,p.event])));
}
async function bgDkBody(req) {
  const reader=req.body?.getReader();
  if(!reader) throw Error("missing body");
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let text="", size=0;
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>9000){await reader.cancel();throw Error("size");}
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  } finally { reader.releaseLock(); }
}
async function bgDraftKings(req,env,ctx,readProps,fetcher=fetch,now=Date.now) {
  const path=new URL(req.url).pathname;
  const feed=/^\/api\/draftkings-props\/(nba|nfl|nhl)$/.exec(path);
  if(!feed && path!=="/api/draftkings-slip") return null;
  const origin=req.headers.get("Origin");
  const reply=(data,status)=>bgDkReply(req,data,status);
  if(!bgDkOrigin(origin))return reply({status:"not_available"},403);
  if(!env.UNABATED_API_KEY)return reply({status:"not_available"},503);
  const key=await bgDkKey(env.UNABATED_API_KEY);
  if(feed) {
    if(req.method!=="GET")return reply({status:"not_available"},405);
    try {
      const related=new Request(new URL("/api/site-props/"+feed[1],req.url),{headers:req.headers});
      const res=await readProps(related,env,ctx);
      if(!res.ok)return reply({status:"not_available"},503);
      const data=await res.json();
      if(!Array.isArray(data.rows)) return reply({status:"not_available"},503);
      const current=now();
      const rows=(await Promise.all(data.rows.slice(0,200).map(row=>bgDkSignedRow(row,feed[1],key,current)))).filter(Boolean);
      return reply({league:feed[1],market:data.market,asOf:data.asOf,rows});
    } catch {return reply({status:"not_available"},503);}
  }
  if(req.method!=="POST" || !/^text\/plain(?:;|$)/i.test(req.headers.get("Content-Type")||""))return reply({status:"not_available"},405);
  let body;
  try{body=await bgDkBody(req);}catch{return reply({status:"invalid"},400);}
  const picks=body?.picks;
  if(!Array.isArray(picks)||picks.length<2||picks.length>20 || picks.some(p=>!p||typeof p!=="object"))return reply({status:"invalid"},400);
  const current=now(), valid=await Promise.all(picks.map(p=>bgDkProof(p,key,current)));
  if(valid.some(x=>!x))return reply({status:"refresh_required"},409);
  if(new Set(picks.map(p=>p.id)).size!==picks.length || new Set(picks.map(p=>p.event)).size!==picks.length)return reply({status:"not_supported"},422);
  try {
    const dest=new URL("https://data.unabated.com/deeplink");
    dest.searchParams.set("ids",picks.map(p=>p.id).join(","));
    dest.searchParams.set("points",picks.map(p=>p.points).join(","));
    const res=await fetcher(dest.href,{headers:{"X-Api-Key":env.UNABATED_API_KEY,"Accept":"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
    if(res.status===429)return reply({status:"try_later"},429);
    if(!res.ok)return reply({status:res.status<500?"not_supported":"not_available"},res.status<500?422:503);
    const d=(await res.json())?.data;
    const href=d?.status===0 && d.statusString==="full_support" && bgDkLink(d.url);
    return href?reply({status:"ready",href:href.href}):reply({status:"not_supported"},422);
  }catch{return reply({status:"not_available"},503);}
}
export {bgDraftKings};
