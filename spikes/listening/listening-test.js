// THROWAWAY. Fills in this device's own 32 inputs, then compares Live's CPU load with the analysis off and on.
// It writes only routing_type and routing_channel, and only on this device.
autowatch = 0; inlets = 1; outlets = 6;
// 0 to 2: the three lines of text. 3: to every copy of this device. 4: listen or not. 5: average how alike left and right are, or not.

var ROWS = 60, STEPS = 33, INPUTS = 32, TAP = "Post FX";
var SHORT = 4096, LONG = 2048, SLOWER = 8, FIRST_SHORT_ROW = 22; // rows below 254 Hz use the long window
var SETTLE_MS = 7000, COUNT_MS = 11000, LOOK_MS = 250;
var ENERGY = jsarguments[1], TABLE = jsarguments[2], LATE = jsarguments[3], BLEND = jsarguments[4];
var TABLE_SIZE = SHORT / 2 + LONG / 2;

var started = false, running = false, analyzing = false, rate = 0, vector = 0;
var song = null, app = null, me = null, energy = null, late = null;
var inputs = [], jobs = [], log = [], phases = [], phase = null, reads = [];
var worker = null, looker = null, tester = null, position = "", setupBegan = 0, watched = [];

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
    if (measurer) measurer.cancel();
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
  new Buffer(TABLE).send("sizeinsamps", TABLE_SIZE, 4);
  new Buffer(BLEND).send("sizeinsamps", TABLE_SIZE * INPUTS, 3);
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
  var steps = [], i; // from the share of the energy that is on the right, to one of the 33 positions
  for (i = 0; i < TABLE_SIZE; i++) steps[i] = Math.round(Math.asin(Math.sqrt(i / (TABLE_SIZE - 1))) / (Math.PI / 2) * (STEPS - 1));
  table.poke(4, 0, steps);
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
function findCopies(holder, mine, copies) { // also inside audio effect racks
  var devices = ids(holder.get("devices")), i, j, device, chains;
  for (i = 0; i < devices.length; i++) {
    device = api(devices[i]);
    if (one(device.get("name")) === mine) copies.push(devices[i]);
    else if (one(device.get("class_name")) === "AudioEffectGroupDevice") {
      chains = ids(device.get("chains"));
      for (j = 0; j < chains.length; j++) findCopies(api(chains[j]), mine, copies);
    }
  }
}
function trackList() { // every track that makes sound, then the returns, without the tracks that hold this device
  var found = [], copies = [], mine = one(me.get("name")), lists = ["tracks", "return_tracks"], i, j, all, track, before;
  for (i = 0; i < 2; i++) {
    all = ids(song.get(lists[i]));
    for (j = 0; j < all.length; j++) {
      track = api(all[j]); before = copies.length;
      findCopies(track, mine, copies);
      if (copies.length === before && (i === 1 || one(track.get("has_audio_output")) === "1")) found.push({ name: one(track.get("name")), place: (i ? "return " : "track ") + (j + 1) });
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
      if (!used[k] && bare(types[k].display_name) === bare(names[i].name)) at = k;
    }
    if (at < 0) { missing++; continue; }
    used[at] = true; from = at + 1;
    found.push({ name: names[i].name, place: names[i].place, type: types[at] });
  }
  return { found: found, missing: missing };
}

