'use strict';
const { Room, RoomEvent: E, Track } = window.LivekitClient;
const server = document.currentScript.dataset.server;
const token = decodeURIComponent(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
const room = new Room({ adaptiveStream: true, dynacast: true,
  videoCaptureDefaults: { resolution: { width:640, height:360, frameRate:20 } },
  publishDefaults: { simulcast:true } });
const me = room.localParticipant;
const grid = document.querySelector('main');
const statusLine = document.querySelector('p');
const sound = document.getElementById('sound');
const controls = ['audio','video'].map(id => document.getElementById(id));
const tiles = new Map();
const audio = new Map();
let connected = false;
let stopped = false;

function enable(value) {
  connected = value;
  for (const button of controls) button.disabled = !value;
}
enable(false);
function detach(track) {
  if (!track) return;
  for (const element of track.detach()) element.remove();
  audio.delete(track);
}

function showTile(person) {
  let tile = tiles.get(person);
  if (!tile) {
    const box = document.createElement('article');
    const initial = document.createElement('strong');
    const name = document.createElement('span');
    name.textContent = person === me ? 'You' : person.name || 'Church member';
    initial.textContent = name.textContent.slice(0,1).toUpperCase();
    box.append(initial,name);
    tile = {box, name};
    tiles.set(person, tile);
    grid.append(box);
  }
  tile.box.style.outline = person.isSpeaking ? '2px solid #86efac' : '';
  const publication = person.getTrackPublication(Track.Source.Camera);
  const track = !publication?.isMuted && publication?.track;
  if (tile.track === track) return;
  detach(tile.track);
  tile.track = track;
  if (track) {
    const element = track.attach();
    element.playsInline = element.muted = true;
    tile.box.insertBefore(element,tile.name);
  }
}

// Limit downloads to the visible cameras even when the room has 150 members.
function render() {
  if (!connected) return;
  const people = Array.from(room.remoteParticipants.values());
  const speakers = room.activeSpeakers.filter(p => p !== me && room.remoteParticipants.has(p.identity));
  const visible = new Set([me,...new Set([...speakers,...people.filter(p => p.isCameraEnabled),...people])].slice(0,4));
  for (const [person,tile] of tiles) {
    if (!visible.has(person)) {
      detach(tile.track);
      tile.box.remove();
      tiles.delete(person);
    }
  }
  for (const person of people) {
    for (const pub of person.trackPublications.values()) {
      const wanted = pub.kind === Track.Kind.Audio ? !pub.isMuted
        : pub.source === Track.Source.Camera && visible.has(person) && !pub.isMuted;
      if (pub.isDesired !== wanted) pub.setSubscribed(wanted);
    }
  }
  visible.forEach(showTile);
  statusLine.textContent = people.length ? (people.length + 1) + ' in meeting' : 'Waiting for others to join';
}
function stop(message) {
  stopped = true;
  enable(false);
  for (const track of audio.keys()) detach(track);
  for (const tile of tiles.values()) detach(tile.track);
  tiles.clear();
  grid.replaceChildren();
  sound.hidden = true;
  statusLine.textContent = message;
}
room.on(E.TrackSubscribed, track => {
  if (track.kind === Track.Kind.Audio && !audio.has(track)) {
    const element = track.attach();
    audio.set(track,element);
    document.body.append(element);
    element.play().catch(() => { if (!stopped) sound.hidden = false; });
  }
  render();
});
room.on(E.TrackUnsubscribed, track => { detach(track); render(); });
for (const event of [E.ParticipantConnected,E.ParticipantDisconnected,E.TrackPublished,E.TrackUnpublished,
  E.LocalTrackPublished,E.LocalTrackUnpublished,E.TrackMuted,E.TrackUnmuted,E.ActiveSpeakersChanged]) {
  room.on(event,render);
}
room.on(E.AudioPlaybackStatusChanged, () => { sound.hidden = room.canPlaybackAudio; });
sound.onclick = async () => {
  try { await room.startAudio(); sound.hidden = true; }
  catch { statusLine.textContent = 'Tap Play sound to allow audio.'; }
};
room.on(E.Reconnecting, () => { enable(false); statusLine.textContent = 'Reconnecting…'; });
room.on(E.Reconnected, () => { enable(true); render(); });
room.on(E.Disconnected, () => stop('Meeting ended or disconnected. Tap Leave.'));
for (const button of controls) {
  const mic = button.id === 'audio';
  const label = mic ? 'Mic' : 'Camera';
  button.onclick = async () => {
    button.disabled = true;
    try {
      if (mic) await me.setMicrophoneEnabled(!me.isMicrophoneEnabled);
      else await me.setCameraEnabled(!me.isCameraEnabled);
      const on = mic ? me.isMicrophoneEnabled : me.isCameraEnabled;
      button.textContent = label + (on ? ' on' : ' off');
      button.setAttribute('aria-pressed', String(on));
      render();
    } catch { statusLine.textContent = label + ' unavailable. Check permissions and try again.'; }
    finally { button.disabled = !connected; }
  };
}
window.addEventListener('pagehide', () => { stop('Disconnected'); void room.disconnect(); });
room.connect(server,token,{autoSubscribe:false}).then(() => {
  if (stopped) return room.disconnect();
  enable(true);
  render();
}).catch(() => stop('Could not connect. Leave and rejoin.'));
