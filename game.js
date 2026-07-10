(() => {
  "use strict";

  // ----- Planet journey -----
  const PLANETS = [
    {
      id: "earth",
      name: "Earth",
      travelCost: 0,
      unlockNextCost: 150,
    },
    {
      id: "mars",
      name: "Mars",
      travelCost: 150,
      unlockNextCost: 800,
    },
    {
      id: "jupiter",
      name: "Jupiter",
      travelCost: 800,
      unlockNextCost: 4000,
    },
    {
      id: "saturn",
      name: "Saturn",
      travelCost: 4000,
      unlockNextCost: 18000,
    },
    {
      id: "venus",
      name: "Venus",
      travelCost: 18000,
      unlockNextCost: 75000,
    },
    {
      id: "mercury",
      name: "Mercury",
      travelCost: 75000,
      unlockNextCost: null,
      finale: true,
      finaleClicks: 100,
    },
  ];

  // Shop catalog (base costs scale with planet index)
  const SHOP_DEFS = [
    {
      id: "meteor",
      name: "Meteor Boost",
      desc: "+1 point per click",
      baseCost: 15,
      costMult: 1.35,
      type: "click",
      value: 1,
    },
    {
      id: "comet",
      name: "Comet Strike",
      desc: "+5 points per click",
      baseCost: 100,
      costMult: 1.4,
      type: "click",
      value: 5,
    },
    {
      id: "satellite",
      name: "Satellite",
      desc: "+1 point per second",
      baseCost: 50,
      costMult: 1.3,
      type: "auto",
      value: 1,
    },
    {
      id: "station",
      name: "Space Station",
      desc: "+5 points per second",
      baseCost: 300,
      costMult: 1.35,
      type: "auto",
      value: 5,
    },
    {
      id: "colony",
      name: "Orbital Colony",
      desc: "+25 points per second",
      baseCost: 2000,
      costMult: 1.4,
      type: "auto",
      value: 25,
    },
    {
      id: "multiplier",
      name: "Gravity Multiplier",
      desc: "×2 all click & auto income",
      baseCost: 5000,
      costMult: 2.5,
      type: "mult",
      value: 2,
      max: 5,
    },
  ];

  const POWERUP_INTERVAL_MS = 3 * 60 * 1000; // every 3 minutes
  const POWERUP_DURATION_MS = 60 * 1000; // 1 minute of auto-click
  const POWERUP_FLOAT_MS = 12 * 1000; // how long the icon stays on screen
  const POWERUP_CLICK_RATE_MS = 100; // clicks 10×/sec while active
  const PLANET_SCALE_MAX = 1.18;
  const PLANET_SCALE_MIN = 1;
  const PLANET_SCALE_GROW = 0.025;
  const PLANET_SCALE_SHRINK = 0.008;

  // ----- State -----
  const state = {
    screen: "start",
    points: 0,
    planetIndex: 0,
    owned: {},
    clickPower: 1,
    autoPower: 0,
    multiplier: 1,
    planetScale: 1,
    lastClickTime: 0,
    finaleClicks: 0,
    isFinale: false,
    powerupActiveUntil: 0,
    nextPowerupAt: 0,
    powerupVisible: false,
    musicStarted: false,
  };

  SHOP_DEFS.forEach((item) => {
    state.owned[item.id] = 0;
  });

  // ----- DOM -----
  const $ = (sel) => document.querySelector(sel);
  const startScreen = $("#start-screen");
  const gameScreen = $("#game-screen");
  const winScreen = $("#win-screen");
  const startBtn = $("#start-btn");
  const planetEl = $("#planet");
  const scoreEl = $("#score");
  const ppsEl = $("#pps");
  const ppcEl = $("#ppc");
  const planetNameEl = $("#planet-name");
  const shopItemsEl = $("#shop-items");
  const nextPlanetBtn = $("#next-planet-btn");
  const progressEl = $("#planet-progress");
  const floatingPowerup = $("#floating-powerup");
  const powerupBanner = $("#powerup-banner");
  const powerupTimer = $("#powerup-timer");
  const finaleHint = $("#finale-hint");
  const mercuryClicksEl = $("#mercury-clicks");

  // ----- Screens -----
  function showScreen(name) {
    state.screen = name;
    startScreen.classList.toggle("active", name === "start");
    gameScreen.classList.toggle("active", name === "game");
    winScreen.classList.toggle("active", name === "win");
  }

  // ----- Formatting -----
  function formatNum(n) {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
    return Math.floor(n).toLocaleString();
  }

  function itemCost(def) {
    const owned = state.owned[def.id] || 0;
    const planetScale = 1 + state.planetIndex * 0.15;
    return Math.floor(def.baseCost * planetScale * Math.pow(def.costMult, owned));
  }

  function recomputePowers() {
    if (state.isFinale) {
      state.clickPower = 1;
      state.autoPower = 0;
      state.multiplier = 1;
      return;
    }
    let click = 1;
    let auto = 0;
    let mult = 1;
    SHOP_DEFS.forEach((def) => {
      const count = state.owned[def.id] || 0;
      if (def.type === "click") click += def.value * count;
      if (def.type === "auto") auto += def.value * count;
      if (def.type === "mult") {
        for (let i = 0; i < count; i++) mult *= def.value;
      }
    });
    state.clickPower = click;
    state.autoPower = auto;
    state.multiplier = mult;
  }

  function effectiveClick() {
    return state.clickPower * state.multiplier;
  }

  function effectiveAuto() {
    return state.autoPower * state.multiplier;
  }

  // ----- UI updates -----
  function buildProgress() {
    progressEl.innerHTML = "";
    PLANETS.forEach((p, i) => {
      const dot = document.createElement("span");
      dot.className = "progress-dot";
      dot.title = p.name;
      if (i < state.planetIndex) dot.classList.add("done");
      if (i === state.planetIndex) dot.classList.add("current");
      progressEl.appendChild(dot);
    });
  }

  function renderShop() {
    shopItemsEl.innerHTML = "";
    if (state.isFinale) {
      const note = document.createElement("p");
      note.className = "shop-sub";
      note.textContent =
        "Shop closed on Mercury. Auto-clickers and multipliers are gone — click 100 times by hand.";
      shopItemsEl.appendChild(note);
      nextPlanetBtn.disabled = true;
      nextPlanetBtn.textContent = "Final challenge";
      return;
    }

    SHOP_DEFS.forEach((def) => {
      const owned = state.owned[def.id] || 0;
      const cost = itemCost(def);
      const atMax = def.max != null && owned >= def.max;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "shop-item";
      btn.disabled = atMax || state.points < cost;
      btn.innerHTML = `
        <span class="shop-item-name">${def.name}</span>
        <span class="shop-item-cost">${atMax ? "MAX" : formatNum(cost)}</span>
        <span class="shop-item-desc">${def.desc}</span>
        <span class="shop-item-owned">Owned: ${owned}${def.max ? " / " + def.max : ""}</span>
      `;
      btn.addEventListener("click", () => buyItem(def));
      shopItemsEl.appendChild(btn);
    });

    const planet = PLANETS[state.planetIndex];
    const isLast = state.planetIndex >= PLANETS.length - 1;
    if (isLast) {
      nextPlanetBtn.disabled = true;
      nextPlanetBtn.textContent = "Final planet";
    } else {
      const cost = planet.unlockNextCost;
      const canTravel = state.points >= cost;
      nextPlanetBtn.disabled = !canTravel;
      nextPlanetBtn.textContent = `Travel to ${PLANETS[state.planetIndex + 1].name} (${formatNum(cost)})`;
    }
  }

  function updateHUD() {
    scoreEl.textContent = formatNum(state.points);
    ppsEl.textContent = formatNum(effectiveAuto());
    ppcEl.textContent = formatNum(effectiveClick());
    planetNameEl.textContent = PLANETS[state.planetIndex].name;
    if (state.isFinale) {
      mercuryClicksEl.textContent = String(state.finaleClicks);
    }
  }

  function setPlanetVisual() {
    const planet = PLANETS[state.planetIndex];
    planetEl.className = `planet ${planet.id}`;
    const rings = planetEl.querySelector(".planet-rings");
    if (planet.id === "saturn") {
      rings.removeAttribute("hidden");
    } else {
      rings.setAttribute("hidden", "");
    }
    planetEl.style.setProperty("--planet-scale", String(state.planetScale));
  }

  // ----- Actions -----
  function spawnFloatText(x, y, text) {
    const el = document.createElement("span");
    el.className = "click-float";
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 800);
  }

  function doClick(clientX, clientY, fromAuto) {
    if (state.screen !== "game") return;

    if (state.isFinale) {
      if (fromAuto) return; // no auto during finale
      state.finaleClicks += 1;
      state.lastClickTime = performance.now();
      state.planetScale = Math.min(PLANET_SCALE_MAX, state.planetScale + PLANET_SCALE_GROW);
      planetEl.style.setProperty("--planet-scale", String(state.planetScale));
      if (clientX != null) {
        spawnFloatText(clientX, clientY, `${state.finaleClicks}/100`);
      }
      updateHUD();
      if (state.finaleClicks >= PLANETS[state.planetIndex].finaleClicks) {
        winGame();
      }
      return;
    }

    const gain = effectiveClick();
    state.points += gain;
    state.lastClickTime = performance.now();
    state.planetScale = Math.min(PLANET_SCALE_MAX, state.planetScale + PLANET_SCALE_GROW);
    planetEl.style.setProperty("--planet-scale", String(state.planetScale));

    if (clientX != null && !fromAuto) {
      spawnFloatText(clientX, clientY, `+${formatNum(gain)}`);
    }

    updateHUD();
    renderShop();
  }

  function buyItem(def) {
    if (state.isFinale) return;
    const owned = state.owned[def.id] || 0;
    if (def.max != null && owned >= def.max) return;
    const cost = itemCost(def);
    if (state.points < cost) return;
    state.points -= cost;
    state.owned[def.id] = owned + 1;
    recomputePowers();
    updateHUD();
    renderShop();
  }

  function travelNext() {
    if (state.isFinale) return;
    const planet = PLANETS[state.planetIndex];
    if (planet.unlockNextCost == null) return;
    if (state.points < planet.unlockNextCost) return;

    state.points -= planet.unlockNextCost;
    state.planetIndex += 1;
    state.planetScale = 1;

    const next = PLANETS[state.planetIndex];
    if (next.finale) {
      enterFinale();
    } else {
      setPlanetVisual();
      buildProgress();
      recomputePowers();
      updateHUD();
      renderShop();
    }
  }

  function enterFinale() {
    state.isFinale = true;
    state.finaleClicks = 0;
    // Wipe shop bonuses — player must click Mercury 100 times manually
    SHOP_DEFS.forEach((def) => {
      state.owned[def.id] = 0;
    });
    recomputePowers();
    // Cancel any active power-up
    state.powerupActiveUntil = 0;
    hidePowerup();
    powerupBanner.classList.add("hidden");

    setPlanetVisual();
    buildProgress();
    finaleHint.classList.remove("hidden");
    updateHUD();
    renderShop();
  }

  function winGame() {
    state.powerupActiveUntil = 0;
    hidePowerup();
    showScreen("win");
    playWinTone();
  }

  function startGame() {
    ensureMusic();
    showScreen("game");
    state.planetIndex = 0;
    state.points = 0;
    state.isFinale = false;
    state.finaleClicks = 0;
    state.planetScale = 1;
    SHOP_DEFS.forEach((def) => {
      state.owned[def.id] = 0;
    });
    recomputePowers();
    setPlanetVisual();
    buildProgress();
    finaleHint.classList.add("hidden");
    updateHUD();
    renderShop();
    state.nextPowerupAt = performance.now() + POWERUP_INTERVAL_MS;
  }

  // ----- Power-up -----
  function hidePowerup() {
    state.powerupVisible = false;
    floatingPowerup.classList.add("hidden");
  }

  function spawnPowerup() {
    if (state.screen !== "game" || state.isFinale) return;
    if (state.powerupActiveUntil > performance.now()) return;

    const margin = 80;
    const x = margin + Math.random() * (window.innerWidth - margin * 2 - 72);
    const y = margin + Math.random() * (window.innerHeight - margin * 2 - 72);
    floatingPowerup.style.left = `${x}px`;
    floatingPowerup.style.top = `${y}px`;
    floatingPowerup.classList.remove("hidden");
    state.powerupVisible = true;

    // Drift across screen
    const driftX = (Math.random() > 0.5 ? 1 : -1) * (80 + Math.random() * 120);
    const driftY = (Math.random() > 0.5 ? 1 : -1) * (40 + Math.random() * 80);
    floatingPowerup.style.transition = `left ${POWERUP_FLOAT_MS}ms linear, top ${POWERUP_FLOAT_MS}ms linear, opacity 0.4s`;
    requestAnimationFrame(() => {
      floatingPowerup.style.left = `${Math.max(margin, Math.min(window.innerWidth - margin - 72, x + driftX))}px`;
      floatingPowerup.style.top = `${Math.max(margin, Math.min(window.innerHeight - margin - 72, y + driftY))}px`;
    });

    setTimeout(() => {
      if (state.powerupVisible) hidePowerup();
    }, POWERUP_FLOAT_MS);
  }

  function collectPowerup() {
    if (!state.powerupVisible || state.isFinale) return;
    hidePowerup();
    state.powerupActiveUntil = performance.now() + POWERUP_DURATION_MS;
    powerupBanner.classList.remove("hidden");
    updatePowerupBanner();
  }

  function updatePowerupBanner() {
    const remaining = Math.max(0, state.powerupActiveUntil - performance.now());
    if (remaining <= 0) {
      powerupBanner.classList.add("hidden");
      return;
    }
    powerupTimer.textContent = String(Math.ceil(remaining / 1000));
  }

  // ----- Ambient space music (Web Audio) -----
  let audioCtx = null;
  let masterGain = null;

  function ensureMusic() {
    if (state.musicStarted) return;
    state.musicStarted = true;
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.08;
      masterGain.connect(audioCtx.destination);

      // Soft low drone
      const drone = audioCtx.createOscillator();
      drone.type = "sine";
      drone.frequency.value = 55;
      const droneGain = audioCtx.createGain();
      droneGain.gain.value = 0.5;
      drone.connect(droneGain);
      droneGain.connect(masterGain);
      drone.start();

      // Higher pad
      const pad = audioCtx.createOscillator();
      pad.type = "triangle";
      pad.frequency.value = 110;
      const padGain = audioCtx.createGain();
      padGain.gain.value = 0.15;
      const lfo = audioCtx.createOscillator();
      lfo.frequency.value = 0.08;
      const lfoGain = audioCtx.createGain();
      lfoGain.gain.value = 0.08;
      lfo.connect(lfoGain);
      lfoGain.connect(padGain.gain);
      pad.connect(padGain);
      padGain.connect(masterGain);
      pad.start();
      lfo.start();

      // Slow shimmer
      const shimmer = audioCtx.createOscillator();
      shimmer.type = "sine";
      shimmer.frequency.value = 220;
      const shimGain = audioCtx.createGain();
      shimGain.gain.value = 0.04;
      const shimLfo = audioCtx.createOscillator();
      shimLfo.frequency.value = 0.05;
      const shimLfoGain = audioCtx.createGain();
      shimLfoGain.gain.value = 0.03;
      shimLfo.connect(shimLfoGain);
      shimLfoGain.connect(shimGain.gain);
      shimmer.connect(shimGain);
      shimGain.connect(masterGain);
      shimmer.start();
      shimLfo.start();

      // Gentle filter sweep noise-like feel via detuned fifth
      const fifth = audioCtx.createOscillator();
      fifth.type = "sine";
      fifth.frequency.value = 82.5;
      const fifthGain = audioCtx.createGain();
      fifthGain.gain.value = 0.12;
      fifth.connect(fifthGain);
      fifthGain.connect(masterGain);
      fifth.start();
    } catch (_) {
      // Audio unavailable — silent fail
    }
  }

  function playWinTone() {
    if (!audioCtx) return;
    try {
      const now = audioCtx.currentTime;
      [261.63, 329.63, 392.0, 523.25].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0, now + i * 0.25);
        g.gain.linearRampToValueAtTime(0.15, now + i * 0.25 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.25 + 0.8);
        osc.connect(g);
        g.connect(masterGain || audioCtx.destination);
        osc.start(now + i * 0.25);
        osc.stop(now + i * 0.25 + 0.85);
      });
    } catch (_) {
      /* ignore */
    }
  }

  // ----- Game loop -----
  let lastTick = performance.now();
  let lastAutoClick = 0;

  function tick(now) {
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;

    if (state.screen === "game") {
      // Passive income
      if (!state.isFinale && effectiveAuto() > 0) {
        state.points += effectiveAuto() * dt;
      }

      // Planet shrink when not clicking
      if (now - state.lastClickTime > 200) {
        if (state.planetScale > PLANET_SCALE_MIN) {
          state.planetScale = Math.max(
            PLANET_SCALE_MIN,
            state.planetScale - PLANET_SCALE_SHRINK * dt * 60
          );
          planetEl.style.setProperty("--planet-scale", String(state.planetScale));
        }
      }

      // Floating power-up spawn
      if (!state.isFinale && now >= state.nextPowerupAt) {
        spawnPowerup();
        state.nextPowerupAt = now + POWERUP_INTERVAL_MS;
      }

      // Active power-up auto-clicks
      if (state.powerupActiveUntil > now && !state.isFinale) {
        updatePowerupBanner();
        if (now - lastAutoClick >= POWERUP_CLICK_RATE_MS) {
          lastAutoClick = now;
          doClick(null, null, true);
        }
      } else if (state.powerupActiveUntil > 0 && state.powerupActiveUntil <= now) {
        state.powerupActiveUntil = 0;
        powerupBanner.classList.add("hidden");
      }

      updateHUD();
      // Refresh shop affordability periodically
      if (Math.floor(now / 250) !== Math.floor((now - dt * 1000) / 250)) {
        renderShop();
      }
    }

    requestAnimationFrame(tick);
  }

  // ----- Events -----
  startBtn.addEventListener("click", startGame);

  planetEl.addEventListener("click", (e) => {
    doClick(e.clientX, e.clientY, false);
  });

  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.key === " ") {
      if (state.screen !== "game") return;
      e.preventDefault();
      const rect = planetEl.getBoundingClientRect();
      doClick(rect.left + rect.width / 2, rect.top + rect.height / 3, false);
    }
  });

  nextPlanetBtn.addEventListener("click", travelNext);

  floatingPowerup.addEventListener("click", (e) => {
    e.stopPropagation();
    collectPowerup();
  });
  floatingPowerup.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      collectPowerup();
    }
  });

  // Boot
  showScreen("start");
  requestAnimationFrame(tick);
})();
