COWBOY SHOWDOWN - HTML5 game (no build step, no server code)

PLAY ON YOUR COMPUTER
  Unzip, then double-click index.html.

PUT IT ONLINE (free)
  Netlify:      open https://app.netlify.com/drop and drag the unzipped folder onto the page.
  GitHub Pages: upload these files to a repository, then Settings > Pages >
                Deploy from a branch > main / root.
  itch.io:      New project > Kind of project: HTML > upload the ZIP >
                tick "This file will be played in the browser" > size 960 x 540,
                enable fullscreen and mobile friendly (landscape).

CONTROLS
  Computer: A/D or arrows move, W/Up/Space jump, J or mouse click shoot,
            K dynamite, R reload, P pause, M mute
  Phone:    on-screen buttons, landscape

STAGES
  1 Desert Road, 2 Wild West Town, 3 Gold Mine, 4 Night Camp (boss: The Bandit Hunter)

CHANGE DIFFICULTY
  Open js/game.js and edit the STAGES list:
  quota = kills needed, maxAlive = enemies at once, interval = seconds between spawns.
  Player health is maxHp.
