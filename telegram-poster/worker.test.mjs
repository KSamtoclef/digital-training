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

test('photo and video album sends one caption and clickable CTA and records first message',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const members=[{type:'photo',media:'https://digital-training.pages.dev/social/beach.jpg'},{type:'video',media:'https://digital-training.pages.dev/social/ocean.mp4'}];
 db.prepare('INSERT INTO post_queue(kind,media_url,caption) VALUES(?,?,?)').run('photo',JSON.stringify(members),'Beach moments');
 const POSTS={prepare(sql){const s=db.prepare(sql);let a=[];const q={bind(...v){a=v;return q},async first(){return s.get(...a)},async run(){return {meta:s.run(...a)}}};return q}};
 const result=await publishScheduled({POSTS,TELEGRAM_BOT_TOKEN:'test'},Date.parse('2026-12-06T08:00:00Z'),async(url,init)=>{
   assert.ok(url.endsWith('/sendMediaGroup'));const body=JSON.parse(init.body);assert.equal(body.media.length,2);assert.match(body.media[0].caption,/digital-training.pages.dev/);assert.equal(body.media[1].caption,undefined);assert.equal(body.reply_markup,undefined);return Response.json({ok:true,result:[{message_id:42},{message_id:43}]});
 });
 assert.equal(result.message_id,42);assert.equal(db.prepare('SELECT status FROM post_queue').get().status,'sent');db.close();
});
