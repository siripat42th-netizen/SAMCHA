/* ============================================================================
   DATA/BANTER.JS — Color-Synchronized Mascot Profiles, Dialogue, Achievements
   ============================================================================ */
window.GSC = window.GSC || {};

GSC.MASCOTS = {
  green: {
    id: 'green', name: 'เขียวจอมมั่ว', img: 'images/mascots/green.png',
    expressions: {
      idle: 'images/mascots/green_idle.png',
      cheer: 'images/mascots/green_cheer.png',
      shock: 'images/mascots/green_shock.png',
      suspect: 'images/mascots/green_suspect.png'
    }
  },
  yellow: {
    id: 'yellow', name: 'เหลืองสายเดา', img: 'images/mascots/yellow.png',
    expressions: {
      idle: 'images/mascots/yellow_idle.png',
      cheer: 'images/mascots/yellow_cheer.png',
      shock: 'images/mascots/yellow_shock.png',
      suspect: 'images/mascots/yellow_suspect.png'
    }
  },
  pink: {
    id: 'pink', name: 'ชมพูจับโป๊ะ', img: 'images/mascots/pink.png',
    expressions: {
      idle: 'images/mascots/pink_idle.png',
      cheer: 'images/mascots/pink_cheer.png',
      shock: 'images/mascots/pink_shock.png',
      suspect: 'images/mascots/pink_suspect.png'
    }
  },
  trio: {
    id: 'trio', name: 'ทั้งแก๊งสามช่า', img: 'images/mascots/trio-icon.png',
    expressions: {
      idle: 'images/mascots/trio-icon.png',
      cheer: 'images/mascots/trio-icon.png',
      shock: 'images/mascots/trio-icon.png',
      suspect: 'images/mascots/trio-icon.png'
    }
  }
};

GSC.PUNISHMENTS = [
  'เต้นท่าหมีเนย 10 วิ',
  'ลงท้าย "นะจ๊ะพี่จ๋า" 1 รอบ',
  'ทำหน้าหล่อ/สวยค้าง 5 วิ',
  'ร้องเพลงลูกทุ่งแบบแร็ป',
  'เลี้ยงน้ำทีมชนะ 1 แก้ว',
  'ใบ้คำรอบหน้าห้ามขยับแขน',
  'ชมทีมชนะจริงจัง 3 อย่าง',
  'ทำเสียงสัตว์ที่เพื่อนเลือก 3 ตัว'
];

