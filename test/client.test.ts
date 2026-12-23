import test from "node:test";
import assert from "node:assert/strict";
import { ParallaxClient } from "@nodak-tech/parallax-cms-client";
import { readFile } from "node:fs/promises";
import { buildSchema, parse, validate } from "graphql";
test("collection pages request saved order and tag-filtered counts for numbered pages or load more",async()=>{
  const requests:{query:string;variables:Record<string,unknown>}[]=[];
  const mock=async(url:string|URL|Request,init?:RequestInit)=>{
    if(String(url).endsWith("/token"))return Response.json({access_token:"fixture-token",expires_in:3600});
    requests.push(JSON.parse(String(init?.body)));
    return Response.json({data:{articles:{items:[{id:"article-3",title:"Third story"}],total:5,limit:2,offset:2,hasMore:true}}});
  };
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:mock as typeof fetch});
  const result=await client.collectionArticles({collectionId:"11111111-1111-4111-8111-111111111111",tag:"IPA",page:2,pageSize:2});
  assert.deepEqual(requests[0].variables,{collectionId:"11111111-1111-4111-8111-111111111111",tag:"IPA",limit:2,offset:2});
  assert.match(requests[0].query,/articles\(collectionId:\$collectionId/);
  assert.doesNotMatch(requests[0].query,/sort|orderBy/);
  assert.equal(result.page,2);assert.equal(result.totalPages,3);assert.equal(result.hasMore,true);
  assert.equal(result.items[0].title,"Third story");
});
test("consumer renews before expiry and shares concurrent token requests",async()=>{
  let now=0, issued=0, queries=0;
  const mock=async(url:string|URL|Request)=>{
    if(String(url).endsWith("/token")){issued++;return Response.json({access_token:`token-${issued}`,expires_in:3600});}
    queries++;return Response.json({data:{ok:true}});
  };
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:mock as typeof fetch,now:()=>now});
  await Promise.all([client.query("{ok}"),client.query("{ok}")]);assert.equal(issued,1);
  now=3500_000;await client.query("{ok}");assert.equal(issued,1);
  now=3541_000;await Promise.all([client.query("{ok}"),client.query("{ok}")]);assert.equal(issued,2);assert.equal(queries,5);
});

test("collection page boundaries fail before authentication or network access",async()=>{
  let calls=0;
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async()=>{calls++;throw new Error("Unexpected network request");}) as typeof fetch});
  const collectionId="11111111-1111-4111-8111-111111111111";
  for(const options of [{page:0},{page:1.5},{page:Infinity},{pageSize:0},{pageSize:101},{pageSize:NaN},{page:1_000_002,pageSize:1}]) {
    await assert.rejects(client.collectionArticles({collectionId,...options}),/Page must|Page size must|Offset exceeds/);
  }
  assert.equal(calls,0);
});

test("empty collection defaults preserve authoritative count metadata",async()=>{
  const requests:Record<string,unknown>[]=[];
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async(url,init)=>{
    if(String(url).endsWith("/token"))return Response.json({access_token:"fixture-token",expires_in:3600});
    const {variables}=JSON.parse(String(init?.body));requests.push(variables);
    return Response.json({data:{articles:{items:[],total:0,limit:variables.limit,offset:variables.offset,hasMore:false}}});
  }) as typeof fetch});
  const result=await client.collectionArticles({collectionId:"11111111-1111-4111-8111-111111111111"});
  assert.deepEqual(requests[0],{collectionId:"11111111-1111-4111-8111-111111111111",tag:"",limit:24,offset:0});
  assert.equal(result.page,1);assert.equal(result.totalPages,0);assert.equal(result.hasMore,false);
});
test("event pages request event-time order, the chosen window and numbered pages",async()=>{
  const requests:{query:string;variables:Record<string,unknown>}[]=[];
  const mock=async(url:string|URL|Request,init?:RequestInit)=>{
    if(String(url).endsWith("/token"))return Response.json({access_token:"fixture-token",expires_in:3600});
    requests.push(JSON.parse(String(init?.body)));
    return Response.json({data:{events:{items:[{id:"event-1",title:"Fall Classic",startsAt:"2026-11-21T17:45:00.000Z",timezone:"America/Chicago"}],total:7,limit:3,offset:3,hasMore:true}}});
  };
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:mock as typeof fetch});
  const applicationId="11111111-1111-4111-8111-111111111111";
  const result=await client.events({applicationId,when:"upcoming",tag:"home",page:2,pageSize:3});
  assert.deepEqual(requests[0].variables,{applicationId,when:"UPCOMING",direction:null,tag:"home",limit:3,offset:3});
  assert.match(requests[0].query,/events\(applicationId:\$applicationId,when:\$when/);
  assert.match(requests[0].query,/startsAt endsAt timezone allDay registrationUrl venue\{name address city region postalCode\}/);
  assert.equal(result.page,2);assert.equal(result.totalPages,3);assert.equal(result.items[0].timezone,"America/Chicago");
  await client.events({direction:"asc"});
  assert.deepEqual(requests[1].variables,{applicationId:null,when:"ALL",direction:"ASC",tag:"",limit:24,offset:0});
  for(const options of [{page:0},{pageSize:101},{page:1_000_002,pageSize:1}])await assert.rejects(client.events(options),/Page must|Page size must|Offset exceeds/);
  assert.equal(requests.length,2);
});

