window.GSC = window.GSC || {};
GSC.SceneManager = {
  current: 'splash',

  resolveAutoStage(sceneName) {
    if (sceneName === 'hazard' || sceneName === 'party') return 'temple';
    if (sceneName === 'song' || sceneName === 'spy') return 'retro80s';
    return 'studio';
  },

  applyStageTheme(prefOverride = null) {
    const pref = prefOverride || (GSC.App && GSC.App.settings && GSC.App.settings.stageTheme) || 'auto';
    const resolved = pref === 'auto' ? this.resolveAutoStage(this.current) : pref;
    document.body.dataset.stage = resolved;
  },

  go(name) {
    const prev = this.current;
    if (prev === 'game' && name !== 'game') {
      if (GSC.MascotDirector) GSC.MascotDirector.clearGameBanter();
      document.body.classList.remove('vfx-fever', 'vfx-boss', 'vfx-danger', 'vfx-climax');
      if (GSC.VfxEngine && GSC.VfxEngine.setClimax) GSC.VfxEngine.setClimax(false);
    }
    if (prev === 'song' && name !== 'song' && GSC.SongEngine) GSC.SongEngine.cleanup();
    if (prev === 'star' && name !== 'star' && GSC.StarEngine) GSC.StarEngine.cleanup();
    if (prev === 'millionaire' && name !== 'millionaire' && GSC.MillionaireEngine) GSC.MillionaireEngine.cleanup();
    if (prev === 'hazard' && name !== 'hazard' && GSC.HazardEngine) GSC.HazardEngine.cleanup();
    if (prev === 'spy' && name !== 'spy' && GSC.SpyEngine) GSC.SpyEngine.cleanup();

    this.current = name;
    document.querySelectorAll('.scene').forEach(el => {
      const active = el.id === `scene-${name}`;
      el.classList.toggle('active', active);
    });

    const dockScreens = ['hub', 'lobby', 'party', 'studio'];
    const dock = document.getElementById('floating-dock');
    if (dock) dock.classList.toggle('hidden', !dockScreens.includes(name));
    document.querySelectorAll('.dock-tab').forEach(tab => { tab.classList.toggle('active', tab.dataset.nav === name); });

    document.body.dataset.theme = (
      name === 'millionaire' ? 'millionaire' :
      name === 'hazard'      ? 'hazard' :
      name === 'song'        ? 'concert' :
      name === 'star'        ? 'spotlight' :
      name === 'spy'         ? 'spy' : 'arcade'
    );
    this.applyStageTheme();

    const isLandscapeGame = name === 'game';
    document.body.classList.toggle('is-landscape-scene', isLandscapeGame);
    if (!isLandscapeGame) {
      GSC.NativeBridge.setImmersive(false);
      GSC.NativeBridge.setOrientation('portrait');
      const scroller = document.querySelector(`#scene-${name} .scene-scroll`);
      if (scroller) scroller.scrollTop = 0;
    }

    if (GSC.AudioEngine) {
      if (name === 'game') GSC.AudioEngine.setBgmMood('play');
      else if (name === 'millionaire' || name === 'hazard' || name === 'spy') GSC.AudioEngine.setBgmMood('millionaire');
      else GSC.AudioEngine.setBgmMood('lobby');
    }
    GSC.EventBus.emit('scene:change', { from: prev, to: name });
  }
};
