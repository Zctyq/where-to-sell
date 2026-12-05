import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./bundle.mjs";

const { demoAnalyze, getSample } = await loadModule("lib/demo.ts");
const { reviewQuotes, archivedCheck, quoteKey, applyQuoteCaveats } = await loadModule("lib/quote-review.ts");
const { compareMarkets } = await loadModule("lib/market.ts");
const { reviewRound, trialResult, compareSpare, validPeriod, restoreDecisionNotes, profitAfterSpare } = await loadModule("lib/trial-review.ts");
const { handleQuoteCheck } = await loadModule("lib/live/quote-check.ts");
const fan = () => demoAnalyze(getSample("fan").product, ["SG", "MY"]);
const storeUrl = "https://www.zooplus.de/shop/katzen/fressnapf/katzentraenke/brunnen/1169352?activeVariant=1169352.0";

test("removing one influential quote changes the preferred country, preserving the source and duplicate fallback", () => {
  const plan = fan();
  plan.markets[0].checkoutPrice = 39;
  const original = plan.evidence.find((e) => e.country === "SG" && e.kind === "price");
  const item = { ...original, id:"SG-premium", product:"premium", price:{ currency:"USD", amount:59, shipping:"included" } };
  plan.evidence.push(item);
  const row = reviewQuotes(plan)[0];
  assert.equal(row.item.id, item.id);
  assert.equal(row.included.first, "新加坡");
  assert.equal(row.excluded.first, "马来西亚");
  assert.equal(row.excluded.high,35.92);
  const key = quoteKey(item);
  item.price.sellerExcluded = true;
  assert.equal(compareMarkets(plan).preferred.market.candidate.country, "MY");
  assert.equal(quoteKey(item),key);
  assert.equal(reviewQuotes(plan)[0].included.first,"新加坡");
  item.price.sellerExcluded = false;
  plan.evidence.push({...item,id:"same-sku",price:{...item.price,amount:61}});
  assert.equal(reviewQuotes(plan).find((r)=>r.item.id===item.id).excluded.high,61);
  item.price.referenceOnly = true;
  assert.equal(reviewQuotes(plan).find((r)=>r.item.id===item.id).eligible,false);
});

test("trial feedback can reverse the original choice, including reserves, actual refunds and no-order periods", () => {
  const p=fan(), round={start:"2026-12-01",end:"2026-12-04",initialMarket:"新加坡",minimum:5,
    entries:{SG:{currency:"USD",orders:10,refunds:0,fulfillmentTotal:130},MY:{currency:"USD",orders:10,refunds:0,fulfillmentTotal:70}}};
  const r=reviewRound(p,round);
  assert.deepEqual(r.leaders,["马来西亚"]);
  assert.deepEqual(r.rows.map((x)=>x.gap),[-3,2]);
  assert.equal(round.initialMarket,"新加坡");
  const sg=p.markets[0], base=round.entries.SG;
  assert.equal(trialResult(sg,{...base,orders:1,fulfillmentTotal:4},5).state,"observe");
  assert.equal(trialResult(sg,{...base,orders:1,refunds:2},5).state,"invalid");
  assert.equal(trialResult(sg,{...base,orders:0,fulfillmentTotal:10},5).unitProfit,null);
  assert.equal(trialResult(sg,{...base,orders:2.4},5).state,"incomplete");
  assert.equal(trialResult(sg,{...base,refunds:1},5).state,"incomplete");
  const settled=trialResult(sg,{...base,refunds:1,refundLoss:30},5);
  assert.equal(settled.net,9);
  assert.equal(settled.unitProfit,0);
  assert.equal(settled.gap,-4);
  assert.equal(trialResult(sg,{...base,currency:"EUR"},5).state,"currency");
  assert.equal(validPeriod("2026-02-31","2026-12-04","2026-12-05"),false);
  assert.equal(validPeriod("2026-12-05","2026-12-06","2026-12-05"),false);
});

test("restored rounds keep orders and refunds and never reuse a retired spending value as shipping", () => {
  const market = fan().markets[0];
  const old = { currency: "USD", orders: 10, refunds: 0, spend: 90 };
  const notes = restoreDecisionNotes({ rounds: [{ entries: { SG: old } }] });
  const entry = notes.rounds[0].entries.SG;
  assert.equal("spend" in entry, false);
  assert.equal(entry.fulfillmentTotal, undefined);
  assert.equal(trialResult(market, entry, 5).unitProfit, 10);
  assert.equal(trialResult(market, { ...entry, fulfillmentTotal: 0 }, 5).unitProfit, 14);
});

