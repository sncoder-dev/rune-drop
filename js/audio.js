RD.audio = (function () {
  var volumes = { click: 0.5, drop: 0.5, merge: 0.65, bolt: 0.35, hit: 0.55, attack: 0.6, rock: 0.6, freeze: 0.5, crack: 0.6, spell: 0.6, quake: 0.7, win: 0.7, lose: 0.6, star: 0.6 };
  var pools = {};
  var music = new Audio('assets/sounds/music.mp3');
  var started = false;
  music.loop = true;
  music.volume = 0.3;
  Object.keys(volumes).forEach(function (name) {
    pools[name] = { index: 0, items: [] };
    for (var i = 0; i < 4; i++) {
      var a = new Audio('assets/sounds/' + name + '.mp3');
      a.preload = 'auto';
      a.volume = volumes[name];
      a.preservesPitch = false;
      a.webkitPreservesPitch = false;
      pools[name].items.push(a);
    }
  });
  function attempt(a) {
    var p = a.play();
    if (p && p.catch) p.catch(function () {});
  }
  function refresh() {
    if (started && RD.storage.get('music') && !document.hidden) attempt(music);
    else music.pause();
  }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pointerdown', function () {
    if (!started) { started = true; refresh(); }
  });
  return {
    play: function (name, rate) {
      if (!started || !RD.storage.get('sound') || !pools[name]) return;
      var pool = pools[name];
      var a = pool.items[pool.index];
      pool.index = (pool.index + 1) % pool.items.length;
      try { a.currentTime = 0; } catch (e) {}
      a.playbackRate = rate || 1;
      attempt(a);
    },
    toggle: function (key) {
      RD.storage.set(key, !RD.storage.get(key));
      refresh();
    }
  };
})();
