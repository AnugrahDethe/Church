// Runs inside the first-party meeting page. Keep media clicks in the WebView
// so camera, microphone and display capture retain the user's activation.
export function roomControls(host: boolean, large: boolean) {
  return `
(() => {
  const large = ${large};
  const host = ${host};
  const main = document.querySelector('main');
  const bar = document.querySelector('footer');
  const mic = document.getElementById('audio');
  const camera = document.getElementById('video');
  const soundButton = document.getElementById('sound');
  if (!main || !bar || !mic || !camera || !soundButton || bar.dataset.enhanced) return;
  const post = action => window.ReactNativeWebView.postMessage(action);
  const style = document.createElement('style');
  style.textContent = \`
    body{background:#000;padding:0;gap:0;overflow:hidden;color:#fff}
    main{gap:3px;min-height:0;grid-template-columns:minmax(0,1fr)}
    article{background:#101115;border-radius:5px;outline-offset:-3px}
    article:only-child{background:black}
    strong{display:grid;place-items:center;width:74px;height:74px;border-radius:50%;background:#343644;color:white;font-size:30px}
    article span{font-size:13px;background:#101014cf;bottom:8px;left:8px}
    video{background:transparent}
    main.fit video{object-fit:contain}
    main.normal article:first-child video,main.sharing article:first-child video{transform:none}
    main.noSelf article:first-child:not(:only-child){display:none}
    main.noSelf:has(article:nth-child(3)):not(:has(article:nth-child(4))){grid-template-columns:minmax(0,1fr)}
    p{padding:7px 12px 12px;color:#c7c9d1;font-size:13px}
    footer{background:#08090b;border-top:1px solid #292a30;gap:0;padding:5px 0}
    footer button,footer button[aria-pressed=true]{display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-width:0;min-height:62px;background:transparent;padding:0;color:white;font:500 clamp(10px,2.9vw,13px) system-ui}
    footer svg{width:26px;height:26px}
    footer button[aria-pressed=false] svg{color:#ff666b}
    footer button[aria-pressed=true] .slash{display:none}
    #share svg{color:#52e38b}
    #sound{flex:none;background:#343641;margin:6px 20px}
    dialog{background:#1c1d23;color:white;border:none;border-radius:20px 20px 0 0;width:100%;max-width:620px;max-height:78%;padding:16px;margin:auto auto 0;overflow:auto}
    dialog::backdrop{background:#0009}
    dialog header{display:flex;align-items:center;justify-content:space-between;font-size:18px;font-weight:650;margin-bottom:10px}
    dialog button,dialog section{display:block;text-align:left;width:100%;background:transparent;border-radius:0;padding:14px 8px;border-top:1px solid #383941;font-size:16px;overflow-wrap:anywhere}
    dialog header button{flex:none;width:auto;min-height:44px;border:0;color:#c8bdff;padding:8px}
    dialog button.danger{color:#ff8589}
    button:active{opacity:.65}
    @media(orientation:landscape) and (max-height:500px){footer button{min-height:44px;gap:2px}footer svg{height:20px}p{padding:3px}main{grid-auto-flow:column;grid-auto-columns:1fr}}
  \`;
  document.head.append(style);
  const make = (tag, label) => {
    const el = document.createElement(tag);
    if (label) el.textContent = label;
    return el;
  };
  const panel = make('dialog');
  document.body.append(panel);
  let sheet = '';
  let lastRoster = '';
  const close = () => { sheet = ''; panel.close(); };
  panel.onclose = () => { if (!panel.open) sheet = ''; };
  function open(title) {
    sheet = title;
    panel.replaceChildren();
    const header = make('header',title);
    const done = make('button','Done');
    done.onclick = close;
    header.append(done);
    panel.append(header);
    if (!panel.open) panel.showModal();
  }
  function option(label, action, danger) {
    const item = make('button',label);
    if (danger) item.className = 'danger';
    item.onclick = () => { close(); action(); };
    panel.append(item);
  }
  const active = () => large ? typeof connected !== 'undefined' && connected : typeof ready !== 'undefined' && ready;
  const pressed = el => el.getAttribute('aria-pressed') === 'true';
  let display = null;
  let busy = false;
  async function stopDisplay() {
    const track = display;
    if (!track) return;
    display = null;
    main.classList.remove('sharing');
    track.stop();
    try {
      if (large) { await me.unpublishTrack(track); render(); }
      else {
        local.removeTrack(track);
        await Promise.all(Array.from(peers.values(), p => selectTracks(p.pc)));
      }
    } finally { camera.disabled = !active(); }
  }
  async function shareScreen() {
    if (busy || !active()) return;
    busy = true;
    camera.disabled = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
      display = stream.getVideoTracks()[0];
      if (!active()) { await stopDisplay(); return; }
      display.onended = () => void stopDisplay();
      main.classList.add('sharing');
      if (large) {
        // Existing receivers subscribe to a single video slot per person.
        await me.publishTrack(display,{source:Track.Source.Camera});
        render();
      } else {
        local.addTrack(display);
        play(preview.video);
        await Promise.all(Array.from(peers.values(), p => selectTracks(p.pc)));
      }
    } catch {
      await stopDisplay().catch(() => {});
      document.querySelector('p').textContent = 'Screen sharing cancelled or unavailable.';
    } finally { busy = false; camera.disabled = !!display || !active(); }
  }
  function sharing() {
    open('Share');
    if (display) option('Stop sharing screen',stopDisplay,true);
    else if (active() && navigator.mediaDevices?.getDisplayMedia && !busy) {
      if (pressed(camera) || camera.disabled) panel.append(make('section','Stop video before sharing your screen.'));
      else option('Share screen',shareScreen);
    }
    option('Share meeting invitation',() => post('invite'));
  }
  function more() {
    open('More');
    const toggle = (key,on,off) => option(main.classList.contains(key) ? off : on, () => main.classList.toggle(key));
    toggle('fit','Fit videos to frame','Fill video frames');
    toggle('normal','Turn off camera mirroring','Mirror my camera');
    toggle('noSelf','Hide my tile when others join','Show my tile');
    if (host) option('End meeting for everyone',() => post('end'),true);
  }
  function control(path, label, click, existing) {
    const button = make('button');
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/>' +
      (existing ? '<path class="slash" d="M3 3l18 18"/>' : '') + '</svg>';
    const text = make('div',label);
    button.append(text);
    button.onclick = click;
    bar.append(button);
    return {button,text};
  }
  const audioAction = control('M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v4 M9 22h6','Unmute',() => mic.click(),mic);
  const videoAction = control('M3 6h12v12H3z M15 10l6-4v12l-6-4','Start video',() => camera.click(),camera);
  const share = control('M12 15V2 M7 7l5-5 5 5 M4 11v10h16V11','Share',sharing);
  share.button.id = 'share';
  const people = control('M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M2 21v-2a7 6 0 0 1 14 0v2 M17 4a4 4 0 0 1 0 7 M18 14q4 1 4 7','People',() => {
    open('Participants'); lastRoster = ''; sync();
  });
  control('M4 12h.5 M12 12h.5 M20 12h.5','More',more);
  bar.before(soundButton);
  mic.style.display = camera.style.display = 'none';
  bar.dataset.enhanced = 'true';
  let previous;
  function sync() {
    const live = active();
    if (live !== previous) {
      previous = live;
      post(live ? 'connected' : 'disconnected');
      if (!live && display) void stopDisplay();
    }
    const names = live ? ['You', ...(large
      ? Array.from(room.remoteParticipants.values(), person => person.name || 'Church member')
      : Array.from(peers.values(), peer => peer.label.textContent))] : [];
    const roster = JSON.stringify(names);
    if (sheet === 'Participants' && roster !== lastRoster) {
      lastRoster = roster;
      panel.querySelectorAll('section').forEach(row => row.remove());
      for (const name of names) panel.append(make('section',name));
      if (!names.length) panel.append(make('section','No active connection'));
    }
    people.text.textContent = 'People (' + names.length + ')';
    people.button.setAttribute('aria-label', 'Participants (' + names.length + ')');
    const selfVideo = main.querySelector('article:first-child video');
    if (selfVideo && !large) selfVideo.style.visibility = pressed(camera) || display ? 'visible' : 'hidden';
    audioAction.text.textContent = pressed(mic) ? 'Mute' : 'Unmute';
    videoAction.text.textContent = pressed(camera) ? 'Stop video' : 'Start video';
    share.text.textContent = display ? 'Sharing' : 'Share';
    audioAction.button.disabled = !live || mic.disabled;
    videoAction.button.disabled = !live || camera.disabled || busy || !!display;
    audioAction.button.setAttribute('aria-pressed',String(pressed(mic)));
    videoAction.button.setAttribute('aria-pressed',String(pressed(camera)));
  }
  sync();
  const timer = setInterval(sync,500);
  window.addEventListener('pagehide',() => { clearInterval(timer); display?.stop(); });
})();
true;
`;
}