test("image metadata lookup sends ids in order and keeps null entries",async()=>{
  const requests:{query:string;variables:Record<string,unknown>}[]=[];
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async(url,init)=>{
    if(String(url).endsWith("/token"))return Response.json({access_token:"fixture-token",expires_in:3600});
    requests.push(JSON.parse(String(init?.body)));
    return Response.json({data:{imagesByIds:[{id:"a",alt:"Deck",title:"Deck",width:4,height:3},null]}});
  }) as typeof fetch});
  const result=await client.images(["a","b"]);
  assert.deepEqual(requests[0].variables,{ids:["a","b"]});
  assert.match(requests[0].query,/imagesByIds\(ids:\$ids\)\{id title alt description tags credit license licenseUrl takenAt location camera lens latitude longitude width height mimeType createdAt updatedAt url sizes\{width height url\}\}/);
  assert.equal(result[0]?.alt,"Deck");assert.equal(result[1],null);
});

test("image metadata lookup bounds fail before network access",async()=>{
  let calls=0;
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async()=>{calls++;throw new Error("Unexpected network request");}) as typeof fetch});
  assert.deepEqual(await client.images([]),[]);
  await assert.rejects(client.images(Array.from({length:101},(_,i)=>String(i))),/at most 100/);
  assert.equal(calls,0);
});

test("event() and collection() read one item by application and slug, and return null when missing",async()=>{
  const requests:{query:string;variables:Record<string,unknown>}[]=[];
  let reply:unknown={event:{id:"event-1",title:"Fall Classic",content:"# Puck drop",timezone:"America/Chicago",socialImage:null}};
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async(url,init)=>{
    if(String(url).endsWith("/token"))return Response.json({access_token:"fixture-token",expires_in:3600});
    requests.push(JSON.parse(String(init?.body)));
    return Response.json({data:reply});
  }) as typeof fetch});
  const event=await client.event({applicationId:"app-1",slug:"fall-classic"});
  assert.deepEqual(requests[0].variables,{applicationId:"app-1",slug:"fall-classic"});
  assert.match(requests[0].query,/event\(applicationId:\$applicationId,slug:\$slug\)\{[^}]*content seoTitle seoDescription seoTags startsAt endsAt timezone allDay registrationUrl/);
  assert.equal(event?.content,"# Puck drop");
  reply={event:null};
  assert.equal(await client.event({applicationId:"app-1",slug:"gone"}),null);

  reply={collection:{id:"collection-1",applicationId:"app-1",name:"News",slug:"news"}};
  const collection=await client.collection({applicationId:"app-1",slug:"news"});
  assert.deepEqual(requests[2].variables,{applicationId:"app-1",slug:"news"});
  assert.match(requests[2].query,/collection\(applicationId:\$applicationId,slug:\$slug\)\{id applicationId name slug\}/);
  assert.equal(collection?.id,"collection-1");
  reply={collection:null};
  assert.equal(await client.collection({applicationId:"app-1",slug:"gone"}),null);
});

test("event() and collection() say which argument is missing before any network access",async()=>{
  let calls=0;
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async()=>{calls++;throw new Error("Unexpected network request");}) as typeof fetch});
  await assert.rejects(client.event({applicationId:"",slug:"fall-classic"}),/event\(\) needs applicationId: the application's ID from Applications in the CMS, not its client ID/);
  await assert.rejects(client.event({applicationId:"app-1",slug:""}),/event\(\) needs the event's slug/);
  await assert.rejects(client.collection({applicationId:"",slug:"news"}),/collection\(\) needs applicationId/);
  await assert.rejects(client.collection({applicationId:"app-1",slug:""}),/collection\(\) needs the collection's slug/);
  await assert.rejects(client.event(undefined as never),/event\(\) needs applicationId/);
  assert.equal(calls,0);
});

test("every query the client sends is valid against the website schema",async()=>{
  // schema/website.graphql is the part of the CMS schema that application credentials can read.
  // The CMS repository runs this client's queries against its full schema too, so the two can't drift apart.
  const schema=buildSchema(await readFile(new URL("../schema/website.graphql",import.meta.url),"utf8"));
  const queries:string[]=[];
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async(url,init)=>{
    if(String(url).endsWith("/token"))return Response.json({access_token:"fixture-token",expires_in:3600});
    queries.push(JSON.parse(String(init?.body)).query);
    return Response.json({data:{articles:{items:[],total:0,limit:1,offset:0,hasMore:false},events:{items:[],total:0,limit:1,offset:0,hasMore:false},article:null,event:null,collection:null,imagesByIds:[],sharedImageFolders:[{id:"f",name:"Mission Archive"}],folderImages:{items:[],total:0,limit:1,offset:0,hasMore:false}}});
  }) as typeof fetch});
  await client.collectionArticles({collectionId:"c"});
  await client.article({applicationId:"a",slug:"s"});
  await client.events({applicationId:"a"});
  await client.event({applicationId:"a",slug:"s"});
  await client.collection({applicationId:"a",slug:"s"});
  await client.images(["i"]);
  await client.folderImages({folder:"mission archive"});
  await client.folderImages({folderId:"f",tags:["game day"],match:"any",year:2026,location:"Rink",timeZone:"America/Chicago",includeFilters:true});
  assert.equal(queries.length,9);
  for(const query of queries)assert.deepEqual(validate(schema,parse(query)).map(e=>e.message),[],query);
});

