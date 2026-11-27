# MMI Studio for Apple platforms

Try a timed library scenario in a SwiftUI app for macOS 14 or iOS 17 and later. The offline station uses fictional choices and scripted feedback. It needs no account, model or network connection.

## Try the station

From the apple directory, open Sources/MMIStudio/Studio.html in a browser for the standalone exercise. Choose **Start practice**, make a decision and read the response. **Try again** resets the exercise. The timer keeps its original deadline while the page is hidden.

For the Mac client, use Xcode with the macOS SDK and run the following command.

~~~sh
swift run -j 4 MMIStudio
~~~

The menu can reload the current page. Open Tutor to see the connection state. A debug build can open the companion web app on the same machine at http://127.0.0.1:5173 when it is already running. An optional MMI_PORT environment variable changes the debug port. The example file is informational. The app does not read environment files. Release builds keep the offline page. Use fictional data even on loopback.

For the Xcode targets, run xcodegen generate with XcodeGen installed and open the generated project. Both targets use example identifiers and disable signing. Distribution and physical device provisioning are outside this demo. The generated project and user settings are excluded from the source package.

## Exercise the host without a login

Use Node 24. The command below downloads a synthetic silent clip from an in-memory fixture, passes it through a simulated recognizer, loses a delivery acknowledgement, recovers the queued result and displays scripted feedback. It does not infer speech from silence.

~~~sh
node Host/demo.mjs
~~~

The host library runs one cycle at a time with an injected transport. Tests use a new temporary directory per scenario. A writer lock prevents simultaneous access. If a process terminates without releasing the lock, investigate the abandoned workspace before reuse. No background service, real account, model or network tutor is installed. The optional Python adapter requires a separately installed local model and the packages in Host/requirements.txt. Never supply real learner recordings to this demonstration.

## Verify a clean copy

Start with the source-only tree, before generating any build products.

~~~sh
python3 scripts/check-demo.py
node --test --test-concurrency=1 Host/*.test.mjs
swift test -j 4 --no-parallel
~~~

The source check rejects unexpected local state and examines icon sizes. The tests exercise origin checks, recording links, callbacks, download limits, text decoding, storage and recovery. They cannot verify camera or microphone permissions, the system share sheet, live hosting, real transcription quality or signed device behavior. Verify those separately before adapting this demo to a deployment.

## What the local checks cover

The Mac WebKit tests open the bundled exercise, replace browser sessions and connect to a temporary loopback page. They check cookie isolation, recovery messages, tutor status and repeated background events. The recording retry test uses simulated devices in Chrome. It checks that the second request keeps the original attempt and deadline.

Host/client.mjs accepts an injected tutor process. Host/service.mjs keeps sending status during a slow claim and waits for pending writes during shutdown. Host/settings.mjs prepares private settings and previews a service definition. Its rollback test uses a fake service manager. Running the demo leaves the Mac service configuration alone.

With the Python dependencies and a cached speech model available, run the preflight in Host/transcribe.py before offering transcription. The sample check used synthetic speech. The repository contains no speech model or learner recordings.

## Before a device release

- On iPhone, verify VoiceOver focus after dismissing Tutor, inline playback, real permission denial and retry, and the recording clock across an actual suspension.
- On Mac, verify picker cancellation, reverse-order export completion and save destinations. On iPhone, share two identically named exports and cancel one. Check temporary files after dismissal.
- Exercise a real sign-in redirect, sign-out, web process interruption and attachment download in a disposable test account. Confirm the next account sees no prior browser data.
- Separately verify signed builds, live tutor behavior and service installation on an isolated test machine.
