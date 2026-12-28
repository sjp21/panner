// THROWAWAY. Fills in this device's own 32 inputs, then compares Live's CPU load with the analysis off and on.
// It writes only routing_type and routing_channel, and only on this device.
autowatch = 0; inlets = 1; outlets = 6;
// 0 to 2: the three lines of text. 3: to every copy of this device. 4, 5: mute the short and the long windows.

var ROWS = 60, STEPS = 33, INPUTS = 32, TAP = "Post FX";
var SHORT = 4096, LONG = 2048, SLOWER = 8, FIRST_SHORT_ROW = 22; // rows below 254 Hz use the long window
var SETTLE_MS = 8000, COUNT_MS = 15000, LOOK_MS = 250;
var ENERGY = jsarguments[1], TABLE = jsarguments[2], LATE = jsarguments[3];

var started = false, running = false, analyzing = false, rate = 0, vector = 0;
var song = null, app = null, me = null, energy = null, late = null;
var inputs = [], jobs = [], log = [], phases = [], phase = null, reads = [];
var worker = null, looker = null, tester = null, position = "";

function now() { return new Date().getTime(); }
function api(path) { return new LiveAPI(function () {}, path); }
function say(line, words) { outlet(line, "set", words); }
function note(words) { log.push(words); }
function one(v) { return (v && v.join) ? v.join(" ") : String(v); }
function ids(v) {
  var m = one(v).match(/id \d+/g) || [], out = [], i;
  for (i = 0; i < m.length; i++) if (m[i] !== "id 0") out.push(m[i]);
  return out;
}
function read(object, property) { return JSON.parse(String(object.get(property)))[property]; }
function mean(list) { var s = 0, i; for (i = 0; i < list.length; i++) s += list[i]; return list.length ? s / list.length : 0; }
function most(list) { var m = 0, i; for (i = 0; i < list.length; i++) m = Math.max(m, list[i]); return m; }
function tenth(n) { return (Math.round(n * 10) / 10).toFixed(1); }

function guard(what, work, values) {
  try { work.apply(this, values || []); }
  catch (e) {
    if (looker) looker.cancel();
    if (worker) worker.cancel();
    if (tester) tester.cancel();
    running = false;
    note("ERROR " + what + ": " + e + " line " + (e.lineNumber || "?")); say(0, "Something failed while " + what + ". Press Save report and send it.");
  }
}

// From live.thisdevice, when Live is ready.
function bang() { guard("starting", doBang, []); }
function doBang() {
  if (started) return;
  song = api("live_set"); app = api("live_app"); me = api("this_device");
  energy = new Buffer(ENERGY); late = new Buffer(LATE);
  energy.send("sizeinsamps", ROWS * STEPS * 2, INPUTS);
  late.send("sizeinsamps", INPUTS, 2);
  new Buffer(TABLE).send("sizeinsamps", SHORT / 2 + LONG / 2, 3);
  started = true;
  note("Live " + app.call("get_major_version") + "." + app.call("get_minor_version") + "." + app.call("get_bugfix_version") + ", Max " + max.version + ", " + max.os);
  fillRows();
  analyze(0);
  looker = new Task(look, this); looker.interval = LOOK_MS; looker.repeat();
  say(0, "Ready. Stop playback, then press Set up.");
}

// From dspstate~: the sample rate, and how many samples Max works on at a time.
function samplerate(n) { rate = n; guard("filling the table of rows", fillRows); }
function vectorsize(n) { vector = n; }

