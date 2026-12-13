const HOUR=3600000, DAY=24*HOUR;
const dayInLagos=(ms)=>new Date(ms+HOUR).toISOString().slice(0,10);
const sqlTimestamp=(ms)=>new Date(ms).toISOString().slice(0,19).replace('T',' ');
const dayStart=(date)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<'1970-01-01')return NaN;
  const ms=Date.parse(date+'T00:00:00+01:00');
  return Number.isFinite(ms)&&dayInLagos(ms)===date?ms:NaN;
};
export function customAdminDates(params,now=Date.now()){
  const from=params.get('from')||'',to=params.get('to')||'';
  const a=dayStart(from),b=dayStart(to);
  if(!Number.isFinite(a)||!Number.isFinite(b)||a>b||b-a>365*DAY||to>dayInLagos(now))return null;
  return {from,to,start:sqlTimestamp(a),end:sqlTimestamp(b+DAY),single:from===to};
}
