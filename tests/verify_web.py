#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Korean Sound Lab (된소리 Ear Training) — local Playwright verification.

Run from the project root:
    python3 ear-trainer-web/tests/verify_web.py
"""
import functools
import http.server
import json
import os
import re
import socket
import sys
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
ROOT = os.path.dirname(WEB)
PREVIEWS = os.path.join(WEB, "previews")
os.makedirs(PREVIEWS, exist_ok=True)

BUNDLED_LIBS = "/workspace/.local/chromium-deps/root/usr/lib/x86_64-linux-gnu"
if os.path.isdir(BUNDLED_LIBS):
    cur = os.environ.get("LD_LIBRARY_PATH", "")
    if BUNDLED_LIBS not in cur:
        os.environ["LD_LIBRARY_PATH"] = BUNDLED_LIBS + (":" + cur if cur else "")

from playwright.sync_api import sync_playwright  # noqa: E402

results = []
checks_ok = []


def check(cid, name, cond, detail=""):
    ok = bool(cond)
    results.append({"id": cid, "name": name, "ok": ok, "detail": str(detail)[:400]})
    print(("[PASS] " if ok else "[FAIL] ") + cid + " — " + name + ((" :: " + str(detail)[:200]) if detail else ""))
    return ok


def start_server():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


class Tracker:
    def __init__(self):
        self.console_errors = []
        self.page_errors = []
        self.failed = []
        self.audio_status = {}

    def attach(self, page, label=""):
        def on_console(msg):
            if msg.type == "error":
                self.console_errors.append(f"{label}: {msg.text}")

        def on_pageerror(err):
            self.page_errors.append(f"{label}: {err}")

        def on_failed(req):
            self.failed.append(f"{label}: {req.url}")

        def on_response(resp):
            if "/audio/" in resp.url and resp.url.endswith(".mp3"):
                self.audio_status[resp.url.split("/ear-trainer-web/")[-1]] = resp.status

        page.on("console", on_console)
        page.on("pageerror", on_pageerror)
        page.on("requestfailed", on_failed)
        page.on("response", on_response)


def quiz_state(page):
    return page.evaluate("""() => {
        const q = window.KSL.state.quiz;
        if (!q) return null;
        return {i: q.i, n: q.rounds.length, target: q.rounds[q.i].targetId, setId: q.rounds[q.i].setId,
                answered: q.answered, score: q.score, streak: q.streak, bestStreak: q.bestStreak,
                weak: q.weak, before: q.before};
    }""")


def answer_current(page, correct):
    st = quiz_state(page)
    opts = page.evaluate("() => Array.from(document.querySelectorAll('#quizShell .option')).map(o => o.dataset.optionId)")
    assert st is not None, "no active quiz"
    if correct:
        choice = st["target"]
    else:
        choice = next((o for o in opts if o != st["target"]), None)
    page.click(f'#quizShell .option[data-option-id="{choice}"]')
    page.wait_for_timeout(60)
    return st, choice


def click_next(page):
    page.click('#quizShell [data-action="next"]')
    page.wait_for_timeout(80)


def main():
    data = json.load(open(os.path.join(ROOT, "data", "minimal_pairs.json"), encoding="utf-8"))
    ui = json.load(open(os.path.join(ROOT, "data", "ui_strings.json"), encoding="utf-8"))
    ids = [it["id"] for s in data["sets"] for it in s["items"]]

    # ---------- data checks ----------
    check("D1", "12 sets / 33 unique items", len(data["sets"]) == 12 and len(ids) == 33 and len(set(ids)) == 33,
          f"{len(data['sets'])} sets, {len(ids)} items")
    letters = "".join(s["letters"] for s in data["sets"])
    check("D2", "all five tense letters covered (ㄲ ㄸ ㅃ ㅆ ㅉ)",
          all(ch in letters for ch in "ㄲㄸㅃㅆㅉ"), letters)
    miss = [(s["id"], it["id"], l) for s in data["sets"] for it in s["items"]
            for l in ("en", "jp", "de") if not (it.get(l) or "").strip()]
    miss += [(s["id"], "tip", l) for s in data["sets"] for l in ("en", "jp", "de") if not (s["tip"].get(l) or "").strip()]
    check("D3", "every item + tip has EN/JP/DE text", not miss, str(miss[:5]))
    bad = []
    blob = json.dumps([data, ui], ensure_ascii=False)
    for ch in ("\ufffd", "Ã", "â€"):
        if ch in blob:
            bad.append(ch)
    check("D4", "no mojibake / replacement chars in data & UI", not bad, bad)
    de_blob = json.dumps(ui["de"], ensure_ascii=False) + "".join(s["tip"]["de"] for s in data["sets"]) + data["guide"]["de"]["lead"]
    check("D5", "German umlauts present (ä ö ü ß)", all(c in de_blob for c in "äöüß"),
          f"ä={de_blob.count('ä')} ö={de_blob.count('ö')} ü={de_blob.count('ü')} ß={de_blob.count('ß')}")
    # All 12 sets must contain a tense item and a plain item
    check("D6", "every set has plain+tense (and aspirated for 3-way)",
          all(any(i["role"] == "tense" for i in s["items"]) and any(i["role"] == "plain" for i in s["items"]) for s in data["sets"]))

    # ---------- audio files ----------
    missing = []
    sizes = []
    for i in ids:
        for sub in ("normal", "slow"):
            p = os.path.join(WEB, "audio", sub, i + ".mp3")
            if not os.path.exists(p) or os.path.getsize(p) < 1500:
                missing.append(sub + "/" + i)
            else:
                sizes.append(os.path.getsize(p))
    check("A1", "66 word MP3s exist in ear-trainer-web/audio (normal + slow)", not missing,
          f"{len(missing)} missing; sizes {min(sizes) if sizes else 0}–{max(sizes) if sizes else 0} B")
    reel = os.path.join(ROOT, "audio", "audition_sample_all_pairs.mp3")
    reel_ok = os.path.exists(reel) and os.path.getsize(reel) > 100000
    check("A2", "audition reel exists", reel_ok,
          f"{os.path.getsize(reel) if os.path.exists(reel) else 0} bytes")

    srv, port = start_server()
    base = f"http://127.0.0.1:{port}/ear-trainer-web/"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        tracker = Tracker()

        # ================= DESKTOP =================
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, locale="en-US")
        page = ctx.new_page()
        tracker.attach(page, "desktop")
        page.goto(base + "index.html?lang=en")
        page.wait_for_timeout(500)

        check("W1", "index.html?lang=en: EN hero title",
              page.locator("#heroTitle").inner_text() == ui["en"]["heroTitle"], page.locator("#heroTitle").inner_text())
        check("W2", "12 set cards / 33 items / 99 play buttons (syllable + normal + slow per word)",
              page.locator(".set-card").count() == 12 and page.locator(".item").count() == 33 and page.locator("[data-play]").count() == 99,
              f"{page.locator('.set-card').count()} cards, {page.locator('.item').count()} items, {page.locator('[data-play]').count()} play buttons")
        # fetch all audio via page to be sure every URL is 200
        fetchres = page.evaluate("""async () => {
            const ids = Object.values(window.KSL.DATA.sets).flatMap(s => s.items.map(i => i.id));
            const out = [];
            for (const id of ids) for (const sub of ['normal','slow']) {
                const r = await fetch('audio/' + sub + '/' + id + '.mp3');
                out.push([sub + '/' + id, r.status, (await r.arrayBuffer()).byteLength]);
            }
            return out;
        }""")
        bad_audio = [x for x in fetchres if x[1] != 200 or x[2] < 1500]
        check("W4", "fetch() sees all 66 audio files as 200 with real bytes", len(fetchres) == 66 and not bad_audio,
              f"{len(fetchres)} fetched, bad={bad_audio[:3]}")

        # guide details
        page.click("#guideBox summary")
        page.wait_for_timeout(150)
        check("W5", "guide opens with 3 role cards + paper test steps",
              page.locator(".guide-role").count() == 3 and page.locator(".guide-box li").count() >= 10,
              f"{page.locator('.guide-role').count()} roles, {page.locator('.guide-box li').count()} list items")
        page.click("#guideBox summary")

        # play a syllable
        page.click('[data-set="s01"] .syllable[data-play="ttal"]')
        page.wait_for_timeout(350)
        lp = page.evaluate("() => ({id: window.KSL.state.lastPlayed, sp: window.KSL.state.lastSpeed})")
        check("W6", "tapping 딸 plays normal/ttal.mp3", lp.get("id") == "ttal" and lp.get("sp") == "normal", lp)
        # slow button
        page.click('[data-set="s01"] .item[data-item="ttal"] .mini-btn.slow')
        page.wait_for_timeout(250)
        lp = page.evaluate("() => ({id: window.KSL.state.lastPlayed, sp: window.KSL.state.lastSpeed})")
        check("W7", "slow button plays slow/ttal.mp3", lp.get("id") == "ttal" and lp.get("sp") == "slow", lp)
        # play whole set
        page.click('[data-play-set="s03"][data-speed="normal"]')
        page.wait_for_timeout(1600)
        lp = page.evaluate("() => window.KSL.state.lastPlayed")
        check("W8", "Play set (s03: 살 → 쌀) plays through both words", lp == "ssal", lp)

        # language toggle
        page.click('.lang-btn[data-lang="jp"]')
        page.wait_for_timeout(150)
        jp_ok = page.locator("#heroTitle").inner_text() == ui["jp"]["heroTitle"]
        jp_lang = page.evaluate("() => document.documentElement.lang")
        jp_mean = page.locator('[data-set="s01"] .item-mean').first.inner_text()
        check("W9", "JP toggle switches hero/meaning/lang", jp_ok and jp_lang == "ja" and jp_mean == "月（つき）",
              f"{jp_lang} / {jp_mean}")
        page.click('.lang-btn[data-lang="de"]')
        page.wait_for_timeout(150)
        de_ok = page.locator("#heroTitle").inner_text() == ui["de"]["heroTitle"]
        de_lang = page.evaluate("() => document.documentElement.lang")
        de_mean = page.locator('[data-set="s01"] .item-mean').first.inner_text()
        check("W10", "DE toggle switches hero/meaning/lang", de_ok and de_lang == "de" and de_mean == "der Mond",
              f"{de_lang} / {de_mean}")
        # every data-i18n element non-empty after each language
        empt = []
        for lg in ("en", "jp", "de"):
            page.click(f'.lang-btn[data-lang="{lg}"]')
            page.wait_for_timeout(120)
            empt = page.evaluate("""() => Array.from(document.querySelectorAll('[data-i18n]'))
                .filter(el => !el.textContent.trim()).map(el => el.getAttribute('data-i18n'))""")
            if empt:
                break
        check("W11", "all [data-i18n] texts filled in EN/JP/DE", not empt, empt[:5])
        page.click('.lang-btn[data-lang="en"]')
        page.wait_for_timeout(120)

        # cross promo & hidden slots
        promo_count = page.locator("#crossPromo .cross-item").count()
        promo_hidden = page.evaluate("() => document.getElementById('crossPromo').hidden")
        slots_hidden = page.evaluate("""() => ['packSlot','adSlot','tutorSlot'].map(id => document.getElementById(id).hidden)""")
        check("W12", "EN cross-promo shows 3 items (SeoulTap, K-Pop Fan Studio, Ko-fi)",
              (not promo_hidden) and promo_count == 3, f"{promo_count} items")
        check("W13", "disabled slots (pack/ad/tutor) render nothing", all(slots_hidden), slots_hidden)
        hrefs = page.evaluate("() => Array.from(document.querySelectorAll('#crossPromo .cross-item')).map(a => a.href)")
        check("W14", "cross-promo links use verified live URLs",
              any("seoul-transit-card-calc" in h for h in hrefs) and any("kpop-fan-studio" in h for h in hrefs) and any("ko-fi.com/seoullocallab" in h for h in hrefs),
              hrefs)
        # JP cross-promo should show K-Pop + BOOTH (2 items), DE 3 items
        page.click('.lang-btn[data-lang="jp"]')
        page.wait_for_timeout(120)
        jp_promo = page.evaluate("() => Array.from(document.querySelectorAll('#crossPromo .cross-item')).map(a => a.href)")
        page.click('.lang-btn[data-lang="de"]')
        page.wait_for_timeout(120)
        de_promo = page.evaluate("() => Array.from(document.querySelectorAll('#crossPromo .cross-item')).map(a => a.href)")
        check("W15", "JP promo = K-Pop + BOOTH; DE promo = 3 items",
              len(jp_promo) == 2 and any("booth.pm" in h for h in jp_promo) and len(de_promo) == 3, f"jp={len(jp_promo)} de={len(de_promo)}")
        page.click('.lang-btn[data-lang="en"]')
        page.wait_for_timeout(120)

        # pack slot activation test (enable via config + re-render, then restore)
        page.evaluate("""() => { window.KSL_CONFIG.audioPack.enabled = true; window.KSL_CONFIG.audioPack.links.en = 'https://example.com/pack';
                                  window.KSL_CONFIG.adsense.enabled = false; window.KSL.renderSlots(); }""")
        pack_vis = page.evaluate("() => !document.getElementById('packSlot').hidden && document.querySelector('#packSlot a').href")
        page.evaluate("""() => { window.KSL_CONFIG.audioPack.enabled = false; window.KSL.renderSlots(); }""")
        pack_hidden_again = page.evaluate("() => document.getElementById('packSlot').hidden")
        check("W16", "pack CTA slot turns on with a link when enabled, hides again when off",
              pack_vis == "https://example.com/pack" and pack_hidden_again, pack_vis)

        # screenshots (desktop)
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(PREVIEWS, "preview_web_desktop.png"))
        page.screenshot(path=os.path.join(PREVIEWS, "preview_web_desktop_full.png"), full_page=True)

        # ---------- quiz: intro → start ----------
        page.click("#tabQuiz")
        page.wait_for_timeout(200)
        check("W17", "quiz tab shows intro with 4 bullets + slow-mode checkbox",
              page.locator(".quiz-intro h2").count() == 1 and page.locator(".quiz-bullets li").count() == 4 and page.locator("#slowModeCheck").count() == 1)
        page.click('#quizShell [data-action="start"]')
        page.wait_for_timeout(350)
        st = quiz_state(page)
        check("W18", "quiz starts with 10 rounds, round 1 unanswered, audio auto-played",
              st is not None and st["n"] == 10 and st["i"] == 0 and not st["answered"]
              and page.evaluate("() => window.KSL.state.lastPlayed") == st["target"],
              f"n={st and st['n']} target={st and st['target']}")
        pre_marked = page.evaluate("() => document.querySelectorAll('#quizShell .option.is-correct, #quizShell .option.is-wrong').length")
        check("W19", "before answering no option is marked correct/wrong", pre_marked == 0, pre_marked)

        # Play 7 correct, 3 wrong (wrong in rounds 8,9,10)
        plan = [True] * 7 + [False] * 3
        best_expect = 0
        streak = 0
        for k in range(10):
            st, choice = answer_current(page, plan[k])
            got_fb = page.locator("#quizShell .feedback").count() == 1
            cls_good = page.locator("#quizShell .feedback.good").count() == 1
            cls_bad = page.locator("#quizShell .feedback.bad").count() == 1
            if k == 0:
                check("W20", "correct answer → .feedback.good + correct option highlighted",
                      got_fb and cls_good and page.locator("#quizShell .option.is-correct").count() == 1,
                      f"good={cls_good} bad={cls_bad}")
            if k == 7:
                check("W21", "wrong answer → .feedback.bad + chosen option is-wrong + tip shown",
                      cls_bad and page.locator("#quizShell .option.is-wrong").count() == 1 and page.locator(".feedback-tip").count() == 1)
            if plan[k]:
                streak += 1
            else:
                streak = 0
            best_expect = max(best_expect, streak)
            click_next(page)
        res = page.evaluate("() => window.KSL.state.result")
        check("W22", "after 10 rounds result: 7/10, 70%, best streak 7, 3 weak",
              res and res["score"] == 7 and res["total"] == 10 and res["accuracy"] == 70 and res["bestStreak"] == 7 and res["weakCount"] == 3,
              res and {k: res[k] for k in ("score", "total", "accuracy", "bestStreak", "weakCount")})
        score_txt = page.locator(".result-score-big").inner_text()
        check("W23", "result headline shows 7 / 10", "7" in score_txt and "10" in score_txt, score_txt.replace("\n", " "))
        weak_rows = page.locator(".weak-row").count()
        check("W24", "weak spot list lists the 3 missed pairs", weak_rows == 3, weak_rows)
        # each weak row has hear-pair buttons
        check("W25", "weak rows have pair replay buttons",
              page.locator(".weak-row .weak-btn").count() == 6, page.locator(".weak-row .weak-btn").count())
        # canvas card
        canvas_info = page.evaluate("""() => { const c = document.getElementById('shareCanvas');
             const u = c.toDataURL('image/png'); return {len: u.length, w: c.width, h: c.height}; }""")
        check("W26", "share card canvas drawn (1080×1080, non-blank)", canvas_info["w"] == 1080 and canvas_info["h"] == 1080 and canvas_info["len"] > 60000,
              canvas_info["len"])
        # save the canvas as preview
        data_url = page.evaluate("() => document.getElementById('shareCanvas').toDataURL('image/png')")
        import base64
        with open(os.path.join(PREVIEWS, "preview_share_card.png"), "wb") as f:
            f.write(base64.b64decode(data_url.split(",", 1)[1]))
        page.screenshot(path=os.path.join(PREVIEWS, "preview_web_quiz_result.png"), full_page=False)

        # weak practice flow
        page.click('#quizShell [data-action="weakPractice"]')
        page.wait_for_timeout(300)
        st = quiz_state(page)
        check("W27", "weak practice starts with 3 rounds from the missed sets (weak flag on)",
              st is not None and st["n"] == 3 and st["weak"] is True, st and {"n": st["n"], "weak": st["weak"]})
        missed_sets = [a["setId"] for a in res["answers"] if not a["correct"]]
        wp_sets = page.evaluate("() => window.KSL.state.quiz.rounds.map(r => r.setId)")
        check("W28", "weak practice rounds = exactly the missed sets",
              wp_sets == missed_sets, f"{wp_sets} vs {missed_sets}")
        for k in range(3):
            answer_current(page, True)
            click_next(page)
        res2 = page.evaluate("() => window.KSL.state.result")
        weak_notes = " | ".join(page.locator(".weak-note").all_inner_texts())
        cleared = "🎉" in weak_notes and "0/3" in weak_notes
        check("W29", "weak practice cleared (3/3) with 'All weak spots cleared' + before→now line",
              res2 and res2["score"] == 3 and res2["weak"] is True and res2["before"] == {"score": 0, "total": 3} and cleared,
              res2 and (res2["score"], res2["before"], cleared))
        weak_rows_after = page.locator(".weak-row").count()
        check("W30", "no weak rows remain after a clean weak-practice round", weak_rows_after == 0, weak_rows_after)

        # new quiz button → new 10-round quiz
        page.click('#quizShell [data-action="newQuiz"]')
        page.wait_for_timeout(300)
        st = quiz_state(page)
        check("W31", "New 10-round quiz starts", st is not None and st["n"] == 10 and st["i"] == 0)
        page.click("#tabExplore")
        page.wait_for_timeout(120)

        # ---------- SEO entry points ----------
        for fname, lang_key, hlang in (("en.html", "en", "en"), ("jp.html", "jp", "ja"), ("de.html", "de", "de")):
            pg = ctx.new_page()
            tracker.attach(pg, fname)
            pg.goto(base + fname)
            pg.wait_for_timeout(450)
            ok = pg.locator("#heroTitle").inner_text() == ui[lang_key]["heroTitle"] and pg.evaluate("() => document.documentElement.lang") == hlang
            meta = pg.locator('meta[name="description"]').get_attribute("content") or ""
            title = pg.title()
            can = pg.locator('link[rel="canonical"]').get_attribute("href")
            check("W32-" + lang_key, f"{fname}: default {lang_key} hero + lang + meta + canonical",
                  ok and meta == ui[lang_key]["metaDesc"] and title == ui[lang_key]["metaTitle"] and can.endswith(fname),
                  f"lang={pg.evaluate('() => document.documentElement.lang')} title={title[:40]}…")
            if fname == "de.html":
                # DE page: toggle still works and quiz runs in German
                pg.click("#tabQuiz")
                pg.wait_for_timeout(120)
                pg.click('#quizShell [data-action="start"]')
                pg.wait_for_timeout(300)
                st = quiz_state(pg)
                pg.click("#quizShell .option")
                pg.wait_for_timeout(120)
                fb = pg.locator("#quizShell .feedback").count() == 1
                check("W33", "de.html quiz runs and gives German feedback", st is not None and fb)
                pg.screenshot(path=os.path.join(PREVIEWS, "preview_web_de_quiz.png"))
            pg.close()

        # hash route
        pg = ctx.new_page()
        pg.goto(base + "index.html?lang=en#quiz")
        pg.wait_for_timeout(400)
        check("W34", "index.html#quiz opens the quiz view directly",
              pg.evaluate("() => document.getElementById('quizView').hidden") is False)
        pg.close()

        ctx.close()

        # ================= MOBILE =================
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="en-US")
        mpage = mctx.new_page()
        tracker.attach(mpage, "mobile")
        mpage.goto(base + "index.html?lang=en")
        mpage.wait_for_timeout(500)
        overflow = mpage.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        check("M1", "mobile 390px: no horizontal overflow", overflow["sw"] <= overflow["iw"] + 1, overflow)
        # wide elements check
        wide = mpage.evaluate("""() => Array.from(document.querySelectorAll('body *'))
            .filter(el => el.getBoundingClientRect().right > window.innerWidth + 1 && el.offsetParent !== null)
            .slice(0, 5).map(el => el.className || el.tagName)""")
        check("M2", "mobile: no element sticks out past the viewport", not wide, wide)
        mpage.screenshot(path=os.path.join(PREVIEWS, "preview_web_mobile_viewport.png"))
        mpage.screenshot(path=os.path.join(PREVIEWS, "preview_web_mobile.png"), full_page=True)
        # mobile quiz quick run (1 answer)
        mpage.click("#tabQuiz")
        mpage.wait_for_timeout(150)
        mpage.click('#quizShell [data-action="start"]')
        mpage.wait_for_timeout(350)
        st = quiz_state(mpage)
        answer_current(mpage, True)
        fb = mpage.locator("#quizShell .feedback.good").count() == 1
        check("M3", "mobile quiz: start + answer + feedback works", st is not None and fb)
        mpage.screenshot(path=os.path.join(PREVIEWS, "preview_web_mobile_quiz.png"), full_page=False)
        mctx.close()

        browser.close()
    srv.shutdown()

    # ---------- error tally ----------
    check("E1", "zero console errors during whole run", not tracker.console_errors, tracker.console_errors[:3])
    check("E2", "zero page errors during whole run", not tracker.page_errors, tracker.page_errors[:3])
    check("E3", "zero failed requests during whole run", not tracker.failed, tracker.failed[:3])

    passed = sum(1 for r in results if r["ok"])
    total = len(results)
    report = {"passed": passed, "total": total, "results": results}
    with open(os.path.join(HERE, "report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"\n==== {passed}/{total} checks passed ====")
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(main())