test("folderImages() pages a shared folder by id, or finds it by name first",async()=>{
  const requests:{query:string;variables:Record<string,unknown>}[]=[];
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async(url,init)=>{
    if(String(url).endsWith("/token"))return Response.json({access_token:"fixture-token",expires_in:3600});
    const body=JSON.parse(String(init?.body));requests.push(body);
    if(body.query.includes("sharedImageFolders"))return Response.json({data:{sharedImageFolders:[{id:"folder-1",name:"Mission Archive"}]}});
    return Response.json({data:{folderImages:{items:[{id:"a",takenAt:"2025-02-01T00:00:00.000Z",createdAt:"2026-12-01T00:00:00.000Z"}],total:30,limit:12,offset:12,hasMore:true}}});
  }) as typeof fetch});
  const byId=await client.folderImages({folderId:"folder-1",page:2,pageSize:12});
  assert.deepEqual(requests[0].variables,{folderId:"folder-1",limit:12,offset:12});
  assert.match(requests[0].query,/folderImages\(folderId:\$folderId,limit:\$limit,offset:\$offset\)/);
  assert.match(requests[0].query,/description tags credit license licenseUrl takenAt location camera lens latitude longitude/);
  assert.doesNotMatch(requests[0].query,/filter/,"a plain listing names nothing an older CMS lacks");
  assert.equal(byId.page,2);assert.equal(byId.totalPages,3);assert.equal(byId.hasMore,true);
  await client.folderImages({folder:"  mission ARCHIVE "});
  assert.match(requests[1].query,/sharedImageFolders/);
  assert.deepEqual(requests[2].variables,{folderId:"folder-1",limit:24,offset:0});
  await assert.rejects(client.folderImages({folder:"Team photos"}),/No folder named "Team photos" is shared with this application.*Share with websites/);
  const before=requests.length;
  await assert.rejects(client.folderImages({} as {folderId:string}),/needs folderId, or the folder's name/);
  for(const options of [{page:0},{pageSize:101},{page:1_000_002,pageSize:1}])await assert.rejects(client.folderImages({folderId:"f",...options}),/Page must|Page size must|Offset exceeds/);
  assert.equal(requests.length,before);
});

test("changing the options object later does not change the checked CMS address",async()=>{
  const requested:string[]=[];
  const options={url:"https://cms.example/",clientId:"test",clientSecret:"secret",fetch:(async(url)=>{
    requested.push(String(url));
    return Response.json(String(url).endsWith("/token")?{access_token:"fixture-token",expires_in:3600}:{data:{ok:true}});
  }) as typeof fetch};
  const client=new ParallaxClient(options);
  assert.equal(options.url,"https://cms.example/","the caller's object is left alone");
  options.url="http://cms.example";
  await client.query("{ok}");
  assert.deepEqual(requested,["https://cms.example/api/auth/oauth2/token","https://cms.example/api/graphql"]);
});

test("the CMS address must be https, or http on this machine, before any credential is sent",()=>{
  let calls=0;
  const create=(url:string)=>new ParallaxClient({url,clientId:"test",clientSecret:"secret",fetch:(async()=>{calls++;throw new Error("Unexpected network request");}) as typeof fetch});
  for(const url of ["https://cms.example","https://cms.example/","HTTPS://cms.example:8443","http://localhost:3000","http://127.0.0.1:3000","http://[::1]:3000"]) assert.doesNotThrow(()=>create(url),url);
  for(const url of ["http://cms.example","HTTP://cms.example","http://localhost.cms.example","http://localhost@cms.example","http://192.168.1.20:3000","http://0.0.0.0:3000","ftp://cms.example","localhost:3000"]) {
    assert.throws(()=>create(url),/must start with https:\/\/.*localhost/,url);
  }
  for(const url of ["","cms.example","/cms",undefined as unknown as string]) assert.throws(()=>create(url),/missing or not a valid address/,String(url));
  assert.equal(calls,0);
});