// Which rows each step of the analysis belongs to. A step that crosses an edge is split between two rows.
function fillRows() {
  var table = new Buffer(TABLE);
  if (!rate || !started) return;
  fill(table, 0, SHORT / 2, rate / SHORT, FIRST_SHORT_ROW, ROWS);
  fill(table, SHORT / 2, LONG / 2, rate / SLOWER / LONG, 0, FIRST_SHORT_ROW);
}
function edge(row) { return 20 * Math.pow(2, row / 6); }
function fill(table, from, count, width, firstRow, endRow) {
  var first = [], share = [], next = [], i, row, low, high;
  for (i = 0; i < count; i++) {
    low = (i - 0.5) * width; high = low + width;
    row = low <= edge(0) ? 0 : Math.floor(6 * Math.log(low / 20) / Math.LN2 + 1e-9);
    first[i] = -1; share[i] = 0; next[i] = 0;
    if (row < firstRow) row = firstRow;
    if (row >= endRow || high <= edge(row)) continue;
    first[i] = row;
    share[i] = (Math.min(high, edge(row + 1)) - Math.max(low, edge(row))) / width;
    if (row + 1 < endRow && high > edge(row + 1)) next[i] = (high - edge(row + 1)) / width;
  }
  table.poke(1, from, first); table.poke(2, from, share); table.poke(3, from, next);
}

// The two buttons. Every copy of the device hears them, so one press is enough.
function pressSetup() { guard("starting the set up", doPressSetup, []); }
function doPressSetup() { outlet(3, "setup"); }
function pressTest() { guard("starting the test", doPressTest, []); }
function doPressTest() {
  if (running) return;
  if (!inputs.length) { say(0, "Press Set up first."); return; }
  if (one(song.get("is_playing")) !== "1") { say(0, "Loop your busiest chorus and press play. Then press Run test."); return; }
  running = true; phases = []; phase = null;
  note("TEST");
  tester = new Task(testStep, this); tester.interval = 500; tester.repeat();
}

// ---- Set up ----
function trackList() { // every track that makes sound, then the returns, without the tracks that hold this device
  var found = [], copies = [], mine = one(me.get("name")), lists = ["tracks", "return_tracks"], i, j, k, track, all, devices, holder, audioOut;
  for (i = 0; i < 2; i++) {
    all = ids(song.get(lists[i]));
    for (j = 0; j < all.length; j++) {
      track = api(all[j]); devices = ids(track.get("devices")); holder = false;
      for (k = 0; k < devices.length; k++) {
        if (one(api(devices[k]).get("name")) === mine) { copies.push(devices[k]); holder = true; }
      }
      audioOut = i === 1 || one(track.get("has_audio_output")) === "1";
      if (!holder && audioOut) found.push(one(track.get("name")));
    }
  }
  return { names: found, copies: copies };
}

function bare(name) { return one(name).replace(/^\d+[- ]/, ""); } // Live may or may not put the track number in front
// Live offers a list of places to listen to. Find each track in it by name, in order, since names can repeat.
function match(names, types) {
  var used = [], found = [], missing = 0, from = 0, i, j, at;
  for (i = 0; i < names.length; i++) {
    at = -1;
    for (j = 0; j < types.length && at < 0; j++) {
      var k = (from + j) % types.length;
      if (!used[k] && bare(types[k].display_name) === bare(names[i])) at = k;
    }
    if (at < 0) { missing++; continue; }
    used[at] = true; from = at + 1;
    found.push({ name: names[i], type: types[at] });
  }
  return { found: found, missing: missing };
}

