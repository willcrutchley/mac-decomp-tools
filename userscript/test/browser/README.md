Real-Chromium checks of the built userscript at phone (390×844, 320×568) and tablet (1180×820) sizes:
a fake arena.ai page, GM shims, engine files served from ENGINE_DIR, the game binary from BIN.

    ENGINE_DIR=… BIN=… python3 run.py s5.py   # install the engine and load the binary (once per profile)
    python3 run.py s6.py                       # every lens of a function and a type; long tasks, redraws
    python3 run.py s8.py                       # scroll kept across redraws; tab switch latency
    VW=320 VH=568 python3 run.py s9.py         # no element wider than the screen; tab bar height

Screenshots go to /tmp. Never commit the profile, the binary or screenshots of game data.
    python3 run.py s12.py                      # tap→paint latency per tab and lens at 4× CPU slowdown
    DIST=/tmp/dev.user.js python3 run.py s11.py   # CPU profile (build with OUT=/tmp/dev.user.js NOMIN=1 node build.mjs)
    python3 run.py s18.py                      # renderer memory: page only, panel open, after browsing (s16: a longer session)
