# TV wake test (one TV, before building BYOB TV control)

BYOB will switch a station's Android TV on when a session starts and off
after billing, through a small "TV bridge" program on the café's Windows
PC. Whether that works depends on one thing: **once the TV is off, can the
PC still reach it and wake it?** Some TVs drop off the network when they're
off. This test checks that on one real TV, in about 15 minutes, before we
build anything.

Nothing is installed on the TV and none of its settings are changed by the
test.

## What you need

- One of WAGMI's Android TVs (Google TV / Android TV), with its remote.
- The café's Windows PC, on the **same network** as the TV (same router;
  not a guest Wi-Fi).

## Step 1: on the TV (once)

1. **Turn on Developer options.** Settings → Device Preferences → About
   (on newer Google TVs: Settings → System → About). Scroll to **Build**
   (or "Android TV OS build") and press OK on it **7 times**. You'll see
   "You are now a developer".
2. **Turn on debugging.** Press Back. Open the new **Developer options**
   and switch **USB debugging** ON. If you also see **Network debugging**
   or **ADB debugging**, switch that ON too.
3. **Keep the network on when the TV is off.** This is what lets the PC
   wake it. The name depends on the brand. Look in Settings → Network,
   Settings → Power, or Settings → System for something like _Network
   standby_, _Quick start_, _Instant power on_, _Remote start_, _Wake on
   LAN_ or _Switch on with Wi-Fi_, and turn it ON. If you can't find one,
   run the test anyway; it will tell us.
4. **Note the TV's IP address.** Settings → Network & Internet → your
   network. It looks like `192.168.1.23`.

## Step 2: on the PC

1. Copy the `tv-wake-test` folder to the PC (for example to the Desktop).
2. Double-click **`run-tv-test.cmd`**.
   - The first time, it downloads Google's Android "platform-tools" (about
     7 MB, from `dl.google.com`) into the same folder.
   - If Windows shows "Windows protected your PC", click **More info →
     Run anyway** (the script is plain text; you can open it in Notepad).
3. Type the TV's IP address and press Enter.
4. The TV shows **"Allow USB debugging?"**. Tick **Always allow from this
   computer** and press **OK** with the remote.
5. Follow the questions in the window. It will:
   - **Test A:** switch the TV off itself, wait 2 minutes, switch it on.
   - **Test B:** ask you to switch the TV off **with the remote**, wait 5
     minutes, then try to wake it (and try Wake-on-LAN if the TV has
     dropped off the network).
     Answer **y** or **n** when it asks whether the screen is on or off.

## Step 3: send the result

The window ends with a **VERDICT** and saves `tv-wake-test-result.txt` in
the folder. Send that file, or paste its text, back in the chat.

| Verdict     | Meaning                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **PASS**    | BYOB can switch this TV on and off. We build the feature.                                                                                                    |
| **PARTIAL** | BYOB's own on/off works, but after a remote power-off the TV goes offline. Usually fixed by the network standby setting (Step 1.3).                          |
| **FAIL**    | The TV can't be woken once off. Try the setting in Step 1.3; if the TV has none, we'd use another route for "on" (e.g. the PS5 turning the TV on over HDMI). |

## Safety

- Debugging lets a device on the same network control the TV. Only accept
  the "Allow USB debugging?" popup when **you** started this test, and keep
  the TVs on the staff network, not the customers' Wi-Fi.
- To undo: Developer options → USB debugging OFF (and "Revoke USB debugging
  authorisations").
