/* ============================================================================
   MAIN.JS — Gang Sam Cha Party Box v5.4.9 FINAL (6 Games, Zero XP, Fixed Lifecycle)
   ============================================================================ */
window.GSC = window.GSC || {};

GSC.App = {
  settings: null,
  party: null,
  lastSummary: null,
  nextIsRematch: false,

  state: {
    mode: 'classic', // classic | chaos | potato
    selectedDeck: null,
    roundsTotal: 3,
    currentRound: 1,
    durationSec: 60,
    controlMode: 'gyro',
    gimmicksEnabled: true,
    songLang: ['all'], songEra: ['all'],
    starRegion: ['all'],
    starRevealMode: 'tiles',
    wheelAngle: 0,
    wheelSpinning: false,
    studioEditId: null,
    studioWords: [],
    studioPendingPhoto: null,
    avatarPickIdx: -1
  },

  async boot() {
    this.settings = GSC.SettingsStore.load();
    this.party = GSC.PartyStore.load();

    GSC.AudioEngine.setSfxEnabled(this.settings.sfxEnabled !== false);
    GSC.AudioEngine.setBgmEnabled(this.settings.bgmEnabled !== false);
    GSC.TiltController.configure(this.settings.gyroTriggerDeg, this.settings.gyroInvert);
    document.body.classList.toggle('cafe-mode', !!this.settings.cafeMode);
    document.body.classList.toggle('room-mode', !!this.settings.roomMode);
    GSC.SceneManager.applyStageTheme(this.settings.stageTheme || 'auto');

    const isDesktopBrowser = !GSC.NativeBridge.isAndroid() && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    if (isDesktopBrowser || (!GSC.NativeBridge.isAndroid() && !('DeviceMotionEvent' in window))) {
      this.state.controlMode = 'touch';
    }

    GSC.VfxEngine.init();
    this.bindUI();
    this.bindLifecycle();
    this.syncAudioButtons();
    this.syncSettingsUI();
    if (GSC.WebSwitch && typeof GSC.WebSwitch.init === 'function') GSC.WebSwitch.init();
    GSC.MascotDirector.showSplashBanter();
    GSC.MascotDirector.showLobbyBanter();
    await GSC.DeckStore.initAndMigrate();
    await GSC.PartyStore.initAvatars(this.party);
    this.updateHubRosterBanner();
    this.renderDecks();
    this.renderParty();
    this.drawWheel();
    this.renderStudioSaved();

    const fill = document.getElementById('boot-fill');
    const lbl = document.getElementById('boot-label');
    await GSC.AssetLoader.preloadCore((ratio) => {
      const pct = Math.max(12, Math.round(ratio * 100));
      if (fill) fill.style.width = `${pct}%`;
      if (lbl) lbl.textContent = `กำลังเปิดกล่องปาร์ตี้ 6 เกม... ${pct}%`;
    });
    if (fill) fill.style.width = '100%';
    setTimeout(() => document.getElementById('boot-curtain')?.classList.add('done'), 240);

    const unlockOnce = () => {
      GSC.AudioEngine.unlockAndStartBgm();
      window.removeEventListener('pointerdown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
  },

  // PERMANENT LIFECYCLE FIX FOR MINIMIZE / LOCK SCREEN / APP SWITCHING
  bindLifecycle() {
    const handlePause = () => {
      GSC.AudioEngine.pauseAllForBackground();
      if (GSC.SceneManager.current === 'game' && GSC.RoundEngine.session) {
        const ph = GSC.RoundEngine.session.phase;
        if (ph === 'playing') {
          GSC.RoundEngine.pause(true);
        } else if (ph === 'calibrate') {
          GSC.TiltController.pauseForBackground();
        }
      }
    };

    const handleResume = () => {
      GSC.AudioEngine.resumeFromBackground();
      if (GSC.SceneManager.current === 'game' && GSC.RoundEngine.session) {
        const ph = GSC.RoundEngine.session.phase;
        if (ph === 'calibrate' && GSC.RoundEngine.session.controlMode === 'gyro') {
          GSC.TiltController.resumeFromBackground();
        }
      }
    };

    window.onNativePause = handlePause;
    window.onNativeResume = handleResume;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) handlePause();
      else handleResume();
    });

    window.onNativeBack = () => {
      if (document.getElementById('settings-modal')?.classList.contains('open')) {
        this.closeSettings();
        return true;
      }
      if (document.getElementById('star-manager-modal')?.classList.contains('open')) {
        GSC.StarEngine.closePhotoManager();
        return true;
      }
      if (document.getElementById('avatar-picker-modal')?.classList.contains('open')) {
        this.closeAvatarPicker();
        return true;
      }

      const cur = GSC.SceneManager.current;
      if (cur === 'game') {
        const s = GSC.RoundEngine.session;
        if (s && s.phase === 'playing') GSC.RoundEngine.pause();
        else if (s && s.phase === 'paused') GSC.RoundEngine.resume();
        else GSC.RoundEngine.finish(true);
        return true;
      }
      if (cur !== 'splash' && cur !== 'hub') {
        this.goHub();
        return true;
      }
      return false;
    };

    window.addEventListener('keydown', (e) => {
      const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      if (e.code === 'Escape' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
        if (GSC.SceneManager.current !== 'game' && typeof window.onNativeBack === 'function') {
          if (window.onNativeBack()) e.preventDefault();
          return;
        }
      }
      if (GSC.SceneManager.current !== 'game' || !GSC.RoundEngine.session) return;
      const ph = GSC.RoundEngine.session.phase;
      if (ph === 'calibrate' && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); GSC.RoundEngine.startCountdown(); }
      else if (ph === 'playing') {
        if (e.code === 'ArrowDown' || e.code === 'ArrowRight') { e.preventDefault(); GSC.RoundEngine.answer(true); }
        else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') { e.preventDefault(); GSC.RoundEngine.answer(false); }
        else if (e.code === 'Escape') { e.preventDefault(); GSC.RoundEngine.pause(); }
      } else if (ph === 'paused' && e.code === 'Escape') GSC.RoundEngine.resume();
    });
  },

  bindUI() {
    const tap = () => { GSC.AudioEngine.unlockAndStartBgm(); GSC.AudioEngine.playTap(); GSC.NativeBridge.vibrate('tap'); };

    const toggleDesktopFullscreen = () => {
      tap();
      try {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => GSC.UI.toast('กดปุ่ม F11 เพื่อเข้าโหมดเต็มจอได้เลย!'));
        } else {
          document.exitFullscreen().catch(() => {});
        }
      } catch (_) {
        GSC.UI.toast('กดปุ่ม F11 เพื่อสลับโหมดเต็มจอได้เลย!');
      }
    };
    const fsSplash = document.getElementById('btn-fs-splash'); if (fsSplash) fsSplash.onclick = toggleDesktopFullscreen;
    const fsHub = document.getElementById('btn-fs-hub'); if (fsHub) fsHub.onclick = toggleDesktopFullscreen;

    // 1. Splash (including 4-mode artwork interactive hotspots!)
    document.getElementById('btn-play-now').onclick = () => { tap(); GSC.VfxEngine.pulseRing('#ff4fd8'); this.goHub(); };
    document.getElementById('hot-play-poster').onclick = () => { tap(); GSC.VfxEngine.pulseRing('#ff4fd8'); this.goHub(); };
    document.getElementById('hot-word').onclick = () => { tap(); this.goLobby(); };
    document.getElementById('hot-song').onclick = () => { tap(); GSC.SongEngine.openSetup(); };
    document.getElementById('hot-star').onclick = () => { tap(); GSC.StarEngine.openSetup(); };
    document.getElementById('hot-millionaire').onclick = () => { tap(); GSC.MillionaireEngine.openSetup(); };
    document.getElementById('btn-splash-hazard').onclick = () => { tap(); GSC.HazardEngine.open(); };
    document.getElementById('btn-splash-party').onclick = () => { tap(); this.goParty(); };
    document.getElementById('btn-splash-settings').onclick = () => { tap(); this.openSettings(false); };
    document.getElementById('btn-splash-howto').onclick = () => { tap(); this.openSettings(true); };
    document.getElementById('btn-splash-studio').onclick = () => { tap(); GSC.SceneManager.go('studio'); };

    document.querySelectorAll('.sfx-toggle-btn').forEach(b => { b.onclick = () => this.toggleSfx(); });
    document.querySelectorAll('.bgm-toggle-btn').forEach(b => { b.onclick = () => this.toggleBgm(); });

    // 2. 5-Game Hub
    document.getElementById('btn-open-settings-hub').onclick = () => { tap(); this.openSettings(false); };
    document.getElementById('btn-hub-roster').onclick = () => { tap(); this.goParty(); };
    document.getElementById('hub-go-word').onclick = () => { tap(); this.goLobby(); };
    document.getElementById('hub-go-song').onclick = () => { tap(); GSC.SongEngine.openSetup(); };
    document.getElementById('hub-go-star').onclick = () => { tap(); GSC.StarEngine.openSetup(); };
    document.getElementById('hub-go-millionaire').onclick = () => { tap(); GSC.MillionaireEngine.openSetup(); };
    document.getElementById('hub-go-hazard').onclick = () => { tap(); GSC.HazardEngine.open(); };
    document.getElementById('hub-go-spy').onclick = () => { tap(); GSC.SpyEngine.openSetup(); };
    document.getElementById('hub-mascot').onclick = () => { GSC.AudioEngine.playGiggle(); GSC.MascotDirector.triggerHubCollab(); };

    // 3. Word Deck Lobby
    document.getElementById('btn-lobby-back').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-open-settings').onclick = () => { tap(); this.openSettings(false); };
    document.getElementById('lobby-mascot').onclick = () => { GSC.AudioEngine.playGiggle(); GSC.MascotDirector.showLobbyBanter(); };

    document.querySelectorAll('.mode-cabinet').forEach(card => {
      card.onclick = () => {
        tap();
        document.querySelectorAll('.mode-cabinet').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        this.state.mode = card.dataset.mode;
        if (this.state.mode === 'chaos') { this.state.gimmicksEnabled = true; GSC.UI.toast('โหมด Chaos: เปิดครบทุกกิมมิค + Boss Word x3!'); }
        else if (this.state.mode === 'potato') GSC.UI.toast('💣 โหมดระเบิดส่งต่อ: เวลาลับ! ทายถูกปุ๊บส่งเครื่องให้เพื่อน!');
      };
    });

    document.getElementById('btn-random-deck').onclick = () => {
      GSC.AudioEngine.playGiggle();
      const all = GSC.DeckStore.getAllDecks();
      this.openSetup(all[Math.floor(Math.random() * all.length)]);
    };
    document.getElementById('btn-go-studio').onclick = () => { tap(); GSC.SceneManager.go('studio'); };
    document.getElementById('deck-search').oninput = (e) => this.renderDecks(e.target.value);

    // Bottom Dock
    document.querySelectorAll('.dock-tab').forEach(tab => {
      tab.onclick = () => {
        tap();
        const nav = tab.dataset.nav;
        if (nav === 'hub') this.goHub();
        else if (nav === 'lobby') this.goLobby();
        else if (nav === 'party') this.goParty();
        else if (nav === 'studio') GSC.SceneManager.go('studio');
      };
    });

    // 4. Word Setup
    document.getElementById('btn-setup-back').onclick = () => { tap(); this.goLobby(); };
    document.getElementById('btn-setup-home').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-round-minus').onclick = () => { tap(); this.state.roundsTotal = Math.max(1, this.state.roundsTotal - 1); this.syncSetupUI(); };
    document.getElementById('btn-round-plus').onclick = () => { tap(); this.state.roundsTotal = Math.min(10, this.state.roundsTotal + 1); this.syncSetupUI(); };
    document.getElementById('btn-time-minus').onclick = () => {
      tap(); const steps = [30, 45, 60, 90, 120]; const i = steps.indexOf(this.state.durationSec);
      this.state.durationSec = steps[Math.max(0, (i === -1 ? 2 : i) - 1)]; this.syncSetupUI();
    };
    document.getElementById('btn-time-plus').onclick = () => {
      tap(); const steps = [30, 45, 60, 90, 120]; const i = steps.indexOf(this.state.durationSec);
      this.state.durationSec = steps[Math.min(steps.length - 1, (i === -1 ? 2 : i) + 1)]; this.syncSetupUI();
    };
    document.querySelectorAll('#seg-format .seg-tab').forEach(btn => {
      btn.onclick = () => { tap(); this.state.mode = btn.dataset.val; if (this.state.mode === 'chaos') this.state.gimmicksEnabled = true; this.syncSetupUI(); };
    });
    document.querySelectorAll('#seg-control .seg-tab').forEach(btn => {
      btn.onclick = () => { tap(); this.state.controlMode = btn.dataset.val; this.syncSetupUI(); };
    });
    document.getElementById('toggle-gimmicks').onclick = () => { tap(); this.state.gimmicksEnabled = !this.state.gimmicksEnabled; this.syncSetupUI(); };
    document.getElementById('btn-start-round').onclick = () => { this.state.currentRound = 1; this.launchRound(); };
    if (document.getElementById('btn-word-preview')) document.getElementById('btn-word-preview').onclick = () => { tap(); this.launchRound(true); };

    // 5. Gameplay Arena
    document.getElementById('btn-force-start').onclick = () => GSC.RoundEngine.startCountdown();
    document.getElementById('btn-switch-touch-now').onclick = () => { this.state.controlMode = 'touch'; GSC.RoundEngine.switchToTouch('สลับเป็นโหมดแตะปุ่มแล้ว'); };
    document.getElementById('btn-recalibrate').onclick = () => GSC.TiltController.recalibrate();
    document.getElementById('btn-pause-game').onclick = () => GSC.RoundEngine.pause();
    document.getElementById('btn-resume-game').onclick = () => GSC.RoundEngine.resume();
    document.getElementById('btn-pause-recalib').onclick = () => { GSC.TiltController.recalibrate(); GSC.RoundEngine.resume(); };
    document.getElementById('btn-pause-control').onclick = () => {
      const s = GSC.RoundEngine.session; if (!s) return;
      this.state.controlMode = this.state.controlMode === 'gyro' ? 'touch' : 'gyro';
      s.controlMode = this.state.controlMode;
      document.querySelector('#scene-game .game-arena')?.classList.toggle('is-touch-mode', s.controlMode !== 'gyro');
      if (this.state.controlMode === 'touch') { GSC.TiltController.stop(); GSC.UI.toast('เปลี่ยนเป็นโหมดแตะปุ่มบนจอแล้ว'); }
      else { GSC.TiltController.startDelayed(160); GSC.UI.toast('เปิดโหมดเอียงหน้าผาก (Gyro) แล้ว'); }
      GSC.RoundEngine.resume();
    };
    document.getElementById('btn-quit-game').onclick = () => { document.getElementById('pause-overlay').classList.remove('show'); GSC.RoundEngine.finish(true); };
    document.getElementById('zone-correct').onclick = () => GSC.RoundEngine.answer(true);
    document.getElementById('zone-pass').onclick = () => GSC.RoundEngine.answer(false);

    // 6. Summary
    document.getElementById('btn-save-polaroid').onclick = () => { if (this.lastSummary) GSC.PolaroidExporter.exportSummary(this.lastSummary); };
    document.getElementById('btn-sum-home').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-sum-again').onclick = () => {
      tap();
      if (this.state.selectedDeck) {
        this.nextIsRematch = true;
        this.state.currentRound = this.state.currentRound < this.state.roundsTotal ? this.state.currentRound + 1 : 1;
        this.launchRound();
      } else this.goHub();
    };

    // 7. Song Quiz & Hum (Category + Era + 7s Reveal Skip)
    document.getElementById('btn-song-back').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-song-home').onclick = () => { tap(); this.goHub(); };
    const toggleMultiSeg = (currentArr, val, selector, dataKey) => {
      let next = Array.isArray(currentArr) ? [...currentArr] : [currentArr || 'all'];
      if (val === 'all') {
        next = ['all'];
      } else {
        next = next.filter(x => x !== 'all');
        if (next.includes(val)) next = next.filter(x => x !== val);
        else next.push(val);
        if (!next.length) next = ['all'];
      }
      document.querySelectorAll(selector).forEach(x => x.classList.toggle('active', next.includes(x.dataset[dataKey])));
      return next;
    };
    document.querySelectorAll('#song-lang-seg .seg-tab').forEach(b => {
      b.onclick = () => {
        tap();
        this.state.songLang = toggleMultiSeg(this.state.songLang, b.dataset.lang, '#song-lang-seg .seg-tab', 'lang');
        GSC.SongEngine.selectedLangs = [...this.state.songLang];
        GSC.SongEngine.lang = this.state.songLang.join('+');
        GSC.SongEngine.updatePoolCountPreview();
      };
    });
    document.querySelectorAll('#song-era-seg .seg-tab').forEach(b => {
      b.onclick = () => {
        tap();
        this.state.songEra = toggleMultiSeg(this.state.songEra, b.dataset.era, '#song-era-seg .seg-tab', 'era');
        GSC.SongEngine.selectedEras = [...this.state.songEra];
        GSC.SongEngine.era = this.state.songEra.join('+');
        GSC.SongEngine.updatePoolCountPreview();
      };
    });
    document.getElementById('btn-song-start-quiz').onclick = () => { tap(); GSC.SongEngine.start(this.state.songLang, 'quiz', this.state.songEra); };
    document.getElementById('btn-song-start-hum').onclick = () => { tap(); GSC.SongEngine.start(this.state.songLang, 'hum', this.state.songEra); };
    if (document.getElementById('btn-song-preview')) document.getElementById('btn-song-preview').onclick = () => { tap(); GSC.SongEngine.start(this.state.songLang, 'quiz', this.state.songEra, true); };
    // Manual hook-replay / 50:50 / reveal-artist buttons removed: the hook now auto-replays
    // at 7s and the round auto-reveals on its own timer, so a manual helper would just eat
    // into that fixed time budget.
    const btnSongNext = document.getElementById('btn-song-next');
    if (btnSongNext) btnSongNext.onclick = () => { tap(); GSC.SongEngine.skipRevealAndNext(); };
    document.getElementById('btn-song-hum-hook').onclick = () => GSC.SongEngine.playHumHook();
    document.getElementById('btn-song-hum-blur').onclick = () => { tap(); document.getElementById('song-hum-card').classList.toggle('secret-hidden'); };
    document.getElementById('btn-song-hum-ok').onclick = () => GSC.SongEngine.answerHum(true);
    document.getElementById('btn-song-hum-skip').onclick = () => GSC.SongEngine.answerHum(false);
    document.getElementById('btn-song-done-hub').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-song-done-again').onclick = () => { tap(); GSC.SongEngine.openSetup(); };

    // 8. Star Face Game (Hints Removed!)
    document.getElementById('btn-star-back').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-star-home').onclick = () => { tap(); this.goHub(); };
    document.querySelectorAll('#star-reg-seg .seg-tab').forEach(b => {
      b.onclick = () => {
        tap();
        this.state.starRegion = toggleMultiSeg(this.state.starRegion, b.dataset.reg, '#star-reg-seg .seg-tab', 'reg');
        GSC.StarEngine.selectedRegions = [...this.state.starRegion];
        GSC.StarEngine.region = this.state.starRegion.join('+');
        GSC.StarEngine.updatePoolCountPreview();
      };
    });
    document.querySelectorAll('#star-mode-seg .seg-tab').forEach(b => {
      b.onclick = () => {
        tap(); this.state.starRevealMode = b.dataset.rmode;
        document.querySelectorAll('#star-mode-seg .seg-tab').forEach(x => x.classList.toggle('active', x === b));
      };
    });
    document.getElementById('btn-star-start').onclick = () => { tap(); GSC.StarEngine.start(this.state.starRegion, this.state.starRevealMode); };
    if (document.getElementById('btn-star-preview')) document.getElementById('btn-star-preview').onclick = () => { tap(); GSC.StarEngine.start(this.state.starRegion, this.state.starRevealMode, true); };
    if (document.getElementById('btn-star-step')) document.getElementById('btn-star-step').onclick = () => GSC.StarEngine.nextRevealStep();
    document.getElementById('btn-star-done-hub').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-star-done-again').onclick = () => { tap(); GSC.StarEngine.openSetup(); };
    document.getElementById('btn-star-manage-photos').onclick = () => { tap(); GSC.StarEngine.openPhotoManager(); };
    document.getElementById('btn-close-star-mgr').onclick = () => { tap(); GSC.StarEngine.closePhotoManager(); };
    document.getElementById('star-manager-modal').onclick = (e) => { if (e.target.id === 'star-manager-modal') GSC.StarEngine.closePhotoManager(); };
    document.querySelectorAll('#star-mgr-filters .star-mgr-chip').forEach(b => {
      b.onclick = () => { tap(); GSC.StarEngine.setManagerFilter(b.dataset.filter); };
    });
    document.getElementById('star-mgr-search').oninput = (e) => GSC.StarEngine.setManagerQuery(e.target.value);
    document.getElementById('star-mgr-file').onchange = (e) => {
      const f = e.target.files[0];
      if (f) GSC.StarEngine.handlePhotoFile(f);
    };

    // 9. Millionaire 1,000 Questions (3 Lifelines + Bottom Mascot Co-Host Collab Stage)
    document.getElementById('btn-mil-back').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-mil-home').onclick = () => { tap(); this.goHub(); };
    document.querySelectorAll('#mil-count-seg .mil-count-btn').forEach(b => {
      b.onclick = () => { tap(); GSC.MillionaireEngine.setQuestionCount(parseInt(b.dataset.qcount, 10)); };
    });
    document.getElementById('btn-mil-classic').onclick = () => { tap(); GSC.MillionaireEngine.start('classic'); };
    if (document.getElementById('btn-mil-preview')) document.getElementById('btn-mil-preview').onclick = () => { tap(); GSC.MillionaireEngine.start('classic', true); };
    // 50:50 / gang-debate / swap-question lifelines removed: every question now auto-reveals
    // on a strict 15s timer with no grace buffer, so a lifeline that takes time to resolve
    // would eat into that fixed budget.
    document.getElementById('btn-mil-done-hub').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-mil-done-again').onclick = () => { tap(); GSC.MillionaireEngine.openSetup(); };
    document.getElementById('mil-cat-select').onchange = (e) => GSC.MillionaireEngine.setCategory(e.target.value);
    const milHostStage = document.getElementById('mil-host-stage');
    if (milHostStage) milHostStage.onclick = () => GSC.MillionaireEngine.pokeHostCollab();

    // 10b. Game #6 จ้อจี้ (36 Locations × 8 Roles)
    document.getElementById('btn-spy-back').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-spy-home').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-spy-edit-roster').onclick = () => { tap(); this.goParty(); };
    document.querySelectorAll('#spy-count-seg .seg-tab').forEach(b => { b.onclick = () => GSC.SpyEngine.setSpyCount(parseInt(b.dataset.spies, 10)); });
    document.querySelectorAll('#spy-time-seg .seg-tab').forEach(b => { b.onclick = () => GSC.SpyEngine.setRoundMinutes(parseInt(b.dataset.mins, 10)); });
    document.getElementById('spy-cat-select').onchange = (e) => GSC.SpyEngine.setCategory(e.target.value);
    document.getElementById('btn-spy-start').onclick = () => { tap(); GSC.SpyEngine.start(); };
    if (document.getElementById('btn-spy-preview')) document.getElementById('btn-spy-preview').onclick = () => { tap(); GSC.SpyEngine.startPreview(); };
    document.getElementById('btn-spy-open-room').onclick = () => { tap(); GSC.SpyEngine.openOnlineInvite(); };
    document.getElementById('btn-spy-start-online').onclick = () => { tap(); GSC.SpyEngine.startOnline(); };
    document.getElementById('btn-spy-online-force-vote').onclick = () => { tap(); GSC.SpyEngine.startOnlineVote(true); };
    document.getElementById('btn-spy-online-end-vote').onclick = () => { tap(); GSC.SpyEngine.finishOnlineVote(true); };
    document.getElementById('btn-spy-online-back').onclick = () => { tap(); GSC.SpyEngine.openSetup(); };
    const spyHostToggle = document.getElementById('toggle-spy-host-play');
    if (spyHostToggle) spyHostToggle.onclick = () => GSC.SpyEngine.toggleHostJoinsOnline();
    const spyHostPeek = document.getElementById('btn-spy-host-peek');
    if (spyHostPeek) {
      spyHostPeek.addEventListener('pointerdown', (e) => { e.preventDefault(); GSC.SpyEngine.setHostRolePeekVisible(true); });
      ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(ev => spyHostPeek.addEventListener(ev, () => GSC.SpyEngine.setHostRolePeekVisible(false)));
    }
    const spyHostQSend = document.getElementById('btn-spy-host-q-send');
    if (spyHostQSend) spyHostQSend.onclick = () => GSC.SpyEngine.submitHostOnlineQuestion();
    const spyHost = document.getElementById('spy-collab-host');
    if (spyHost) spyHost.onclick = () => { GSC.AudioEngine.playGiggle(); GSC.SpyEngine.renderCollabHost(); };
    const spyCurtain = document.getElementById('spy-curtain');
    if (spyCurtain) {
      spyCurtain.addEventListener('pointerdown', (e) => GSC.SpyEngine.startHold(e));
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => spyCurtain.addEventListener(ev, () => GSC.SpyEngine.cancelHold()));
    }
    document.getElementById('btn-spy-peek-next').onclick = () => GSC.SpyEngine.nextPeek();
    document.getElementById('btn-spy-pause').onclick = () => GSC.SpyEngine.togglePauseTimer();
    document.getElementById('btn-spy-sample-q').onclick = () => { tap(); GSC.SpyEngine.showRandomSampleQuestion(); };
    document.getElementById('btn-spy-go-vote').onclick = () => GSC.SpyEngine.openVote();
    document.getElementById('btn-spy-go-guess').onclick = () => GSC.SpyEngine.openSpyGuess(false);
    document.getElementById('btn-spy-vote-back').onclick = () => GSC.SpyEngine.backToDiscuss();
    document.getElementById('btn-spy-guess-cancel').onclick = () => GSC.SpyEngine.backToDiscuss();
    document.getElementById('btn-spy-done-hub').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-spy-done-again').onclick = () => { tap(); GSC.SpyEngine.openSetup(); };

    // 10. Hazard Roulette (5-Theme Crocodile Dentist)
    document.getElementById('btn-haz-back').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-haz-reset').onclick = () => { tap(); GSC.HazardEngine.startRound(); };
    document.getElementById('btn-haz-again').onclick = () => { tap(); GSC.HazardEngine.startRound(false); };
    if (document.getElementById('btn-haz-preview')) document.getElementById('btn-haz-preview').onclick = () => { tap(); GSC.HazardEngine.startRound(true); };
    document.querySelectorAll('.haz-theme-chip').forEach(b => { b.onclick = () => GSC.HazardEngine.setTheme(b.dataset.theme); });
    document.querySelectorAll('.haz-trap-chip').forEach(b => { b.onclick = () => GSC.HazardEngine.setTraps(parseInt(b.dataset.traps, 10)); });
    document.getElementById('toggle-haz-gimmick').onclick = () => GSC.HazardEngine.toggleGimmicks();

    // 11. Party Night Cup & Wheel
    document.getElementById('btn-party-back').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-add-team').onclick = () => {
      if (this.party.players.length >= 8) return GSC.UI.toast('เพิ่มได้สูงสุด 8 คน/ทีม!');
      const animals = GSC.PartyStore.ANIMAL_AVATARS || [];
      const pick = animals[this.party.players.length % animals.length];
      this.party.players.push({
        name: `เพื่อนคนที่ ${this.party.players.length + 1}`,
        score: 0,
        bites: 0,
        avatar: pick ? pick.src : 'images/avatars/animal_capybara.webp'
      });
      GSC.PartyStore.save(this.party);
      this.renderParty();
      this.updateHubRosterBanner();
    };
    document.getElementById('btn-close-avatar-picker').onclick = () => { tap(); this.closeAvatarPicker(); };
    document.getElementById('avatar-picker-modal').onclick = (e) => { if (e.target.id === 'avatar-picker-modal') this.closeAvatarPicker(); };
    document.getElementById('btn-party-avatar-upload').onclick = () => {
      tap();
      const inp = document.getElementById('party-avatar-file');
      if (inp) { inp.value = ''; inp.click(); }
    };
    document.getElementById('party-avatar-file').onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) this.handlePartyAvatarUpload(f);
    };
    document.getElementById('btn-reset-teams').onclick = () => {
      this.party.players.forEach(p => { p.score = 0; p.bites = 0; });
      this.party.activeIdx = 0;
      this.settings.nightGames = 0; this.settings.nightCorrect = 0; this.settings.nightPasses = 0; this.settings.nightMillionaireBest = 0; this.settings.nightHazardBites = 0;
      GSC.PartyStore.save(this.party);
      GSC.SettingsStore.save(this.settings);
      this.renderParty();
      this.updateHubRosterBanner();
      GSC.UI.toast('รีเซ็ตคะแนนศึกคืนนี้แล้ว!');
    };
    document.getElementById('btn-spin-wheel').onclick = () => this.spinWheel();
    document.getElementById('btn-export-party-mag').onclick = async () => {
      tap();
      GSC.UI.toast('กำลังสร้างการ์ดสรุปปาร์ตี้ 9:16...');
      await GSC.PartyMagazineExporter.exportCard(this.party, this.settings);
    };

    // 12. Studio & Settings
    document.getElementById('btn-studio-back').onclick = () => { tap(); this.goHub(); };
    document.getElementById('btn-close-settings').onclick = () => this.closeSettings();
    document.getElementById('settings-modal').onclick = (e) => { if (e.target.id === 'settings-modal') this.closeSettings(); };
    document.getElementById('btn-save-party-web-base').onclick = () => this.savePartyWebBase();
    document.getElementById('btn-clear-party-web-base').onclick = () => this.savePartyWebBase(true);
    document.getElementById('inp-party-web-base').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.savePartyWebBase(); }
    });
    document.getElementById('toggle-bgm-modal').onclick = () => this.toggleBgm();
    document.getElementById('toggle-sound-modal').onclick = () => this.toggleSfx();
    document.getElementById('toggle-cafe-mode').onclick = () => {
      tap(); this.settings.cafeMode = !this.settings.cafeMode;
      document.body.classList.toggle('cafe-mode', this.settings.cafeMode);
      GSC.SettingsStore.save(this.settings); this.syncSettingsUI();
    };
    document.querySelectorAll('#seg-stage-theme .seg-tab').forEach(btn => {
      btn.onclick = () => {
        tap(); this.settings.stageTheme = btn.dataset.stage;
        GSC.SettingsStore.save(this.settings);
        GSC.SceneManager.applyStageTheme(this.settings.stageTheme);
        this.syncSettingsUI();
      };
    });
    document.getElementById('toggle-room-mode').onclick = () => {
      tap(); this.settings.roomMode = !this.settings.roomMode;
      document.body.classList.toggle('room-mode', this.settings.roomMode);
      GSC.SettingsStore.save(this.settings); this.syncSettingsUI();
    };
    document.getElementById('toggle-reduce-motion').onclick = () => {
      tap(); this.settings.reduceMotion = !this.settings.reduceMotion;
      GSC.VfxEngine.setReducedMotion(this.settings.reduceMotion);
      GSC.SettingsStore.save(this.settings); this.syncSettingsUI();
    };
    document.querySelectorAll('#seg-gyro-sens .seg-tab').forEach(btn => {
      btn.onclick = () => {
        tap(); this.settings.gyroTriggerDeg = parseInt(btn.dataset.val, 10);
        GSC.SettingsStore.save(this.settings);
        GSC.TiltController.configure(this.settings.gyroTriggerDeg, this.settings.gyroInvert);
        this.syncSettingsUI();
      };
    });
    document.getElementById('toggle-gyro-invert').onclick = () => {
      tap(); this.settings.gyroInvert = !this.settings.gyroInvert;
      GSC.SettingsStore.save(this.settings);
      GSC.TiltController.configure(this.settings.gyroTriggerDeg, this.settings.gyroInvert);
      this.syncSettingsUI();
    };
    document.getElementById('btn-reset-history').onclick = () => {
      tap(); GSC.HistoryTracker.resetAll();
      GSC.UI.toast('ล้างประวัติคำ/คำถามที่เล่นไปแล้วทั้งหมดเรียบร้อย!');
    };
    document.getElementById('btn-switch-to-howto').onclick = () => { tap(); this.openSettings(true); };
    document.getElementById('btn-switch-to-settings').onclick = () => { tap(); this.openSettings(false); };

    this.bindStudio();
  },

  goHub() { GSC.SceneManager.go('hub'); if (GSC.MascotDirector && GSC.MascotDirector.triggerHubCollab) GSC.MascotDirector.triggerHubCollab(); this.updateHubRosterBanner(); },
  goLobby() {
    GSC.SceneManager.go('lobby');
    this.renderDecks(document.getElementById('deck-search').value);
    document.querySelectorAll('.mode-cabinet').forEach(c => c.classList.toggle('selected', c.dataset.mode === this.state.mode));
  },
  goParty() { GSC.SceneManager.go('party'); this.renderParty(); },

  updateHubRosterBanner() {
    const p = this.party.players[this.party.activeIdx % this.party.players.length] || this.party.players[0];
    const avi = document.getElementById('hub-active-avi'); if (avi) avi.src = GSC.PartyStore.resolveAvatar(p.avatar);
    const lbl = document.getElementById('hub-active-player'); if (lbl) lbl.textContent = `ศึกคืนนี้: ตาของ ${p.name} (${p.score} แต้ม)`;
    const meta = document.getElementById('hub-night-meta'); if (meta) meta.textContent = `เล่นไปแล้ว ${this.settings.nightGames} รอบ • ปลดล็อกครบทุกเกม 100%`;
  },

  recordPartyPoints(gameName, pts, correctCount = 0, milPrize = 0) {
    const cur = GSC.PartyStore.addPoints(this.party, pts, true);
    this.settings.nightGames += 1;
    this.settings.nightCorrect += correctCount;
    if (milPrize > this.settings.nightMillionaireBest) this.settings.nightMillionaireBest = milPrize;
    GSC.SettingsStore.save(this.settings);
    this.updateHubRosterBanner();
    this.renderParty();
    if (cur && pts > 0) GSC.UI.toast(`${cur.name} +${pts} แต้มเข้าถ้วยศึกคืนนี้!`);
  },

  recordHazardResult(victimName, safeStreak) {
    this.settings.nightGames += 1;
    this.settings.nightHazardBites += 1;
    const p = this.party.players.find(x => x.name === victimName);
    if (p) p.bites = (p.bites || 0) + 1;
    GSC.PartyStore.save(this.party);
    GSC.SettingsStore.save(this.settings);
    this.renderParty();
    this.updateHubRosterBanner();
  },

  toggleSfx() {
    GSC.AudioEngine.setSfxEnabled(!GSC.AudioEngine.sfxEnabled);
    this.settings.sfxEnabled = GSC.AudioEngine.sfxEnabled;
    GSC.SettingsStore.save(this.settings);
    this.syncAudioButtons(); this.syncSettingsUI();
    if (GSC.AudioEngine.sfxEnabled) GSC.AudioEngine.playTap();
  },
  toggleBgm() {
    GSC.AudioEngine.unlockAndStartBgm();
    GSC.AudioEngine.setBgmEnabled(!GSC.AudioEngine.bgmEnabled);
    this.settings.bgmEnabled = GSC.AudioEngine.bgmEnabled;
    GSC.SettingsStore.save(this.settings);
    this.syncAudioButtons(); this.syncSettingsUI();
  },
  syncAudioButtons() {
    const sfxOn = GSC.AudioEngine.sfxEnabled, bgmOn = GSC.AudioEngine.bgmEnabled;
    const svgSfxOn = '<svg class="orb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9.5 9.5 0 0 1 0 14"/></svg>';
    const svgSfxOff = '<svg class="orb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
    const svgBgmOn = '<svg class="orb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
    const svgBgmOff = '<svg class="orb-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
    document.querySelectorAll('.sfx-toggle-btn').forEach(b => {
      if (b.id === 'btn-pause-sound') b.textContent = sfxOn ? '🔊 เสียง: เปิด' : '🔇 เสียง: ปิด';
      else b.innerHTML = sfxOn ? svgSfxOn : svgSfxOff;
      b.classList.toggle('is-muted', !sfxOn);
      b.setAttribute('aria-pressed', String(sfxOn));
    });
    document.querySelectorAll('.bgm-toggle-btn').forEach(b => {
      if (b.id === 'btn-pause-bgm') b.textContent = bgmOn ? '♪ เพลง: เปิด' : '♩ เพลง: ปิด';
      else b.innerHTML = bgmOn ? svgBgmOn : svgBgmOff;
      b.classList.toggle('is-muted', !bgmOn);
      b.setAttribute('aria-pressed', String(bgmOn));
    });
  },
  syncSettingsUI() {
    const bm = document.getElementById('toggle-bgm-modal'); if (bm) { bm.classList.toggle('on', GSC.AudioEngine.bgmEnabled); bm.setAttribute('aria-checked', String(GSC.AudioEngine.bgmEnabled)); }
    const sm = document.getElementById('toggle-sound-modal'); if (sm) { sm.classList.toggle('on', GSC.AudioEngine.sfxEnabled); sm.setAttribute('aria-checked', String(GSC.AudioEngine.sfxEnabled)); }
    const cm = document.getElementById('toggle-cafe-mode'); if (cm) { cm.classList.toggle('on', !!this.settings.cafeMode); cm.setAttribute('aria-checked', String(!!this.settings.cafeMode)); }
    const iv = document.getElementById('toggle-gyro-invert'); if (iv) { iv.classList.toggle('on', !!this.settings.gyroInvert); iv.setAttribute('aria-checked', String(!!this.settings.gyroInvert)); }
    document.querySelectorAll('#seg-gyro-sens .seg-tab').forEach(b => b.classList.toggle('active', parseInt(b.dataset.val, 10) === this.settings.gyroTriggerDeg));
    document.querySelectorAll('#seg-stage-theme .seg-tab').forEach(b => b.classList.toggle('active', b.dataset.stage === (this.settings.stageTheme || 'auto')));
    const rm = document.getElementById('toggle-room-mode'); if (rm) { rm.classList.toggle('on', !!this.settings.roomMode); rm.setAttribute('aria-checked', String(!!this.settings.roomMode)); }
    const rd = document.getElementById('toggle-reduce-motion'); if (rd) { rd.classList.toggle('on', !!this.settings.reduceMotion); rd.setAttribute('aria-checked', String(!!this.settings.reduceMotion)); }
    const partyUrl = document.getElementById('inp-party-web-base');
    if (partyUrl && document.activeElement !== partyUrl) partyUrl.value = this.settings.partyWebBase || '';
    const partyUrlStatus = document.getElementById('party-web-base-status');
    if (partyUrlStatus) {
      const savedUrl = this.settings.partyWebBase || '';
      partyUrlStatus.textContent = savedUrl ? `บันทึกแล้ว: ${savedUrl}/player.html?room=XXXX` : 'ยังไม่ได้กำหนด URL — Android ใช้ LAN ในวงเดียวกัน ส่วน Browser ใช้ URL ของเว็บที่เปิดอยู่';
      partyUrlStatus.classList.toggle('ok', !!savedUrl);
      partyUrlStatus.classList.remove('error');
    }
  },
  normalizePartyWebBase(raw) {
    const value = String(raw || '').trim();
    if (!value) return '';
    let url;
    try { url = new URL(value); } catch (_) { return null; }
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    url.search = ''; url.hash = '';
    let segments = url.pathname.split('/').filter(Boolean);
    if (segments.length && /^(player|mc|index)\.html?$/i.test(segments[segments.length - 1])) segments.pop();
    return `${url.origin}${segments.length ? `/${segments.join('/')}` : ''}`.replace(/\/$/, '');
  },
  savePartyWebBase(clear = false) {
    const input = document.getElementById('inp-party-web-base');
    const status = document.getElementById('party-web-base-status');
    const raw = clear ? '' : (input ? input.value : '');
    const normalized = this.normalizePartyWebBase(raw);
    if (normalized === null) {
      if (status) { status.textContent = 'URL ไม่ถูกต้อง กรุณาใส่ลิงก์ https:// หรือ http:// ที่เปิดหน้า GitHub Pages ได้'; status.classList.add('error'); status.classList.remove('ok'); }
      if (input) input.focus();
      return false;
    }
    this.settings.partyWebBase = normalized;
    GSC.SettingsStore.save(this.settings);
    if (input) input.value = normalized;
    if (status) {
      status.textContent = normalized ? `บันทึกแล้ว: ${normalized}/player.html?room=XXXX` : 'ล้าง URL แล้ว — Android ใช้ LAN ในวงเดียวกัน ส่วน Browser ใช้ URL ของเว็บที่เปิดอยู่';
      status.classList.toggle('ok', !!normalized); status.classList.remove('error');
    }
    if (GSC.PartyHostOverlay && GSC.PartyHostOverlay.refreshQrVisuals) GSC.PartyHostOverlay.refreshQrVisuals();
    GSC.UI.toast(normalized ? 'บันทึก URL สำหรับ QR Code แล้ว!' : 'กลับไปใช้ URL อัตโนมัติแล้ว');
    return true;
  },
  openSettings(howto = false) {
    this.syncSettingsUI();
    if (!howto && GSC.WebSwitch) {
      GSC.WebSwitch.syncTokenUI();
      GSC.WebSwitch.checkStatus(false);
    }
    document.getElementById('settings-pane').classList.toggle('hidden', howto);
    document.getElementById('howto-pane').classList.toggle('hidden', !howto);
    document.getElementById('settings-modal-title').textContent = howto ? 'วิธีเล่นทั้ง 6 เกม' : 'ตั้งค่าเกม & Gyroscope';
    document.getElementById('settings-modal').classList.add('open');
  },
  closeSettings() { document.getElementById('settings-modal').classList.remove('open'); },

  renderDecks(query = '') {
    const grid = document.getElementById('deck-grid');
    const q = (query || '').trim().toLowerCase();
    const all = GSC.DeckStore.getAllDecks();
    const customLen = GSC.DeckStore.getCustomDecks().length;
    const totalWords = all.reduce((acc, d) => acc + (d.words ? d.words.length : 0), 0);
    document.getElementById('total-words-label').textContent = `${totalWords} คำ`;
    document.getElementById('custom-deck-count-label').textContent = `${customLen} หมวด`;
    const list = all.filter(d => !q || d.title.toLowerCase().includes(q) || (d.subtitle || '').toLowerCase().includes(q));
    document.getElementById('deck-count-pill').textContent = `${list.length} หมวด`;
    if (!list.length) { grid.innerHTML = `<div class="arcade-card" style="grid-column:span 2;padding:18px;text-align:center;color:var(--ink-soft);">ไม่พบหมวดที่ค้นหา</div>`; return; }
    grid.innerHTML = list.map(d => {
      const feat = d.featured && !q;
      return `<button class="deck-tile ${feat ? 'featured' : ''}" data-deck="${d.id}" style="background:${d.cardGrad || 'linear-gradient(145deg,#10b981,#065f46)'};" type="button">
        <div class="deck-thumb"><img src="${GSC.DeckStore.resolveImage(d.coverImg, 'images/ui/icon_star.webp')}" alt="${d.title}" loading="lazy" /></div>
        <div style="flex:1;min-width:0;">
          <div class="deck-title">${d.title}</div>
          <div class="deck-sub">${d.subtitle || ''}</div>
          <div class="deck-pills"><span class="dpill">${d.words.length} คำ</span>${d.featured ? '<span class="dpill hot">ยอดนิยม</span>' : ''}${d.isCustom ? '<span class="dpill custom">ของแก๊งเรา</span>' : ''}</div>
        </div>
      </button>`;
    }).join('');
    grid.querySelectorAll('.deck-tile').forEach(btn => {
      btn.onclick = () => { GSC.AudioEngine.playTap(); const deck = GSC.DeckStore.findById(btn.dataset.deck); if (deck) this.openSetup(deck); };
    });
  },

  openSetup(deck) {
    this.state.selectedDeck = deck; GSC.AssetLoader.preloadDeck(deck);
    const curP = this.party.players[this.party.activeIdx % this.party.players.length];
    document.getElementById('setup-deck-title').textContent = deck.title;
    document.getElementById('setup-deck-sub').textContent = `ตาของ ${curP.name} • ${deck.words.length} คำพร้อมภาพ`;
    document.getElementById('setup-deck-img').src = GSC.DeckStore.resolveImage(deck.coverImg, 'images/ui/icon_star.webp');
    this.syncSetupUI(); GSC.SceneManager.go('setup');
  },

  syncSetupUI() {
    document.getElementById('setup-rounds-val').textContent = `${this.state.roundsTotal} รอบ`;
    document.getElementById('setup-time-val').textContent = `${this.state.durationSec} วินาที`;
    document.querySelectorAll('#seg-format .seg-tab').forEach(b => b.classList.toggle('active', b.dataset.val === this.state.mode));
    document.querySelectorAll('#seg-control .seg-tab').forEach(b => b.classList.toggle('active', b.dataset.val === this.state.controlMode));
    const tg = document.getElementById('toggle-gimmicks'); tg.classList.toggle('on', this.state.gimmicksEnabled); tg.setAttribute('aria-checked', String(this.state.gimmicksEnabled));
  },

  launchRound(isPreview = false) {
    const deck = this.state.selectedDeck; if (!deck || !deck.words || !deck.words.length) return GSC.UI.toast('หมวดนี้ยังไม่มีคำศัพท์นะ!');
    const isRematch = this.nextIsRematch; this.nextIsRematch = false;
    const curP = this.party.players[this.party.activeIdx % this.party.players.length];
    GSC.RoundEngine.start({
      deck, durationSec: this.state.durationSec, mode: this.state.mode, controlMode: this.state.controlMode,
      gimmicksEnabled: this.state.gimmicksEnabled,
      roundLabel: `รอบ ${this.state.currentRound}/${this.state.roundsTotal}`,
      playerLabel: isPreview ? '🧪 โหมดทดลอง' : curP.name,
      isRematch,
      isPreview: !!isPreview,
      onFinish: (res) => this.handleRoundFinished(res)
    });
  },

  handleRoundFinished(res) {
    if (res.aborted && res.records.length === 0) { this.goHub(); return; }
    GSC.AudioEngine.playFinish(); GSC.VfxEngine.burst(80); GSC.VfxEngine.pulseRing('#ffbd12');
    if (res.isPreview) {
      this.lastSummary = { ...res, teamIdx: -1, teamName: '🧪 โหมดทดลอง (ไม่เก็บคะแนน)', titleStamp: '' };
      GSC.SceneManager.go('summary'); this.renderSummary(true);
      return;
    }
    const teamIdx = this.party.players.length ? (this.party.activeIdx % this.party.players.length) : -1;
    const cur = GSC.PartyStore.addPoints(this.party, res.score, true);
    this.settings.nightGames += 1; this.settings.nightCorrect += res.correctCount; this.settings.nightPasses += res.passCount;
    GSC.SettingsStore.save(this.settings);
    this.updateHubRosterBanner(); this.renderParty();
    this.lastSummary = { ...res, teamIdx, teamName: cur ? cur.name : '', titleStamp: '' };
    GSC.SceneManager.go('summary'); this.renderSummary(true);
  },

  renderSummary(animate = false) {
    const s = this.lastSummary; if (!s) return;
    s.correctCount = s.records.filter(r => r.isCorrect).length;
    s.passCount = s.records.filter(r => !r.isCorrect).length;
    s.score = s.records.reduce((acc, r) => acc + (r.isCorrect ? (r.points || 10) : 0), 0);
    let stamp = s.isPreview ? '🧪 จบการทดลอง 1 คำ (ไม่เก็บคะแนน)' : (s.potatoExploded ? '💣 ตู้มมม! ระเบิดลงคาหน้าผาก!' : (s.correctCount >= 10 ? 'ตัวมัมใบ้เทพ!' : (s.correctCount >= 6 ? 'ปาร์ตี้ไฟลุก!' : 'เคมีเข้าขากันสุด ๆ')));
    s.titleStamp = stamp;
    document.getElementById('sum-title-stamp').textContent = stamp;
    document.getElementById('sum-score').textContent = s.isPreview ? 'ทดลอง' : String(s.score);
    document.getElementById('sum-deck-meta').textContent = s.teamName ? `${s.teamName} • หมวด: ${s.deckTitle}` : `หมวด: ${s.deckTitle}`;
    const tuPill = document.getElementById('sum-timeup-pill');
    if (s.timeUp) {
      const tu = GSC.MascotDirector.pickBanter('timeUp');
      GSC.MascotDirector.applyToCapsule('sum-timeup-pill', 'sum-timeup-img', 'sum-timeup-name', 'sum-timeup-banter', tu);
      tuPill.classList.remove('hidden');
    } else tuPill.classList.add('hidden');
    const kind = s.correctCount >= 8 ? 'summaryHigh' : (s.correctCount >= 4 ? 'summaryMid' : 'summaryLow');
    GSC.MascotDirector.applyToCapsule('sum-banter-pill', 'sum-banter-img', 'sum-banter-name', 'sum-banter', GSC.MascotDirector.pickBanter(kind));
    document.getElementById('sum-correct').textContent = `${s.correctCount} คำ`;
    document.getElementById('sum-pass').textContent = `${s.passCount} ครั้ง`;
    document.getElementById('sum-streak').textContent = `x${s.maxStreak}`;
    document.getElementById('sum-boss').textContent = `${s.bossCleared || 0} คำ`;
    const sorted = [...this.party.players].sort((a, b) => b.score - a.score);
    document.getElementById('sum-podium-list').innerHTML = sorted.slice(0, 3).map((t, idx) => `<div class="podium-item rank-${idx+1}"><span style="display:flex;align-items:center;gap:6px;min-width:0;"><span class="rank-dot">${idx+1}</span><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${t.name}</span></span><span style="color:#fff69e;">${t.score}</span></div>`).join('');
    const listEl = document.getElementById('sum-recap-list');
    if (!s.records.length) listEl.innerHTML = `<div style="text-align:center;padding:12px;color:var(--ink-muted);">ยังไม่มีคำศัพท์ในรอบนี้</div>`;
    else {
      listEl.innerHTML = s.records.map((r, i) => `<div class="recap-item ${r.isCorrect ? 'correct' : 'pass'}" data-idx="${i}"><div class="recap-left"><img src="${r.word.customImg || r.word.img || 'images/ui/icon_star.webp'}" alt="" /><span style="font-weight:800;font-size:0.86rem;">${r.word.text}</span></div><span class="recap-pill">${r.isCorrect ? `ถูก +${r.points || 10}` : 'ข้าม'}</span></div>`).join('');
      listEl.querySelectorAll('.recap-item').forEach(row => {
        row.onclick = () => {
          if (s.isPreview) return;
          GSC.AudioEngine.playTap();
          const rec = s.records[parseInt(row.dataset.idx, 10)]; const prevPts = rec.isCorrect ? (rec.points || 10) : 0;
          const unitPts = rec.basePoints || (rec.gimmick === 'BOSS' ? 30 : 10);
          rec.isCorrect = !rec.isCorrect; rec.points = rec.isCorrect ? unitPts : 0;
          const t = (typeof s.teamIdx === 'number' && s.teamIdx >= 0 && this.party.players[s.teamIdx]) ? this.party.players[s.teamIdx] : this.party.players.find(x => x.name === s.teamName);
          if (t) { t.score = Math.max(0, (t.score || 0) + (rec.points - prevPts)); GSC.PartyStore.save(this.party); this.renderParty(); this.updateHubRosterBanner(); }
          this.renderSummary(false);
        };
      });
    }
  },

  renderParty() {
    const list = document.getElementById('team-list'); if (!list) return;
    list.innerHTML = this.party.players.map((t, i) => `
      <div class="team-row ${i === (this.party.activeIdx % this.party.players.length) ? 'active-turn' : ''}">
        <button class="team-avi-btn" data-avi-team="${i}" type="button" title="แตะเพื่อเปลี่ยนรูปโปรไฟล์" aria-label="เปลี่ยนรูปโปรไฟล์ ${String(t.name || '').replace(/"/g,'&quot;')}">
          <img src="${GSC.PartyStore.resolveAvatar(t.avatar)}" alt="" />
          <span class="team-avi-edit-dot">📷</span>
        </button>
        <input class="arcade-input" style="padding:7px 10px;font-size:0.86rem;" value="${String(t.name || '').replace(/"/g,'&quot;')}" data-tidx="${i}" maxlength="22" />
        <div class="team-pts">${t.score}</div>
        ${this.party.players.length > 2 ? `<button class="gbtn gbtn-danger gbtn-sm" style="min-height:34px;padding:4px 10px;" data-del-team="${i}" type="button">✕</button>` : ''}
      </div>`).join('');
    list.querySelectorAll('[data-avi-team]').forEach(btn => {
      btn.onclick = () => { GSC.AudioEngine.playTap(); this.openAvatarPicker(parseInt(btn.dataset.aviTeam, 10)); };
    });
    list.querySelectorAll('input').forEach(inp => {
      inp.onchange = () => { this.party.players[parseInt(inp.dataset.tidx, 10)].name = inp.value || 'ผู้เล่น'; GSC.PartyStore.save(this.party); this.updateHubRosterBanner(); this.renderPartyAwards(); };
    });
    list.querySelectorAll('[data-del-team]').forEach(btn => {
      btn.onclick = () => { this.party.players.splice(parseInt(btn.dataset.delTeam, 10), 1); this.party.activeIdx = 0; GSC.PartyStore.save(this.party); this.renderParty(); this.updateHubRosterBanner(); };
    });
    const cur = this.party.players[this.party.activeIdx % this.party.players.length];
    document.getElementById('team-turn-banner').textContent = `ตาต่อไป: ${cur.name}`;
    this.renderPartyAwards();
  },

  openAvatarPicker(playerIdx) {
    const p = this.party.players[playerIdx];
    if (!p) return;
    this.state.avatarPickIdx = playerIdx;
    const prevImg = document.getElementById('avatar-picker-preview-img');
    const nameEl = document.getElementById('avatar-picker-player-name');
    if (prevImg) prevImg.src = GSC.PartyStore.resolveAvatar(p.avatar);
    if (nameEl) nameEl.textContent = p.name || 'ผู้เล่น';

    const curNorm = GSC.PartyStore.normalizeAvatarRef(p.avatar);
    const renderGrid = (elId, list) => {
      const wrap = document.getElementById(elId);
      if (!wrap) return;
      wrap.innerHTML = list.map(a => `
        <button class="avatar-opt-btn ${curNorm === a.src ? 'selected' : ''}" data-pick-avi="${a.src}" type="button">
          <img src="${a.src}" alt="${a.name}" />
          <span>${a.emoji} ${a.name}</span>
        </button>`).join('');
      wrap.querySelectorAll('[data-pick-avi]').forEach(btn => {
        btn.onclick = () => {
          const idx = this.state.avatarPickIdx;
          if (idx < 0 || !this.party.players[idx]) return;
          this.party.players[idx].avatar = btn.dataset.pickAvi;
          GSC.PartyStore.save(this.party);
          GSC.AudioEngine.playFever();
          GSC.NativeBridge.vibrate('tap');
          this.renderParty();
          this.updateHubRosterBanner();
          this.closeAvatarPicker();
          GSC.UI.toast(`เปลี่ยนรูปโปรไฟล์ของ ${this.party.players[idx].name} แล้ว!`);
        };
      });
    };
    renderGrid('avatar-picker-animals', GSC.PartyStore.ANIMAL_AVATARS || []);
    renderGrid('avatar-picker-mascots', GSC.PartyStore.MASCOT_AVATARS || []);
    document.getElementById('avatar-picker-modal')?.classList.add('open');
  },

  closeAvatarPicker() {
    this.state.avatarPickIdx = -1;
    document.getElementById('avatar-picker-modal')?.classList.remove('open');
  },

  handlePartyAvatarUpload(file) {
    const idx = this.state.avatarPickIdx;
    if (!file || idx < 0 || !this.party.players[idx]) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = async () => {
        const size = 256;
        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, Math.round((img.width - side) / 2));
        const sy = Math.max(0, Math.round((img.height - side) * 0.25));
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        c.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, size, size);
        const dataUrl = c.toDataURL('image/jpeg', 0.85);
        const ref = await GSC.PartyStore.saveCustomAvatar(dataUrl);
        if (ref && this.party.players[idx]) {
          this.party.players[idx].avatar = ref;
          GSC.PartyStore.save(this.party);
          GSC.AudioEngine.playFever();
          GSC.NativeBridge.vibrate('correct');
          this.renderParty();
          this.updateHubRosterBanner();
          this.closeAvatarPicker();
          GSC.UI.toast(`อัปโหลดรูปโปรไฟล์ของ ${this.party.players[idx].name} เรียบร้อย!`);
        } else {
          GSC.UI.toast('อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้งนะ');
        }
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  },

  renderPartyAwards() {
    const grid = document.getElementById('party-awards-grid'); if (!grid) return;
    const sorted = [...this.party.players].sort((a, b) => b.score - a.score);
    const mostBitten = [...this.party.players].sort((a, b) => (b.bites || 0) - (a.bites || 0))[0];
    grid.innerHTML = `
      <div class="award-tile"><b>👑 แชมป์ปาร์ตี้คืนนี้</b><span>${sorted[0]?.name || '-'}</span><small>${sorted[0]?.score || 0} แต้มรวม</small></div>
      <div class="award-tile"><b>🦖 ตัวซวยโดนงับสุด</b><span>${(mostBitten?.bites || 0) > 0 ? mostBitten.name : 'ยังไม่มีใครโดน!'}</span><small>โดนไป ${mostBitten?.bites || 0} ครั้ง</small></div>
      <div class="award-tile"><b>💰 สถิติเกมเศรษฐี</b><span>${(this.settings.nightMillionaireBest || 0).toLocaleString()} ฿</span><small>สูงสุดของคืนนี้</small></div>
      <div class="award-tile"><b>🔥 รอบที่เล่นคืนนี้</b><span>${this.settings.nightGames} รอบ</span><small>ตอบถูกสะสม ${this.settings.nightCorrect}</small></div>
    `;
  },

  drawWheel() {
    const c = document.getElementById('wheel-canvas'); if (!c) return;
    const ctx = c.getContext('2d'), items = GSC.PUNISHMENTS, n = items.length, arc = (Math.PI * 2) / n;
    const colors = ['#7c3aed','#db2777','#2563eb','#059669','#d97706','#9333ea','#e11d48','#0284c7'];
    ctx.clearRect(0, 0, 244, 244);
    for (let i = 0; i < n; i++) {
      const a0 = i * arc - Math.PI / 2, a1 = a0 + arc;
      ctx.beginPath(); ctx.moveTo(122, 122); ctx.arc(122, 122, 118, a0, a1); ctx.closePath();
      ctx.fillStyle = colors[i % colors.length]; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.save(); ctx.translate(122, 122); ctx.rotate(a0 + arc / 2); ctx.fillStyle = '#fff'; ctx.font = 'bold 12px GSCCuteLocal, Mali, GSCDisplayLocal, Mitr, GSCGameThai, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(items[i].slice(0, 14), 106, 4); ctx.restore();
    }
    ctx.beginPath(); ctx.arc(122, 122, 20, 0, Math.PI * 2); ctx.fillStyle = '#ffbd12'; ctx.fill(); ctx.strokeStyle = '#240b52'; ctx.lineWidth = 3; ctx.stroke();
  },

  spinWheel() {
    if (this.state.wheelSpinning) return;
    this.state.wheelSpinning = true; GSC.AudioEngine.playFever();
    const items = GSC.PUNISHMENTS || [];
    const chosen = GSC.HistoryTracker.pickUnseen('punishments_global', items, x => x, 1)[0] || items[0];
    const targetIdx = Math.max(0, items.indexOf(chosen));
    const sliceDeg = 360 / Math.max(1, items.length);
    const targetCenter = targetIdx * sliceDeg + sliceDeg * (0.25 + Math.random() * 0.5);
    const desiredMod = (360 - targetCenter) % 360;
    const curMod = ((this.state.wheelAngle % 360) + 360) % 360;
    const delta = ((desiredMod - curMod) + 360) % 360;
    this.state.wheelAngle += 1440 + 360 * (1 + Math.floor(Math.random() * 3)) + delta;
    document.getElementById('wheel-canvas').style.transform = `rotate(${this.state.wheelAngle}deg)`;
    document.getElementById('wheel-result').textContent = 'กำลังหมุนลุ้นระทึก...';
    setTimeout(() => {
      GSC.HistoryTracker.markPlayed('punishments_global', chosen);
      document.getElementById('wheel-result').textContent = `บทลงโทษ: ${chosen}`;
      GSC.AudioEngine.playBomb(); GSC.NativeBridge.vibrate('bomb'); GSC.VfxEngine.burst(38);
      this.state.wheelSpinning = false;
    }, 3300);
  },

  bindStudio() {
    document.getElementById('st-word-photo').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 380, sc = Math.min(maxSide / img.width, maxSide / img.height, 1);
          const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          this.state.studioPendingPhoto = c.toDataURL('image/jpeg', 0.78);
          document.getElementById('st-photo-preview').src = this.state.studioPendingPhoto;
          document.getElementById('st-photo-preview-row').classList.remove('hidden');
        };
        img.src = ev.target.result;
      };
      r.readAsDataURL(f);
    };
    document.getElementById('btn-clear-photo').onclick = () => { this.state.studioPendingPhoto = null; document.getElementById('st-word-photo').value = ''; document.getElementById('st-photo-preview-row').classList.add('hidden'); };
    document.getElementById('btn-add-studio-word').onclick = () => {
      const text = document.getElementById('st-word-text').value.trim(); if (!text) return GSC.UI.toast('พิมพ์คำศัพท์ก่อนนะ!');
      this.state.studioWords.push({ text, hint: document.getElementById('st-word-hint').value.trim(), taboo: [], img: 'images/ui/icon_star.webp', customImg: this.state.studioPendingPhoto || null });
      document.getElementById('st-word-text').value = ''; document.getElementById('st-word-hint').value = '';
      this.state.studioPendingPhoto = null; document.getElementById('st-word-photo').value = ''; document.getElementById('st-photo-preview-row').classList.add('hidden');
      GSC.AudioEngine.playTap(); this.renderStudioDraft();
    };
    document.getElementById('btn-cancel-studio').onclick = () => this.resetStudioForm();
    document.getElementById('btn-save-studio-deck').onclick = async () => {
      const title = document.getElementById('st-deck-title').value.trim();
      if (!title) return GSC.UI.toast('ตั้งชื่อหมวดก่อนนะ!');
      if (this.state.studioWords.length < 3) return GSC.UI.toast('ใส่คำศัพท์อย่างน้อย 3 คำนะ!');
      const firstImg = this.state.studioWords.find(w => w.customImg)?.customImg || 'images/ui/emblem-crown.webp';
      const deckObj = { id: this.state.studioEditId || `custom_${Date.now()}`, title, subtitle: document.getElementById('st-deck-sub').value.trim() || 'หมวดสุดพิเศษของแก๊งเรา', coverImg: firstImg, cardGrad: 'linear-gradient(145deg,#10b981,#0c4a6e)', isCustom: true, words: [...this.state.studioWords] };
      try {
        await GSC.DeckStore.saveDeckAsync(deckObj);
        GSC.AudioEngine.playFever();
        GSC.UI.toast('บันทึกหมวดและเก็บรูปลง IndexedDB เรียบร้อย!');
        this.resetStudioForm(); this.renderStudioSaved(); this.renderDecks();
      } catch (_) {
        GSC.UI.toast('บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้งนะ!');
      }
    };
    document.getElementById('btn-import-deck').onclick = () => document.getElementById('import-json-input').click();
    document.getElementById('import-json-input').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = async (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result); if (!parsed.title || !Array.isArray(parsed.words)) throw new Error('invalid');
          await GSC.DeckStore.importDeckAsync(parsed);
          this.renderStudioSaved(); this.renderDecks(); GSC.UI.toast(`นำเข้าหมวด "${parsed.title}" สำเร็จ!`);
        } catch { GSC.UI.toast('ไฟล์หมวดคำไม่ถูกต้องนะ!'); }
      };
      r.readAsText(f);
    };
  },
  resetStudioForm() {
    this.state.studioEditId = null; this.state.studioWords = []; this.state.studioPendingPhoto = null;
    document.getElementById('studio-form-title').textContent = 'สร้างหมวดใหม่';
    document.getElementById('st-deck-title').value = ''; document.getElementById('st-deck-sub').value = '';
    document.getElementById('st-photo-preview-row').classList.add('hidden'); this.renderStudioDraft();
  },
  renderStudioDraft() {
    const el = document.getElementById('st-words-list');
    if (!this.state.studioWords.length) { el.innerHTML = `<div style="font-size:0.78rem;color:var(--ink-muted);text-align:center;padding:8px;">ยังไม่มีคำในหมวดนี้</div>`; return; }
    el.innerHTML = this.state.studioWords.map((w, i) => `<div class="studio-word-item"><div style="display:flex;align-items:center;gap:9px;min-width:0;"><div class="studio-avi"><img src="${GSC.DeckStore.resolveImage(w.customImg || w.img, 'images/ui/icon_star.webp')}" alt="" /></div><div style="min-width:0;"><div style="font-weight:800;font-size:0.86rem;">${w.text}</div>${w.hint ? `<div style="font-size:0.72rem;color:var(--ink-muted);">${w.hint}</div>` : ''}</div></div><button class="gbtn gbtn-danger gbtn-sm" style="min-height:32px;padding:4px 10px;" data-rm-word="${i}" type="button">✕</button></div>`).join('');
    el.querySelectorAll('[data-rm-word]').forEach(btn => { btn.onclick = () => { this.state.studioWords.splice(parseInt(btn.dataset.rmWord, 10), 1); this.renderStudioDraft(); }; });
  },
  renderStudioSaved() {
    const el = document.getElementById('custom-decks-list'), list = GSC.DeckStore.getCustomDecks();
    const badge = document.getElementById('studio-storage-badge');
    if (badge && GSC.DeckStore.getStorageStats) {
      const st = GSC.DeckStore.getStorageStats();
      badge.textContent = st.idbReady ? `💾 IndexedDB พร้อม (เก็บรูปไว้ ${st.imageCount} รูป)` : '💾 โหมดเก็บข้อมูลพื้นฐาน';
    }
    if (!list.length) { el.innerHTML = `<div style="font-size:0.8rem;color:var(--ink-muted);text-align:center;padding:10px;">ยังไม่มีหมวดที่สร้างเอง</div>`; return; }
    el.innerHTML = list.map(d => `<div class="studio-word-item"><div style="display:flex;align-items:center;gap:9px;min-width:0;"><div class="studio-avi"><img src="${GSC.DeckStore.resolveImage(d.coverImg, 'images/ui/emblem-crown.webp')}" alt="" /></div><div style="min-width:0;"><div style="font-weight:800;font-size:0.86rem;">${d.title}</div><div style="font-size:0.72rem;color:var(--ink-muted);">${d.words.length} คำ</div></div></div><div style="display:flex;gap:5px;"><button class="gbtn gbtn-gold gbtn-sm" style="min-height:32px;padding:4px 9px;" data-edit-deck="${d.id}" type="button">แก้</button><button class="gbtn gbtn-blue gbtn-sm" style="min-height:32px;padding:4px 9px;" data-exp-deck="${d.id}" type="button">ส่งออก</button><button class="gbtn gbtn-danger gbtn-sm" style="min-height:32px;padding:4px 9px;" data-del-deck="${d.id}" type="button">ลบ</button></div></div>`).join('');
    el.querySelectorAll('[data-edit-deck]').forEach(btn => { btn.onclick = () => { const d = GSC.DeckStore.getCustomDecks().find(x => x.id === btn.dataset.editDeck); if (!d) return; this.state.studioEditId = d.id; this.state.studioWords = d.words.map(w => ({ ...w })); document.getElementById('studio-form-title').textContent = `แก้ไขหมวด: ${d.title}`; document.getElementById('st-deck-title').value = d.title; document.getElementById('st-deck-sub').value = d.subtitle || ''; this.renderStudioDraft(); }; });
    el.querySelectorAll('[data-exp-deck]').forEach(btn => { btn.onclick = () => { const d = GSC.DeckStore.exportDeck(btn.dataset.expDeck); if (!d) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = `${d.title.replace(/\s+/g, '_')}.json`; a.click(); GSC.UI.toast('ส่งออกไฟล์หมวดคำพร้อมรูปเรียบร้อย!'); }; });
    el.querySelectorAll('[data-del-deck]').forEach(btn => { btn.onclick = async () => { await GSC.DeckStore.deleteDeckAsync(btn.dataset.delDeck); this.renderStudioSaved(); this.renderDecks(); GSC.UI.toast('ลบหมวดและล้างรูปเรียบร้อย'); }; });
  }
};

