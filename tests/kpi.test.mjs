import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate} from '../worker/kpi.ts';

const row=(extra={})=>({nature:'meeting',channel:'email',sent:'2026-11-01',first:null,relances:0,rating:null,accepted:0,refused:0,held:null,meeting_rating:null,updated_at:'2026-11-01',...extra});
test('Une demande de rendez-vous par email reste une sollicitation',()=>{
  const m=calculate([row({relances:2})],'2026-11-27',15);
  assert.deepEqual([m.total,m.email,m.meetings,m.reminders,m.answered,m.medianResponse,m.medianWaiting,m.pastThreshold],[1,1,1,2,0,null,26,1]);
});
test('Le délai exclut les attentes et la satisfaction exclut les réponses non évaluées',()=>{
  const m=calculate([row({first:'2026-11-03',rating:'bad',refused:1}),row({first:'2026-11-10'}),row({first:'2026-11-05',rating:'good',held:'2026-11-15',accepted:1,meeting_rating:'bad'}),row()],'2026-11-27',15);
  assert.deepEqual([m.responseRate,m.medianResponse,m.satisfaction,m.good,m.bad,m.unevaluated,m.waiting,m.refused,m.accepted,m.held,m.meetingsBad],[.75,4,.5,1,1,1,1,1,1,1,1]);
});
test('Une cohorte vide ne produit ni taux ni délai',()=>{
  const m=calculate([],'2026-11-27',15);
  assert.deepEqual([m.responseRate,m.satisfaction,m.medianResponse,m.medianWaiting],[null,null,null,null]);
});