test("folderImages() filters by tag, year and location and returns the choices for a filter panel",async()=>{
  const requests:{query:string;variables:Record<string,unknown>}[]=[];
  const filters={tags:[{value:"game day",count:3}],years:[{value:2026,count:2}],locations:[{value:"Ralph Engelstad Arena",count:2}]};
  const client=new ParallaxClient({url:"http://localhost:3000",clientId:"test",clientSecret:"secret",fetch:(async(url,init)=>{
    if(String(url).endsWith("/token"))return Response.json({access_token:"fixture-token",expires_in:3600});
    const body=JSON.parse(String(init?.body));requests.push(body);
    return Response.json({data:{folderImages:{items:[{id:"a",tags:["game day"]}],total:3,limit:2,offset:0,hasMore:true,...(body.query.includes("filters{")?{filters}:{})}}});
  }) as typeof fetch});
  const page=await client.folderImages({folderId:"f",pageSize:2,tags:["game day","veterans"],year:2026,location:"Ralph Engelstad Arena",timeZone:"America/Chicago",includeFilters:true});
  assert.deepEqual(requests[0].variables,{folderId:"f",limit:2,offset:0,filter:{tags:["game day","veterans"],year:2026,location:"Ralph Engelstad Arena",timeZone:"America/Chicago"}});
  assert.match(requests[0].query,/\$filter:FolderImageFilter\)\{folderImages\(folderId:\$folderId,limit:\$limit,offset:\$offset,filter:\$filter\)/);
  assert.match(requests[0].query,/filters\{tags\{value count\} years\{value count\} locations\{value count\}\}/);
  // With includeFilters: true the type has filters without a check.
  assert.deepEqual(page.filters.years,[{value:2026,count:2}]);
  assert.deepEqual([page.items[0].tags,page.totalPages,page.hasMore],[["game day"],2,true]);

  // "any" becomes the schema's ANY; "all" is the default and is not sent.
  await client.folderImages({folderId:"f",tags:["a","b"],match:"any"});
  assert.deepEqual(requests[1].variables.filter,{tags:["a","b"],match:"ANY"});
  assert.doesNotMatch(requests[1].query,/filters\{/);
  await client.folderImages({folderId:"f",tags:["a"],match:"all"});
  assert.deepEqual(requests[2].variables.filter,{tags:["a"]});
  // Empty parts are no filter, so the query stays the plain one.
  const plain=await client.folderImages({folderId:"f",tags:[],location:"  ",timeZone:"America/Chicago"});
  assert.deepEqual(requests[3].variables,{folderId:"f",limit:24,offset:0});
  assert.equal("filters" in plain,false);
  // The choices alone, with the time zone that decides each photo's year.
  await client.folderImages({folderId:"f",timeZone:"America/Chicago",includeFilters:true});
  assert.deepEqual(requests[4].variables.filter,{timeZone:"America/Chicago"});
  await client.folderImages({folderId:"f",includeFilters:true});
  assert.equal("filter" in requests[5].variables,false);
  assert.match(requests[5].query,/filters\{/);

  const before=requests.length;
  await assert.rejects(client.folderImages({folderId:"f",tags:"game day" as never}),/tags must be an array of tag names/);
  await assert.rejects(client.folderImages({folderId:"f",tags:Array.from({length:11},(_,i)=>`t${i}`)}),/at most 10 tags, and 11 were passed/);
  await assert.rejects(client.folderImages({folderId:"f",match:"ANY" as never}),/match must be "all"/);
  for(const year of [1799,2026.5,"2026" as never])await assert.rejects(client.folderImages({folderId:"f",year}),/year must be a whole year from 1800 to 2200/);
  // A website fills these from its page address, so a value of the wrong type or size is refused here, not sent on.
  for(const tags of [[""],["  "],["x".repeat(81)]])await assert.rejects(client.folderImages({folderId:"f",tags}),/Each tag must be 1 to 80 characters/);
  for(const location of [["Fargo"],{$ne:""},7])await assert.rejects(client.folderImages({folderId:"f",location:location as never}),/location must be one location as text/);
  await assert.rejects(client.folderImages({folderId:"f",location:"x".repeat(301)}),/location is longer than 300 characters/);
  for(const timeZone of [["UTC"],{},"x".repeat(101)])await assert.rejects(client.folderImages({folderId:"f",timeZone:timeZone as never,includeFilters:true}),/timeZone must be an IANA time zone name/);
  assert.equal(requests.length,before);
});
