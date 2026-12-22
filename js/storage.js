RD.storage = (function () {
  var data = { stars: {}, best: 0, sound: true, music: true, tutorialDone: false };
  try {
    var raw = localStorage.getItem(RD.config.storageKey);
    if (raw) data = Object.assign(data, JSON.parse(raw));
  } catch (e) {}
  function save() {
    try { localStorage.setItem(RD.config.storageKey, JSON.stringify(data)); } catch (e) {}
  }
  return {
    get: function (key) { return data[key]; },
    set: function (key, value) { data[key] = value; save(); },
    stars: function (level) { return data.stars[level] || 0; },
    setStars: function (level, stars) {
      if (stars > (data.stars[level] || 0)) { data.stars[level] = stars; save(); }
    },
    unlocked: function (level) {
      return RD.config.unlockAllLevels || level === 0 || (data.stars[level - 1] || 0) > 0;
    },
    total: function () {
      return Object.keys(data.stars).reduce(function (sum, k) { return sum + data.stars[k]; }, 0);
    }
  };
})();