GSC.BANTER = {
  splash: [
    { speaker: 'green',  text: 'มาแล้วเหรอ! วันนี้ใครจะโดนจับโป๊ะก่อนกัน!' },
    { speaker: 'yellow', text: 'เตรียมสมองไว้เลยนะ... หรือจะเตรียมดวงก็ได้!' },
    { speaker: 'pink',   text: 'เข้ามาแล้วห้ามคืนคำ ใครแพ้เลี้ยงชาเย็นทั้งวง!' }
  ],
  spy: [
    { speaker: 'pink',   text: 'อย่ามองตาหลบนะ! ฉันจับพิรุธสายลับอยู่!' },
    { speaker: 'yellow', text: 'คำใบ้แปลก ๆ อยู่นะคนเมื่อกี้ ขอดูเชิงก่อน!' },
    { speaker: 'green',  text: 'เราไม่ใช่สายลับจริงจริ๊ง... เชื่อเถอะ!' }
  ],
  lobby: [
    { speaker: 'green',  text: 'เลือกหมวดมาเลย เดี๋ยวเรามั่วให้ดูเป็นตัวอย่าง!' },
    { speaker: 'yellow', text: 'ฉันพร้อมแล้ว ความมั่นใจมาเต็ม ความรู้ค่อยว่ากัน!' },
    { speaker: 'pink',   text: 'เลือกให้ดีนะ ถ้าเลือกยาก เดี๋ยวเราหัวเราะก่อน!' },
    { speaker: 'green',  text: 'หมวดอาหารนี่ถนัดมาก เล่นไปหิวไป!' },
    { speaker: 'yellow', text: 'ใครเลือกศัพท์วัยรุ่น ระวังฉันจะตกยุค!' },
    { speaker: 'pink',   text: 'อยากป่วนเพื่อน? กดโหมด Chaos รับรองฮาทั้งวง!' }
  ],
  countdown: [
    { speaker: 'green',  text: 'สาม! ยกมือถือแนวนอนไว้หน้าผาก ห้ามแอบดูคำ!' },
    { speaker: 'yellow', text: 'สอง! สมองพร้อมหรือยัง ถ้ายังใช้ดวงแทนได้!' },
    { speaker: 'pink',   text: 'หนึ่ง! ห้ามเถียงกรรมการ... เพราะไม่มีกรรมการ!' }
  ],
  start: [
    { speaker: 'trio',   text: 'ไปปปป! ลุยให้สุดทั้งแก๊ง!' }
  ],
  word: [
    { speaker: 'green',  text: 'คำใหม่มาแล้ว อย่ามัวแต่ยิ้ม รีบใบ้เลย!' },
    { speaker: 'yellow', text: 'ตั้งใจใบ้ดี ๆ ฉันจะเดาอย่างมีหลักการ!' },
    { speaker: 'pink',   text: 'คำนี้ห้ามแอบกระซิบเฉลยนะ เห็นอยู่!' }
  ],
  correct: [
    { speaker: 'yellow', text: 'ถูกต้อง! วันนี้ดวงเปิดสุด ๆ!' },
    { speaker: 'green',  text: 'ถูกได้ไงเนี่ย เราใบ้มั่วมากนะ!' },
    { speaker: 'yellow', text: 'เป๊ะเวอร์! เอาคะแนนไปเลย!' },
    { speaker: 'pink',   text: 'ข้อนี้ให้ผ่าน... อย่าเพิ่งเหลิงล่ะ!' }
  ],
  pass: [
    { speaker: 'pink',   text: 'ข้ามได้ แต่ขอจดไว้ก่อนนะ!' },
    { speaker: 'green',  text: 'คำนี้ยากจริง หรือเราใบ้ไม่รู้เรื่อง?' },
    { speaker: 'yellow', text: 'ผ่านไปก่อน เดี๋ยวค่อยมาเก่งทีหลัง!' }
  ],
  gimmick: [
    { speaker: 'pink',   text: 'กติกาพิเศษมาแล้ว ตั้งสติค่ะเพื่อน!' },
    { speaker: 'green',  text: 'ใบ้ยากไม่ว่า แต่อย่าเพิ่งทะเลาะกันนะ!' },
    { speaker: 'yellow', text: 'ตั้งสติดี ๆ อย่าให้ความมั่นใจนำเหตุผล!' }
  ],
  boss: [
    { speaker: 'yellow', text: 'BOSS WORD มาแล้ว! ตอบถูกได้คะแนน x3 รัว ๆ!' },
    { speaker: 'green',  text: 'คำระดับบอส! โชว์ของกันหน่อยเพื่อน!' }
  ],
  fever: [
    { speaker: 'yellow', text: 'ไฟลุกแล้ว! FEVER x2 จังหวะนี้ห้ามแผ่ว!' },
    { speaker: 'green',  text: 'นี่มันร่างทองของจริง คอมโบไหลไม่หยุด!' },
    { speaker: 'pink',   text: 'อย่าเพิ่งหยุด ฟอร์มกำลังมาแรงมาก!' }
  ],
  urgent: [
    { speaker: 'green',  text: 'สิบวิสุดท้าย! เร็วกว่าเงินเดือนออกอีก!' },
    { speaker: 'yellow', text: 'เหลือเวลาแล้วนะ ไม่ใช่เหลือข้ออ้าง!' }
  ],
  urgent5: [
    { speaker: 'pink',   text: 'ห้าวินาทีสุดท้าย รีบตอบค่ะคุณเพื่อน!' }
  ],
  timeUp: [
    { speaker: 'trio',   text: 'หมดเวลา! วางความมั่นใจลงก่อน!' }
  ],
  summaryHigh: [
    { speaker: 'yellow', text: 'วันนี้สายเดาไม่ธรรมดา รับมงกุฎไปเลย!' },
    { speaker: 'green',  text: 'เก่งเกินคาด แบบนี้ต้องมีรีแมตช์!' }
  ],
  summaryMid: [
    { speaker: 'green',  text: 'เกือบแล้ว อีกนิดเดียว... นิดเดียวจริง ๆ!' },
    { speaker: 'yellow', text: 'เริ่มจับทางได้แล้ว รอบหน้าต้องปังกว่านี้!' }
  ],
  summaryLow: [
    { speaker: 'pink',   text: 'ไม่เป็นไร รอบหน้าค่อยมาแก้ตัว เราไม่บอกใครหรอก!' },
    { speaker: 'green',  text: 'วันนี้วอร์มอัปก่อน รอบหน้าค่อยเอาจริง!' }
  ],
  replay: [
    { speaker: 'green',  text: 'แก้มือไหม รอบนี้เราจะมั่วให้น้อยลง!' }
  ]
};