document.addEventListener('DOMContentLoaded', () => {
  if (window.GSC && GSC.HostGate && typeof GSC.HostGate.whenUnlocked === 'function') {
    GSC.HostGate.whenUnlocked(() => GSC.App.boot());
  } else {
    GSC.App.boot();
  }
});

/* ======================================================================
   UI/UX ชุด Windows (รวมเข้าไฟล์นี้แล้ว) — คีย์ลัด 1-4, ตัวจัดการโฟกัสหน้าต่างซ้อน,
   ปุ่มยืนยันก่อนลบ, ซ่อนคำเฉพาะมือถือ  ทำงานเฉพาะเมื่อ body.gsc-win
   ลบจากบรรทัดนี้ลงไปจนท้ายไฟล์ = กลับเป็นพฤติกรรมเดิม
   ====================================================================== */
/* =====================================================================
   gsc-win-polish.js  —  พฤติกรรมสำหรับ Windows (ทำงานเฉพาะเมื่อ body.gsc-win คือจอ >=1024x600 + เมาส์)
   ตัวเกมสมบูรณ์ที่ส่งมาพร้อมแพ็กนี้ได้รวมไฟล์นี้ต่อท้าย js/main.js แล้ว (ดู 04_IMPLEMENTATION_PLAN.md)
   ===================================================================== */
