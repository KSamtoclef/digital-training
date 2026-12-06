import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {publishScheduled} from './worker.mjs';

test('scheduled publisher requires secret, sends one approved post per slot, and never repeats a sent post',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 db.prepare('INSERT INTO post_queue(kind,media_url,caption) VALUES(?,?,?)').run('photo','https://digital-training.pages.dev/social/poolside.jpg','Test caption');
 db.prepare('INSERT INTO post_queue(kind,caption) VALUES(?,?)').run('text','Second caption');
 const POSTS={prepare(sql){const s=db.prepare(sql);let a=[];const q={bind(...v){a=v;return q},async first(){return s.get(...a)},async run(){return {meta:s.run(...a)}}};return q}};
 const time=Date.parse('2026-12-06T08:00:00Z');let calls=0;
 const send=async(url,init)=>{calls++;assert.ok(url.endsWith('/sendPhoto'));const body=JSON.parse(init.body);assert.equal(body.chat_id,'@clefdigital1');assert.match(body.caption,/https:\/\/digital-training.pages.dev/);return Response.json({ok:true,result:{message_id:123}})};
 assert.equal((await publishScheduled({POSTS},time,send)).status,'not_configured');
 const env={POSTS,TELEGRAM_BOT_TOKEN:'test'};
 assert.equal((await publishScheduled(env,time+60000,send)).status,'outside_schedule');
 assert.equal((await publishScheduled(env,time,send)).status,'sent');
 assert.equal((await publishScheduled(env,time,send)).status,'empty_or_already_processed');assert.equal(calls,1);
 assert.equal(db.prepare("SELECT COUNT(*) AS c FROM post_queue WHERE status='queued'").get().c,1);db.close();
});