GSC.ACHIEVEMENTS = [
  { id: 'first_round',  title: 'เปิดเวทีแก๊งสามช่า',    desc: 'เล่นจบครบ 1 รอบแรก',             icon: 'images/ui/emblem-gift.webp',      target: 1,   metric: 'games',       stars: 50 },
  { id: 'word_hunter',  title: 'นักทายคำมือโปร',        desc: 'ทายถูกสะสมครบ 25 คำ',             icon: 'images/words/genz_slang_05.webp', target: 25,  metric: 'correct',     stars: 100 },
  { id: 'combo_king',   title: 'คอมโบไฟลุก x5',          desc: 'ทำคอมโบต่อเนื่อง 5 คำขึ้นไป',      icon: 'images/ui/icon_disco.webp',       target: 5,   metric: 'maxStreak',   stars: 120 },
  { id: 'boss_slayer',  title: 'ผู้พิชิต Boss Word',    desc: 'ทายคำ Boss Word x3 ถูกครบ 3 ครั้ง', icon: 'images/ui/emblem-crown.webp',     target: 3,   metric: 'bossCleared', stars: 150 },
  { id: 'high_scorer',  title: 'คะแนนทะลุ 150',          desc: 'ทำคะแนนในหนึ่งรอบถึง 150 คะแนน',  icon: 'images/ui/emblem-classic.webp',   target: 150, metric: 'bestScore',   stars: 200 },
  { id: 'chaos_lover',  title: 'ตัวตึงสาย Chaos',        desc: 'เล่นโหมด Chaos จบครบ 3 รอบ',       icon: 'images/ui/emblem-chaos.webp',     target: 3,   metric: 'chaosGames',  stars: 120 },
  { id: 'team_champ',   title: 'แชมป์ทัวร์นาเมนต์',      desc: 'เล่นโหมดทีมแข่งครบ 2 รอบ',        icon: 'images/mascots/trio-icon.png',    target: 2,   metric: 'teamGames',   stars: 120 },
  { id: 'deck_creator', title: 'นักสร้างสำรับของแก๊ง',  desc: 'สร้างหมวดคำศัพท์เอง 1 หมวด',       icon: 'images/ui/icon_neon_crown.webp',  target: 1,   metric: 'customDecks', stars: 100 }
];


/* ============================================================================
   MASCOT COLLAB & DEBATE DIALOGUES (2 Mascots Bantering / Arguing Live!)
   ============================================================================ */