(function () {
  const mq = window.matchMedia('(min-width:1024px) and (min-height:600px) and (hover:hover) and (pointer:fine)');
  const on = () => document.body.classList.contains('gsc-win');
  const scene = () => window.GSC && GSC.SceneManager && GSC.SceneManager.current;
  const apply = () => document.body.classList.toggle('gsc-win', mq.matches);
  apply();
  mq.addEventListener('change', apply);

  /* 1. คลิกเมาส์ในหน้าเล่นแล้วปุ่มต้องไม่ค้างโฟกัส (ไม่งั้น Space/Enter ยิงซ้ำ) */
  document.addEventListener('click', (e) => {
    if (!on() || e.detail === 0) return;
    const b = e.target.closest('#scene-game button');
    if (b) b.blur();
  });

  /* 2. กดลูกศรค้างต้องนับครั้งเดียว */
  window.addEventListener('keydown', (e) => {
    if (on() && e.repeat && scene() === 'game' && /^Arrow/.test(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  const openLayer = () => document.querySelector('.modal-backdrop.open, #pause-overlay.show');

  /* 3. ตอบคำถาม 4 ตัวเลือกด้วย 1-4 หรือ A-D */
  const CHOICE = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3 };
  const GRID = {
    song: '#song-quiz-pane:not(.hidden) #song-choices-grid',
    star: '#star-play-pane:not(.hidden) #star-choices-grid',
    millionaire: '#mil-play-pane:not(.hidden) #mil-choices-grid'
  };
  window.addEventListener('keydown', (e) => {
    if (!on() || e.repeat || e.ctrlKey || e.altKey || e.metaKey || openLayer()) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    const i = CHOICE[e.code];
    const grid = i !== undefined && GRID[scene()] && document.querySelector(GRID[scene()]);
    const btn = grid && grid.querySelectorAll('button')[i];
    if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
  });

  /* 4. ของที่คลิกได้แต่ไม่ใช่ <button> ต้องใช้คีย์บอร์ดได้ */
  function makeReachable() {
    if (!on()) return;
    document.querySelectorAll('#btn-hub-roster, label.gbtn, .recap-item').forEach((el) => {
      if (!el.hasAttribute('tabindex')) { el.tabIndex = 0; el.setAttribute('role', 'button'); }
    });
  }
  document.addEventListener('keydown', (e) => {
    if (!on() || (e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
    const el = e.target;
    if (el.matches('#btn-hub-roster, label.gbtn, .recap-item')) { e.preventDefault(); el.click(); }
  });
  const curtain = document.getElementById('spy-curtain');
  if (curtain) {
    curtain.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); GSC.SpyEngine.startHold(); }
    });
    curtain.addEventListener('keyup', () => GSC.SpyEngine.cancelHold());
    curtain.addEventListener('blur', () => GSC.SpyEngine.cancelHold());
  }

  /* 5. หน้าต่างซ้อน: ย้ายโฟกัสเข้า ขังโฟกัสไว้ ปิดแล้วคืนที่เดิม */
  const layers = new Map();
  function setBackgroundInert(layer) {
    const done = [];
    for (let node = layer; node && node !== document.body; node = node.parentElement) {
      for (const sib of node.parentElement.children) {
        if (sib !== node && !sib.inert && sib.id !== 'toast' && sib.tagName !== 'SCRIPT') { sib.inert = true; done.push(sib); }
      }
    }
    return done;
  }
  function syncLayer(layer) {
    const open = layer.classList.contains('open') || layer.classList.contains('show');
    if (open && !layers.has(layer)) {
      if (!on()) return;
      const panel = layer.querySelector('.modal-panel') || layer;
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      layers.set(layer, { opener: document.activeElement, inert: setBackgroundInert(layer) });
      const first = layer.querySelector('#btn-resume-game') ||
        [...layer.querySelectorAll('button, input, select, [tabindex="0"]')].find((el) => el.offsetParent !== null);
      requestAnimationFrame(() => first && first.focus({ preventScroll: true }));
    } else if (!open && layers.has(layer)) {
      const st = layers.get(layer);
      layers.delete(layer);
      st.inert.forEach((el) => { el.inert = false; });
      if (layer.id !== 'pause-overlay' && st.opener && st.opener.isConnected) st.opener.focus({ preventScroll: true });
      else if (document.activeElement && layer.contains(document.activeElement)) document.activeElement.blur();
    }
  }
  document.querySelectorAll('.modal-backdrop, #pause-overlay').forEach((layer) => {
    new MutationObserver(() => syncLayer(layer)).observe(layer, { attributes: true, attributeFilter: ['class'] });
  });
  window.addEventListener('keydown', (e) => {
    if (on() && e.key === 'Escape' && openLayer() && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      window.onNativeBack();
    }
  });

  /* 6. ปุ่มที่ลบข้อมูล: ต้องกดยืนยันครั้งที่สอง */
  const DANGER = '#btn-reset-teams, #btn-reset-history, [data-del-deck], [data-del-team]';
  document.addEventListener('click', (e) => {
    if (!on()) return;
    const b = e.target.closest(DANGER);
    if (!b) return;
    const armedAt = Number(b.dataset.armedAt || 0);
    const now = performance.now();
    if (armedAt && now - armedAt > 500 && now - armedAt < 4000) {
      delete b.dataset.armedAt;
      b.classList.remove('is-armed');
      return; /* ปล่อยให้ handler เดิมทำงาน */
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (armedAt && now - armedAt <= 500) return;
    b.dataset.armedAt = String(now);
    b.classList.add('is-armed');
    GSC.UI.toast('ยังไม่ได้ลบ กดปุ่มเดิมอีกครั้งภายใน 4 วินาทีเพื่อยืนยัน');
    setTimeout(() => {
      if (Number(b.dataset.armedAt) === now) { delete b.dataset.armedAt; b.classList.remove('is-armed'); }
    }, 4000);
  }, true);

  /* 7. ข้อความ UI บน Windows: ไม่พูดถึงมือถือ/Gyro และไม่โชว์บันทึกของนักพัฒนา
        *** แตะได้เฉพาะ "ป้าย ปุ่ม คำอธิบาย" ของเกม (CHROME) เท่านั้น ***
        ห้ามแตะเนื้อหาเกม (คำทาย คำต้องห้าม คำใบ้ โจทย์ ชื่อทีม ชื่อหมวด) เพราะคำในคลังมีคำว่า "มือถือ" จริง
        เช่น "ทำมือถือตกใส่หน้าตอนนอน" ถ้าแทนที่ทั้งหน้า โจทย์จะผิด (ตรวจโดย audit ข้อ B14)
        และห้ามใช้กฎแทนที่คำสั้นๆ เช่น 'มือถือ' เดี่ยวๆ ให้ใช้วลียาวที่เจาะจงเท่านั้น */
  const CHROME = [
    '#scene-hub .hg-title', '#scene-hub .hg-tag', '#scene-setup button', '#scene-setup .setup-block-label',
    '#overlay-title', '#overlay-sub', '#overlay-angle-text', '#game-gimmick-banner', '#pause-overlay',
    '#settings-modal', '#scene-spy small', '#avatar-picker-modal small', '#spy-hold-label'
  ].join(',');
  const CONTENT = [
    '#game-word-text', '#game-hint-line', '#game-taboo-chips', '.recap-item', '#sum-deck-meta', '.podium-item',
    '.team-row', '.deck-tile', '#custom-decks-list', '.studio-word-item', '#spy-peek-player', '#spy-secret-word',
    '#avatar-picker-player-name', 'input', 'textarea', 'select', 'option'
  ].join(',');
  const COPY = [
    ['1. ทายคำหน้าผาก (แนวนอน + Gyro)', '1. ทายคำหน้าผาก'],
    ['แก้บัค Gyro พับจอแล้ว 100%', 'เล่นด้วยลูกศร ← →'],
    ['ตั้งค่าเกม & Gyroscope', 'ตั้งค่าเกม'],
    ['เวลาและเซนเซอร์ Gyro ถูกหยุดอย่างปลอดภัย กดเล่นต่อได้ทันที', 'หยุดเวลาไว้แล้ว กด Esc หรือปุ่มเล่นต่อ'],
    ['ยกมือถือแนวนอนที่หน้าผาก ก้ม=ถูก / เงย=ข้าม หากพับจอไประหว่างเล่น เกมจะหยุดรออัตโนมัติ กลับมากดเล่นต่อ Gyro ทำงานทันที!', 'คนทายหันหลังให้จอ เพื่อนช่วยใบ้ กด → เมื่อทายถูก กด ← เพื่อข้าม และ Esc เพื่อพักเกม'],
    ['ยกมือถือแนวนอนไว้หน้าผาก', 'คนทายหันหลังให้จอ'],
    ['วางมือถือแนวนอนที่หน้าผาก!', 'เตรียมตัวให้พร้อม!'],
    ['💣 โหมดระเบิดส่งต่อ! ยกมือถือแนวนอน', '💣 โหมดระเบิดส่งต่อ!'],
    ['ส่งมือถือวนรอบวง', 'ผลัดกันมาที่จอทีละคน'],
    ['ส่งมือถือให้', 'ถึงตาของ'],
    ['อัปโหลดรูปจากมือถือ', 'อัปโหลดรูปจากคอม'],
    ['เริ่มเกม (แนวนอน)', 'เริ่มเกม']
  ];
  function fixText(node) {
    const el = node.parentElement;
    if (!el || !el.closest(CHROME) || el.closest(CONTENT)) return;
    let t = node.nodeValue;
    for (const [from, to] of COPY) if (t.includes(from)) t = t.split(from).join(to);
    if (t !== node.nodeValue) node.nodeValue = t;
  }
  function walk(root) {
    if (!on()) return;
    if (root.nodeType === 3) return fixText(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) if (n.parentElement.tagName !== 'SCRIPT') fixText(n);
  }
  function hideGyroUi() {
    ['#seg-control', '#seg-gyro-sens'].forEach((s) => {
      const block = document.querySelector(s);
      if (block) block.closest('.setup-block').setAttribute('data-gyro-only', '');
    });
    const inv = document.getElementById('toggle-gyro-invert');
    if (inv) inv.closest('.setup-switch-row').setAttribute('data-gyro-only', '');
    const fmt = document.getElementById('seg-format');
    if (fmt) fmt.closest('.setup-block').classList.add('w-span');
  }
  hideGyroUi();
  walk(document.body);
  makeReachable();
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') walk(m.target);
      else m.addedNodes.forEach(walk);
    }
    makeReachable();
  }).observe(document.body, { childList: true, characterData: true, subtree: true });
})();
