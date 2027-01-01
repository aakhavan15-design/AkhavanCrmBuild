import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRouteMapFilters} from '../server/routeMapAnalytics.mjs';

test('multi-select ERP filters retain distinct source codes and never interpolate into SQL',()=>{
 const f=parseRouteMapFilters({
  dateFrom:'2026-11-01',dateTo:'2026-11-22',
  salesRepIds:['SELLER-01','SELLER-02'],
  supervisorIds:['SUPER-1','SUPER-2'],
  supplierIds:['ZAMZAM','ZAMZAM','HYPE'],
  brandIds:['ZAMZAM'],customerCategoryIds:['WHOLESALE','COOP'],
  productIds:['001','002']
 });
 assert.deepEqual(f.repIds,['SELLER-01','SELLER-02']);
 assert.deepEqual(f.supervisorIds,['SUPER-1','SUPER-2']);
 assert.deepEqual(f.supplierIds,['ZAMZAM','HYPE']);
 assert.deepEqual(f.customerCategoryIds,['WHOLESALE','COOP']);
});
test('invalid report periods are rejected',()=>{
 assert.throws(()=>parseRouteMapFilters({dateFrom:'2026-11-30',dateTo:'2026-11-01'}));
 assert.throws(()=>parseRouteMapFilters({dateFrom:'2026-02-30',dateTo:'2026-03-01'}));
 assert.throws(()=>parseRouteMapFilters({dateFrom:'2024-01-01',dateTo:'2026-11-01'}));
});
test('invalid route ID and unreasonable filter cardinality fail closed',()=>{
 assert.throws(()=>parseRouteMapFilters({dateFrom:'2026-11-01',dateTo:'2026-11-22',routeIds:['some-random-id']}));
 assert.throws(()=>parseRouteMapFilters({dateFrom:'2026-11-01',dateTo:'2026-11-22',productIds:Array.from({length:41},(_,i)=>'P'+i)}));
});

import {createRouteCustomerDetailReader} from '../server/routeMapCustomerDetail.mjs';
import {createRouteMapAnalytics} from '../server/routeMapAnalytics.mjs';

function isolatedReader(answer) {
 class Request {
  parameters={};
  input(name,_type,value){this.parameters[name]=value;return this;}
  async query(statement){return {recordset:answer(statement,this.parameters)};}
 }
 return {sql:{Request,VarChar:()=>null,NVarChar:()=>null},run:(_auth,read)=>read({})};
}
const period=parseRouteMapFilters({dateFrom:'2026-11-01',dateTo:'2026-11-22'});
test('detail resolves the authorized route before binding its ERP source',async()=>{
 const routeId='11111111-1111-1111-1111-111111111111';
 const auth={tenantId:'tenant',userId:'actor'};
 const reader=createRouteCustomerDetailReader(isolatedReader((sql,params)=>{
  if(sql.includes('route.RouteId,route.RouteCode')){
   assert.equal(params.source,undefined);assert.equal(params.actor,auth.userId);
   return [{RouteId:routeId,SourceSystemCode:'ERP-A'}];
  }
  assert.equal(params.source,'ERP-A');
  if(sql.includes('AS HasInvoiceFeed')){assert.match(sql,/i.SourceSystemCode=@source/);return [{HasInvoiceFeed:0,HasVisitFeed:0}];}
  if(sql.includes('SELECT DISTINCT a.AccountId'))return [{AccountId:'c1',Name:'A'}];
  return [];
 }));
 const detail=await reader(auth,{routeId,filters:period});
 assert.equal(detail.customers[0].invoiceCount,null);
 assert.equal(detail.customers[0].visitCount,null);
 const absent=createRouteCustomerDetailReader(isolatedReader(()=>[]));
 assert.equal(await absent(auth,{routeId,filters:period}),null);
});
test('summary leaves a route with no corresponding ERP feed unknown',async()=>{
 const reader=createRouteMapAnalytics(isolatedReader(sql=>{
  if(sql.includes('AS HasVisitFeed')){
   assert.match(sql,/i.SourceSystemCode=r.SourceSystemCode/);
   return [{RouteId:'a',CustomerCount:1,HasVisitFeed:1,HasInvoiceFeed:1},{RouteId:'b',CustomerCount:1,HasVisitFeed:0,HasInvoiceFeed:0}];
  }
  if(sql.includes('FilteredInvoices AS'))assert.match(sql,/SELECT i.InvoiceMirrorId,i.AccountId,i.SourceSystemCode,i.SalesRepUserId/);
  return [];
 }));
 const {rows}=await reader.mapSummary({tenantId:'tenant',userId:'actor'},{filters:period,financeAllowed:true});
 assert.equal(rows[0].visitCount,0);assert.equal(rows[1].visitCount,null);
 assert.equal(rows[0].invoicedSales,0);assert.equal(rows[1].invoicedSales,null);
});