GSC.COLLAB_BANTERS = {
  hub: [
    { a: 'green', b: 'pink', mA: 'cheer', mB: 'suspect', lA: 'คืนนี้เริ่มเกมเศรษฐี 1,000 ข้อก่อนเลย เดี๋ยวเราพาเหมาล้าน!', lB: 'อย่าเพิ่งเชื่อมัน! รอบก่อนเขียวมั่วตั้งแต่ข้อ 2 แล้ว!' },
    { a: 'yellow', b: 'green', mA: 'suspect', mB: 'cheer', lA: 'ทายเพลงแยกสตริง-ลูกทุ่งแล้วนะ อย่าเผลอร้องผิดยุค!', lB: 'ลูกทุ่งยุค 90 เราแม่นสุด แค่ 3 วิก็โยกเอวรอแล้ว!' },
    { a: 'pink', b: 'yellow', mA: 'suspect', mB: 'shock', lA: 'โหมด Spyfall ใหม่ห้ามหลุดพิรุธนะ ใครหน้าเหลอโดนโหวตแน่!', lB: 'เดี๋ยว! ทำไมชมพูมองมาทางเราก่อนเพื่อนเลยล่ะ?!' },
    { a: 'green', b: 'yellow', mA: 'cheer', mB: 'suspect', lA: 'ทายหน้าดาราตัดคำใบ้แล้ว วัดกันด้วยสายตาเพียว ๆ ไปเลย!', lB: 'พูดเหมือนจะเปิดป้ายเดียวแล้วตอบถูก งั้นรอดูละกัน!' },
    { a: 'yellow', b: 'pink', mA: 'cheer', mB: 'cheer', lA: '1,300+ เพลง เฉลยท่อนฮุค 7 วิหลังตอบด้วย โคตรสะใจ!', lB: 'พร้อมแล้วก็จิ้มเกมเลย อย่ามัวเถียงกันหน้าล็อบบี้!' }
  ],
  mil_idle: [
    { a: 'yellow', b: 'green', mA: 'suspect', mB: 'cheer', lA: 'ข้อนี้ดูดี ๆ นะเพื่อน ช้อยส์หลอกมันเนียนขึ้นเยอะ!', lB: 'คิดมากทำไม! จิ้มตามสัญชาตญาณไปเลย รวยไม่รู้เรื่อง!' },
    { a: 'pink', b: 'green', mA: 'suspect', mB: 'shock', lA: 'หยุดก่อน! อย่าเพิ่งฟังเสียงกระซิบจากเขียวเด็ดขาด!', lB: 'อ้าว! เราอุตส่าห์ช่วยลุ้น ทำไมด้อยค่ากันแบบนี้!' },
    { a: 'yellow', b: 'pink', mA: 'idle', mB: 'suspect', lA: 'คลัง 1,000 ข้อนี้โหดจริง แต่ผมว่าผู้เล่นรอบนี้เอาอยู่!', lB: 'รอดูตอนกดล็อกคำตอบเถอะ ใจเต้นตุ้บ ๆ แน่นอน!' },
    { a: 'green', b: 'pink', mA: 'cheer', mB: 'idle', lA: 'ถ้าตอบถูกข้อนี้ เดอะแก๊งเลี้ยงหมูกระทะ... ด้วยความยินดีในใจ!', lB: 'สรุปคือไม่จ่ายตังค์เหมือนเดิม รีบตอบเถอะเพื่อน!' },
    { a: 'pink', b: 'yellow', mA: 'cheer', mB: 'suspect', lA: 'ช้อยส์รอบนี้คัดรุ่นกับภูมิภาคมาใกล้กันหมด ระวังโดนแกง!', lB: 'ใช่เลย! ต้องตัดทีละข้อ อย่าเพิ่งรีบกดนะ!' }
  ],
  mil_lock: [
    { a: 'yellow', b: 'pink', mA: 'suspect', mB: 'suspect', lA: 'ล็อกคำตอบแล้ว! อย่ากะพริบตา ลุ้นพร้อมกัน!', lB: 'เสียวสันหลังแทนเลย... จะรอดหรือจะร่วง!' },
    { a: 'green', b: 'yellow', mA: 'shock', mB: 'suspect', lA: 'เฮ้ย ๆ มั่นใจแน่นะเพื่อน?! หัวใจจะวาย!', lB: 'เงียบก่อนเขียว! ลุ้นเฉลยอยู่!' },
    { a: 'pink', b: 'green', mA: 'suspect', mB: 'cheer', lA: 'สายตาแบบนี้... เหมือนจะถูกนะ หรือจะโป๊ะ?', lB: 'ถูกชัวร์ 100% ถ้าผิดเดี๋ยวเราก้มกราบ!' }
  ],
  mil_correct: [
    { a: 'green', b: 'pink', mA: 'cheer', mB: 'cheer', lA: 'เยสสส! บอกแล้วว่าข้อนี้หมู ๆ! (ทั้งที่ไม่ได้ช่วย)', lB: 'เก่งมากเพื่อน! ส่วนเขียวหยุดเคลมผลงานเดี๋ยวนี้!' },
    { a: 'yellow', b: 'green', mA: 'cheer', mB: 'cheer', lA: 'วิเคราะห์เฉียบขาด! เดินหน้าสู่เงินล้านต่อเลย!', lB: 'อีกไม่กี่ขั้นก็ได้จับเงินล้านแล้ว ลุยต่อยาว ๆ!' },
    { a: 'pink', b: 'yellow', mA: 'cheer', mB: 'cheer', lA: 'ปรบมือรัว ๆ! ช้อยส์หลอกเอาไม่อยู่จริง ๆ!', lB: 'สมเป็นตัวตึงประจำวง รอบนี้มีลุ้นแจ็กพอต!' }
  ],
  mil_wrong: [
    { a: 'pink', b: 'green', mA: 'shock', mB: 'shock', lA: 'โอ๊ยยย โดนแกงเข้าเต็ม ๆ! ใกล้ถูกแล้วแท้ ๆ!', lB: 'ไม่เป็นไรเพื่อน! ถือว่าซ้อมมือ กดแก้มือรอบใหม่เลย!' },
    { a: 'yellow', b: 'pink', mA: 'shock', mB: 'suspect', lA: 'พลาดนิดเดียวเอง! ข้อนี้ช้อยส์หลอกมันเนียนจริง!', lB: 'รอบหน้าเก็บตัวช่วยเดอะแก๊งเถียงกันไว้ดี ๆ นะ!' },
    { a: 'green', b: 'yellow', mA: 'shock', mB: 'shock', lA: 'อ้าววว! จอดป้ายซะงั้น เราเกือบจะได้เฮแล้ว!', lB: 'ใจเย็นเขียว ปลอบเพื่อนก่อน เดี๋ยวรอบหน้าเอาคืน!' }
  ],
  spy_host: [
    { a: 'pink', b: 'green', mA: 'suspect', mB: 'shock', lA: 'Spyfall เริ่มแล้ว! ใครถามคำถามแปลก ๆ ฉันจดชื่อไว้หมด!', lB: 'เดี๋ยวสิชมพู! เราแค่ถามว่าที่นี่มีแอร์ไหม ทำไมต้องจ้องด้วย!' },
    { a: 'pink', b: 'yellow', mA: 'suspect', mB: 'idle', lA: 'จับตาดูคนตอบแบบกว้าง ๆ ไว้ให้ดี สายลับมักตอบเลี่ยง!', lB: 'แต่ถ้าตอบละเอียดเกินไป สายลับก็จะเดาสถานที่ถูกนะ ระวังด้วย!' },
    { a: 'yellow', b: 'green', mA: 'suspect', mB: 'cheer', lA: 'สายลับฟังดี ๆ นะ ถ้ามั่นใจสถานที่แล้วกดปุ่มลุกขึ้นทายได้เลย!', lB: 'ส่วนชาวบ้านก็รีบขีดฆ่าสถานที่ในตารางข้างล่าง เดี๋ยวสายลับหนีรอด!' }
  ],
  song_react: [
    { a: 'yellow', b: 'green', mA: 'cheer', mB: 'cheer', lA: 'ฟังท่อนฮุคเฉลย 7 วิให้หายคาใจไปเลย!', lB: 'ร้องตามได้ทั้งวง! เพลงนี้ตำนานชัด ๆ!' },
    { a: 'pink', b: 'green', mA: 'suspect', mB: 'shock', lA: 'ไหนใครบอกรู้จักทุกเพลง ฟังเฉลย 7 วิแล้วอ๋อเลยล่ะสิ!', lB: 'แค่ติดอยู่ที่ปลายลิ้นเฉย ๆ น่าาา!' }
  ]
};
