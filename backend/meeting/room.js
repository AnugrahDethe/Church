'use strict';
const note = document.querySelector('p');
const sound = document.querySelector('#sound');
const peers = new Map();
const local = new MediaStream();
const kinds = ['audio','video'];
let iceServers = [];
let ready = false;
function tile(name, stream, muted) {
  const box = document.createElement('article');
  const label = document.createElement('span');
  const initial = document.createElement('strong');
  const video = document.createElement('video');
  label.textContent = name;
  initial.textContent = name.slice(0,1).toUpperCase();
  video.autoplay = video.playsInline = true;
  video.muted = muted;
  video.srcObject = stream;
  box.append(initial, video, label);
  document.querySelector('main').append(box);
  return {box, video, label};
}
const preview = tile('You', local, true);
function play(video) {
  video.play().catch(() => { if (!video.muted) sound.hidden = false; });
}
sound.onclick = () => {
  sound.hidden = true;
  for (const p of peers.values()) play(p.video);
};
const token = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/faithly/signal');
ws.onopen = () => ws.send(JSON.stringify({ token }));
function send(to, type, value) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({to,type,value}));
}
function update() {
  note.textContent = peers.size ? (peers.size + 1) + ' of 4 participants' : 'Waiting for others to join';
}
function addPeer(id, name) {
  const pc = new RTCPeerConnection({iceServers});
  const stream = new MediaStream();
  const p = {...tile(name, stream, false), pc, pending:[]};
  peers.set(id, p);
  p.label.textContent = name + ' · Connecting';
  pc.onicecandidate = e => { if (e.candidate) send(id,'candidate',e.candidate); };
  pc.onconnectionstatechange = () => {
    p.label.textContent = pc.connectionState === 'connected' ? name : name + ' · ' + pc.connectionState;
    if (pc.connectionState === 'failed') note.textContent = 'Media connection failed. Check the network or relay and rejoin.';
  };
  pc.ontrack = ({track}) => {
    stream.addTrack(track);
    track.onunmute = () => play(p.video);
    play(p.video);
  };
  update();
  return p;
}

// Only the newcomer offers. Reserve both slots to avoid renegotiation on toggles.
async function selectTracks(pc) {
  for (const t of pc.getTransceivers()) {
    t.direction = 'sendrecv';
    await t.sender.replaceTrack(local.getTracks().find(x => x.kind === t.receiver.track.kind) || null);
  }
}
async function signal(msg) {
  if (msg.type === 'ready') {
    iceServers = msg.iceServers;
    ready = true;
    update();
    for (const {id,name} of msg.peers) {
      const {pc} = addPeer(id,name);
      for (const kind of kinds) pc.addTransceiver(kind, {direction:'sendrecv'});
      await selectTracks(pc);
      await pc.setLocalDescription(await pc.createOffer());
      send(id,'offer',pc.localDescription);
    }
    return;
  }
  if (msg.type === 'join') { addPeer(msg.id,msg.name); return; }
  const p = peers.get(msg.from || msg.id);
  if (!p) return;
  const pc = p.pc;
  if (msg.type === 'leave') {
    pc.close();
    p.box.remove();
    peers.delete(msg.id);
    update();
  } else if (msg.type === 'candidate') {
    if (pc.remoteDescription) await pc.addIceCandidate(msg.value);
    else p.pending.push(msg.value);
  } else if (msg.type === 'offer' || msg.type === 'answer') {
    if (msg.value.type !== msg.type) return;
    await pc.setRemoteDescription(msg.value);
    if (msg.type === 'offer') {
      await selectTracks(pc);
      await pc.setLocalDescription(await pc.createAnswer());
      send(msg.from,'answer',pc.localDescription);
    }
    for (const c of p.pending.splice(0)) await pc.addIceCandidate(c);
  }
}
let queue = Promise.resolve();
ws.onmessage = e => {
  queue = queue.then(() => signal(JSON.parse(e.data))).catch(() => {
    note.textContent = 'Could not connect media. Leave and rejoin.';
  });
};

for (const kind of kinds) {
  const button = document.getElementById(kind);
  const label = kind === 'audio' ? 'Mic' : 'Camera';
  button.onclick = async () => {
    if (!ready) return;
    button.disabled = true;
    let track = local.getTracks().find(t => t.kind === kind);
    try {
      if (track) {
        local.removeTrack(track);
        track.stop();
        track = null;
      } else {
        const settings = kind === 'audio' ? true : { facingMode:'user', width:{ideal:640}, height:{ideal:480}, frameRate:{ideal:20} };
        [track] = (await navigator.mediaDevices.getUserMedia({[kind]:settings})).getTracks();
        if (!ready) { track.stop(); return; }
        local.addTrack(track);
        if (kind === 'video') play(preview.video);
        track.onended = () => { if (local.getTracks().includes(track)) button.click(); };
      }
      button.textContent = label + (track ? ' on' : ' off');
      button.setAttribute('aria-pressed',String(!!track));
      await Promise.all(Array.from(peers.values(), p => selectTracks(p.pc)));
      update();
    } catch {
      note.textContent = label + ' unavailable. Check device permissions and try again.';
    } finally { button.disabled = false; }
  };
}
function stop() {
  ready = false;
  for (const t of local.getTracks()) t.stop();
  for (const p of peers.values()) { p.pc.close(); p.box.remove(); }
  peers.clear();
}
ws.onclose = e => {
  stop();
  note.textContent = ({4001:'Meeting ended',4004:'Meeting full',4009:'You are already connected on another device.'})[e.code] || 'Disconnected. Leave and rejoin.';
};
window.addEventListener('pagehide', () => { stop(); ws.close(); });