function setup() { guard("setting up", doSetup, []); }
function doSetup() {
  if (running) return;
  if (one(song.get("is_playing")) === "1") { say(0, "Stop playback first. Then press Set up."); return; }
  if (worker) worker.cancel();
  say(0, "Setting up...");
  fillRows();
  note("tables " + energy.framecount() + " x " + energy.channelcount() + ", " + new Buffer(TABLE).framecount() + " x " + new Buffer(TABLE).channelcount() + ", " + late.framecount() + " x " + late.channelcount());
  var tracks = trackList(), count = Number(me.getcount("audio_inputs")), mine = -1, i, first, types, matched, share, free;
  for (i = 0; i < tracks.copies.length; i++) if (tracks.copies[i] === "id " + String(me.id).replace("id ", "")) mine = i;
  if (mine < 0) { say(0, "Put this device straight on an empty audio track, not inside a rack."); note("not found on a track"); return; }
  if (count < 1) { say(0, "Live shows no inputs on this device. Press Save report and send it."); note("no audio_inputs"); return; }
  types = read(api("this_device audio_inputs 0"), "available_routing_types");
  matched = match(tracks.names, types);
  first = mine * count;
  share = matched.found.slice(first, first + count);
  free = nothing(types);
  position = "Device " + (mine + 1) + " of " + tracks.copies.length;
  note("SET UP " + position + ", " + count + " inputs, " + tracks.names.length + " tracks and returns, " + matched.missing + " not in Live's list, " + types.length + " places offered");
  inputs = []; jobs = [];
  for (i = 0; i < count; i++) {
    if (share[i]) { inputs.push({ name: share[i].name, channel: INPUTS - count + i, before: 0, heard: false, clicks: 0, times: [], ok: false }); jobs.push({ index: i, type: share[i].type, input: inputs[i], tries: 0 }); }
    else if (free) jobs.push({ index: i, type: free, input: null, tries: 0 });
  }
  if (matched.missing) position += ". " + matched.missing + " tracks were not in Live's list";
  position += matched.found.length > tracks.copies.length * count ? ". " + (matched.found.length - tracks.copies.length * count) + " tracks did not fit: add another copy" : "";
  writes = 0;
  worker = new Task(nextJob, this); worker.interval = 20; worker.repeat();
}
var writes = 0;
function nothing(types) { var i; for (i = 0; i < types.length; i++) if (one(types[i].display_name) === "No Input") return types[i]; return null; }

// One input at a time: choose the track, then Post FX, then look whether both were kept.
function nextJob() { guard("filling in the inputs", doNextJob, []); }
function doNextJob() {
  var job = jobs[0], bus, i, options, wanted = null;
  if (!job) { worker.cancel(); setupDone(); return; }
  bus = api("this_device audio_inputs " + job.index);
  if (read(bus, "routing_type").identifier !== job.type.identifier) {
    if (job.tries++ > 20) { jobs.shift(); return; }
    bus.set("routing_type", job.type); writes++;
    return;
  }
  if (!job.input) { jobs.shift(); return; }
  options = read(bus, "available_routing_channels");
  for (i = 0; i < options.length; i++) if (one(options[i].display_name) === TAP) wanted = options[i];
  if (wanted && read(bus, "routing_channel").identifier === wanted.identifier) { job.input.ok = true; jobs.shift(); return; }
  if (job.tries++ > 20) { jobs.shift(); return; }
  if (wanted) { bus.set("routing_channel", wanted); writes++; }
}
function setupDone() {
  var good = 0, i;
  for (i = 0; i < inputs.length; i++) if (inputs[i].ok) good++;
  note("SET UP DONE " + good + " of " + inputs.length + " inputs right, " + writes + " changes made");
  say(0, "Set up: " + good + " of " + inputs.length + " inputs right.");
  say(1, position + ".");
}

