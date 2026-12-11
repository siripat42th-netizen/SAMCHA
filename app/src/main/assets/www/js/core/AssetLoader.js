window.GSC = window.GSC || {};
GSC.AssetLoader = {
  CORE_ASSETS: [
    'images/brand/splash-4mode.webp', 'images/brand/logo-title-3d.webp', 'images/brand/app-icon.webp',
    'images/stage/stage-portrait.webp', 'images/stage/stage-landscape.webp',
    'images/mascots/green.png', 'images/mascots/yellow.png', 'images/mascots/pink.png', 'images/mascots/trio-icon.png', 'images/mascots/green_cheer.png', 'images/mascots/yellow_cheer.png', 'images/mascots/pink_suspect.png',
    'images/ui/emblem-classic.webp', 'images/ui/emblem-chaos.webp', 'images/ui/emblem-crown.webp',
    'images/ui/emblem-gift.webp', 'images/ui/icon_star.webp', 'images/ui/icon_game_word.webp', 'images/ui/icon_game_song.webp', 'images/ui/icon_game_star.webp', 'images/ui/icon_game_millionaire.webp', 'images/ui/icon_game_hazard.webp', 'images/ui/icon_game_spy.webp'
  ],
  preloadCore(onProgress) {
    const list = this.CORE_ASSETS;
    let done = 0;
    return new Promise((resolve) => {
      const finishTimer = setTimeout(resolve, 2400);
      const step = () => {
        done++;
        if (onProgress) onProgress(done / list.length);
        if (done >= list.length) { clearTimeout(finishTimer); resolve(); }
      };
      list.forEach(src => { const img = new Image(); img.onload = step; img.onerror = step; img.src = src; });
    });
  },
  preloadDeck(deck) {
    if (!deck || !Array.isArray(deck.words)) return;
    deck.words.slice(0, 14).forEach(w => {
      const raw = w.customImg || w.img;
      const src = GSC.DeckStore ? GSC.DeckStore.resolveImage(raw, w.img) : raw;
      if (src) { const img = new Image(); img.src = src; }
    });
  }
};
