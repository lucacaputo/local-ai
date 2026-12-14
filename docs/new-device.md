# Using the agent from a new device

How to go from a phone or laptop that was never set up to a chat with your agent (TASK-062). Everything goes through
Tailscale: the PC is not reachable from the internet, only from devices signed in to your tailnet.

## What the PC needs

Set up once, at the PC:

- `scripts\install-control.ps1` has run: it starts the control service at every sign-in and publishes the launch page.
  `scripts\install.ps1 -CheckOnly` shows it on its `control` line.
- **It stays awake on AC power.** Settings > System > Power > Screen, sleep and hibernate timeouts: set "when plugged in"
  to Never for sleep and hibernate. `install.ps1 -CheckOnly` shows it on its `power` line. A PC that sleeps cannot be
  woken over Tailscale.
- **It comes back after Windows Update restarts.** Settings > Accounts > Sign-in options: turn on "Use my sign-in info
  to automatically finish setting up after an update". After an update restart, Windows then signs you in and locks the
  screen, so the control service and Docker Desktop start again. `install.ps1 -CheckOnly` shows it on its `reboot`
  line.

Nothing else is started at boot or at sign-in. The models, the agent and Docker Desktop start when you press Avvia or
use `/openclaw`.

### After a reboot

| What happened | What comes back by itself | What you do |
|---|---|---|
| Windows Update restart | Tailscale; then Windows signs you in and locks the screen, and the control service starts (within a minute) | Avvia on the launch page, as usual |
| Power cut, crash, or a restart you started | Tailscale only (it is a Windows service) | Sign in at the PC; until then the launch page does not answer |
| Sleep | Nothing: the PC is off the tailnet | Wake it at the PC |

If the BIOS has a "restore on AC power loss" setting, setting it to "power on" makes the PC start again after a power
cut, but it still waits for a sign-in.

## A new phone or tablet

1. **Tailscale.** Install the Tailscale app (App Store or Google Play) and sign in with the **same account as the PC**.
   The PC only lets in the logins on its allowlist: that account, or the ones in `D:\local-ai\allowed-logins.txt`.
2. **The launch page.** In the browser, open `http://<pc>.<tailnet>.ts.net:4000/control/launch/`. The PC's name is the
   one `ai-up` prints on its `tailnet` line, for example `caps.tail0144cb.ts.net`. Add the page to your home screen.
3. **Start.** If "Modelli" or "Assistente" are not running, press **Avvia**. It takes about half a minute, or a few
   minutes if Docker Desktop has to start. The page refreshes by itself.
4. **Open.** Press **Apri l'assistente**. The Control UI opens with your token already filled in. The first time, it
   says "Approve this browser".
5. **Approve.** Go back to the launch page. Under "Nuovi browser in attesa" you see the new browser: its platform (an
   Android phone shows as `Linux armv81`), its tailnet address and how long ago it asked. Press
   **Approva** only if it is the browser you just opened.
6. **Chat.** Back in the Control UI, the page connects within a few seconds; reload it if not.

The browser stays approved from then on. On that device you only need the launch page (Avvia, then Apri
l'assistente). **Ferma** stops everything when you are done, which frees the PC's GPU.

## A new laptop

- **Any laptop with a browser:** the same steps as a phone, with the Tailscale app for its system.
- **A Mac you code on:** [remote-client-macos.md](remote-client-macos.md) sets up Claude Code and OpenCode. After
  `setup-client.sh`, `/openclaw` in either client starts what is down and opens the agent in the browser; you still
  approve a new browser once on the launch page.

## When it does not work

| What you see | Why, and what to do |
|---|---|
| The launch page does not load at all | Tailscale is off on this device or on the PC, or the PC is asleep, off, or rebooted and not signed in (see "After a reboot") |
| "Non autorizzato" | This device is signed in to Tailscale with another account. Sign in with the PC's account, or add the login to `allowed-logins.txt` on the PC |
| HTTP 502 | The PC is on and signed in, but the control service is not running. It restarts within 10 minutes, or run `scripts\install-control.ps1` at the PC |
| "Avvio non riuscito: ... game process running" | A game is running on the PC, or the GPU is busy. Close it at the PC |
| "Assistente: fermo (Docker Desktop non è avviato ...)" | Press Avvia: it starts Docker Desktop too |
| The Control UI asks for a token | Open it with **Apri l'assistente** on the launch page, not from a bookmark of the Control UI itself |
| No browser is waiting under "Nuovi browser in attesa" | Reload the Control UI once, then the launch page |
| A browser you do not recognise is waiting | Press **Rifiuta**. Only devices signed in to your tailnet can get that far |

## What a device can do once it is set up

Any device signed in to the tailnet with the owner's login can start and stop the stack, approve browsers and open the
agent. So treat that Tailscale login like the PC password, and remove a lost device from the Tailscale admin console.
To also remove its browser from the agent, run `docker exec openclaw-owner node /app/openclaw.mjs devices list` at the
PC, then `... devices remove <deviceId>`.
