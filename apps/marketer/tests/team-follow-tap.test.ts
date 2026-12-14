import { test } from "node:test";
import assert from "node:assert/strict";
import { trackingDestination, notificationDestination } from "../src/live/storefront/notificationDestination.ts";
import { createFollowInbox, parseFollowTap, resolveFollowTap } from "../src/live/supervisor/followTap.ts";

const notice = "b351c2f0-cf12-4a81-b0d4-0dd83644f196";
const binding = "cd055f5b-1b14-44fc-b040-089b7acafaaf";
const record = "26b49312-5090-4b9d-9b51-fcd61ec8a553";
const team = "6a3b11b6-a445-47d2-911b-eecf4cba3d82";
const destination = "/marketer.html?notification=1&team_notice=" + notice;
const uri = (url = destination) => "naturecare-supervisor://tracking?binding=" + binding + "&destination=" + encodeURIComponent(url);
const tap = { notice, binding };
const owner = "sup";
const device = {owner, binding, id:"install"};
const allowed = { active: () => true, device: async () => device, unlock: async () => true,
  resolve: async (install: string) => { assert.equal(install, device.id); return { team, record }; } };

test("only the unambiguous supervisor follow-up intent is eligible, without a second generic tap", () => {
  assert.deepEqual(parseFollowTap(uri()),tap);
  assert.equal(notificationDestination(destination),null);
  assert.equal(trackingDestination(uri(),"supervisor"),null);
  assert.equal(trackingDestination(uri() + "&order=" + record,"supervisor"),null);
  assert.equal(trackingDestination(uri(),"marketer"),null);
  for (const bad of [uri().replace("supervisor","marketer"),uri().replace("tracking","other"),uri().replace(binding,"stale"),
    uri() + "&binding=" + binding, uri() + "&order=" + record, uri(destination + "&order=" + record),
    uri(destination + "&team_notice=" + record), uri(destination.replace(notice,"bad")),
    uri("https://example.test" + destination), uri("/captain.html?team_notice=" + notice)]) assert.equal(parseFollowTap(bad),null);
  assert.deepEqual(trackingDestination(uri("/marketer.html?notification=1"),"supervisor")?.destination,{kind:"activity"});
  assert.deepEqual(trackingDestination(uri("/marketer.html?notification=1&order="+record),"supervisor")?.destination,{kind:"order",id:record});
});

test("a later personal notification for the same binding supersedes a pending follow-up", () => {
  const box = createFollowInbox();
  box.accept(uri(),true);
  box.accept("naturecare-supervisor://other");
  box.accept(uri("/marketer.html?notification=1").replace(binding,team));
  assert.deepEqual(box.current(),tap);
  box.accept(uri("/marketer.html?notification=1"));
  assert.equal(box.current(),null);
  box.accept(uri(),true);
  assert.equal(box.current(),null);
});

test("the supervisor preview and regular package cannot consume each other's taps", () => {
  const previous = process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL;
  const preview = (value: string) => value.replace("supervisor:", "supervisor-preview:");
  const bell = uri("/marketer.html?notification=1");
  try {
    delete process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL;
    assert.equal(parseFollowTap(preview(uri())),null);
    assert.equal(trackingDestination(preview(bell),"supervisor"),null);
    process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL = "supervisor-preview";
    assert.deepEqual(parseFollowTap(preview(uri())),tap);
    assert.deepEqual(trackingDestination(preview(bell),"supervisor")?.destination,{kind:"activity"});
    assert.equal(parseFollowTap(uri()),null);
    assert.equal(trackingDestination(bell,"supervisor"),null);
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL;
    else process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL = previous;
  }
});

test("cold start and warm taps wait at the app gate, without replay or superseding a newer event", () => {
  const box = createFollowInbox();
  box.accept(uri(),true);
  const first = box.current()!;
  assert.deepEqual(first,tap);
  let emitted = 0;
  const off = box.subscribe(() => emitted++);
  box.accept(uri());
  assert.equal(box.current(),first);
  assert.equal(emitted,0);
  box.accept(uri().replace(notice,record));
  box.discard(first);
  box.accept(uri(),true);
  assert.deepEqual(box.current(),{notice:record,binding});
  assert.equal(emitted,1);
  off();
  box.discard(box.current()!);
  assert.equal(box.current(),null);
  box.accept(uri(),true);
  assert.equal(box.current(),null);
});

test("binding, session and wallet lock are required before lookup, then checked for stale responses", async () => {
  assert.deepEqual(await resolveFollowTap(tap,owner,allowed),{team,record});
  let attempts = 0;
  const never = { ...allowed, resolve: async () => { attempts++; return null; } };
  assert.equal(await resolveFollowTap(tap,"other",never),"ignore");
  assert.equal(await resolveFollowTap({...tap,binding:team},owner,never),"ignore");
  assert.equal(await resolveFollowTap(tap,owner,{...never,unlock:async()=>false}),"ignore");
  assert.equal(await resolveFollowTap(tap,owner,{...never,active:()=>false}),"ignore");
  assert.equal(attempts,0);
  assert.equal(await resolveFollowTap(tap,owner,{...allowed,resolve:async()=>null}),"bell");
  assert.equal(await resolveFollowTap(tap,owner,{...allowed,resolve:async()=>{throw Error("offline");}}),"bell");
  let reads = 0;
  assert.equal(await resolveFollowTap(tap,owner,{...allowed,device:async()=>reads++ ? {...device,owner:"other"} : device}),"ignore");
  let mounted = true;
  assert.equal(await resolveFollowTap(tap,owner,{...allowed,active:()=>mounted,resolve:async()=>{mounted=false;return {team,record};}}),"ignore");
});
