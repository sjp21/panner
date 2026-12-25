// THROWAWAY. Logs what Live reports, so the design can be checked against it. Reads only.
// TOLD  = Live sent a notification.   FOUND = nobody told us; we noticed by looking.
autowatch = 0; inlets = 1; outlets = 2; // 0: instruction text, 1: status text

var LOOK_MS = 400, QUIET_MS = 700, MAX_TRACKS = 12;
var STEPS = [
  "Touch nothing for 3 seconds",
  "Add two locators",
  "Rename the first locator to Chorus",
  "Drag the second locator somewhere else",
  "Delete the second locator, then undo",
  "Switch Loop off. Move the loop brace, then resize it. Switch Loop on",
  "Click each once: track One, the group, a return, the Master",
  "Raise Send A on track One. Then raise Send A on the group",
  "Drag track One's pan slowly. Hold still 2 seconds before letting go",
  "Click track One's pan, type 31L, press Enter",
  "Drag the clip on track One to a later bar",
  "Drag the clip's right edge in, then its left edge in",
  "Change the clip's gain. Then add a fade to it",
  "Split the clip in two. Then undo",
  "Add a Reverb to track One. Turn one of its knobs. Switch it off",
  "Turn track One off and on. Then solo it and unsolo it",
  "Drag track One out of the group. Then rename it",
  "Play the loop round twice. Click elsewhere while it plays. Stop",
  "Click Save log"
];

var log = [], t0 = 0, step = -1, started = false, looker = null;
var objs = {}, kept = {}, failed = {}, state = {}, burst = null, play = null, song = null, view = null;

function now() { return new Date().getTime(); }
function line(s, at) {
  log.push((((at || now()) - t0) / 1000).toFixed(2) + "  " + s);
  outlet(1, "set", log.length + " lines. " + s.substring(0, 60));
}
function text(v) { return (v && v.join) ? v.join(" ") : String(v); }
function same(a, b) {
  if (a === b) return true;
  var x = Number(a), y = Number(b);
  return a !== "" && b !== "" && !isNaN(x) && !isNaN(y) && Math.abs(x - y) < 1e-6;
}
function ids(v) { // ["id",5,"id",7] -> ["5","7"]
  var m = text(v).match(/id \d+/g) || [], out = [], i;
  for (i = 0; i < m.length; i++) if (m[i] !== "id 0") out.push(m[i].substring(3));
  return out;
}

// A run of notifications for one thing, such as a drag, becomes one line.
function flush() {
  if (!burst) return;
  var b = burst; burst = null;
  line("TOLD   " + b.key + "  " + b.from + " -> " + b.to +
    (b.n > 1 ? "   [" + b.n + " times over " + (b.last - b.first) + " ms, longest gap " + b.gap + " ms]" : ""), b.first);
}
function told(key, v) {
  var t = now(), old = state[key];
  if (old === undefined) { state[key] = v; return; } // the first report is just the current value
  if (same(old, v)) { if (!burst || burst.key !== key) { flush(); line("TOLD   " + key + "  repeated " + v); } return; }
  state[key] = v;
  if (burst && burst.key === key) {
    burst.n++; burst.gap = Math.max(burst.gap, t - burst.last); burst.last = t; burst.to = v;
  } else { flush(); burst = { key: key, from: old, to: v, n: 1, first: t, last: t, gap: 0 }; }
}
function looked(key, v) {
  var old = state[key];
  if (old === undefined) { state[key] = v; return; }
  if (!same(old, v)) { flush(); state[key] = v; line("FOUND  " + key + "  " + old + " -> " + v + "   (not told)"); }
}

// Follow one Live object. watch: told + looked. peek: looked only, because the docs say it cannot be watched.
function follow(id, label, watch, peek) {
  if (objs[id]) { objs[id].seen = true; return objs[id]; }
  var o = { id: id, label: label, api: new LiveAPI(function () {}, "id " + id), props: watch.concat(peek), subs: [], seen: true };
  var i;
  for (i = 0; i < watch.length; i++) o.subs.push(subscribe(id, label, watch[i]));
  objs[id] = o;
  look(o);
  if (started) line("NEW    " + label + " (id " + id + ")");
  return o;
}
function once(what, e) { if (!failed[what]) { failed[what] = 1; line("CANNOT " + what + "  " + e); } }
function subscribe(id, label, prop) {
  var key = label + "." + prop, sub;
  try {
  sub = new LiveAPI(function (args) {
    if (args && args.length >= 2 && args[0] === prop) told(key, text(Array.prototype.slice.call(args, 1)));
  }, "id " + id);
  sub.property = prop;
  } catch (e) { once("watch " + key, e); }
  return sub;
}
function look(o) {
  var i;
  for (i = 0; i < o.props.length; i++) {
    try { looked(o.label + "." + o.props[i], text(o.api.get(o.props[i]))); }
    catch (e) { once("read " + o.label + "." + o.props[i], e); }
  }
}
function keep(name, path) { // one connection per object, reused on every look
  if (!kept[name]) kept[name] = new LiveAPI(function () {}, path);
  return kept[name];
}