test("thresholds use comparable per-order costs and handle zero, never cheaper, and missing inputs", () => {
  const base={currency:"EUR",unit:2,packedShipping:0,serviceShipping:8,incidence:10};
  assert.deepEqual(compareSpare(base),{packed:2,onClaim:10,threshold:20,expected:1,difference:1});
  assert.equal(compareSpare({...base,incidence:20}).difference,0);
  assert.equal(compareSpare({...base,incidence:30}).difference,-1);
  assert.equal(compareSpare({...base,unit:null}),null);
  assert.equal(compareSpare({...base,unit:0,serviceShipping:0}).threshold,null);
  assert.ok(compareSpare({...base,packedShipping:10}).threshold>100);
  assert.equal(compareSpare({...base,incidence:101}).expected,null);
  assert.equal(profitAfterSpare(fan().markets[0],2),8);
});

const request = (url = storeUrl) => new Request("https://batchhop.example/api/quote-check",{method:"POST",
  body:JSON.stringify({title:"Fountain",product:"Fountain SKU 22",country:"DE",language:"de",url,quote:"Retail specs",specs:[]})});
test("a confirmed capacity holds the disputed model for review in restored plans while preserving a seller's choice",()=>{
  const p=fan(), row=p.evidence.find((e)=>e.kind==="price");
  row.url=storeUrl;
  const product={confirmedSpecs:["2.5 L，不锈钢机身"],answers:{}};
  const held=applyQuoteCaveats(p,product);
  const heldRow=held.evidence.find((e)=>e.id===row.id);
  assert.equal(heldRow.price.reviewPending,true);
  assert.equal(reviewQuotes(held).find((r)=>r.item.id===row.id).eligible,true);
  const n=compareMarkets(held).assessments[0].sampleCount;
  heldRow.price.sellerExcluded=false;
  assert.equal(compareMarkets(applyQuoteCaveats(held,product)).assessments[0].sampleCount,n+1);
  assert.equal(applyQuoteCaveats(p,{confirmedSpecs:[],answers:{}}),p);
});

test("unconfigured searches distinguish the documented conflict from similarly named or accessory URLs",async()=>{
  const data=await (await handleQuoteCheck(request(),{})).json();
  assert.equal(data.status,"conflict");
  assert.equal(data.sources.length,3);
  assert.ok(data.sources.every((s)=>s.origin==="archive"));
  assert.equal(archivedCheck(storeUrl.replace("1169352.0","1169352.2")),null);
  const unknown=await (await handleQuoteCheck(request("https://other.example/22"),{})).json();
  assert.equal(unknown.status,"unresolved");
  assert.deepEqual(unknown.sources,[]);
});

test("live verification only attaches verbatim evidence from independent search result URLs",async(t)=>{
  let fakeExcerpt=false;
  const supported="Model 22 has a 2 litre reservoir.";
  const endpoint="https://maker.example/models/22";
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    if(String(url).includes("tavily"))return Response.json({results:[
      {url:"https://retail.example/repost",title:"Same retail source",content:"Unrelated"},
      {url:endpoint,title:"Maker specifications",content:supported}]});
    const name=JSON.parse(init.body).text.format.name;
    const value=name==="quote_verification_queries"?{queries:["Modell 22 Füllmenge"]}:
      {status:"supported",reason:"厂商列出了这一型号的容量。",citations:[{id:"1",excerpt:fakeExcerpt?"invented value":supported}]};
    return Response.json({status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(value)}]}]});
  });
  const env={ARK_API_KEY:"test",TAVILY_API_KEY:"test"};
  const run=async()=> (await handleQuoteCheck(request("https://retail.example/item"),env)).json();
  const a=await run();
  assert.equal(a.status,"supported");assert.equal(a.sources[0].url,endpoint);
  const input=await request("https://retail.example/item").json();
  const exact=await handleQuoteCheck(new Request("https://batchhop.example/api/quote-check",{method:"POST",
    body:JSON.stringify({...input,product:"Fountain 910-006559"})}),env);
  const guarded=await exact.json();
  assert.equal(guarded.status,"unresolved");assert.match(guarded.reason,/910-006559/);
  assert.equal(guarded.sources[0].origin,"lead");
  fakeExcerpt=true;
  const b=await run();
  assert.equal(b.status,"unresolved");assert.ok(!JSON.stringify(b).includes("invented value"));
});
