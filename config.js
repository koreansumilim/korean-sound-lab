/* ==========================================================================
   Korean Sound Lab (된소리 Ear Training) — site configuration
   --------------------------------------------------------------------------
   Edit only this file to turn features on or off. No build needed.

   1) siteUrl            — absolute URL used in canonical / share text / card
   2) audioPack          — Audio Training Pack CTA.  enabled:false → hidden.
                           Fill links.en (Gumroad) / links.jp (BOOTH) /
                           links.de (Gumroad) after the native-ear check and
                           upload, then set enabled:true.
   3) crossPromo         — subtle, useful cross-promo cards to live
                           Seoul Local Lab products. No Coupang Partners here:
                           the audience is foreign learners (EN/JP/DE).
                           Set enabled:false to hide the whole section.
   4) adsense            — reserved AdSense / sponsor slot. enabled:false →
                           nothing is rendered (no empty box). When turned on,
                           set client + slot and the loader is injected once.
   5) tutorPack          — Korean Tutor Pack slot for tutors who want lesson
                           materials. enabled:false → hidden.
   ========================================================================== */

window.KSL_CONFIG = {
  siteName: "Korean Sound Lab",
  siteUrl: "https://koreansumilim.github.io/korean-sound-lab/",
  storagePrefix: "ksl.v1",

  /* 1) Audio Training Pack CTA — OFF until the audio passes the native-ear check */
  audioPack: {
    enabled: false,
    badge: { en: "Audio Training Pack", jp: "音声トレーニングパック", de: "Audio-Trainingspaket" },
    title: {
      en: "12 pairs · Normal + Slow MP3 · 6-page guide PDF",
      jp: "12組 · 普通＋スローMP3 · 6ページガイドPDF",
      de: "12 Paare · MP3 normal + langsam · 6-Seiten-Guide (PDF)"
    },
    desc: {
      en: "Take the whole lab offline: every word as a normal and 0.72× MP3, the tongue & airflow cheat-sheet PDF and a 5-minute daily drill.",
      jp: "全部をオフラインで。全単語の普通速度・0.72× MP3、舌と息のしかた図解PDF、毎日5分のドリル付き。",
      de: "Das ganze Lab offline: jedes Wort als MP3 in normal und 0,72×, das PDF mit Zungen- und Luftstrom-Skizze und ein 5-Minuten-Tagesdrill."
    },
    cta: { en: "Get the pack", jp: "パックを見る", de: "Paket ansehen" },
    links: { en: "", jp: "", de: "" },
    showPlaceholder: false
  },

  /* 2) Subtle cross-promo to live Seoul Local Lab products (EN / JP / DE friendly) */
  crossPromo: {
    enabled: true,
    heading: {
      en: "More from Seoul Local Lab",
      jp: "Seoul Local Lab の他のツール",
      de: "Mehr von Seoul Local Lab"
    },
    lead: {
      en: "Free tools and guides from the same team — handy if you're learning Korean or planning a trip to Seoul.",
      jp: "同じチームが作った無料ツールと教材。韓国語の勉強やソウル旅行の計画にどうぞ。",
      de: "Kostenlose Tools und Guides vom selben Team – praktisch, wenn du Koreanisch lernst oder eine Seoul-Reise planst."
    },
    items: [
      {
        id: "seoultap",
        url: "https://koreansumilim.github.io/seoul-transit-card-calc/",
        langs: ["en", "de"],
        icon: "🚇",
        title: {
          en: "SeoulTap — T-money vs Climate Card calculator",
          de: "SeoulTap — T-money oder Climate Card?"
        },
        desc: {
          en: "Free Seoul transit fare calculator plus full-screen Korean phrase cards for restaurants, taxis and shops.",
          de: "Kostenloser Fahrpreis-Rechner für Seoul (T-money vs. Climate Card) plus koreanische Satzkarten für Restaurant, Taxi und Laden."
        },
        cta: { en: "Open SeoulTap", de: "SeoulTap öffnen" }
      },
      {
        id: "kpopfanstudio",
        url: "https://koreansumilim.github.io/kpop-fan-studio/",
        langs: ["en", "jp", "de"],
        icon: "🎤",
        title: {
          en: "K-Pop Fan Studio",
          jp: "K-Pop Fan Studio",
          de: "K-Pop Fan Studio"
        },
        desc: {
          en: "Free fan tools: concert LED banner, fan letter maker, photocard decorator and Korean lock screens.",
          jp: "コンサート用LEDバナー、ファンレター、フォトカードデコ、韓国語ロック画面が作れる無料ファンツール。",
          de: "Kostenlose Fan-Tools: Konzert-LED-Banner, Fanbrief-Gestalter, Fotokarten-Deko und koreanische Sperrbildschirme."
        },
        cta: { en: "Open the studio", jp: "スタジオを開く", de: "Studio öffnen" }
      },
      {
        id: "kofi",
        url: "https://ko-fi.com/seoullocallab",
        langs: ["en", "de"],
        icon: "☕",
        title: {
          en: "Seoul Local Lab on Ko-fi",
          de: "Seoul Local Lab auf Ko-fi"
        },
        desc: {
          en: "The makers of this tool also publish Seoul travel guides and Korean study PDFs on Ko-fi.",
          de: "Die Macher dieses Tools veröffentlichen auf Ko-fi auch Seoul-Reiseführer und Koreanisch-Lern-PDFs."
        },
        cta: { en: "Visit Ko-fi", de: "Zu Ko-fi" }
      },
      {
        id: "booth",
        url: "https://seoul-local-lab.booth.pm/",
        langs: ["jp"],
        icon: "🛍️",
        title: {
          jp: "Seoul Local Lab（BOOTH）"
        },
        desc: {
          jp: "ソウル旅行ガイドや韓国語学習PDFをBOOTHでも配布しています。"
        },
        cta: { jp: "BOOTHを見る" }
      }
    ]
  },

  /* 3) Reserved AdSense / sponsor slot — OFF (nothing renders while disabled) */
  adsense: {
    enabled: false,
    client: "",   // e.g. "ca-pub-1234567890123456"
    slot: "",     // e.g. "1234567890"
    format: "auto",
    label: { en: "Sponsored", jp: "スポンサー", de: "Anzeige" }
  },

  /* 4) Korean Tutor Pack slot — OFF */
  tutorPack: {
    enabled: false,
    badge: {
      en: "For Korean tutors",
      jp: "韓国語講師の方へ",
      de: "Für Koreanisch-Lehrkräfte"
    },
    title: {
      en: "Korean Tutor Pack — lesson slides & printable drills",
      jp: "Korean Tutor Pack — 授業スライドと印刷用ドリル",
      de: "Korean Tutor Pack — Unterrichtsfolien & Arbeitsblätter"
    },
    desc: {
      en: "A ready-to-teach deck built on these 12 pairs: warm-up, listening check, pair practice and homework.",
      jp: "この12組をもとにした授業用セット：ウォームアップ、聞き取りチェック、ペア練習、宿題。",
      de: "Ein fertiges Unterrichtsdeck zu diesen 12 Paaren: Warm-up, Hörcheck, Partnerübung und Hausaufgabe."
    },
    cta: { en: "Get updates", jp: "お知らせを受け取る", de: "Bescheid bekommen" },
    url: ""
  }
};