function lookAtTrack(id, kind) {
  var api = keep("t" + id, "id " + id), base = kind + id, path = String(api.unquotedpath), list, i, j, isGroup, dev, ps, mix, pan, fader;
  isGroup = kind === "track" && text(api.get("is_foldable")) === "1";
  follow(id, base, ["name", "mute", "solo", "muted_via_solo", "devices"].concat(kind === "track" && !isGroup ? ["arrangement_clips"] : []),
    kind === "track" ? ["group_track", "is_foldable"] : []);
  mix = keep("m" + id, path + " mixer_device");
  pan = keep("p" + id, path + " mixer_device panning");
  fader = keep("f" + id, path + " mixer_device volume");
  follow(String(mix.id), base + ".mixer", ["panning_mode", "sends"], []);
  follow(String(pan.id), base + ".pan", ["value", "automation_state"], []);
  follow(String(fader.id), base + ".fader", ["value", "automation_state"], []);
  list = ids(mix.get("sends"));
  for (i = 0; i < list.length; i++) follow(list[i], base + ".send" + (i + 1), ["value"], []);
  if (kind === "track" && !isGroup) {
    list = ids(api.get("arrangement_clips"));
    for (i = 0; i < list.length; i++) follow(list[i], base + ".clip" + list[i],
      ["end_time", "start_marker", "end_marker", "loop_start", "loop_end", "looping", "warping", "gain", "muted", "pitch_coarse"], ["start_time"]);
  }
  list = ids(api.get("devices"));
  for (i = 0; i < list.length; i++) {
    dev = follow(list[i], base + ".device" + list[i], ["is_active"], ["class_name"]);
    ps = ids(dev.api.get("parameters")); // every knob, up to 40
    for (j = 0; j < ps.length && j < 40; j++) follow(ps[j], base + ".device" + list[i] + ".knob" + j, ["value"], []);
  }
}

function lookAround() {
  var i, id, list, dead = [];
  if (burst && now() - burst.last > QUIET_MS) flush();
  for (id in objs) objs[id].seen = false;
  follow(String(song.id), "song", ["cue_points", "tracks", "return_tracks", "loop", "loop_start", "loop_length", "is_playing", "signature_numerator", "signature_denominator", "song_length"], []);
  follow(String(view.id), "view", ["selected_track"], []);
  list = ids(song.get("cue_points"));
  for (i = 0; i < list.length; i++) follow(list[i], "locator" + list[i], ["name", "time"], []);
  list = ids(song.get("tracks"));
  for (i = 0; i < list.length && i < MAX_TRACKS; i++) lookAtTrack(list[i], "track");
  list = ids(song.get("return_tracks"));
  for (i = 0; i < list.length; i++) lookAtTrack(list[i], "return");
  for (id in objs) {
    if (objs[id].seen) { if (!(burst && burst.key.indexOf(objs[id].label + ".") === 0)) look(objs[id]); }
    else dead.push(id);
  }
  for (i = 0; i < dead.length; i++) {
    line("GONE   " + objs[dead[i]].label + " (id " + dead[i] + ")");
    drop(objs[dead[i]]); delete objs[dead[i]];
  }
}
function drop(o) {
  var i;
  for (i = 0; i < o.subs.length; i++) try { o.subs[i].property = ""; } catch (e) {}
}
function safeLook() {
  try { lookAround(); } catch (e) { once("finish a look", e + " line " + (e.lineNumber || "?")); }
}

// Playback position arrives often, so only a summary is kept.
function position(args) {
  if (!args || args[0] !== "current_song_time") return;
  var t = now(), b = Number(args[1]);
  if (!play) play = { n: 0, from: b, first: t, last: t, gap: 0, at: b, jumps: [] };
  if (play.n > 0) {
    play.gap = Math.max(play.gap, t - play.last);
    if (b < play.at || b - play.at > 2) play.jumps.push(play.at.toFixed(3) + "->" + b.toFixed(3));
  }
  play.n++; play.last = t; play.at = b;
  if (t - play.first > 4000) positionReport();
}
function positionReport() {
  if (play && play.n > 1) line("PLAY   " + play.n + " positions in " + (play.last - play.first) + " ms, longest gap " + play.gap + " ms, beats " + play.from.toFixed(3) + " to " + play.at.toFixed(3) + ", jumps: " + (play.jumps.join(", ") || "none"));
  play = null;
}
var clock = null;

function bang() { // from live.thisdevice, when Live is ready
  if (started) return;
  t0 = now();
  try {
    song = new LiveAPI(function () {}, "live_set");
    view = new LiveAPI(function () {}, "live_set view");
    var app = new LiveAPI(function () {}, "live_app"), n = ids(song.get("tracks")).length, id, t;
    line("LIVE   " + app.call("get_major_version") + "." + app.call("get_minor_version") + "." + app.call("get_bugfix_version") + ", Max " + max.version + ", " + max.os);
    line("SET    " + n + " tracks, " + ids(song.get("return_tracks")).length + " returns" + (n > MAX_TRACKS ? ". Following only the first " + MAX_TRACKS : ""));
    t = now(); lookAround();
    line("START  first full look took " + (now() - t) + " ms");
    for (id in state) line("IS     " + id + " = " + state[id]);
    clock = new LiveAPI(position, "live_set"); clock.property = "current_song_time";
  } catch (e) { line("ERROR  " + e + " line " + (e.lineNumber || "?")); }
  started = true;
  looker = new Task(safeLook, this); looker.interval = LOOK_MS; looker.repeat();
  outlet(0, "set", "Ready. Click Next step to begin.");
}
function nextstep() {
  flush(); positionReport();
  if (step < STEPS.length - 1) step++;
  line("=== STEP " + (step + 1) + ": " + STEPS[step]);
  outlet(0, "set", (step + 1) + " of " + STEPS.length + ": " + STEPS[step]);
}
function savelog() {
  flush(); positionReport();
  var path = Array.prototype.slice.call(arguments).join(" "), f = new File(path, "write", "TEXT"), i;
  if (!f.isopen) { outlet(0, "set", "Could not write there. Try the Desktop."); return; }
  f.eof = 0;
  for (i = 0; i < log.length; i++) f.writeline(log[i]);
  f.close();
  outlet(0, "set", "Saved " + log.length + " lines.");
}
function notifydeleted() { if (looker) looker.cancel(); }
