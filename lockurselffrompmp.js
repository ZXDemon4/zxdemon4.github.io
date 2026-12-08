(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed) {
    throw new Error('BRO JUST FUCKING UNBOX ME');
  }

  const BOT_API_URL = 'https://lockclocklock.disgold555.workers.dev';
  const MAX_ATTEMPTS = 3;
  const SERVER_INVITE = 'https://discord.gg/ps2XZ4vhm3';
  const MAX_IMAGES = 10;
  const MAX_IMAGE_CHARS = 7000000; 
  const LAYER_COUNT = 6; 
  const DEVTOOLS_GROWTH = 250; 
  const FONT = "'Comic Sans MS','Comic Sans','Chalkboard SE',cursive";

  const vm = Scratch.vm;
  const runtime = vm.runtime;

  function getKeyByValue(object, name, value) {
    for (const key in object) {
      if (object[key][name] === value) return key;
    }
    return "";
  }

  const cfg = {
    title: 'ehh, you need a password to unlock this game',
    color: '#000000',
    mask: true
  };

  const HIDE_CSS = `
    .blocklyBlockCanvas, .blocklyBlockCanvas *, .blocklyBubbleCanvas, .blocklyBubbleCanvas * {
      visibility: hidden !important;
    }
    .scratchCategoryMenu *, [class*="categories_"] * {
      visibility: hidden !important;
    }
  `;

  let mode = null; 
  let localPassword = '';
  let botCode = '';
  let attemptsLeft = MAX_ATTEMPTS;
  let busy = false;
  let crashed = false;
  let unlocking = false;
  let active = false;

  let layers = [];
  let titleEl = null;
  let inputEl = null;
  let errorEl = null;
  let styleEl = null;
  let observer = null;
  let stopTimer = null;
  let guardTimer = null;
  let imagesEl = null;
  let images = []; 
  let baseW = 0;
  let baseH = 0;
  let baseDpr = 1;

  const normalizeHex = (value) => {
    let v = String(value).trim();
    if (!v.startsWith('#')) v = '#' + v;
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) {
      if (v.length === 4) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
      return v.toLowerCase();
    }
    return null;
  };

  const textColorFor = (hex) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 140 ? '#000000' : '#ffffff';
  };

  const menuBarBottom = () => {
    const bar = document.querySelector('[class*="menu-bar_menu-bar_"]');
    if (!bar) return 48;
    return Math.max(0, Math.round(bar.getBoundingClientRect().bottom));
  };

  const isDevtoolsKey = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'F12') return true;
    if (mod && e.shiftKey && ['KeyI', 'KeyJ', 'KeyC'].includes(e.code)) return true;
    if (mod && e.code === 'KeyU') return true;
    if (e.metaKey && e.altKey && ['KeyI', 'KeyJ', 'KeyU', 'KeyC'].includes(e.code)) return true;
    return false;
  };

  const takeBaseline = () => {
    baseW = window.outerWidth - window.innerWidth;
    baseH = window.outerHeight - window.innerHeight;
    baseDpr = window.devicePixelRatio;
  };

  const devtoolsOpen = () => {
    if (window.devicePixelRatio !== baseDpr) {
      takeBaseline();
      return false;
    }
    const growW = window.outerWidth - window.innerWidth - baseW;
    const growH = window.outerHeight - window.innerHeight - baseH;
    return growW > DEVTOOLS_GROWTH || growH > DEVTOOLS_GROWTH;
  };

  const bytesToBase64 = (bytes) => {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  };

  const MIME = {
    svg: 'image/svg+xml',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp'
  };

  const base64ToSrc = (raw) => {
    if (!raw || raw.length > MAX_IMAGE_CHARS) return null;
    if (/^data:image\//i.test(raw)) return raw;
    if (raw.startsWith('<svg') || raw.startsWith('<?xml')) {
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(raw);
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(raw)) return null;
    let mime = 'image/png';
    if (raw.startsWith('PHN2Zy') || raw.startsWith('PD94bWw')) mime = 'image/svg+xml';
    else if (raw.startsWith('/9j/')) mime = 'image/jpeg';
    else if (raw.startsWith('R0lGOD')) mime = 'image/gif';
    else if (raw.startsWith('UklGR')) mime = 'image/webp';
    return 'data:' + mime + ';base64,' + raw.replace(/\s+/g, '');
  };

  const urlToSrc = (raw) => {
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^data:image\//i.test(raw)) return raw;
    return null;
  };

  const costumeToSrc = (target, raw) => {
    const n = Math.floor(Number(raw));
    if (!target || !Number.isFinite(n) || n < 1) return null;
    const costume = target.getCostumes()[n - 1];
    if (!costume || !costume.asset || !costume.asset.data) return null;
    const fmt = String(costume.asset.dataFormat || costume.dataFormat || 'png').toLowerCase();
    const mime = MIME[fmt] || 'image/png';
    return 'data:' + mime + ';base64,' + bytesToBase64(costume.asset.data);
  };

  const renderImages = () => {
    if (!imagesEl) return;
    imagesEl.textContent = '';
    imagesEl.style.display = images.length ? 'flex' : 'none';
    images.forEach((src) => {
      const img = document.createElement('img');
      img.src = src;
      img.draggable = false;
      Object.assign(img.style, {
        maxWidth: 'min(420px, 80vw)',
        maxHeight: '30vh',
        objectFit: 'contain'
      });
      imagesEl.appendChild(img);
    });
  };

  const crash = () => {
    if (crashed) return;
    crashed = true;
    teardown();
    try {
      vm.runtime.stopAll();
    } catch (e) {}
    document.documentElement.innerHTML =
      '<head><meta charset="utf-8"><title>Aw, Snap!</title></head>' +
      '<body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;' +
      'justify-content:center;background:#000;color:#fff;font-family:' + FONT + '">' +
      '<div style="font-size:64px">:(</div>' +
      '<div style="font-size:24px;margin-top:12px">this game crashed.</div>' +
      '<div style="opacity:.6;margin-top:8px">reload the page to try again</div></body>';
  };

  const keyBlocker = (e) => {
    const t = e.target;
    const editable =
      t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (editable) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  };

  const onKeyDown = (e) => {
    if (isDevtoolsKey(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      crash();
      return;
    }
    keyBlocker(e);
  };

  const onContextMenu = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    crash();
  };

  const positionLayers = () => {
    const top = menuBarBottom() + 'px';
    layers.forEach((l) => (l.style.top = top));
  };

  const onResize = () => {
    positionLayers();
    if (!unlocking && !crashed && devtoolsOpen()) crash();
  };

  const teardown = () => {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', keyBlocker, true);
    window.removeEventListener('keypress', keyBlocker, true);
    window.removeEventListener('contextmenu', onContextMenu, true);
    if (observer) observer.disconnect();
    observer = null;
    clearInterval(stopTimer);
    clearInterval(guardTimer);
    stopTimer = null;
    guardTimer = null;
  };

  const applyStyle = () => {
    if (!layers.length) return;
    const fg = textColorFor(cfg.color);
    layers.forEach((l) => {
      l.style.background = cfg.color;
      l.style.color = fg;
    });
    titleEl.textContent = cfg.title;
    inputEl.type = cfg.mask ? 'password' : 'text';
    inputEl.style.color = fg;
    inputEl.style.borderColor = fg;
  };

  const buildOverlay = () => {
    styleEl = document.createElement('style');
    styleEl.textContent = HIDE_CSS;
    document.head.appendChild(styleEl);

    for (let i = 0; i < LAYER_COUNT; i++) {
      const l = document.createElement('div');
      l.id = 'l' + Math.random().toString(36).slice(2);
      Object.assign(l.style, {
        position: 'fixed',
        left: '0',
        right: '0',
        bottom: '0',
        zIndex: String(2147483640 + i),
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '24px',
        fontFamily: FONT,
        userSelect: 'none'
      });
      layers.push(l);
      document.body.appendChild(l);
    }

    const top = layers[layers.length - 1];

    titleEl = document.createElement('div');
    Object.assign(titleEl.style, {
      fontSize: '28px',
      fontWeight: '600',
      textAlign: 'center',
      padding: '0 20px',
      fontFamily: FONT
    });

    inputEl = document.createElement('input');
    Object.assign(inputEl.style, {
      width: 'min(430px, 80vw)',
      fontSize: '32px',
      padding: '10px 14px',
      background: 'transparent',
      border: '3px solid',
      borderRadius: '8px',
      outline: 'none',
      letterSpacing: '2px',
      userSelect: 'text',
      fontFamily: FONT
    });
    inputEl.autocomplete = 'off';
    inputEl.spellcheck = false;

    errorEl = document.createElement('div');
    Object.assign(errorEl.style, {
      minHeight: '24px',
      fontSize: '18px',
      opacity: '0.85',
      fontFamily: FONT
    });

    inputEl.addEventListener('keydown', (e) => {
      if (isDevtoolsKey(e)) return; 
      e.stopPropagation();
      if (e.key === 'Enter') submit();
    });

    imagesEl = document.createElement('div');
    Object.assign(imagesEl.style, {
      display: 'none',
      flexWrap: 'wrap',
      gap: '12px',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '0 20px'
    });

    top.append(titleEl, imagesEl, inputEl, errorEl);
    renderImages();

    takeBaseline();
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', keyBlocker, true);
    window.addEventListener('keypress', keyBlocker, true);
    window.addEventListener('contextmenu', onContextMenu, true);

    observer = new MutationObserver((muts) => {
      if (unlocking || crashed) return;
      for (const m of muts) {
        for (const n of m.removedNodes) {
          if (layers.includes(n) || n === styleEl) return crash();
        }
      }
    });
    observer.observe(document.body, { childList: true });
    observer.observe(document.head, { childList: true });

    guardTimer = setInterval(() => {
      if (unlocking || crashed) return;
      for (const l of layers) {
        if (!l.isConnected) return crash();
        const cs = getComputedStyle(l);
        if (
          cs.display === 'none' ||
          cs.visibility !== 'visible' ||
          parseFloat(cs.opacity) < 0.99 ||
          cs.pointerEvents === 'none' ||
          cs.position !== 'fixed'
        ) {
          return crash();
        }
      }
      if (!styleEl.isConnected) return crash();
      if (devtoolsOpen()) return crash();
    }, 300);

    positionLayers();
    applyStyle();
    setTimeout(() => inputEl.focus(), 50);
  };

  const unlock = () => {
    unlocking = true;
    teardown();
    layers.forEach((l) => l.remove());
    if (styleEl) styleEl.remove();
    layers = [];
    styleEl = null;
    titleEl = inputEl = errorEl = imagesEl = null;
    images = [];
    mode = null;
    localPassword = '';
    botCode = '';
    active = false;
    unlocking = false;
  };

  const submit = async () => {
    if (busy || crashed || !active) return;
    const guess = inputEl.value;
    if (!guess) return;
    busy = true;
    errorEl.textContent = 'checking...';

    let result = 'error';
    try {
      if (mode === 'local') {
        result = guess === localPassword ? 'ok' : 'wrong';
      } else {
        const res = await fetch(BOT_API_URL.replace(/\/$/, '') + '/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: botCode, password: guess })
        });
        const data = await res.json();
        result = data.ok ? 'ok' : data.reason || 'wrong';
      }
    } catch (err) {
      result = 'error';
    }
    busy = false;

    if (result === 'ok') return unlock();

    if (result === 'wrong') {
      attemptsLeft--;
      if (attemptsLeft <= 0) return crash();
      errorEl.textContent =
        'wrong password (' + attemptsLeft + (attemptsLeft === 1 ? ' try' : ' tries') + ' left)';
    } else if (result === 'nopass') {
      errorEl.textContent = 'no password set yet';
    } else if (result === 'ratelimit') {
      errorEl.textContent = 'too many tries, wait a minute';
    } else {
      errorEl.textContent = 'could not reach the bot server';
    }
    inputEl.value = '';
    inputEl.focus();
  };

  const lock = (newMode) => {
    mode = newMode;
    attemptsLeft = MAX_ATTEMPTS;
    if (!active) {
      active = true;
      buildOverlay();
    } else {
      applyStyle();
    }
    setTimeout(() => vm.runtime.stopAll(), 0);
    clearInterval(stopTimer);
    stopTimer = setInterval(() => {
      if (active) vm.runtime.stopAll();
    }, 250);
  };

  class lockfrompmp {
    constructor() {
      runtime.on('EXTENSION_ADDED', () => {
        runtime.startHats('lockurselffrompmp_onExtension');
      });

      runtime.on('PROJECT_LOADED', () => {
        const targets = runtime.targets;
        setTimeout(() => {
          for (let i = 0; i < targets.length; i++) {
            const target = targets[i];
            const object = target.blocks._blocks;
            const keyV = getKeyByValue(object, 'opcode', 'lockurselffrompmp_onProjectLoad');
            if (keyV) runtime._pushThread(object[keyV].id, target);
          }
        }, 10);
      });
    }

    getInfo() {
      return {
        id: 'lockurselffrompmp',
        name: 'lock urself from pmp',
        color1: '#de83d9',
        color2: '#c86cc3',
        color3: '#b556b0',
        blocks: [
          {
            opcode: 'lockWithBot',
            blockType: Scratch.BlockType.COMMAND,
            text: 'create lock with bot code [CODE]',
            arguments: {
              CODE: { type: Scratch.ArgumentType.STRING, defaultValue: 'mycode' }
            }
          },
          {
            opcode: 'lockWithPassword',
            blockType: Scratch.BlockType.COMMAND,
            text: 'create lock with password [PASSWORD]',
            arguments: {
              PASSWORD: { type: Scratch.ArgumentType.STRING, defaultValue: 'secret' }
            }
          },
          {
            opcode: 'openServer',
            blockType: Scratch.BlockType.COMMAND,
            text: 'server for bot code'
          },
          {
            opcode: 'addImage',
            blockType: Scratch.BlockType.COMMAND,
            text: 'add image [IMAGE] in [TYPE]',
            arguments: {
              IMAGE: { type: Scratch.ArgumentType.STRING, defaultValue: '' },
              TYPE: { type: Scratch.ArgumentType.STRING, menu: 'imageType', defaultValue: 'base64' }
            }
          },
          '---',
          {
            opcode: 'setTitle',
            blockType: Scratch.BlockType.COMMAND,
            text: 'customize lock title [TITLE]',
            arguments: {
              TITLE: {
                type: Scratch.ArgumentType.STRING,
                defaultValue: 'ehh, you need a password to unlock this game'
              }
            }
          },
          {
            opcode: 'setColor',
            blockType: Scratch.BlockType.COMMAND,
            text: 'lock color [COLOR]',
            arguments: {
              COLOR: { type: Scratch.ArgumentType.STRING, defaultValue: '#000000' }
            }
          },
          {
            opcode: 'setMask',
            blockType: Scratch.BlockType.COMMAND,
            text: 'lock password [STATE]',
            arguments: {
              STATE: { type: Scratch.ArgumentType.STRING, menu: 'onOff', defaultValue: 'on' }
            }
          },
          '---',
          {
            opcode: 'onExtension',
            blockType: Scratch.BlockType.EVENT,
            isEdgeActivated: false,
            text: 'when extension is added'
          },
          {
            opcode: 'onProjectLoad',
            blockType: Scratch.BlockType.EVENT,
            isEdgeActivated: false,
            text: 'when project loads'
          }
        ],
        menus: {
          onOff: { acceptReporters: true, items: ['on', 'off'] },
          imageType: { acceptReporters: true, items: ['base64', 'url', 'costume'] }
        }
      };
    }

    async lockWithBot(args) {
      const code = String(args.CODE).trim().toLowerCase();
      if (!code || crashed) return;
      try {
        const res = await fetch(BOT_API_URL.replace(/\/$/, '') + '/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code })
        });
        const data = await res.json();
        if (!data.exists || !data.hasPassword) {
          console.warn('[lock urself from pmp] "' + code + '" is not a usable bot code (unknown or no password set). Lock not created.');
          return;
        }
      } catch (err) {
        console.warn('[lock urself from pmp] could not reach the bot server. Lock not created.');
        return;
      }
      botCode = code;
      lock('bot');
    }

    lockWithPassword(args) {
      const pass = String(args.PASSWORD);
      if (!pass || crashed) return;
      localPassword = pass;
      lock('local');
    }

    openServer() {
      if (typeof Scratch.openWindow === 'function') {
        return Scratch.openWindow(SERVER_INVITE);
      }
      window.open(SERVER_INVITE, '_blank', 'noopener,noreferrer');
    }

    addImage(args, util) {
      if (crashed || images.length >= MAX_IMAGES) return;
      const type = String(args.TYPE).toLowerCase();
      const raw = String(args.IMAGE).trim();
      let src = null;
      if (type === 'costume') src = costumeToSrc(util && util.target, raw);
      else if (type === 'url') src = urlToSrc(raw);
      else src = base64ToSrc(raw);
      if (!src) {
        console.warn('[lock urself from pmp] could not read that image (' + type + ')');
        return;
      }
      images.push(src);
      renderImages();
    }

    setTitle(args) {
      cfg.title = String(args.TITLE);
      applyStyle();
    }

    setColor(args) {
      const hex = normalizeHex(args.COLOR);
      if (!hex) return;
      cfg.color = hex;
      applyStyle();
    }

    setMask(args) {
      cfg.mask = String(args.STATE).toLowerCase() !== 'off';
      applyStyle();
    }
  }

  Scratch.extensions.register(new lockfrompmp());
})(Scratch);