// ---- Listening ----
function analyze(on) { guard("switching the analysis", doAnalyze, [on]); }
function doAnalyze(on) {
  analyzing = on === 1;
  outlet(4, "mute", analyzing ? 0 : 1);
  outlet(5, "mute", 0, analyzing ? 0 : 1);
}
function look() { guard("reading what was heard", doLook, []); }
function doLook() {
  var i, j, input, values, sum, began, heard = 0, words = [], at, tempo, count;
  if (analyzing) {
    began = now();
    for (i = 0; i < inputs.length; i++) {
      values = energy.peek(inputs[i].channel + 1, 0, ROWS * STEPS * 2); sum = 0;
      for (j = 0; j < values.length; j++) sum += values[j];
      if (sum > inputs[i].before) inputs[i].heard = true;
      inputs[i].before = sum;
    }
    reads.push(now() - began);
  }
  for (i = 0; i < inputs.length; i++) {
    input = inputs[i];
    if (input.heard) heard++;
    if (!/^click/i.test(input.name)) continue;
    count = Number(late.peek(2, input.channel, 1));
    if (count !== input.clicks && one(song.get("is_playing")) === "1") {
      at = Number(late.peek(1, input.channel, 1)); tempo = Number(song.get("tempo"));
      input.times.push((at < 0.5 ? at : at - 1) * 60000 / tempo);
      if (input.times.length > 16) input.times.shift();
    }
    input.clicks = count;
    if (input.times.length) words.push(input.name + ": " + tenth(Math.min.apply(null, input.times)) + " to " + tenth(Math.max.apply(null, input.times)) + " ms");
  }
  if (words.length) say(2, "Late by  " + words.join("   "));
  else if (heard) say(2, "Sound heard on " + heard + " of " + inputs.length + " inputs.");
}

// ---- The test: off, on, off, on ----
function testStep() { guard("testing", doTestStep, []); }
function doTestStep() {
  var t = now(), order = [0, 1, 0, 1], value;
  if (one(song.get("is_playing")) !== "1") { endTest(); say(0, "Playback stopped, so the test did not finish. Press play and Run test again."); note("stopped early"); return; }
  if (!phase || t - phase.began > SETTLE_MS + COUNT_MS) {
    if (phases.length === order.length) { endTest(); result(); return; }
    phase = { on: order[phases.length], began: t, average: [], peak: [] }; phases.push(phase);
    outlet(3, "analyze", phase.on);
    say(0, "Testing, part " + phases.length + " of 4. Keep it playing and listen for clicks.");
    return;
  }
  if (t - phase.began < SETTLE_MS) return;
  value = Number(app.get("average_process_usage")); if (value === value) phase.average.push(value);
  value = Number(app.get("peak_process_usage")); if (value === value) phase.peak.push(value);
}
function percent(n) { return n * 100; }
function endTest() { tester.cancel(); running = false; phase = null; outlet(3, "analyze", 0); }
function result() {
  var off = phases[0].average.concat(phases[2].average), on = phases[1].average.concat(phases[3].average), i;
  for (i = 0; i < phases.length; i++) note((phases[i].on ? "on " : "off") + "  average " + tenth(mean(phases[i].average)) + "  highest peak " + tenth(most(phases[i].peak)) + "  from " + phases[i].average.length + " readings");
  if (most(off.concat(on)) <= 2) { off = off.map(percent); on = on.map(percent); }
  if (!off.length || !on.length) { say(0, "Live did not give its CPU load. Read it off Live's own meter instead."); return; }
  say(0, "CPU: " + tenth(mean(off)) + " off, " + tenth(mean(on)) + " on. The analysis adds " + tenth(mean(on) - mean(off)) + ".");
}

// ---- The report. It has counts and measurements, never track names. ----
function savereport(path) { guard("saving", doSavereport, [path]); }
function doSavereport(path) {
  var file, i, lines, heard = 0, clicks = 0;
  for (i = 0; i < inputs.length; i++) if (inputs[i].heard) heard++;
  lines = log.concat([position, "sample rate " + rate + ", Max works on " + vector + " samples at a time",
    "sound heard on " + heard + " of " + inputs.length + " inputs", "reading the tables: " + tenth(mean(reads)) + " ms on average, " + most(reads) + " at most, " + reads.length + " times"]);
  for (i = 0; i < inputs.length; i++) if (inputs[i].times.length) lines.push("click track " + (++clicks) + ", late by ms: " + inputs[i].times.map(tenth).join(" "));
  file = new File(path, "write", "TEXT");
  if (!file.isopen) { say(0, "Could not save there. Try the Desktop."); return; }
  file.eof = 0;
  for (i = 0; i < lines.length; i++) file.writeline(lines[i]);
  file.close();
  say(0, "Saved. Send me that file.");
}