function setup() { guard("setting up", doSetup, []); }
function doSetup() {
  if (running) return;
  if (one(song.get("is_playing")) === "1") { say(0, "Stop playback first. Then press Set up."); return; }
  if (worker) worker.cancel();
  say(0, "Setting up...");
  setupBegan = now();
  energy.send("clear");
  fillRows();
  note("tables " + energy.framecount() + " x " + energy.channelcount() + ", " + new Buffer(TABLE).framecount() + " x " + new Buffer(TABLE).channelcount() + ", " + late.framecount() + " x " + late.channelcount());
  var tracks = trackList(), count = Number(me.getcount("audio_inputs")), mine = -1, i, first, types, matched, share, free;
  for (i = 0; i < tracks.copies.length; i++) if (tracks.copies[i] === "id " + String(me.id).replace("id ", "")) mine = i;
  if (mine < 0) { say(0, "This device could not find itself in the set. Press Save report and send it."); note("not found on a track"); return; }
  if (count < 1) { say(0, "Live shows no inputs on this device. Press Save report and send it."); note("no audio_inputs"); return; }
  types = read(api("this_device audio_inputs 0"), "available_routing_types");
  matched = match(tracks.names, types);
  first = mine * count;
  share = matched.found.slice(first, first + count);
  free = nothing(types);
  position = "Device " + (mine + 1) + " of " + tracks.copies.length;
  note("SET UP " + position + ", " + count + " inputs, " + tracks.names.length + " tracks and returns, " + matched.missing + " not in Live's list, " + types.length + " places offered");
  inputs = []; jobs = []; from = null; to = null;
  for (i = 0; i < count; i++) {
    if (share[i]) { inputs.push({ name: share[i].name, place: share[i].place, channel: INPUTS - count + i, before: 0, heard: false, clicks: 0, times: [], ok: false }); jobs.push({ index: i, type: share[i].type, input: inputs[i], tries: 0 }); }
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
  note("SET UP DONE " + good + " of " + inputs.length + " inputs right, " + writes + " changes made, in " + tenth((now() - setupBegan) / 1000) + " seconds");
  say(0, "Set up: " + good + " of " + inputs.length + " inputs right.");
  say(1, position + ".");
  watchTracks();
}

// ---- Optional: does Live tell us when automation turns a track on or off, or moves a send? Only for tracks whose names start with "watch". ----
function watchTracks() {
  var all = ids(song.get("tracks")), i, j, track, mixer, sends;
  for (i = 0; i < watched.length; i++) watched[i].told.property = "";
  watched = [];
  if (position.indexOf("Device 1 ") !== 0) return;
  for (i = 0; i < all.length; i++) {
    track = api(all[i]);
    if (!/^(\d+[- ])?watch/i.test(one(track.get("name")))) continue;
    mixer = api(ids(track.get("mixer_device"))[0]);
    watchOne("mute", all[i], "mute");
    watchOne("on/off button", ids(mixer.get("track_activator"))[0], "value");
    sends = ids(mixer.get("sends"));
    for (j = 0; j < sends.length; j++) watchOne("send " + (j + 1), sends[j], "value");
  }
}
function watchOne(what, id, property) {
  var w = { what: what, property: property, announced: 0, found: 0, last: null, seen: null };
  if (!id) { note("watch: no " + what); return; }
  w.told = new LiveAPI(function (args) { // Live often repeats a value that did not change
    if (args[0] !== property || String(args[1]) === w.last) return;
    if (w.last !== null) w.announced++;
    w.last = String(args[1]);
  }, id);
  w.told.property = property;
  w.look = api(id);
  watched.push(w);
}
function lookAtWatched() {
  var i, value;
  for (i = 0; i < watched.length; i++) {
    value = one(watched[i].look.get(watched[i].property));
    if (watched[i].seen !== null && value !== watched[i].seen) watched[i].found++;
    watched[i].seen = value;
  }
}

// ---- Listening ----
function analyze(on) { guard("switching the analysis", doAnalyze, [on]); }
function doAnalyze(on) {
  analyzing = on > 0;
  outlet(4, analyzing ? 1 : 0);
  outlet(5, on === 2 ? 1 : 0);
}
function look() { guard("reading what was heard", doLook, []); }
function doLook() {
  var i, j, input, values, sum, began, heard = 0, words = [], at, tempo, count;
  lookAtWatched();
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

// ---- Measure: what every input played between the ends of the loop brace, for comparing with sounds we know ----
var measurer = null, last = 0, from = null, to = null;
function pressMeasure() { guard("starting to measure", doPressMeasure, []); }
function doPressMeasure() {
  if (running) return;
  if (!inputs.length) { say(0, "Press Set up first."); return; }
  if (one(song.get("is_playing")) === "1") { say(0, "Stop playback first. Then press Measure."); return; }
  if (one(song.get("loop")) === "1") { say(0, "Switch Loop off, but leave the brace where it is. Then press Measure."); return; }
  outlet(3, "measure");
}
function measure() { guard("getting ready to measure", doMeasure, []); }
function doMeasure() {
  if (measurer) measurer.cancel();
  running = true; from = null; to = null; last = -1;
  analyze(1);
  say(0, "Ready. Start playing two bars before the brace, and let it play past the end.");
  measurer = new Task(measureStep, this); measurer.interval = 10; measurer.repeat();
}
function measureStep() { guard("measuring", doMeasureStep, []); }
function doMeasureStep() {
  var playing = one(song.get("is_playing")) === "1", at, start, end;
  if (!playing) {
    if (from) { endMeasure(); from = null; say(0, "Playback stopped before the end of the brace. Press Measure and try again."); }
    last = -1; return;
  }
  at = Number(song.get("current_song_time")); start = Number(song.get("loop_start")); end = start + Number(song.get("loop_length"));
  if (!from && last >= 0 && last < start && at >= start) { from = snapshot(at); say(0, "Measuring. Keep it playing."); }
  else if (from && at >= end) { to = snapshot(at); endMeasure(); note("MEASURED from beat " + from.beat + " to " + to.beat + ", brace " + start + " to " + end + ", tempo " + song.get("tempo")); say(0, "Measured. Press Save report."); }
  else if (from && at < last) { endMeasure(); from = null; say(0, "Playback jumped. Press Measure and try again."); }
  last = at;
}
function endMeasure() { measurer.cancel(); running = false; analyze(0); }
function snapshot(beat) {
  var tables = [], i;
  for (i = 0; i < inputs.length; i++) tables[i] = energy.peek(inputs[i].channel + 1, 0, ROWS * STEPS * 2);
  return { beat: beat, tables: tables };
}
// One line for each row with sound: the row, 0 where left and right agree or 1 where they do not, then position:level in hundredths of a dB.
function readings() {
  var lines = [], i, k, loudest, values, row, words, v;
  if (!from || !to) return lines;
  for (i = 0; i < inputs.length; i++) {
    values = []; loudest = 0;
    for (k = 0; k < ROWS * STEPS * 2; k++) { values[k] = to.tables[i][k] - from.tables[i][k]; loudest = Math.max(loudest, values[k]); }
    if (!loudest) continue;
    lines.push("INPUT " + inputs[i].place + (/^(\d+[- ])?known/i.test(inputs[i].name) ? " known" : ""));
    for (row = 0; row < ROWS * 2; row++) {
      words = [];
      for (k = 0; k < STEPS; k++) { v = values[row * STEPS + k]; if (v > loudest * 1e-8) words.push(k + ":" + Math.round(1000 * Math.log(v) / Math.LN10)); }
      if (words.length) lines.push((row % ROWS) + " " + (row < ROWS ? 0 : 1) + " " + words.join(" "));
    }
  }
  return lines;
}

// ---- The test: off, on, on with averaging, and the same again ----
function testStep() { guard("testing", doTestStep, []); }
function doTestStep() {
  var t = now(), order = [0, 1, 2, 0, 1, 2], value;
  if (one(song.get("is_playing")) !== "1") { endTest(); say(0, "Playback stopped, so the test did not finish. Press play and Run test again."); note("stopped early"); return; }
  if (!phase || t - phase.began > SETTLE_MS + COUNT_MS) {
    if (phases.length === order.length) { endTest(); result(); return; }
    phase = { on: order[phases.length], began: t, average: [], peak: [] }; phases.push(phase);
    outlet(3, "analyze", phase.on);
    say(0, "Testing, part " + phases.length + " of 6. Keep it playing and listen for clicks.");
    return;
  }
  if (t - phase.began < SETTLE_MS) return;
  value = Number(app.get("average_process_usage")); if (value === value) phase.average.push(value);
  value = Number(app.get("peak_process_usage")); if (value === value) phase.peak.push(value);
}
function endTest() { tester.cancel(); running = false; phase = null; outlet(3, "analyze", 0); }
function result() {
  var sets = [[], [], []], names = ["off      ", "on       ", "averaging"], i, k, means;
  for (i = 0; i < phases.length; i++) {
    sets[phases[i].on] = sets[phases[i].on].concat(phases[i].average);
    note(names[phases[i].on] + "  average " + tenth(mean(phases[i].average)) + "  highest peak " + tenth(most(phases[i].peak)) + "  from " + phases[i].average.length + " readings");
  }
  if (!sets[0].length || !sets[1].length || !sets[2].length) { say(0, "Live did not give its CPU load. Read it off Live's own meter instead."); return; }
  k = most(sets[0].concat(sets[1])) <= 2 ? 100 : 1; // a share of 1, or already a percentage
  means = [mean(sets[0]) * k, mean(sets[1]) * k, mean(sets[2]) * k];
  note("averaging adds another " + tenth(means[2] - means[1]));
  say(0, "CPU: " + tenth(means[0]) + " off, " + tenth(means[1]) + " on. The analysis adds " + tenth(means[1] - means[0]) + ".");
}

// ---- The report. It has counts and measurements, never track names. ----
// Every copy adds its part to one shared text, and the copy whose button was pressed writes the file a moment later.
var shared = new Global("pannerListener"), saver = null, savePath = "";
function savereport(path) { guard("collecting the report", doSavereport, [path]); }
function doSavereport(path) {
  savePath = path; shared.text = "";
  outlet(3, "gather");
  saver = new Task(writeReport, this); saver.schedule(1000);
}
function gather() { guard("adding to the report", doGather, []); }
function doGather() {
  var i, lines, heard = 0, clicks = 0, levels = [];
  for (i = 0; i < inputs.length; i++) if (inputs[i].heard) { heard++; levels.push(Math.round(10 * Math.log(inputs[i].before) / Math.LN10)); }
  levels.sort(function (a, b) { return b - a; });
  lines = log.concat([position, "sample rate " + rate + ", Max works on " + vector + " samples at a time",
    "sound heard on " + heard + " of " + inputs.length + " inputs", "reading the tables: " + tenth(mean(reads)) + " ms on average, " + most(reads) + " at most, " + reads.length + " times", "loudness of each, in dB, loudest first: " + levels.join(" ")]);
  for (i = 0; i < watched.length; i++) lines.push("watch, " + watched[i].what + ": Live announced " + watched[i].announced + " changes, looking found " + watched[i].found);
  for (i = 0; i < inputs.length; i++) if (inputs[i].times.length) lines.push("click track " + (++clicks) + ", late by ms: " + inputs[i].times.map(tenth).join(" "));
  shared.text += lines.concat(readings()).join("\n") + "\n\n";
}
function writeReport() { guard("saving", doWriteReport, []); }
function doWriteReport() {
  var file, i, lines = shared.text.split("\n");
  file = new File(savePath, "write", "TEXT");
  if (!file.isopen) { say(0, "Could not save there. Try the Desktop."); return; }
  file.eof = 0;
  for (i = 0; i < lines.length; i++) file.writeline(lines[i]);
  file.close();
  say(0, "Saved. Send me that file.");
}
