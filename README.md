# Karioka
Two-player peer-to-peer Carioca, static site, no build step.

Play: open the page, press **New game**, send the link to your partner. The creator hosts and keeps the game state
(reload the same tab or link to resume).

10 rounds: the 8 standard contracts, then escala sucia (A–K, any suits) and escala real (A–K one suit), both without jokers.
Max one joker per combination. Lowest total wins. Tweak rules at the top of `js/rules.js`.

Connection: direct WebRTC when the network allows, otherwise AES-encrypted messages via a Cloudflare Worker (`worker/`, deploy with `npx wrangler deploy`)
(`js/relay.js`). Add `?relay` before the `#` to force the fallback.

Optional video call (`js/video.js`): low bitrate, reconnects itself; moves are re-sent until the host confirms them.

`npm test` runs the rules tests. `python3 -m http.server` to run locally.
